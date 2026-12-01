// scripts/build-info.js
// Generates build-info.json on every deploy so the site footer + docs
// always reflect the exact build (code version + deploy time + commit).
//
// Build number = total commit count on the branch (reproducible, tied to code).
// buildTime   = the moment this build ran (so you can verify "is it current?").
//
// Run automatically by Vercel (see vercel.json buildCommand) and by:
//   node scripts/build-info.js

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..');
const outFile = path.join(root, 'build-info.json');

function git(cmd) {
  try {
    return execSync(cmd, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || null;
  } catch {
    return null;
  }
}

// Build number = number of commits on HEAD. Reproducible per commit.
// Vercel clones shallowly (git then reports ~10), so on a shallow clone ask the
// GitHub API for the real count of the deployed commit (public repo), and fall
// back to build-counter.json (last known real count) if that fails.
let buildNumber = 0;
try {
  buildNumber = parseInt(execSync('git rev-list --count HEAD', { cwd: root }).toString().trim(), 10);
} catch {
  buildNumber = 0;
}
const isShallow = git('git rev-parse --is-shallow-repository') === 'true';
if (isShallow || !buildNumber) {
  let floor = 0;
  try { floor = JSON.parse(fs.readFileSync(path.join(root, 'build-counter.json'), 'utf8')).build || 0; } catch {}
  let apiCount = 0;
  try {
    const owner = process.env.VERCEL_GIT_REPO_OWNER || 'elihsa';
    const slug = process.env.VERCEL_GIT_REPO_SLUG || 'miss-club-model-sa';
    const sha = process.env.VERCEL_GIT_COMMIT_SHA || 'master';
    const out = execSync(
      `curl -sI --max-time 8 -H "User-Agent: build-info" "https://api.github.com/repos/${owner}/${slug}/commits?sha=${sha}&per_page=1"`,
      { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }
    ).toString();
    const m = out.match(/page=(\d+)>; rel="last"/);
    if (m) apiCount = parseInt(m[1], 10);
  } catch {}
  buildNumber = Math.max(apiCount, floor, buildNumber || 0);
}
if (!buildNumber) {
  buildNumber = Math.floor(Date.now() / 1000) % 1000000;
}

const commit = git('git rev-parse --short HEAD') || 'local';
const commitDate = git('git log -1 --format=%cI');
const branch = git('git rev-parse --abbrev-ref HEAD') || 'unknown';

const version = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

const now = new Date();
const buildTime = now.toISOString();
const buildTimeLocal = now.toLocaleString('en-ZA', {
  timeZone: 'Africa/Johannesburg',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false
});

const info = {
  build: `v${version} #${buildNumber}`,
  buildNumber,
  version,
  commit,
  branch,
  commitDate,
  buildTime,
  buildTimeLocal,
  generatedBy: 'scripts/build-info.js'
};

fs.writeFileSync(outFile, JSON.stringify(info, null, 2) + '\n');
console.log('[build-info] Generated:', info.build, '|', info.buildTimeLocal, '| commit', info.commit);
