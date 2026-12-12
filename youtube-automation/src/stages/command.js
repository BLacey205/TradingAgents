const { execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);

// Runs an external adapter: command is an argv array. The adapter writes its outputs into
// ARTIFACTS_DIR; stdout is captured as the log. Nothing runs through a shell.
module.exports = async function command(ctx) {
  const argv = ctx.stageConfig.command;
  if (!Array.isArray(argv) || !argv.length) {
    throw new Error(`Stage "${ctx.stage}" is not configured: set stages.${ctx.stage}.command in pipeline.config.json`);
  }
  const { stdout } = await execFileAsync(argv[0], argv.slice(1), {
    cwd: ctx.root,
    maxBuffer: 16 * 1024 * 1024,
    env: {
      ...process.env,
      RUN_ID: ctx.state.id,
      RUN_DIR: ctx.dir,
      ARTIFACTS_DIR: ctx.artifacts,
      STAGE: ctx.stage,
      PROFILE: ctx.state.profile,
      TOPIC: ctx.state.topic
    }
  });
  return { log: stdout.slice(0, 4000) };
};
