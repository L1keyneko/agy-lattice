#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN_ID, resolveDefaultDataDir } from '../src/shared/constants.mjs';

const CODE_FILES = [
  'plugin.json',
  'package.json',
  'README.md',
  'README.zh-CN.md',
  'LICENSE',
  'assets/logo.svg',
  'assets/graph-logo.svg',
];
const CODE_DIRS = ['bin', 'sidecars', 'src', 'renderer'];
const PRUNE_DIRS = ['assets', ...CODE_DIRS];

function resolveDefaultSourceDir() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..');
}

export function resolveDefaultTargetDir(homeDir = os.homedir()) {
  return path.join(homeDir, '.gemini', 'config', 'plugins', PLUGIN_ID);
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

function isSameDirectory(dirA, dirB) {
  try {
    return fs.realpathSync(dirA).toLowerCase() === fs.realpathSync(dirB).toLowerCase();
  } catch {
    return path.resolve(dirA).toLowerCase() === path.resolve(dirB).toLowerCase();
  }
}

/**
 * 同步插件代码至目标目录，自动清理过期文件并严格保留持久化数据目录。
 */
export function runSetup({
  action = 'install',
  sourceDir = resolveDefaultSourceDir(),
  targetDir = resolveDefaultTargetDir(),
  dataDir,
  dryRun = false,
  purgeData = false,
} = {}) {
  const srcRoot = path.resolve(sourceDir);
  const dstRoot = path.resolve(targetDir);
  const defaultTarget = path.resolve(resolveDefaultTargetDir());
  const resolvedDataDir = path.resolve(
    dataDir ||
      (dstRoot.toLowerCase() === defaultTarget.toLowerCase()
        ? resolveDefaultDataDir()
        : path.join(dstRoot, 'data'))
  );
  const legacyDataDir = path.join(dstRoot, 'data');

  if (action === 'status') {
    return {
      action,
      sourceDir: srcRoot,
      targetDir: dstRoot,
      dataDir: resolvedDataDir,
      installed: fs.existsSync(path.join(dstRoot, 'plugin.json')),
      hasDataDir: fs.existsSync(resolvedDataDir) || fs.existsSync(legacyDataDir),
    };
  }

  if (action === 'uninstall') {
    const removed = [];
    for (const file of CODE_FILES) {
      const p = path.join(dstRoot, ...file.split('/'));
      if (fs.existsSync(p)) {
        removed.push(file);
        if (!dryRun) fs.unlinkSync(p);
      }
    }
    for (const dir of PRUNE_DIRS) {
      const p = path.join(dstRoot, dir);
      if (fs.existsSync(p)) {
        removed.push(`${dir}/`);
        if (!dryRun) fs.rmSync(p, { recursive: true, force: true });
      }
    }
    if (purgeData) {
      if (fs.existsSync(resolvedDataDir)) {
        removed.push(resolvedDataDir);
        if (!dryRun) fs.rmSync(resolvedDataDir, { recursive: true, force: true });
      }
      if (legacyDataDir.toLowerCase() !== resolvedDataDir.toLowerCase() && fs.existsSync(legacyDataDir)) {
        removed.push('data/');
        if (!dryRun) fs.rmSync(legacyDataDir, { recursive: true, force: true });
      }
    }
    if (!dryRun && fs.existsSync(dstRoot) && fs.readdirSync(dstRoot).length === 0) {
      fs.rmdirSync(dstRoot);
    }
    return {
      action,
      dryRun,
      targetDir: dstRoot,
      dataDir: resolvedDataDir,
      preservedData: !purgeData,
      removed,
    };
  }

  // install / sync
  if (fs.existsSync(dstRoot) && isSameDirectory(srcRoot, dstRoot)) {
    return {
      action: 'install',
      dryRun,
      sourceDir: srcRoot,
      targetDir: dstRoot,
      dataDir: resolvedDataDir,
      preservedData: true,
      hasExistingData: fs.existsSync(resolvedDataDir) || fs.existsSync(legacyDataDir),
      linkedSameDir: true,
      copied: [],
      pruned: [],
    };
  }

  const expectedRelFiles = new Set();
  const copied = [];
  const pruned = [];

  for (const file of CODE_FILES) {
    const parts = file.split('/');
    const srcFile = path.join(srcRoot, ...parts);
    if (!fs.existsSync(srcFile)) continue;
    expectedRelFiles.add(file);
    copied.push(file);
    if (!dryRun) {
      const destFile = path.join(dstRoot, ...parts);
      fs.mkdirSync(path.dirname(destFile), { recursive: true });
      fs.copyFileSync(srcFile, destFile);
    }
  }

  for (const dir of CODE_DIRS) {
    const srcSub = path.join(srcRoot, dir);
    const files = collectFilesRecursive(srcSub, dir);
    for (const rel of files) {
      expectedRelFiles.add(rel);
      copied.push(rel);
      if (!dryRun) {
        const destFile = path.join(dstRoot, ...rel.split('/'));
        fs.mkdirSync(path.dirname(destFile), { recursive: true });
        fs.copyFileSync(path.join(srcRoot, ...rel.split('/')), destFile);
      }
    }
  }

  for (const dir of PRUNE_DIRS) {
    const dstSub = path.join(dstRoot, dir);
    if (fs.existsSync(dstSub)) {
      const existing = collectFilesRecursive(dstSub, dir);
      for (const rel of existing) {
        if (!expectedRelFiles.has(rel)) {
          pruned.push(rel);
          if (!dryRun) {
            fs.unlinkSync(path.join(dstRoot, ...rel.split('/')));
          }
        }
      }
      if (!dryRun) removeEmptyDirs(dstSub);
    }
  }

  return {
    action: 'install',
    dryRun,
    sourceDir: srcRoot,
    targetDir: dstRoot,
    dataDir: resolvedDataDir,
    preservedData: true,
    hasExistingData: fs.existsSync(resolvedDataDir) || fs.existsSync(legacyDataDir),
    copied,
    pruned,
  };
}

function parseSetupArgs(argv) {
  const opts = {
    action: 'install',
    dryRun: false,
    purgeData: false,
    help: false,
    targetDir: resolveDefaultTargetDir(),
    dataDir: undefined,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--install') opts.action = 'install';
    else if (a === '--uninstall') opts.action = 'uninstall';
    else if (a === '--status') opts.action = 'status';
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--purge-data') opts.purgeData = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--target' && argv[i + 1]) opts.targetDir = path.resolve(argv[++i]);
    else if (a === '--data-dir' && argv[i + 1]) opts.dataDir = path.resolve(argv[++i]);
  }
  return opts;
}

function printHelp() {
  console.log(
    [
      'AGY Lattice setup script',
      'Usage: node scripts/setup.mjs [options]',
      '',
      'Options:',
      '  --install           Sync plugin code to target directory (default)',
      '  --uninstall         Remove plugin code from target directory (keeps data by default)',
      '  --status            Print install status JSON',
      '  --dry-run           Preview actions without modifying files',
      '  --purge-data        Also remove data directory when used with --uninstall',
      '  --target <dir>      Override target directory (default: ~/.gemini/config/plugins/agy-lattice)',
      '  --data-dir <dir>    Override data directory',
      '  --help, -h          Show this help message',
    ].join('\n')
  );
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
  }
}

if (isExecutedDirectly()) {
  const opts = parseSetupArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
  } else {
    const summary = runSetup(opts);
    console.log(JSON.stringify(summary, null, 2));
  }
}
