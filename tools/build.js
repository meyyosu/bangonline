'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const files = fs.readdirSync(root).filter((file) => file.endsWith('.js'));
function addScripts(dir) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) addScripts(file);
    else if (file.endsWith('.js')) files.push(file);
  }
}
addScripts('public');
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'inherit', windowsHide: true });
  if (result.status !== 0) process.exit(result.status || 1);
}
for (const file of ['public/index.html', 'public/style.css', 'public/mobile.css', 'dodge-city.json', 'valley-of-shadow.json']) {
  if (!fs.statSync(path.join(root, file)).isFile()) throw new Error(`Missing asset: ${file}`);
}
require.resolve('pg');
console.log(`Build passed: ${files.length} JavaScript files checked; static assets and PostgreSQL driver ready.`);
