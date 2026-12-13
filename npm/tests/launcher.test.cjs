const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const launcher = path.resolve(__dirname, '../snitch/bin/snitch.cjs');
const source = fs.readFileSync(launcher, 'utf8');

for (const [platform, arch, expectedPackage, binary] of [
  ['win32', 'x64', 'snitch-tool-windows-x64', 'snitch.exe'],
  ['linux', 'x64', 'snitch-tool-linux-x64', 'snitch'],
]) {
  test(`launcher resolves ${expectedPackage}`, () => {
    let resolved;
    let spawned;
    const fakeProcess = {
      platform, arch, argv: ['node', launcher, '--version'], env: {},
      exit(code) { assert.equal(code, 0); },
    };
    const fakeRequire = (name) => {
      if (name === 'node:child_process') return { spawnSync: (bin, args) => { spawned = { bin, args }; return { status: 0 }; } };
      if (name === 'node:module') return { createRequire: () => ({ resolve: (id) => { resolved = id; return path.join('/packages', expectedPackage, 'package.json'); } }) };
      if (name === 'node:fs') return { existsSync: () => false };
      return require(name);
    };
    vm.runInNewContext(source, { require: fakeRequire, process: fakeProcess, __dirname: path.dirname(launcher), __filename: launcher, console });
    assert.equal(resolved, `${expectedPackage}/package.json`);
    assert.equal(spawned.bin, path.join('/packages', expectedPackage, 'bin', binary));
    assert.deepEqual([...spawned.args], ['--version']);
  });
}
