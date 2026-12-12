// Dry-run publish: records what WOULD be uploaded. Never contacts YouTube.
const fs = require('fs');
const path = require('path');
const dir = process.env.ARTIFACTS_DIR;
const metadata = JSON.parse(fs.readFileSync(path.join(dir, 'metadata.normalized.json'), 'utf8'));
fs.writeFileSync(path.join(dir, 'publish-result.json'), JSON.stringify({
  dryRun: true, privacy: 'private', video: 'video.mp4', metadata
}, null, 2));
