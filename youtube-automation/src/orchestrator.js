const fs = require('fs');
const path = require('path');
const state = require('./lib/state');

const handlers = {
  command: require('./stages/command'),
  metadata: require('./stages/metadata'),
  review: require('./stages/review'),
  assemble: require('./stages/assemble'),
  shorts: require('./stages/shorts')
};

function handlerFor(stage, stageConfig) {
  if (stageConfig.type === 'command') return handlers.command;
  if (!handlers[stage]) throw new Error(`No built-in handler for stage "${stage}"`);
  return handlers[stage];
}

// A finished stage is only skipped if every artifact it produced is still on disk.
function artifactsPresent(artifacts, stageConfig) {
  return (stageConfig.produces || []).every(name => fs.existsSync(path.join(artifacts, name)));
}

async function run({ config, root, profile, topic, runId, log = console.log }) {
  const profileConfig = config.profiles[profile];
  if (!profileConfig) throw new Error(`Unknown profile "${profile}"`);
  const dir = state.runDir(config, runId, root);
  const artifacts = path.join(dir, 'artifacts');
  fs.mkdirSync(artifacts, { recursive: true });

  const current = state.exists(dir)
    ? state.load(dir)
    : { id: runId, profile, topic, createdAt: new Date().toISOString(), stages: {}, approvals: {} };
  if (current.profile !== profile) throw new Error(`Run ${runId} was created with profile "${current.profile}"`);
  state.save(dir, current);

  for (const stage of profileConfig.stages) {
    const stageConfig = config.stages[stage];
    if (!stageConfig) throw new Error(`Stage "${stage}" is not defined in config.stages`);
    const entry = current.stages[stage] || (current.stages[stage] = { status: 'pending', attempts: 0 });

    if (entry.status === 'done' && artifactsPresent(artifacts, stageConfig)) {
      log(`skip   ${stage} (done)`);
      continue;
    }
    for (const needed of stageConfig.requires || []) {
      if (!current.approvals[needed] && current.stages[needed]?.status !== 'done') {
        throw new Error(`Stage "${stage}" requires "${needed}" to be approved first`);
      }
    }
    if (stageConfig.requires?.includes('review') && !current.approvals.review) {
      throw new Error(`Stage "${stage}" requires approval: run "approve ${runId} review"`);
    }

    const maxAttempts = stageConfig.maxAttempts || config.maxAttempts || 1;
    let lastError;
    entry.status = 'running';
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      entry.attempts += 1;
      entry.startedAt = new Date().toISOString();
      state.save(dir, current);
      log(`run    ${stage} (attempt ${attempt}/${maxAttempts})`);
      try {
        const result = (await handlerFor(stage, stageConfig)({
          stage, stageConfig, profile: profileConfig, state: current, dir, artifacts, root
        })) || {};
        if (result.awaitingApproval) {
          entry.status = 'awaiting_approval';
          state.save(dir, current);
          log(`pause  ${stage}: run "approve ${runId} ${stage}" to continue`);
          return { status: 'paused', stage, dir };
        }
        if (!artifactsPresent(artifacts, stageConfig)) {
          throw new Error(`Stage "${stage}" finished without producing: ${(stageConfig.produces || []).join(', ')}`);
        }
        entry.status = 'done';
        entry.finishedAt = new Date().toISOString();
        entry.output = result;
        delete entry.error;
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        entry.error = error.message;
      }
    }
    if (lastError) {
      entry.status = 'failed';
      state.save(dir, current);
      log(`fail   ${stage}: ${lastError.message}`);
      return { status: 'failed', stage, error: lastError.message, dir };
    }
    state.save(dir, current);
  }
  return { status: 'complete', dir };
}

function approve({ config, root, runId, stage, allowPlaceholder = false }) {
  const dir = state.runDir(config, runId, root);
  if (!state.exists(dir)) throw new Error(`No such run: ${runId}`);
  const current = state.load(dir);
  if (current.stages[stage]?.status !== 'awaiting_approval') {
    throw new Error(`Stage "${stage}" is not awaiting approval`);
  }
  if (stage === 'review' && !allowPlaceholder) {
    const file = path.join(dir, 'artifacts', 'metadata.normalized.json');
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes('OFFER_URL_PLACEHOLDER')) {
      throw new Error('The description still contains OFFER_URL_PLACEHOLDER: set the real offer.url in channel.json (or pass --allow-placeholder for a dry run)');
    }
  }
  current.approvals[stage] = { at: new Date().toISOString() };
  current.stages[stage].status = 'done';
  state.save(dir, current);
}

function status({ config, root, runId }) {
  return state.load(state.runDir(config, runId, root));
}

module.exports = { run, approve, status };
