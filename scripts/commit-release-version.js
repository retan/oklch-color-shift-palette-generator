const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

function git(args) {
    return execFileSync('git', args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
    }).trim();
}

const branch = git(['branch', '--show-current']);
const match = branch.match(/^release\/v?(\d+\.\d+\.\d+)$/);

if (!match) {
    console.error('This script must run from a release/vX.Y.Z or release/X.Y.Z branch.');
    process.exit(1);
}

const version = match[1];
const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));

if (packageJson.version !== version) {
    console.error(`package.json version ${packageJson.version} does not match release ${version}.`);
    process.exit(1);
}

const serviceWorker = fs.readFileSync('sw.js', 'utf8');
if (!serviceWorker.includes(`const CACHE_NAME = 'oklch-palette-v${version}';`)) {
    console.error(`sw.js CACHE_NAME does not match release ${version}.`);
    process.exit(1);
}

git(['add', '--', 'package.json', 'sw.js']);
const stagedChanges = git(['diff', '--cached', '--name-only']);

if (!stagedChanges) {
    console.log('No package.json or sw.js changes to commit.');
    process.exit(0);
}

git([
    'commit',
    '--only',
    'package.json',
    'sw.js',
    '-m',
    `chore: prepare release v${version}`,
    '-m',
    'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>'
]);

console.log(`Committed release version v${version}`);
