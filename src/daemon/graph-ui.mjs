import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MESSAGES, normalizeLocale, t } from '../shared/i18n.mjs';

const REUSED_RENDERER_FILES = [
  'renderer/lattice-styles.js',
  'renderer/lattice-ui.js',
  'renderer/lattice-graph-engine.js',
  'renderer/lattice-graph-canvas.js',
  'renderer/lattice-graph-drawer.js',
];

function resolveDefaultPluginRoot() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..');
}

function escapeHtml(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeJsonEmbed(value) {
  return JSON.stringify(value)
    .replace(/<\//g, '<\\/')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function safeScriptInline(code) {
  return String(code || '').replace(/<\/script/gi, '<\\/script');
}

function loadGraphLogoDataUri(pluginRoot) {
  try {
    const abs = path.join(pluginRoot || resolveDefaultPluginRoot(), 'assets', 'graph-logo.svg');
    const buf = fs.readFileSync(abs);
    if (buf && buf.length > 0) {
      return `data:image/svg+xml;base64,${buf.toString('base64')}`;
    }
  } catch {}
  return '';
}

function loadReusedRendererBundle(pluginRoot) {
  const root = pluginRoot || resolveDefaultPluginRoot();
  const chunks = [];
  for (const rel of REUSED_RENDERER_FILES) {
    const abs = path.join(root, rel);
    const src = fs.readFileSync(abs, 'utf8');
    chunks.push(`// === ${rel} ===\n${src}`);
  }
  return chunks.join('\n\n');
}

/**
 * 生成 Antigravity Aux Pane 关系图谱页面。
 * 100% 复用 CDP 抽屉底层的 lattice-styles / lattice-ui / lattice-graph-engine / lattice-graph-canvas / lattice-graph-drawer。
 */
export function renderGraphPageHtml({
  authToken = '',
  initialPayload = null,
  pluginRoot = resolveDefaultPluginRoot(),
} = {}) {
  const settings = initialPayload?.settings || {};
  const hostLocale = initialPayload?.hostMeta?.locale || 'en';
  const resolvedLocale = normalizeLocale(settings.locale || 'auto', hostLocale);
  const title = t('graph.title', null, resolvedLocale, hostLocale);
  const reusedBundle = safeScriptInline(loadReusedRendererBundle(pluginRoot));
  const faviconUri = loadGraphLogoDataUri(pluginRoot);
  const faviconTag = faviconUri ? `\n  <link rel="icon" type="image/svg+xml" href="${faviconUri}" />` : '';

  return `<!DOCTYPE html>
<html lang="${escapeHtml(resolvedLocale)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <title>${escapeHtml(title)}</title>${faviconTag}
  <style>
    :root {
      color-scheme: light dark;
      --background: #f8fafc;
      --foreground: #0f172a;
      --card: #ffffff;
      --muted-foreground: #64748b;
      --border: rgba(15, 23, 42, 0.12);
      --accent: rgba(15, 23, 42, 0.06);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-host-theme="light"]) {
        --background: #11131a;
        --foreground: #e5e7eb;
        --card: #181c27;
        --muted-foreground: #94a3b8;
        --border: rgba(148, 163, 184, 0.2);
        --accent: rgba(255, 255, 255, 0.08);
      }
    }
    :root[data-host-theme="dark"] {
      --background: #11131a;
      --foreground: #e5e7eb;
      --card: #181c27;
      --muted-foreground: #94a3b8;
      --border: rgba(148, 163, 184, 0.2);
      --accent: rgba(255, 255, 255, 0.08);
    }
    :root[data-host-theme="light"] {
      --background: #f8fafc;
      --foreground: #0f172a;
      --card: #ffffff;
      --muted-foreground: #64748b;
      --border: rgba(15, 23, 42, 0.12);
      --accent: rgba(15, 23, 42, 0.06);
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: var(--background);
      color: var(--foreground);
    }
    .lt-aux-ctx-menu {
      position: fixed;
      z-index: 2000;
      min-width: 164px;
      padding: 4px;
      border-radius: 10px;
      background: color-mix(in srgb, var(--card) 96%, transparent);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid var(--border);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.28);
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .lt-aux-ctx-item {
      appearance: none;
      border: 0;
      background: transparent;
      color: var(--foreground);
      font: inherit;
      font-size: 12px;
      text-align: left;
      padding: 6px 10px;
      border-radius: 6px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .lt-aux-ctx-item:hover {
      background: var(--accent);
    }
  </style>
</head>
<body>
  <script>
${reusedBundle}
  </script>
  <script>
(() => {
  'use strict';
  const AUTH_TOKEN = ${safeJsonEmbed(authToken)};
  const INITIAL_PAYLOAD = ${safeJsonEmbed(initialPayload || {})};
  const ALL_MESSAGES = ${safeJsonEmbed(MESSAGES)};

  const mods = window.__AGY_LATTICE_MODS__ || {};
  const Styles = mods.styles;
  const Ui = mods.ui;
  const GraphEngine = mods.graphEngine;
  const GraphCanvas = mods.graphCanvas;
  const GraphDrawer = mods.graphDrawer;
  if (!Styles || !Ui || !GraphEngine || !GraphCanvas || !GraphDrawer) return;

  // 注入复用的晶格图谱样式表
  const styleEl = document.createElement('style');
  styleEl.id = 'agy-lattice-aux-graph-styles';
  styleEl.textContent = Styles.LATTICE_CSS || '';
  document.head.appendChild(styleEl);

  let payload = INITIAL_PAYLOAD || {};
  let ctxMenuEl = null;

  function resolveLocale() {
    const pref = payload?.settings?.locale || 'auto';
    const hostLoc = payload?.hostMeta?.locale || navigator.language || 'en';
    const raw = pref === 'auto' ? hostLoc : pref;
    return String(raw || '').toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
  }

  function tr(key, vars) {
    const loc = resolveLocale();
    const dict = ALL_MESSAGES[loc] || ALL_MESSAGES.en || {};
    let str = dict[key] ?? ALL_MESSAGES.en?.[key] ?? key;
    if (vars && typeof vars === 'object') {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replace(new RegExp('\\\\{' + k + '\\\\}', 'g'), String(v));
      }
    }
    return str;
  }

  function isDarkMode() {
    const hm = payload?.hostMeta?.themeMode;
    if (hm === 'dark') return true;
    if (hm === 'light') return false;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function applyHostTheme() {
    const rootEl = document.documentElement;
    const hm = payload?.hostMeta?.themeMode;
    if (hm === 'dark' || hm === 'light') {
      rootEl.setAttribute('data-host-theme', hm);
      rootEl.classList.toggle('dark', hm === 'dark');
    } else {
      rootEl.removeAttribute('data-host-theme');
      rootEl.classList.toggle('dark', isDarkMode());
    }
    const tokens = payload?.hostMeta?.cssTokens || {};
    for (const [k, v] of Object.entries(tokens)) {
      if (k && k.startsWith('--') && typeof v === 'string' && v.trim()) {
        rootEl.style.setProperty(k, v);
      }
    }
  }

  function closeCtxMenu() {
    if (ctxMenuEl) {
      ctxMenuEl.remove();
      ctxMenuEl = null;
    }
    drawer?.clearPinnedFocus?.();
  }

  async function postJson(url, body) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-lattice-token': AUTH_TOKEN,
        },
        body: JSON.stringify(body || {}),
      });
      return await res.json();
    } catch {
      return { ok: false };
    }
  }

  async function fetchMetrics() {
    try {
      const res = await fetch('/api/graph-metrics', { cache: 'no-store' });
      const data = await res.json();
      if (data && data.ok && data.metrics) {
        drawer.setData({ metrics: data.metrics, isMetricsOnly: true });
      }
    } catch {}
  }

  function sendGraphAction(type, node) {
    if (!node) return;
    postJson('/api/graph-action', {
      type,
      node: {
        id: node.id,
        kind: node.kind,
        entityId: node.entityId,
        scope: node.scope,
        projectId: node.projectId,
        topicId: node.topicId,
        spaceId: node.spaceId,
      },
    });
  }

  function openNodeCtxMenu(node, pos) {
    closeCtxMenu();
    if (!node) return;
    const menu = document.createElement('div');
    menu.className = 'lt-aux-ctx-menu';
    const addItem = (label, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lt-aux-ctx-item';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        closeCtxMenu();
        onClick();
      });
      menu.appendChild(btn);
    };

    if (node.kind === 'conv') {
      addItem(tr('graph.action.locate') || '定位并打开会话', () => sendGraphAction('openConv', node));
    } else if (node.kind === 'space') {
      addItem(tr('action.viewGraph'), () => drawer.open({ kind: 'domain', spaceId: node.entityId }));
      addItem(tr('graph.action.locate') || '在左侧栏定位', () => sendGraphAction('locateNode', node));
    } else if (node.kind === 'project') {
      addItem(tr('action.viewGraph'), () => drawer.open({ kind: 'core', projectId: node.entityId }));
      addItem(tr('graph.action.locate') || '在左侧栏定位', () => sendGraphAction('locateNode', node));
    } else if (node.kind === 'topic') {
      addItem(tr('graph.action.locate') || '在左侧栏定位', () => sendGraphAction('locateNode', node));
    }

    if (!menu.childElementCount) return;
    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    const x = Math.min(window.innerWidth - rect.width - 8, Math.max(8, (pos?.clientX || 0) + 4));
    const y = Math.min(window.innerHeight - rect.height - 8, Math.max(8, (pos?.clientY || 0) + 4));
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
    ctxMenuEl = menu;
  }

  document.addEventListener('pointerdown', (e) => {
    if (ctxMenuEl && !ctxMenuEl.contains(e.target)) {
      closeCtxMenu();
    }
  }, true);

  applyHostTheme();

  const drawer = GraphDrawer.createGraphDrawer({
    win: window,
    doc: document,
    Ui,
    graphEngine: GraphEngine,
    graphCanvas: GraphCanvas,
    embedded: true,
    tr,
    isDarkMode,
    isPowerSavingPaused: () => Boolean(payload?.settings?.powerSavingMode && document.hidden),
    onRequestMetrics: () => {
      fetchMetrics();
    },
    onUpdateGraphSettings: (graphPatch) => {
      postJson('/api/settings', { graph: graphPatch });
    },
    onOpenConv: (node) => sendGraphAction('openConv', node),
    onLocateNode: (node) => sendGraphAction('locateNode', node),
    onOpenNodeMenu: (node, pos) => openNodeCtxMenu(node, pos),
    onDismissMenus: () => closeCtxMenu(),
  });

  function syncPayload(next) {
    if (!next || typeof next !== 'object') return;
    payload = next;
    applyHostTheme();
    drawer.setData({
      state: payload.state || {},
      catalog: payload.catalog || { projects: [], conversations: [] },
      settings: payload.settings || {},
    });
  }

  // 解析 URL 查询参数作为初始视角（可选）
  let initialView = { kind: 'global' };
  try {
    const qp = new URLSearchParams(window.location.search);
    const kind = qp.get('kind');
    if (kind === 'substrate') initialView = { kind: 'substrate', scope: qp.get('scope') || 'projects' };
    else if (kind === 'domain' && qp.get('spaceId')) initialView = { kind: 'domain', spaceId: qp.get('spaceId') };
    else if (kind === 'core' && qp.get('projectId')) initialView = { kind: 'core', projectId: qp.get('projectId') };
  } catch {}

  syncPayload(payload);
  drawer.open(initialView);

  // 订阅本地 daemon SSE 实时同步状态与视图联动
  try {
    const es = new EventSource('/api/events');
    es.addEventListener('sync', (ev) => {
      try {
        syncPayload(JSON.parse(ev.data));
      } catch {}
    });
    es.addEventListener('graphView', (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg && msg.view && typeof msg.view === 'object') {
          drawer.open(msg.view);
        }
      } catch {}
    });
  } catch {}
})();
  </script>
</body>
</html>`;
}
