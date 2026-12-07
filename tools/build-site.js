// Assemble the static site: app/ (minus tests) + model/progression.js -> _site/ (or argv[2]).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, '_site'));
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(path.join(root, 'app'))) {
  if (f.endsWith('.test.js')) continue;
  fs.copyFileSync(path.join(root, 'app', f), path.join(out, f));
}
fs.copyFileSync(path.join(root, 'model', 'progression.js'), path.join(out, 'progression.js'));
console.log('built', out);
