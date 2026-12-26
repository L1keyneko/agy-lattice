import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { DEFAULT_GITHUB_REPO, PLUGIN_ID, PLUGIN_VERSION } from '../shared/constants.mjs';
import { redactSecretText } from '../shared/fs-safe.mjs';
import { normalizeGithubRepo } from '../shared/tree-engine.mjs';

const execFileAsync = promisify(execFile);

const ALLOWED_DOWNLOAD_HOSTS = Object.freeze(
  new Set([
    'github.com',
    'api.github.com',
    'codeload.github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'raw.githubusercontent.com',
  ])
);

const RELEASE_CODE_FILES = Object.freeze(['plugin.json', 'package.json', 'README.md', 'README.zh-CN.md', 'LICENSE']);
const RELEASE_CODE_DIRS = Object.freeze(['assets', 'bin', 'sidecars', 'src', 'renderer', 'scripts']);

/**
 * 解析 SemVer 字符串（支持 v0.1.0、0.2.0-beta.1 等）。
 */
export function parseSemver(raw) {
  const s = String(raw || '').trim().replace(/^v/i, '');
  const m = s.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ? m[4].split('.') : [],
    raw: `${Number(m[1])}.${Number(m[2])}.${Number(m[3])}${m[4] ? `-${m[4]}` : ''}`,
  };
}

/**
 * 比较两个 SemVer 版本：a > b 返回 1，a < b 返回 -1，相等返回 0。
 */
export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
  const aPre = pa.prerelease;
  const bPre = pb.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;
  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    if (i >= aPre.length) return -1;
    if (i >= bPre.length) return 1;
    const x = aPre[i];
    const y = bPre[i];
    const xNum = /^\d+$/.test(x);
    const yNum = /^\d+$/.test(y);
    if (xNum && yNum) {
      const diff = Number(x) - Number(y);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (xNum !== yNum) {
      return xNum ? -1 : 1;
    } else if (x !== y) {
      return x > y ? 1 : -1;
    }
  }
  return 0;
}

export function isAllowedGithubDownloadUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    if (u.protocol !== 'https:') return false;
    return ALLOWED_DOWNLOAD_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function selectReleaseAsset(release) {
  const assets = Array.isArray(release && release.assets) ? release.assets : [];
  const preferredTarball =
    assets.find((a) => typeof a?.name === 'string' && /^agy-lattice-.*\.(?:tar\.gz|tgz)$/i.test(a.name) && a.browser_download_url) ||
    assets.find((a) => typeof a?.name === 'string' && /\.(?:tar\.gz|tgz)$/i.test(a.name) && a.browser_download_url) ||
    null;

  const checksumAsset =
    assets.find((a) => typeof a?.name === 'string' && /sha256/i.test(a.name) && a.browser_download_url) || null;

  if (preferredTarball) {
    return {
      kind: 'asset-tarball',
      name: preferredTarball.name,
      downloadUrl: preferredTarball.browser_download_url,
      checksumUrl: checksumAsset ? checksumAsset.browser_download_url : '',
    };
  }
  if (typeof release?.tarball_url === 'string' && release.tarball_url) {
    return {
      kind: 'source-tarball',
      name: `${PLUGIN_ID}-${String(release.tag_name || 'latest').replace(/[^0-9A-Za-z._-]/g, '')}.tar.gz`,
      downloadUrl: release.tarball_url,
      checksumUrl: '',
    };
  }
  return null;
}

function collectFilesRecursive(rootDir, relBase = '') {
  const out = [];
  if (!fs.existsSync(rootDir)) return out;
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    const relPath = relBase ? path.posix.join(relBase, entry.name) : entry.name;
    const fullPath = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFilesRecursive(fullPath, relPath));
    } else if (entry.isFile()) {
      out.push(relPath);
    }
  }
  return out;
}

