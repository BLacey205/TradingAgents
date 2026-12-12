const fs = require('fs');
const path = require('path');
const { validateYouTubeMetadata } = require('../lib/youtube-metadata-validator');

// Validates artifacts/metadata.json (written by the script stage or an adapter) and
// writes the normalized copy that publishing must use.
module.exports = async function metadata(ctx) {
  const source = path.join(ctx.artifacts, 'metadata.json');
  if (!fs.existsSync(source)) throw new Error('metadata.json is missing; the script stage must produce it');
  const result = validateYouTubeMetadata(JSON.parse(fs.readFileSync(source, 'utf8')));
  fs.writeFileSync(path.join(ctx.artifacts, 'metadata.normalized.json'), JSON.stringify(result.value, null, 2));
  if (!result.valid) throw new Error(`Invalid YouTube metadata: ${result.errors.join(' ')}`);
  return { warnings: result.warnings };
};
