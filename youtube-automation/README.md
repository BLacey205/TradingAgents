# Production pipeline

A staged, resumable pipeline for long-form videos and the Shorts cut from them. Dependency-free Node 18+; needs `ffmpeg` and `ffprobe` on PATH.

## Run

```bash
node src/cli.js run longform "topic"        # prints the run id; exit 3 = paused at review
node src/cli.js approve <runId> review      # human gate
node src/cli.js resume <runId>
node src/cli.js status <runId>
npm test
```

Profiles are in `pipeline.config.json`: `longform` (9 stages, includes 9:16 Shorts) and `shorts` (vertical only).

## Stages

| Stage | Type | Produces |
|---|---|---|
| research, script, narration, visuals | command adapter | `research.json`, `script.json` + `metadata.json`, `narration.wav`, `scenes/*.png` |
| assemble | built-in (ffmpeg) | `video.mp4` slideshow timed to narration |
| metadata | built-in | `metadata.normalized.json` (validated YouTube limits) |
| review | human gate | pauses until approved |
| shorts | built-in (ffmpeg) | `shorts/short-N.mp4` vertical drafts |
| publish | command adapter | `publish-result.json`; refuses to run before review approval |

Adapters are argv arrays set in `stages.<name>.command` (no shell). They receive `RUN_ID`, `RUN_DIR`, `ARTIFACTS_DIR`, `STAGE`, `PROFILE`, `TOPIC` as environment variables and write their outputs into `ARTIFACTS_DIR`. A stage left as `null` fails with a clear "not configured" error. No real adapters are wired yet: `test/fake-adapter.js` only fabricates test media.

## Behaviour

- Each stage checkpoints to `runs/<id>/state.json` (atomic write). A finished stage is skipped on resume only if its artifacts still exist.
- Failed stages retry (`maxAttempts`, default 2); then the run stops as `failed`.
- `publish` requires review approval and must write a private upload unless you change `privacy`.
- `src/lib/youtube-metadata-validator.js` is from darkzOGx/youtube-automation-agent (MIT, see `LICENSE.youtube-automation-agent`).

## Next

Wire real adapters (AgentTube agents, local LLM, Kokoro TTS, YouTube upload) and add a vidIQ research step.