function removeEmptyDirs(dirPath) {
  if (!fs.existsSync(dirPath)) return;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      removeEmptyDirs(path.join(dirPath, entry.name));
    }
  }
  if (fs.readdirSync(dirPath).length === 0) {
    fs.rmdirSync(dirPath);
  }
}

function findExtractedPluginRoot(extractDir) {
  if (
    fs.existsSync(path.join(extractDir, 'plugin.json')) &&
    fs.existsSync(path.join(extractDir, 'package.json'))
  ) {
    return extractDir;
  }
  const entries = fs.readdirSync(extractDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const sub = path.join(extractDir, entry.name);
    if (fs.existsSync(path.join(sub, 'plugin.json')) && fs.existsSync(path.join(sub, 'package.json'))) {
      return sub;
    }
  }
  return null;
}

function syncReleaseCodeFiles(srcRoot, dstRoot) {
  const expectedRelFiles = new Set();
  const copied = [];
  const pruned = [];

  for (const file of RELEASE_CODE_FILES) {
    const srcFile = path.join(srcRoot, file);
    if (!fs.existsSync(srcFile)) continue;
    expectedRelFiles.add(file);
    copied.push(file);
    fs.mkdirSync(dstRoot, { recursive: true });
    fs.copyFileSync(srcFile, path.join(dstRoot, file));
  }

  for (const dir of RELEASE_CODE_DIRS) {
    const srcSub = path.join(srcRoot, dir);
    const dstSub = path.join(dstRoot, dir);
    if (!fs.existsSync(srcSub)) continue;
    const files = collectFilesRecursive(srcSub, dir);
    for (const rel of files) {
      expectedRelFiles.add(rel);
      copied.push(rel);
      const destFile = path.join(dstRoot, ...rel.split('/'));
      fs.mkdirSync(path.dirname(destFile), { recursive: true });
      fs.copyFileSync(path.join(srcRoot, ...rel.split('/')), destFile);
    }
    if (fs.existsSync(dstSub)) {
      const existing = collectFilesRecursive(dstSub, dir);
      for (const rel of existing) {
        if (!expectedRelFiles.has(rel)) {
          pruned.push(rel);
          fs.unlinkSync(path.join(dstRoot, ...rel.split('/')));
        }
      }
      removeEmptyDirs(dstSub);
    }
  }

  return { copied, pruned };
}

function parseExpectedSha256(checksumText, assetName) {
  const lines = String(checksumText || '').split(/\r?\n/);
  for (const line of lines) {
    const m = line.trim().match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/);
    if (!m) continue;
    const file = m[2].trim();
    if (file === assetName || path.basename(file) === assetName) {
      return m[1].toLowerCase();
    }
  }
  return '';
}

async function fetchWithGithubRedirects(fetchImpl, url, { headers = {}, timeoutMs = 20_000, maxRedirects = 5 } = {}) {
  let currentUrl = String(url || '');
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (!isAllowedGithubDownloadUrl(currentUrl)) {
      throw new Error(`Blocked non-GitHub URL: ${currentUrl}`);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetchImpl(currentUrl, {
        method: 'GET',
        headers: {
          'User-Agent': `${PLUGIN_ID}/${PLUGIN_VERSION}`,
          ...headers,
        },
        redirect: 'manual',
        signal: ctrl.signal,
      });
      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers && typeof resp.headers.get === 'function' ? resp.headers.get('location') : '';
        if (!loc) throw new Error(`Redirect (${resp.status}) missing location header`);
        currentUrl = new URL(loc, currentUrl).toString();
        continue;
      }
      return resp;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Too many redirects while downloading release');
}

/**
 * GitHub Releases 自动更新引擎（零依赖，ESM）。
 * 负责启动静默检查、Release 资产拉取、可选 SHA-256 校验与安全覆盖更新。
 */
