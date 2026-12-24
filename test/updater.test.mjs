import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { packRelease } from '../scripts/pack-release.mjs';
import { normalizeGithubRepo } from '../src/shared/tree-engine.mjs';
import {
  compareSemver,
  createReleaseUpdater,
  isAllowedGithubDownloadUrl,
  parseSemver,
} from '../src/updater/release-updater.mjs';

test('parseSemver and compareSemver handle standard and prerelease versions accurately', () => {
  assert.deepEqual(parseSemver('v0.2.1'), {
    major: 0,
    minor: 2,
    patch: 1,
    prerelease: [],
    raw: '0.2.1',
  });
  assert.equal(compareSemver('0.2.0', '0.1.9'), 1);
  assert.equal(compareSemver('v1.0.0', '1.0.0'), 0);
  assert.equal(compareSemver('1.0.0-beta.1', '1.0.0'), -1);
  assert.equal(compareSemver('1.0.0-beta.2', '1.0.0-beta.1'), 1);
});

test('normalizeGithubRepo and isAllowedGithubDownloadUrl enforce safe repository slugs and GitHub hosts', () => {
  assert.equal(normalizeGithubRepo('L1keyneko/agy-lattice'), 'L1keyneko/agy-lattice');
  assert.equal(normalizeGithubRepo('https://github.com/L1keyneko/agy-lattice.git'), 'L1keyneko/agy-lattice');
  assert.equal(normalizeGithubRepo('git@github.com:L1keyneko/agy-lattice.git'), 'L1keyneko/agy-lattice');
  assert.equal(normalizeGithubRepo('invalid-slug'), '');
  assert.equal(normalizeGithubRepo('../evil/repo'), '');

  assert.equal(isAllowedGithubDownloadUrl('https://api.github.com/repos/L1keyneko/agy-lattice/releases/latest'), true);
  assert.equal(isAllowedGithubDownloadUrl('https://github.com/L1keyneko/agy-lattice/releases/download/v0.2.0/agy-lattice-v0.2.0.tar.gz'), true);
  assert.equal(isAllowedGithubDownloadUrl('http://github.com/L1keyneko/agy-lattice'), false);
  assert.equal(isAllowedGithubDownloadUrl('https://evil.example.com/release.tar.gz'), false);
});

test('createReleaseUpdater handles unpublished 404 releases and disabled autoUpdate gracefully', async () => {
  const updater = createReleaseUpdater({
    pluginRoot: os.tmpdir(),
    currentVersion: '0.1.0',
    getSettings: () => ({ updater: { autoUpdate: false, githubRepo: 'L1keyneko/agy-lattice' } }),
    fetchImpl: async () => ({
      status: 404,
      ok: false,
      headers: new Headers(),
      json: async () => ({ message: 'Not Found' }),
    }),
  });

  const skipRes = await updater.runStartupAutoUpdate();
  assert.equal(skipRes.ok, true);
  assert.equal(skipRes.skipped, true);
  assert.equal(updater.getStatus().status, 'disabled');

  const checkRes = await updater.checkForUpdate();
  assert.equal(checkRes.ok, true);
  assert.equal(checkRes.hasUpdate, false);
  assert.equal(checkRes.releaseNotPublished, true);
  assert.equal(updater.getStatus().status, 'up_to_date');
});

test('packRelease and createReleaseUpdater verify SHA-256 and safely sync files while preserving user data', async (t) => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-lattice-upd-test-'));
  const distDir = path.join(tmpBase, 'dist');
  const installDir = path.join(tmpBase, 'installed');
  const userDataDir = path.join(installDir, 'data');

  t.after(() => {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  // Pack current repo into a real release tarball
  const packed = packRelease({ outDir: distDir });
  assert.ok(fs.existsSync(packed.archivePath));
  assert.ok(fs.existsSync(packed.checksumPath));
  const archiveBuf = fs.readFileSync(packed.archivePath);
  const checksumText = fs.readFileSync(packed.checksumPath, 'utf8');
  assert.equal(
    crypto.createHash('sha256').update(archiveBuf).digest('hex'),
    packed.sha256
  );

  // Seed fake existing installation + user data
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.writeFileSync(path.join(userDataDir, 'state.json'), '{"revision":42}', 'utf8');
  fs.writeFileSync(path.join(installDir, 'plugin.json'), '{"version":"0.0.1"}', 'utf8');

  const releaseUrl = `https://github.com/L1keyneko/agy-lattice/releases/download/v${packed.version}/${packed.archiveName}`;
  const checksumUrl = `https://github.com/L1keyneko/agy-lattice/releases/download/v${packed.version}/SHA256SUMS.txt`;

  const mockFetch = async (url) => {
    if (String(url).includes('/releases/latest')) {
      return {
        status: 200,
        ok: true,
        headers: new Headers(),
        json: async () => ({
          tag_name: `v${packed.version}`,
          html_url: `https://github.com/L1keyneko/agy-lattice/releases/tag/v${packed.version}`,
          assets: [
            { name: packed.archiveName, browser_download_url: releaseUrl },
            { name: 'SHA256SUMS.txt', browser_download_url: checksumUrl },
          ],
        }),
      };
    }
    if (url === releaseUrl) {
      return {
        status: 200,
        ok: true,
        headers: new Headers(),
        arrayBuffer: async () => archiveBuf.buffer.slice(archiveBuf.byteOffset, archiveBuf.byteOffset + archiveBuf.byteLength),
      };
    }
    if (url === checksumUrl) {
      return {
        status: 200,
        ok: true,
        headers: new Headers(),
        text: async () => checksumText,
      };
    }
    return { status: 404, ok: false, headers: new Headers() };
  };

  const updater = createReleaseUpdater({
    pluginRoot: installDir,
    currentVersion: '0.0.1',
    getSettings: () => ({ updater: { autoUpdate: true, githubRepo: 'L1keyneko/agy-lattice' } }),
    fetchImpl: mockFetch,
  });

  const res = await updater.runStartupAutoUpdate();
  assert.equal(res.ok, true);
  assert.equal(res.updated, true);
  assert.equal(updater.getStatus().status, 'updated');
  assert.equal(updater.getStatus().restartRequired, true);

  // Installed plugin.json should now match packed version, and user data must be preserved
  const updatedPlugin = JSON.parse(fs.readFileSync(path.join(installDir, 'plugin.json'), 'utf8'));
  assert.equal(updatedPlugin.version, packed.version);
  assert.equal(fs.readFileSync(path.join(userDataDir, 'state.json'), 'utf8'), '{"revision":42}');

  // Checksum mismatch must be rejected
  const badUpdater = createReleaseUpdater({
    pluginRoot: installDir,
    currentVersion: '0.0.1',
    getSettings: () => ({ updater: { autoUpdate: true, githubRepo: 'L1keyneko/agy-lattice' } }),
    fetchImpl: async (url) => {
      if (url === checksumUrl) {
        return {
          status: 200,
          ok: true,
          headers: new Headers(),
          text: async () => `${'0'.repeat(64)}  ${packed.archiveName}\n`,
        };
      }
      return mockFetch(url);
    },
  });
  const badRes = await badUpdater.applyUpdate();
  assert.equal(badRes.ok, false);
  assert.match(badRes.error, /SHA-256 checksum mismatch/);
});
