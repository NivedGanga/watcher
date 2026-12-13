#!/usr/bin/env node
// Resolves the platform-specific snitch-tool-* optional dependency and
// execs the bundled binary with inherited stdio.
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const path = require('node:path');
const { existsSync } = require('node:fs');

const platform = process.platform === 'win32' ? 'windows' : process.platform;
const id = `snitch-tool-${platform}-${process.arch}`;
const req = createRequire(__filename);

let binPath;
try {
  const bundledWindows = path.join(__dirname, 'snitch.exe');
  if (id === 'snitch-tool-windows-x64' && existsSync(bundledWindows)) {
    binPath = bundledWindows;
  } else {
    const pkgDir = path.dirname(req.resolve(`${id}/package.json`));
    binPath = path.join(pkgDir, 'bin', process.platform === 'win32' ? 'snitch.exe' : 'snitch');
  }
} catch {
  console.error(
    `snitch: no prebuilt binary for ${process.platform}-${process.arch}.\n` +
      `Supported: darwin-arm64, darwin-x64, linux-x64, linux-arm64, win32-x64.\n` +
      `If your platform is supported, reinstall with optional deps: npm i -g snitch-tool --include=optional`,
  );
  process.exit(1);
}

const res = spawnSync(binPath, process.argv.slice(2), {
  stdio: 'inherit',
  env: process.env,
});

if (res.error) {
  console.error('snitch: could not start. Try reinstalling snitch-tool.');
  process.exit(1);
}
if (res.signal) {
  // Re-raise so the caller sees the same termination signal.
  process.kill(process.pid, res.signal);
}
process.exit(res.status === null ? 1 : res.status);
