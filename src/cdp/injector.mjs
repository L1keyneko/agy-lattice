import {
  BOOTSTRAP_GLOBAL_KEY,
  CDP_BRIDGE_BINDING,
  PLUGIN_VERSION,
  ROOT_ELEMENT_ID,
  WINDOW_GLOBAL_KEY,
} from '../shared/constants.mjs';
import { redactSecretText } from '../shared/fs-safe.mjs';
import { bundleRendererSource, computeBundleHash } from './bundle.mjs';
import * as defaultPortDiscovery from './port-discovery.mjs';
import { CdpSession, listEligibleTargets, redactSensitiveUrl } from './transport.mjs';

export function buildInjectionScript({
  clientSource,
  version = PLUGIN_VERSION,
  bundleHash,
  initialPayload = null,
} = {}) {
  const src = String(clientSource || '');
  const hash = bundleHash || computeBundleHash(src);
  const bootPayload = {
    version,
    bundleHash: hash,
    bindingName: CDP_BRIDGE_BINDING,
    globalKey: WINDOW_GLOBAL_KEY,
    rootId: ROOT_ELEMENT_ID,
    initialPayload,
  };
  return `(() => {\n  window[${JSON.stringify(BOOTSTRAP_GLOBAL_KEY)}] = ${JSON.stringify(bootPayload)};\n${src}\n})();`;
}

/**
 * AGY Lattice 多窗口 CDP 注入与单写多播桥接器。
 * 严格限定仅使用 Page / Runtime / Target 白名单域，且仅接受来自主帧默认上下文的 Bridge 调用。
 */
