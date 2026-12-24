import path from 'node:path';
import { resolveDefaultDataDir } from '../shared/constants.mjs';
import {
  cloneJsonValue,
  deepMergeSafe,
  ensureDirSync,
  isPlainObject,
  readJsonSafeSync,
  writeJsonAtomicSync,
} from '../shared/fs-safe.mjs';
import {
  applyStatePatch,
  createDefaultSettings,
  createDefaultState,
  normalizeSettings,
  normalizeState,
} from '../shared/tree-engine.mjs';

/**
 * AGY Lattice Single-Writer 状态与配置存储引擎。
 *
 * 持久化路径：~/.gemini/config/agy-lattice/
 * - settings.json：用户偏好设置
 * - state.json：空间、主题、归属映射、局部标记与持久化折叠态（维护单调递增 revision）
 */
export function createLatticeStore({ dataDir = resolveDefaultDataDir(), onChange = null } = {}) {
  const resolvedDir = path.resolve(dataDir);
  const settingsPath = path.join(resolvedDir, 'settings.json');
  const statePath = path.join(resolvedDir, 'state.json');

  let initialized = false;
  let settings = createDefaultSettings();
  let state = createDefaultState();

  function notify(reason) {
    if (typeof onChange === 'function') {
      try {
        onChange({ reason, settings: getSettings(), state: getState() });
      } catch {}
    }
  }

  function init() {
    if (initialized) return getSnapshot();
    ensureDirSync(resolvedDir);
    const rawSettings = readJsonSafeSync(settingsPath, null, { backupCorrupt: true });
    const rawState = readJsonSafeSync(statePath, null, { backupCorrupt: true });
    settings = normalizeSettings(rawSettings);
    state = normalizeState(rawState);
    if (!rawSettings) {
      writeJsonAtomicSync(settingsPath, settings);
    }
    if (!rawState) {
      writeJsonAtomicSync(statePath, state);
    }
    initialized = true;
    return getSnapshot();
  }

  function getSettings() {
    if (!initialized) init();
    return cloneJsonValue(settings);
  }

  function getState() {
    if (!initialized) init();
    return cloneJsonValue(state);
  }

  function getSnapshot() {
    if (!initialized) init();
    return {
      dataDir: resolvedDir,
      settings: cloneJsonValue(settings),
      state: cloneJsonValue(state),
    };
  }

  function updateSettings(patch) {
    if (!initialized) init();
    if (!isPlainObject(patch)) {
      return { ok: false, error: 'Settings patch must be an object', settings: getSettings() };
    }
    const merged = deepMergeSafe(settings, patch);
    if (patch.spacingMode === undefined && typeof patch.compactIndent === 'boolean') {
      merged.spacingMode = patch.compactIndent ? 'compact' : 'adaptive';
    }
    const next = normalizeSettings(merged);
    const changed = JSON.stringify(next) !== JSON.stringify(settings);
    settings = next;
    if (changed) {
      writeJsonAtomicSync(settingsPath, settings);
      notify('settings');
    }
    return { ok: true, changed, settings: getSettings() };
  }

  function dispatchPatch(patch, nowMs = Date.now()) {
    if (!initialized) init();
    const res = applyStatePatch(state, patch, nowMs);
    if (res.error) {
      return { ok: false, error: res.error, changed: false, state: getState(), meta: res.meta || {} };
    }
    if (res.changed) {
      state = res.state;
      writeJsonAtomicSync(statePath, state);
      notify(`patch:${patch.type}`);
    }
    return {
      ok: true,
      changed: res.changed,
      state: getState(),
      meta: res.meta || {},
    };
  }

  function exportBundle() {
    if (!initialized) init();
    return {
      format: 'agy-lattice-backup',
      exportedAt: new Date().toISOString(),
      schemaVersion: 1,
      settings: getSettings(),
      state: getState(),
    };
  }

  function importBundle(raw) {
    if (!initialized) init();
    if (!isPlainObject(raw)) {
      return { ok: false, error: 'Backup payload must be a JSON object' };
    }
    const hasSettings = isPlainObject(raw.settings);
    const hasState = isPlainObject(raw.state);
    if (!hasSettings && !hasState) {
      return { ok: false, error: 'Backup JSON must include "settings" and/or "state"' };
    }
    if (hasSettings) {
      settings = normalizeSettings(raw.settings);
      writeJsonAtomicSync(settingsPath, settings);
    }
    if (hasState) {
      const nextRevision = Math.max(state.revision + 1, Number(raw.state.revision) || 1);
      const normalized = normalizeState(raw.state);
      normalized.revision = nextRevision;
      state = normalized;
      writeJsonAtomicSync(statePath, state);
    }
    notify('import');
    return { ok: true, settings: getSettings(), state: getState() };
  }

  function resetLayout() {
    return dispatchPatch({ type: 'resetLayout' });
  }

  return {
    dataDir: resolvedDir,
    settingsPath,
    statePath,
    init,
    getSettings,
    getState,
    getSnapshot,
    updateSettings,
    dispatchPatch,
    exportBundle,
    importBundle,
    resetLayout,
  };
}
