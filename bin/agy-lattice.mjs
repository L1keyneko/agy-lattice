#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDefaultTargetDir, runSetup } from '../scripts/setup.mjs';
import { createLatticeDaemon } from '../src/daemon/lattice-daemon.mjs';
import { DEFAULT_GITHUB_REPO, PLUGIN_VERSION } from '../src/shared/constants.mjs';
import { redactSecretText } from '../src/shared/fs-safe.mjs';
import { createReleaseUpdater } from '../src/updater/release-updater.mjs';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readPackageVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8'));
    if (typeof pkg?.version === 'string' && pkg.version.trim()) return pkg.version.trim();
  } catch {}
  return PLUGIN_VERSION;
}

function printHelp() {
  const version = readPackageVersion();
  console.log(
    [
      `AGY Lattice CLI v${version}`,
      'Usage: agy-lattice [command] [options]',
      '',
      'Commands:',
      '  install             Install or sync plugin into Antigravity plugins dir (default)',
      '  uninstall           Remove plugin files (preserves user data unless --purge-data)',
      '  status              Print installation and data directory status',
      '  update              Check GitHub Releases and update installed plugin files',
      '  start               Run the AGY Lattice sidecar daemon in foreground',
      '',
      'Options:',
      '  --target <dir>      Override plugin install directory',
      '  --data-dir <dir>    Override persistence data directory',
      '  --repo <owner/repo> Override GitHub repository for update (default: ' + DEFAULT_GITHUB_REPO + ')',
      '  --dry-run           Preview install/uninstall without modifying files',
      '  --purge-data        Also remove user data directory on uninstall',
      '  --force             Force reinstall latest release on update',
      '  -v, --version       Print version',
      '  -h, --help          Show this help message',
    ].join('\n')
  );
}

async function main() {
  const argv = process.argv.slice(2);
  let command = 'install';
  const rest = [];

  if (argv.length > 0 && !argv[0].startsWith('-')) {
    command = argv[0];
    rest.push(...argv.slice(1));
  } else {
    rest.push(...argv);
  }

  let targetDir = resolveDefaultTargetDir();
  let dataDir;
  let repo = DEFAULT_GITHUB_REPO;
  let dryRun = false;
  let purgeData = false;
  let force = false;

  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '-h' || a === '--help') {
      printHelp();
      return;
    }
    if (a === '-v' || a === '--version') {
      console.log(`v${readPackageVersion()}`);
      return;
    }
    if (a === '--dry-run') dryRun = true;
    else if (a === '--purge-data') purgeData = true;
    else if (a === '--force') force = true;
    else if (a === '--target' && rest[i + 1]) targetDir = path.resolve(rest[++i]);
    else if (a === '--data-dir' && rest[i + 1]) dataDir = path.resolve(rest[++i]);
    else if (a === '--repo' && rest[i + 1]) repo = rest[++i];
  }

  if (command === 'install' || command === 'uninstall' || command === 'status') {
    const summary = runSetup({
      action: command,
      sourceDir: PKG_ROOT,
      targetDir,
      dataDir,
      dryRun,
      purgeData,
    });
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  if (command === 'update') {
    const updater = createReleaseUpdater({
      pluginRoot: targetDir,
      currentVersion: readPackageVersion(),
      getSettings: () => ({ updater: { autoUpdate: true, githubRepo: repo } }),
      allowDevOverwrite: false,
    });
    const res = await updater.applyUpdate({ repoOverride: repo, force });
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exitCode = 1;
    return;
  }

  if (command === 'start') {
    const daemon = createLatticeDaemon({
      pluginRoot: PKG_ROOT,
      dataDir,
    });
    await daemon.start({ registerSignals: true });
    return;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error('[agy-lattice] CLI error:', redactSecretText(err && err.stack ? err.stack : err));
  process.exit(1);
});