export function createReleaseUpdater({
  pluginRoot,
  currentVersion = PLUGIN_VERSION,
  getSettings = () => ({ updater: { autoUpdate: true, githubRepo: DEFAULT_GITHUB_REPO } }),
  fetchImpl = globalThis.fetch,
  extractTarball = async (tarballPath, destDir) => {
    await execFileAsync('tar', ['-xzf', tarballPath, '-C', destDir], { timeout: 30_000 });
  },
  allowDevOverwrite = false,
  onStatusChange = null,
  logger = console,
} = {}) {
  let state = {
    status: 'idle',
    currentVersion: String(currentVersion || PLUGIN_VERSION),
    latestVersion: '',
    hasUpdate: false,
    releaseUrl: '',
    assetName: '',
    updatedVersion: '',
    restartRequired: false,
    checkedAt: 0,
    lastError: '',
  };

  let inflight = null;

  function setState(patch) {
    state = { ...state, ...patch };
    if (typeof onStatusChange === 'function') {
      try {
        onStatusChange(getStatus());
      } catch {}
    }
  }

  function getStatus() {
    return { ...state };
  }

  function resolveUpdaterConfig() {
    const s = (typeof getSettings === 'function' ? getSettings() : null) || {};
    const u = s.updater && typeof s.updater === 'object' ? s.updater : {};
    return {
      autoUpdate: u.autoUpdate !== false,
      githubRepo: normalizeGithubRepo(u.githubRepo) || DEFAULT_GITHUB_REPO,
    };
  }

  function isDevSourceCheckout() {
    if (!pluginRoot) return false;
    try {
      return fs.existsSync(path.join(pluginRoot, '.git'));
    } catch {
      return false;
    }
  }

  async function checkForUpdate({ repoOverride = '' } = {}) {
    const cfg = resolveUpdaterConfig();
    const repo = normalizeGithubRepo(repoOverride) || cfg.githubRepo;
    if (!repo) {
      const err = 'Invalid GitHub repository slug';
      setState({ status: 'error', checkedAt: Date.now(), lastError: err });
      return { ok: false, error: err, status: getStatus() };
    }
    if (typeof fetchImpl !== 'function') {
      const err = 'Fetch API is unavailable';
      setState({ status: 'error', checkedAt: Date.now(), lastError: err });
      return { ok: false, error: err, status: getStatus() };
    }

    setState({ status: 'checking', lastError: '' });

    try {
      const apiUrl = `https://api.github.com/repos/${repo}/releases/latest`;
      const resp = await fetchWithGithubRedirects(fetchImpl, apiUrl, {
        headers: { Accept: 'application/vnd.github+json' },
        timeoutMs: 12_000,
      });

      if (resp.status === 404) {
        // 远端仓库尚未发布任何 Release，视为无可用更新
        setState({
          status: 'up_to_date',
          latestVersion: state.currentVersion,
          hasUpdate: false,
          checkedAt: Date.now(),
          lastError: '',
        });
        return { ok: true, hasUpdate: false, releaseNotPublished: true, status: getStatus() };
      }

      if (!resp.ok) {
        throw new Error(`GitHub API HTTP ${resp.status}`);
      }

      const release = await resp.json();
      const rawTag = String(release?.tag_name || release?.name || '').trim();
      const parsedLatest = parseSemver(rawTag);
      if (!parsedLatest) {
        throw new Error(`Invalid release version tag: "${rawTag}"`);
      }

      const hasUpdate = compareSemver(parsedLatest.raw, state.currentVersion) > 0;
      const asset = selectReleaseAsset(release);
      setState({
        status: hasUpdate ? 'update_available' : 'up_to_date',
        latestVersion: parsedLatest.raw,
        hasUpdate,
        releaseUrl: typeof release?.html_url === 'string' ? release.html_url : `https://github.com/${repo}/releases`,
        assetName: asset ? asset.name : '',
        checkedAt: Date.now(),
        lastError: '',
      });

      return { ok: true, hasUpdate, release, asset, status: getStatus() };
    } catch (err) {
      const msg = redactSecretText(err && err.message ? err.message : 'Update check failed');
      setState({ status: 'error', checkedAt: Date.now(), lastError: msg });
      return { ok: false, error: msg, status: getStatus() };
    }
  }

  async function applyUpdate({ repoOverride = '', force = false } = {}) {
    if (inflight) return inflight;
    inflight = (async () => {
      const checkRes = await checkForUpdate({ repoOverride });
      if (!checkRes.ok) return checkRes;
      if (!checkRes.hasUpdate && !force) {
        return { ok: true, updated: false, status: getStatus() };
      }
      if (!checkRes.asset || !checkRes.asset.downloadUrl) {
        const err = 'No downloadable release package found';
        setState({ status: 'error', lastError: err });
        return { ok: false, error: err, status: getStatus() };
      }
      if (!pluginRoot) {
        const err = 'Plugin installation directory is unknown';
        setState({ status: 'error', lastError: err });
        return { ok: false, error: err, status: getStatus() };
      }
      if (!allowDevOverwrite && isDevSourceCheckout()) {
        // 保护本地源码工作区不被静默更新覆盖
        setState({ status: 'update_available', lastError: '' });
        return { ok: true, updated: false, skippedDevWorkspace: true, status: getStatus() };
      }

      setState({ status: 'downloading', lastError: '' });
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-lattice-update-'));
      try {
        const tarballResp = await fetchWithGithubRedirects(fetchImpl, checkRes.asset.downloadUrl, {
          timeoutMs: 60_000,
        });
        if (!tarballResp.ok) {
          throw new Error(`Failed to download release package (HTTP ${tarballResp.status})`);
        }
        const buf = Buffer.from(await tarballResp.arrayBuffer());
        if (buf.length < 64) {
          throw new Error('Downloaded release package is unexpectedly empty');
        }

        if (checkRes.asset.checksumUrl) {
          const sumResp = await fetchWithGithubRedirects(fetchImpl, checkRes.asset.checksumUrl, {
            timeoutMs: 12_000,
          });
          if (sumResp.ok) {
            const expected = parseExpectedSha256(await sumResp.text(), checkRes.asset.name);
            if (expected) {
              const actual = crypto.createHash('sha256').update(buf).digest('hex').toLowerCase();
              if (actual !== expected) {
                throw new Error('Release package SHA-256 checksum mismatch');
              }
            }
          }
        }

        const tarballPath = path.join(tmpDir, 'release.tar.gz');
        const extractDir = path.join(tmpDir, 'extracted');
        fs.writeFileSync(tarballPath, buf);
        fs.mkdirSync(extractDir, { recursive: true });
        await extractTarball(tarballPath, extractDir);

        const extractedRoot = findExtractedPluginRoot(extractDir);
        if (!extractedRoot) {
          throw new Error('Release package is missing plugin.json or package.json');
        }

        const syncRes = syncReleaseCodeFiles(extractedRoot, pluginRoot);
        setState({
          status: 'updated',
          updatedVersion: state.latestVersion,
          hasUpdate: false,
          restartRequired: true,
          lastError: '',
        });
        return { ok: true, updated: true, sync: syncRes, status: getStatus() };
      } catch (err) {
        const msg = redactSecretText(err && err.message ? err.message : 'Update installation failed');
        setState({ status: 'error', lastError: msg });
        if (logger && typeof logger.warn === 'function') {
          logger.warn('[agy-lattice] Silent update failed:', msg);
        }
        return { ok: false, error: msg, status: getStatus() };
      } finally {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {}
      }
    })();

    try {
      return await inflight;
    } finally {
      inflight = null;
    }
  }

  async function runStartupAutoUpdate() {
    const cfg = resolveUpdaterConfig();
    if (!cfg.autoUpdate) {
      setState({ status: 'disabled', lastError: '' });
      return { ok: true, skipped: true, reason: 'disabled', status: getStatus() };
    }
    return applyUpdate();
  }

  return {
    getStatus,
    checkForUpdate,
    applyUpdate,
    runStartupAutoUpdate,
  };
}
