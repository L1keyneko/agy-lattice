import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function resolvePluginRoot() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..');
}

/**
 * 将纯 ESM 共享模块（无外部 import）剥离 export 关键字，包装为浏览器 IIFE 暴露至 __AGY_LATTICE_MODS__。
 */
function wrapSharedEsmForBrowser(source, modKey, exportNames) {
  const stripped = String(source || '')
    .replace(/^\s*export\s+(?=(?:const|let|var|function|async\s+function|class)\b)/gm, '')
    .replace(/^\s*export\s*\{[^}]*\}\s*;?\s*$/gm, '');
  const exportsObj = exportNames.map((n) => `    ${n}`).join(',\n');
  return [
    `(function (G) {`,
    `  'use strict';`,
    `  if (!G) return;`,
    stripped,
    `  G.__AGY_LATTICE_MODS__ = G.__AGY_LATTICE_MODS__ || {};`,
    `  G.__AGY_LATTICE_MODS__[${JSON.stringify(modKey)}] = {`,
    exportsObj,
    `  };`,
    `})(typeof globalThis !== 'undefined' ? globalThis : window);`,
  ].join('\n');
}

export function computeBundleHash(source) {
  return crypto.createHash('sha256').update(String(source || ''), 'utf8').digest('hex').slice(0, 12);
}

/**
 * 打包全部渲染端脚本 + 同源共享引擎（i18n + tree-engine）为单个幂等浏览器脚本。
 */
export function bundleRendererSource({ pluginRoot = resolvePluginRoot() } = {}) {
  const i18nSrc = fs.readFileSync(path.join(pluginRoot, 'src', 'shared', 'i18n.mjs'), 'utf8');
  const engineSrc = fs.readFileSync(path.join(pluginRoot, 'src', 'shared', 'tree-engine.mjs'), 'utf8');

  const rendererFiles = [
    'lattice-styles.js',
    'lattice-host.js',
    'lattice-ui.js',
    'lattice-dnd.js',
    'lattice-graph-engine.js',
    'lattice-graph-canvas.js',
    'lattice-graph-drawer.js',
    'lattice-client.js',
  ];

  const parts = [
    wrapSharedEsmForBrowser(i18nSrc, 'i18n', ['SUPPORTED_LOCALES', 'MESSAGES', 'normalizeLocale', 't', 'createTranslator']),
    wrapSharedEsmForBrowser(engineSrc, 'engine', [
      'ENGINE_STATUS_LEVEL',
      'ENGINE_STATUS_PRIORITY',
      'ENGINE_ORPHAN_GRACE_MS',
      'ENGINE_ACTIVE_MAX_MIN',
      'ENGINE_ACTIVE_MAX_MAX',
      'ENGINE_ACTIVE_MAX_DEFAULT',
      'createDefaultSettings',
      'normalizeSettings',
      'createDefaultState',
      'normalizeState',
      'generateDefaultName',
      'locateTopic',
      'applyStatePatch',
      'resolveConversationStatus',
      'buildSidebarViewModel',
      'extractManualOrderSnapshot',
      'reconcileActivePool',
    ]),
  ];

  for (const filename of rendererFiles) {
    const filePath = path.join(pluginRoot, 'renderer', filename);
    if (fs.existsSync(filePath)) {
      parts.push(`/* === ${filename} === */\n${fs.readFileSync(filePath, 'utf8')}`);
    }
  }

  const source = parts.join('\n\n');
  return {
    source,
    bundleHash: computeBundleHash(source),
  };
}
