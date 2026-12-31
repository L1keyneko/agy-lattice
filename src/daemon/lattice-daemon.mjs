import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCdpInjector } from '../cdp/injector.mjs';
import { createGraphMetricsIndexer } from '../graph/metrics-indexer.mjs';
import { PLUGIN_ID, PLUGIN_VERSION, resolveDefaultBrainDir, resolveDefaultDataDir } from '../shared/constants.mjs';
import { createLatticeStore } from '../store/state-store.mjs';
import { createReleaseUpdater } from '../updater/release-updater.mjs';
import { createLocalHttpServer } from './http-server.mjs';
import { renderGraphPageHtml } from './graph-ui.mjs';
import { renderSettingsPageHtml } from './settings-ui.mjs';

function resolveDefaultPluginRoot() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..');
}

function resolveInstalledVersion(pluginRoot) {
  try {
    const pkgPath = path.join(pluginRoot, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (typeof parsed?.version === 'string' && parsed.version.trim()) {
        return parsed.version.trim();
      }
    }
  } catch {}
  return PLUGIN_VERSION;
}

/**
 * AGY Lattice Sidecar 主守护编排器。
 * 职责：
 * - 单写状态引擎（Store）串行应用所有窗口与 Aux Pane 的 Patch
 * - 原子写盘成功后广播至所有 CDP 窗口 + SSE 设置面板
 * - 缓存并转发宿主实时 CSS 主题变量与语言给 Aux Pane
 */
