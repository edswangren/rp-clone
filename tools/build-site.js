// Build the static site into _site/ (or argv[2]): esbuild bundles app/src/main.jsx (Preact + JSX, the model
// and the font) into ONE app.js + ONE app.css (no ES modules at runtime: the iOS shell loads file://), then
// index.html, the manifest, icons and sw.js are copied. sw.js gets VERSION = a hash of the built files and
// FILES = the built file list, so a deploy never needs a manual cache bump.
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const app = path.join(root, 'app');
const out = path.resolve(process.argv[2] || path.join(root, '_site'));
const entry = process.env.LIFT_ENTRY || path.join(app, 'src', 'main.jsx'); // override: build tests only

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

esbuild.buildSync({
  entryPoints: { app: entry },
  outdir: out,
  bundle: true,
  format: 'iife',
  target: 'safari15',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  loader: { '.ttf': 'file' },
  assetNames: '[name]-[hash]', // flat: Xcode flattens Web/ into the app bundle
  minify: true,
  logLevel: 'warning',
});

const copied = ['index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
for (const f of copied) fs.copyFileSync(path.join(app, f), path.join(out, f));
// Licences of the bundled fonts (SIL OFL) and icons (Phosphor, MIT) ship with the site.
const licences = [
  ...fs.readdirSync(path.join(app, 'src', 'fonts')).filter((f) => f.endsWith('.txt')).map((f) => path.join(app, 'src', 'fonts', f)),
  path.join(app, 'src', 'ui', 'LICENSE-phosphor.txt'),
];
for (const f of licences) fs.copyFileSync(f, path.join(out, path.basename(f)));

// Offline cache: everything the page loads. './' is the start URL.
const files = fs.readdirSync(out).filter((f) => !f.endsWith('.txt')).sort();
const hash = crypto.createHash('sha256');
for (const f of files) hash.update(f + '\0').update(fs.readFileSync(path.join(out, f)));
const version = hash.digest('hex').slice(0, 10);
let sw = fs.readFileSync(path.join(app, 'sw.js'), 'utf8');
for (const [re, line] of [
  [/^var VERSION = .*;$/m, `var VERSION = '${version}';`],
  [/^var FILES = .*;$/m, `var FILES = ${JSON.stringify(['./', ...files])};`],
]) {
  if (!re.test(sw)) throw new Error('app/sw.js: no line matching ' + re + ' to stamp');
  sw = sw.replace(re, line);
}
fs.writeFileSync(path.join(out, 'sw.js'), sw);
console.log('built', out, 'sw', version);