export function createCdpInjector({
  pluginRoot,
  version = PLUGIN_VERSION,
  portDiscovery = defaultPortDiscovery,
  transport = { CdpSession, listEligibleTargets },
  getInitialPayload = () => null,
  onBridgeMessage,
  onStatusChange,
  logger,
  scanIntervalMs = 5000,
  overridePort = null,
} = {}) {
  const attachedTargets = new Map();
  let scanTimer = null;
  let running = false;
  let scanning = false;
  let lastDiscoveredPort = null;
  let lastError = '';
  let lastBridgeAtMs = 0;

  function emitStatus() {
    if (typeof onStatusChange === 'function') {
      try {
        onStatusChange(getStatus());
      } catch {}
    }
  }

  function buildRuntimeScript() {
    const { source, bundleHash } = bundleRendererSource({ pluginRoot });
    return {
      bundleHash,
      script: buildInjectionScript({
        clientSource: source,
        version,
        bundleHash,
        initialPayload: typeof getInitialPayload === 'function' ? getInitialPayload() : null,
      }),
    };
  }

  async function evaluateInjection(entry) {
    const { script, bundleHash } = buildRuntimeScript();
    entry.bundleHash = bundleHash;
    await entry.session.evaluate(script, false, 5000);
    if (entry.docScriptId) {
      await entry.session
        .send('Page.removeScriptToEvaluateOnNewDocument', { identifier: entry.docScriptId }, 2000)
        .catch(() => {});
      entry.docScriptId = '';
    }
    const added = await entry.session.send('Page.addScriptToEvaluateOnNewDocument', { source: script }, 3000);
    entry.docScriptId = added && added.identifier ? String(added.identifier) : '';
  }

  async function attachTarget(target) {
    const targetId = String(target.id || target.targetId || target.webSocketDebuggerUrl);
    if (attachedTargets.has(targetId)) {
      return attachedTargets.get(targetId);
    }

    const session = await transport.CdpSession.connect(target.webSocketDebuggerUrl, 3000);
    const entry = {
      targetId,
      title: String(target.title || ''),
      url: redactSensitiveUrl(target.url || ''),
      session,
      mainFrameId: '',
      docScriptId: '',
      bundleHash: '',
      contexts: new Map(),
      lastError: '',
    };

    session.onClose = () => {
      attachedTargets.delete(targetId);
      emitStatus();
    };

    session.on('Runtime.executionContextCreated', (params) => {
      const ctx = params && params.context;
      if (!ctx || ctx.id === undefined) return;
      entry.contexts.set(ctx.id, {
        frameId: ctx.auxData && ctx.auxData.frameId ? String(ctx.auxData.frameId) : '',
        isDefault: Boolean(ctx.auxData && ctx.auxData.isDefault),
      });
    });

    session.on('Runtime.executionContextDestroyed', (params) => {
      if (params && params.executionContextId !== undefined) {
        entry.contexts.delete(params.executionContextId);
      }
    });

    session.on('Runtime.executionContextsCleared', () => {
      entry.contexts.clear();
    });

    session.on('Runtime.bindingCalled', (params) => {
      if (!params || params.name !== CDP_BRIDGE_BINDING) return;
      if (entry.mainFrameId) {
        const ctxId = params.executionContextId;
        if (ctxId !== undefined && ctxId !== null) {
          const ctx = entry.contexts.get(ctxId);
          if (!ctx || ctx.frameId !== entry.mainFrameId || !ctx.isDefault) {
            return;
          }
        }
      }

      const rawStr = String(params.payload || '{}');
      if (rawStr.length > 256 * 1024) return;
      let msg;
      try {
        msg = JSON.parse(rawStr);
      } catch {
        return;
      }
      lastBridgeAtMs = Date.now();
      if (typeof onBridgeMessage === 'function') {
        try {
          onBridgeMessage({
            targetId,
            type: String(msg.type || ''),
            payload: msg.payload || {},
            ts: Number(msg.ts || Date.now()),
          });
        } catch (err) {
          if (logger && typeof logger.warn === 'function') {
            logger.warn('onBridgeMessage error:', redactSecretText(err && err.message));
          }
        }
      }
    });

    session.on('Page.loadEventFired', () => {
      evaluateInjection(entry).catch((err) => {
        entry.lastError = redactSecretText(err && err.message);
      });
    });

    session.on('Page.frameNavigated', (params) => {
      const frame = params && params.frame;
      if (frame && !frame.parentId && entry.mainFrameId && frame.id === entry.mainFrameId) {
        evaluateInjection(entry).catch((err) => {
          entry.lastError = redactSecretText(err && err.message);
        });
      }
    });

    try {
      await session.send('Page.enable', {}, 3000);
      await session.send('Runtime.enable', {}, 3000);
      const tree = await session.send('Page.getFrameTree', {}, 3000).catch(() => null);
      if (tree && tree.frameTree && tree.frameTree.frame && tree.frameTree.frame.id) {
        entry.mainFrameId = String(tree.frameTree.frame.id);
      }
      await session.send('Runtime.addBinding', { name: CDP_BRIDGE_BINDING }, 3000);
      attachedTargets.set(targetId, entry);
      await evaluateInjection(entry);
      emitStatus();
      return entry;
    } catch (err) {
      attachedTargets.delete(targetId);
      session.close();
      throw err;
    }
  }

  async function scanAndAttach() {
    if (scanning) return getStatus();
    scanning = true;
    try {
      const discovered = portDiscovery.discoverActivePort({ overridePort });
      if (!discovered || !discovered.port) {
        lastDiscoveredPort = null;
        return getStatus();
      }
      lastDiscoveredPort = discovered.port;
      const targets = await transport.listEligibleTargets(discovered.port);
      const activeIds = new Set();
      let attachError = '';
      for (const target of targets) {
        const id = String(target.id || target.targetId || target.webSocketDebuggerUrl);
        activeIds.add(id);
        if (!attachedTargets.has(id)) {
          try {
            await attachTarget(target);
          } catch (err) {
            attachError = redactSecretText(err && err.message);
            if (logger && typeof logger.warn === 'function') {
              logger.warn('[agy-lattice] attachTarget failed:', attachError);
            }
          }
        }
      }
      for (const [id, entry] of attachedTargets.entries()) {
        if (!activeIds.has(id)) {
          entry.session.close();
          attachedTargets.delete(id);
        }
      }
      lastError = attachError;
      emitStatus();
      return getStatus();
    } catch (err) {
      lastError = redactSecretText(err && err.message);
      emitStatus();
      return getStatus();
    } finally {
      scanning = false;
    }
  }

  async function reinjectAll() {
    const results = [];
    for (const entry of attachedTargets.values()) {
      try {
        await evaluateInjection(entry);
        results.push({ targetId: entry.targetId, ok: true });
      } catch (err) {
        results.push({ targetId: entry.targetId, ok: false, error: redactSecretText(err && err.message) });
      }
    }
    return results;
  }

  async function broadcastState(payload) {
    const expr = `(() => { const api = window[${JSON.stringify(WINDOW_GLOBAL_KEY)}]; if (api && typeof api.applySync === 'function') { return api.applySync(${JSON.stringify(payload)}); } return false; })()`;
    const results = [];
    for (const entry of attachedTargets.values()) {
      try {
        const applied = await entry.session.evaluate(expr, false, 2000);
        results.push({ targetId: entry.targetId, ok: Boolean(applied) });
      } catch (err) {
        results.push({ targetId: entry.targetId, ok: false, error: redactSecretText(err && err.message) });
      }
    }
    return results;
  }

  /**
   * 独立按需通道：仅向请求的窗口（或指定 targetId）下发图谱指标载荷，不污染常规 broadcastState。
   */
  async function sendGraphMetrics(targetId, payload) {
    const expr = `(() => { const api = window[${JSON.stringify(WINDOW_GLOBAL_KEY)}]; if (api && typeof api.applyGraphMetrics === 'function') { return api.applyGraphMetrics(${JSON.stringify(payload)}); } return false; })()`;
    const targets = targetId && attachedTargets.has(targetId)
      ? [attachedTargets.get(targetId)]
      : [...attachedTargets.values()];
    const results = [];
    for (const entry of targets) {
      if (!entry) continue;
      try {
        const applied = await entry.session.evaluate(expr, false, 3000);
        results.push({ targetId: entry.targetId, ok: Boolean(applied) });
      } catch (err) {
        results.push({ targetId: entry.targetId, ok: false, error: redactSecretText(err && err.message) });
      }
    }
    return results;
  }

  /**
   * 从 Aux Pane 图谱页回传节点交互指令（如定位左侧栏、打开会话）至 CDP 注入的宿主窗口。
   */
  async function sendGraphAction(action) {
    const expr = `(() => { const api = window[${JSON.stringify(WINDOW_GLOBAL_KEY)}]; if (api && typeof api.applyGraphAction === 'function') { return api.applyGraphAction(${JSON.stringify(action)}); } return false; })()`;
    const results = [];
    for (const entry of attachedTargets.values()) {
      try {
        const applied = await entry.session.evaluate(expr, false, 2000);
        results.push({ targetId: entry.targetId, ok: Boolean(applied) });
      } catch (err) {
        results.push({ targetId: entry.targetId, ok: false, error: redactSecretText(err && err.message) });
      }
    }
    return results;
  }

  async function teardownAll() {
    const expr = `(() => { const api = window[${JSON.stringify(WINDOW_GLOBAL_KEY)}]; if (api && typeof api.teardown === 'function') { api.teardown(); return true; } return false; })()`;
    for (const entry of [...attachedTargets.values()]) {
      try {
        if (entry.docScriptId) {
          await entry.session
            .send('Page.removeScriptToEvaluateOnNewDocument', { identifier: entry.docScriptId }, 1500)
            .catch(() => {});
          entry.docScriptId = '';
        }
        await entry.session.evaluate(expr, false, 1500).catch(() => {});
      } finally {
        entry.session.close();
      }
    }
    attachedTargets.clear();
    emitStatus();
  }

  function start() {
    if (running) return;
    running = true;
    scanAndAttach().catch(() => {});
    if (scanIntervalMs > 0) {
      scanTimer = setInterval(() => {
        if (running) scanAndAttach().catch(() => {});
      }, scanIntervalMs);
      if (scanTimer && typeof scanTimer.unref === 'function') scanTimer.unref();
    }
  }

  async function stop({ teardownDom = true } = {}) {
    running = false;
    if (scanTimer) {
      clearInterval(scanTimer);
      scanTimer = null;
    }
    if (teardownDom) {
      await teardownAll();
    } else {
      for (const entry of attachedTargets.values()) {
        entry.session.close();
      }
      attachedTargets.clear();
    }
  }

  function getStatus() {
    return {
      running,
      cdpPort: lastDiscoveredPort,
      connected: attachedTargets.size > 0,
      attachedCount: attachedTargets.size,
      targets: [...attachedTargets.values()].map((e) => ({
        targetId: e.targetId,
        title: e.title,
        url: e.url,
        bundleHash: e.bundleHash,
      })),
      lastBridgeAtMs,
      lastError,
    };
  }

  return {
    start,
    stop,
    scanAndAttach,
    attachTarget,
    reinjectAll,
    broadcastState,
    sendGraphMetrics,
    sendGraphAction,
    teardownAll,
    getStatus,
  };
}
