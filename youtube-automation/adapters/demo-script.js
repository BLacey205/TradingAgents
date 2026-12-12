// Demo script/research adapter: copies a prepared script into the run's artifacts.
const fs = require('fs');
const path = require('path');
const dir = process.env.ARTIFACTS_DIR;
const script = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'demo-script.json'), 'utf8'));
if (process.env.STAGE === 'research') {
  fs.writeFileSync(path.join(dir, 'research.json'), JSON.stringify({ topic: process.env.TOPIC }));
} else {
  const { scenes, ...metadata } = script;
  fs.writeFileSync(path.join(dir, 'script.json'), JSON.stringify({ scenes }, null, 2));
  fs.writeFileSync(path.join(dir, 'metadata.json'), JSON.stringify(metadata, null, 2));
}
