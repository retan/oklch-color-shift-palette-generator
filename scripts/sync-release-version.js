const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

const branch = execFileSync('git', ['branch', '--show-current'], {
    encoding: 'utf8'
}).trim();

const match = branch.match(/^release\/v?(\d+\.\d+\.\d+)$/);
if (!match) {
    console.error('This script must run from a release/vX.Y.Z or release/X.Y.Z branch.');
    process.exit(1);
}

const version = match[1];
const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
packageJson.version = version;
fs.writeFileSync('package.json', `${JSON.stringify(packageJson, null, 2)}\n`);

const serviceWorker = fs.readFileSync('sw.js', 'utf8');
const updated = serviceWorker.replace(
    /const CACHE_NAME = ['"]oklch-palette-v[^'"]+['"];/,
    `const CACHE_NAME = 'oklch-palette-v${version}';`
);

if (updated === serviceWorker) {
    console.error('Could not find CACHE_NAME in sw.js.');
    process.exit(1);
}

fs.writeFileSync('sw.js', updated);
console.log(`Synchronized release ${version}`);
