#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const orchestrator = require('./orchestrator');

const root = path.resolve(__dirname, '..');
const config = JSON.parse(fs.readFileSync(process.env.PIPELINE_CONFIG ? path.resolve(process.env.PIPELINE_CONFIG) : path.join(root, 'pipeline.config.json'), 'utf8'));
const [command, ...args] = process.argv.slice(2);

function usage() {
  console.error(`Usage:
  cli.js run <profile> "<topic>" [--id <runId>]   start or resume a run
  cli.js resume <runId>                            resume a run
  cli.js approve <runId> <stage>                   pass a human gate
  cli.js status <runId>`);
  process.exit(2);
}

async function main() {
  if (command === 'run') {
    const [profile, topic] = args;
    if (!profile || !topic) usage();
    const idIndex = args.indexOf('--id');
    const runId = idIndex > -1 ? args[idIndex + 1] : `${profile}-${Date.now()}`;
    const result = await orchestrator.run({ config, root, profile, topic, runId });
    console.log(`${result.status} (run ${runId})`);
    process.exit(result.status === 'complete' ? 0 : result.status === 'paused' ? 3 : 1);
  } else if (command === 'resume') {
    const [runId] = args;
    if (!runId) usage();
    const saved = orchestrator.status({ config, root, runId });
    const result = await orchestrator.run({ config, root, profile: saved.profile, topic: saved.topic, runId });
    console.log(result.status);
    process.exit(result.status === 'complete' ? 0 : result.status === 'paused' ? 3 : 1);
  } else if (command === 'approve') {
    const [runId, stage] = args;
    if (!runId || !stage) usage();
    orchestrator.approve({ config, root, runId, stage, allowPlaceholder: args.includes('--allow-placeholder') });
    console.log(`approved ${stage}`);
  } else if (command === 'status') {
    if (!args[0]) usage();
    console.log(JSON.stringify(orchestrator.status({ config, root, runId: args[0] }), null, 2));
  } else {
    usage();
  }
}

main().catch(error => { console.error(error.message); process.exit(1); });
