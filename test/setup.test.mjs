import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runSetup } from '../scripts/setup.mjs';

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('runSetup dry-run previews install without creating target files', (t) => {
  const targetDir = path.join(makeTempDir('agy-lattice-setup-'), 'plugin');
  t.after(() => fs.rmSync(path.dirname(targetDir), { recursive: true, force: true }));

  const res = runSetup({ action: 'install', targetDir, dryRun: true });
  assert.equal(res.action, 'install');
  assert.equal(res.dryRun, true);
  assert.equal(res.copied.includes('plugin.json'), true);
  assert.equal(res.copied.includes('sidecars/lattice/main.mjs'), true);
  assert.equal(fs.existsSync(targetDir), false);
});

test('runSetup installs code, prunes stale files, and preserves data directory on update/uninstall', (t) => {
  const root = makeTempDir('agy-lattice-setup-');
  const targetDir = path.join(root, 'plugin');
  const dataDir = path.join(root, 'data');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  fs.mkdirSync(path.join(targetDir, 'src', 'obsolete'), { recursive: true });
  fs.writeFileSync(path.join(targetDir, 'src', 'obsolete', 'old.mjs'), '// stale', 'utf8');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'state.json'), '{"ok":true}', 'utf8');

  const installed = runSetup({ action: 'install', targetDir, dataDir });
  assert.equal(installed.preservedData, true);
  assert.equal(installed.hasExistingData, true);
  assert.equal(installed.pruned.includes('src/obsolete/old.mjs'), true);
  assert.equal(fs.existsSync(path.join(targetDir, 'plugin.json')), true);
  assert.equal(fs.existsSync(path.join(targetDir, 'src', 'obsolete', 'old.mjs')), false);
  assert.equal(fs.existsSync(path.join(dataDir, 'state.json')), true);

  const status = runSetup({ action: 'status', targetDir, dataDir });
  assert.equal(status.installed, true);
  assert.equal(status.hasDataDir, true);

  const removed = runSetup({ action: 'uninstall', targetDir, dataDir });
  assert.equal(removed.preservedData, true);
  assert.equal(fs.existsSync(path.join(targetDir, 'plugin.json')), false);
  assert.equal(fs.existsSync(path.join(dataDir, 'state.json')), true);
});
