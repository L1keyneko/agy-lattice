#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RELEASE_FILES = [
  'plugin.json',
  'package.json',
  'README.md',
  'README.zh-CN.md',
  'LICENSE',
  'assets/logo.svg',
  'assets/graph-logo.svg',
  'scripts/setup.mjs',
];
const RELEASE_DIRS = ['bin', 'renderer', 'sidecars', 'src'];

function copyRecursive(src, dst) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      copyRecursive(path.join(src, entry.name), path.join(dst, entry.name));
    }
    return;
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

export function packRelease({ rootDir = ROOT_DIR, outDir = path.join(ROOT_DIR, 'dist') } = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const plugin = JSON.parse(fs.readFileSync(path.join(rootDir, 'plugin.json'), 'utf8'));
  if (pkg.version !== plugin.version) {
    throw new Error(`Version mismatch: package.json (${pkg.version}) !== plugin.json (${plugin.version})`);
  }
  const constantsPath = path.join(rootDir, 'src', 'shared', 'constants.mjs');
  if (fs.existsSync(constantsPath)) {
    const constantsSrc = fs.readFileSync(constantsPath, 'utf8');
    const match = /export\s+const\s+PLUGIN_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(constantsSrc);
    const constVer = match ? match[1] : '';
    if (constVer !== pkg.version) {
      throw new Error(`Version mismatch: package.json (${pkg.version}) !== src/shared/constants.mjs (${constVer || 'missing'})`);
    }
  }

  const version = String(pkg.version).trim();
  const folderName = `agy-lattice-v${version}`;
  const archiveName = `${folderName}.tar.gz`;
  fs.mkdirSync(outDir, { recursive: true });

  const stageBase = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-lattice-pack-'));
  const stageDir = path.join(stageBase, folderName);
  fs.mkdirSync(stageDir, { recursive: true });

  try {
    for (const file of RELEASE_FILES) {
      const parts = file.split('/');
      const src = path.join(rootDir, ...parts);
      if (fs.existsSync(src)) {
        copyRecursive(src, path.join(stageDir, ...parts));
      }
    }
    for (const dir of RELEASE_DIRS) {
      const src = path.join(rootDir, dir);
      if (fs.existsSync(src)) {
        copyRecursive(src, path.join(stageDir, dir));
      }
    }

    const archivePath = path.join(outDir, archiveName);
    if (fs.existsSync(archivePath)) fs.unlinkSync(archivePath);
    execFileSync('tar', ['-czf', archivePath, '-C', stageBase, folderName], { stdio: 'inherit' });

    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(archivePath)).digest('hex');
    const checksumPath = path.join(outDir, 'SHA256SUMS.txt');
    fs.writeFileSync(checksumPath, `${sha256}  ${archiveName}\n`, 'utf8');

    return {
      version,
      archiveName,
      archivePath,
      checksumPath,
      sha256,
    };
  } finally {
    fs.rmSync(stageBase, { recursive: true, force: true });
  }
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
  const result = packRelease();
  console.log(JSON.stringify(result, null, 2));
}