export function createLatticeDaemon({
  pluginRoot = resolveDefaultPluginRoot(),
  dataDir = resolveDefaultDataDir(),
  brainDir = resolveDefaultBrainDir(),
  httpPort = 0,
  cdpPort = null,
  enableCdp = true,
  enableHttp = true,
  enableAutoUpdate = true,
  autoUpdateDelayMs = 4000,
  updaterFetchImpl = undefined,
  scanIntervalMs = 5000,
  allowRemovePluginRoot = false,
  onUninstallCompleted = null,
  logger = console,
} = {}) {
  const currentVersion = resolveInstalledVersion(pluginRoot);
  let hostMeta = {
    themeMode: '',
    locale: 'en',
    cssTokens: {},
    updatedAt: 0,
  };
  let hostCatalog = {
    projects: [],
    conversations: [],
    updatedAt: 0,
  };

  let cdp = null;
  let httpServer = null;
  let updaterTimer = null;
  let started = false;
  let stopping = false;

  const store = createLatticeStore({
    dataDir,
    onChange: () => {
      broadcastAll().catch(() => {});
    },
  });

  const graphIndexer = createGraphMetricsIndexer({
    dataDir,
    brainDir,
    logger,
  });

  const updater = createReleaseUpdater({
    pluginRoot,
    currentVersion,
    getSettings: () => store.getSettings(),
    fetchImpl: updaterFetchImpl || globalThis.fetch,
    onStatusChange: () => {
      if (httpServer) {
        httpServer.broadcastSse('sync', getFullPayload());
      }
    },
    logger,
  });

  function getFullPayload() {
    const snap = store.getSnapshot();
    const boundPort = httpServer ? Number(httpServer.getAddress()?.port) || 0 : 0;
    return {
      pluginId: PLUGIN_ID,
      version: currentVersion,
      dataDir: snap.dataDir,
      httpPort: boundPort,
      settings: snap.settings,
      state: snap.state,
      hostMeta,
      catalog: hostCatalog,
      updater: updater.getStatus(),
      cdp: cdp
        ? cdp.getStatus()
        : { running: false, cdpPort: null, connected: false, attachedCount: 0, targets: [], lastError: '' },
    };
  }

  async function broadcastAll() {
    const payload = getFullPayload();
    if (httpServer) {
      httpServer.broadcastSse('sync', payload);
    }
    if (cdp && store.getSettings().enabled !== false) {
      await cdp.broadcastState(payload);
    }
  }

  async function syncCdpEnabledState() {
    if (!cdp) return;
    const isEnabled = store.getSettings().enabled !== false;
    const st = cdp.getStatus();
    if (!isEnabled) {
      if (st.running || st.attachedCount > 0) {
        await cdp.stop({ teardownDom: true });
      }
      if (httpServer) {
        httpServer.broadcastSse('sync', getFullPayload());
      }
      return;
    }
    if (started && !st.running) {
      cdp.start();
      await cdp.scanAndAttach().catch(() => {});
      if (httpServer) {
        httpServer.broadcastSse('sync', getFullPayload());
      }
    }
  }

  function handleBridgeMessage({ targetId, type, payload }) {
    if (!type) return;
    if (type === 'patch') {
      store.dispatchPatch(payload);
      return;
    }
    if (type === 'updateSettings') {
      store.updateSettings(payload);
      syncCdpEnabledState().catch(() => {});
      return;
    }
    if (type === 'requestGraphMetrics') {
      const convIds = Array.isArray(payload?.conversationIds) ? payload.conversationIds : null;
      const graphSettings = store.getSettings().graph;
      if (cdp) {
        const cached = graphIndexer.getMetricsPayload({ conversationIds: convIds, graphSettings });
        cdp.sendGraphMetrics(targetId, { ...cached, indexing: true }).catch(() => {});
        graphIndexer
          .refresh({ conversationIds: convIds })
          .then(() => {
            const fresh = graphIndexer.getMetricsPayload({
              conversationIds: convIds,
              graphSettings: store.getSettings().graph,
            });
            return cdp.sendGraphMetrics(targetId, { ...fresh, indexing: false });
          })
          .catch(() => {});
      }
      return;
    }
    if (type === 'hostThemeSync') {
      const nextTheme = payload && typeof payload === 'object' ? payload : {};
      const nextMeta = {
        themeMode: nextTheme.themeMode === 'light' || nextTheme.themeMode === 'dark' ? nextTheme.themeMode : hostMeta.themeMode,
        locale: typeof nextTheme.locale === 'string' && nextTheme.locale.trim() ? nextTheme.locale.trim() : hostMeta.locale,
        cssTokens:
          nextTheme.cssTokens && typeof nextTheme.cssTokens === 'object' && !Array.isArray(nextTheme.cssTokens)
            ? nextTheme.cssTokens
            : hostMeta.cssTokens,
        updatedAt: Date.now(),
      };
      const changed =
        nextMeta.themeMode !== hostMeta.themeMode ||
        nextMeta.locale !== hostMeta.locale ||
        JSON.stringify(nextMeta.cssTokens) !== JSON.stringify(hostMeta.cssTokens);
      hostMeta = nextMeta;
      if (changed && httpServer) {
        httpServer.broadcastSse('sync', getFullPayload());
      }
      return;
    }
    if (type === 'hostCatalogSync') {
      const nextProjects = Array.isArray(payload?.projects) ? payload.projects : [];
      const nextConvs = Array.isArray(payload?.conversations) ? payload.conversations : [];
      const nextSig = JSON.stringify({ projects: nextProjects, conversations: nextConvs });
      const prevSig = JSON.stringify({ projects: hostCatalog.projects, conversations: hostCatalog.conversations });
      if (nextSig !== prevSig) {
        hostCatalog = {
          projects: nextProjects,
          conversations: nextConvs,
          updatedAt: Date.now(),
        };
        if (httpServer) {
          httpServer.broadcastSse('sync', getFullPayload());
        }
      }
      return;
    }
    if (type === 'graphViewSync') {
      if (payload?.view && typeof payload.view === 'object' && httpServer) {
        httpServer.broadcastSse('graphView', { view: payload.view });
      }
      return;
    }
    if (type === 'requestSync') {
      broadcastAll().catch(() => {});
    }
  }

  if (enableCdp) {
    cdp = createCdpInjector({
      pluginRoot,
      version: currentVersion,
      overridePort: cdpPort,
      scanIntervalMs,
      getInitialPayload: () => getFullPayload(),
      onBridgeMessage: handleBridgeMessage,
      onStatusChange: () => {
        if (httpServer) {
          httpServer.broadcastSse('sync', getFullPayload());
        }
      },
      logger,
    });
  }

  if (enableHttp) {
    httpServer = createLocalHttpServer({
      host: '127.0.0.1',
      port: httpPort,
      getHealth: () => ({
        pluginId: PLUGIN_ID,
        version: currentVersion,
        revision: store.getState().revision,
        updater: updater.getStatus(),
        cdp: cdp ? cdp.getStatus() : null,
      }),
      getFullPayload: () => getFullPayload(),
      getGraphMetrics: async () => {
        await graphIndexer.refresh();
        return graphIndexer.getMetricsPayload({ graphSettings: store.getSettings().graph });
      },
      getSettingsHtml: () =>
        renderSettingsPageHtml({
          authToken: httpServer.authToken,
          initialPayload: getFullPayload(),
        }),
      getGraphHtml: () =>
        renderGraphPageHtml({
          authToken: httpServer.authToken,
          initialPayload: getFullPayload(),
          pluginRoot,
        }),
      onGraphAction: async (action) => {
        if (!cdp) return { ok: true, results: [] };
        const results = await cdp.sendGraphAction(action);
        return { ok: true, results };
      },
      onUpdateSettings: async (patch) => {
        const res = store.updateSettings(patch);
        await syncCdpEnabledState();
        return { ...res, payload: getFullPayload() };
      },
      onPatch: async (patch) => {
        const res = store.dispatchPatch(patch);
        return { ...res, payload: getFullPayload() };
      },
      onExport: async () => store.exportBundle(),
      onImport: async (bundle) => {
        const res = store.importBundle(bundle);
        await syncCdpEnabledState();
        return { ...res, payload: getFullPayload() };
      },
      onReset: async () => {
        const res = store.resetLayout();
        return { ...res, payload: getFullPayload() };
      },
      onReinject: async () => {
        if (store.getSettings().enabled === false) {
          return { ok: false, error: 'Plugin is disabled', results: [], payload: getFullPayload() };
        }
        if (cdp) {
          await cdp.scanAndAttach();
          const results = await cdp.reinjectAll();
          return { ok: true, results, payload: getFullPayload() };
        }
        return { ok: true, results: [], payload: getFullPayload() };
      },
      onCheckUpdate: async (body) => {
        const repoOverride = typeof body?.githubRepo === 'string' ? body.githubRepo : '';
        const res = await updater.checkForUpdate({ repoOverride });
        return { ...res, payload: getFullPayload() };
      },
      onApplyUpdate: async (body) => {
        const repoOverride = typeof body?.githubRepo === 'string' ? body.githubRepo : '';
        const res = await updater.applyUpdate({ repoOverride, force: Boolean(body?.force) });
        return { ...res, payload: getFullPayload() };
      },
      onUninstall: async () => runUninstallPlugin(),
      logger,
    });
  }

  function isSafeInstalledPluginDir(targetPath) {
    if (!targetPath) return false;
    const normalized = path.resolve(targetPath).replace(/\\/g, '/').toLowerCase();
    return normalized.endsWith(`/.gemini/config/plugins/${PLUGIN_ID.toLowerCase()}`);
  }

  async function runUninstallPlugin() {
    started = false;
    if (updaterTimer) {
      clearTimeout(updaterTimer);
      updaterTimer = null;
    }
    if (cdp) {
      await cdp.stop({ teardownDom: true });
    }

    const dirsToRemove = new Set();
    const currentDataDir = store.getSnapshot().dataDir;
    if (currentDataDir && fs.existsSync(currentDataDir)) {
      dirsToRemove.add(path.resolve(currentDataDir));
    }

    const isInstalledProdDir = isSafeInstalledPluginDir(pluginRoot);
    if (isInstalledProdDir) {
      const defaultInstallDir = path.resolve(os.homedir(), '.gemini', 'config', 'plugins', PLUGIN_ID);
      if (fs.existsSync(defaultInstallDir)) {
        dirsToRemove.add(defaultInstallDir);
      }
      const defaultDataDir = path.resolve(resolveDefaultDataDir());
      if (fs.existsSync(defaultDataDir)) {
        dirsToRemove.add(defaultDataDir);
      }
    }
    if (pluginRoot && fs.existsSync(pluginRoot) && (allowRemovePluginRoot || isInstalledProdDir)) {
      dirsToRemove.add(path.resolve(pluginRoot));
    }

    const removed = [];
    const deferred = [];
    for (const dir of dirsToRemove) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
        removed.push(dir);
      } catch {
        deferred.push(dir);
      }
    }

    if (deferred.length > 0 && typeof onUninstallCompleted !== 'function') {
      try {
        const script = `const fs=require('node:fs');setTimeout(()=>{for(const p of ${JSON.stringify(
          deferred
        )}){try{fs.rmSync(p,{recursive:true,force:true});}catch{}}},1200);`;
        const child = spawn(process.execPath, ['-e', script], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        });
        if (child && typeof child.unref === 'function') child.unref();
      } catch {}
    }

    const result = { ok: true, uninstalled: true, removed, deferred };
    if (typeof onUninstallCompleted === 'function') {
      await onUninstallCompleted(result);
    } else {
      const t = setTimeout(async () => {
        try {
          if (httpServer) await httpServer.stop();
        } finally {
          process.exit(0);
        }
      }, 200);
      if (t && typeof t.unref === 'function') t.unref();
    }
    return result;
  }

  async function start({ registerSignals = false } = {}) {
    if (started) return getStatus();
    store.init();
    if (httpServer) {
      await httpServer.start();
    }
    if (cdp && store.getSettings().enabled !== false) {
      cdp.start();
    }
    started = true;

    if (enableAutoUpdate && store.getSettings().updater?.autoUpdate !== false) {
      const delay = Math.max(0, Number(autoUpdateDelayMs) || 0);
      updaterTimer = setTimeout(() => {
        updaterTimer = null;
        if (!started) return;
        updater.runStartupAutoUpdate().catch(() => {});
      }, delay);
      if (typeof updaterTimer.unref === 'function') updaterTimer.unref();
    }

    if (registerSignals) {
      const shutdown = async () => {
        if (stopping) return;
        stopping = true;
        try {
          await stop({ teardownDom: true });
        } finally {
          process.exit(0);
        }
      };
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
    }

    return getStatus();
  }

  async function runOnce() {
    store.init();
    if (cdp) {
      await cdp.scanAndAttach();
      await cdp.stop({ teardownDom: false });
    }
    return getStatus();
  }

  async function stop({ teardownDom = true } = {}) {
    started = false;
    if (updaterTimer) {
      clearTimeout(updaterTimer);
      updaterTimer = null;
    }
    if (cdp) {
      await cdp.stop({ teardownDom });
    }
    if (httpServer) {
      await httpServer.stop();
    }
  }

  function getStatus() {
    const snap = store.getSnapshot();
    return {
      pluginId: PLUGIN_ID,
      version: currentVersion,
      started,
      dataDir: snap.dataDir,
      revision: snap.state.revision,
      spaceCount: snap.state.projectsScope.spaces.length,
      updater: updater.getStatus(),
      http: httpServer ? httpServer.getAddress() : null,
      cdp: cdp ? cdp.getStatus() : null,
    };
  }

  return {
    store,
    graphIndexer,
    cdp,
    httpServer,
    updater,
    start,
    stop,
    runOnce,
    getStatus,
    getFullPayload,
    broadcastAll,
    handleBridgeMessage,
    runUninstallPlugin,
  };
}
