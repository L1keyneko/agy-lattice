import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createLatticeStore } from '../src/store/state-store.mjs';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'agy-lattice-store-'));
}

test('single-writer store persists settings.json and state.json atomically with monotonic revision', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const store = createLatticeStore({ dataDir: dir });
  store.init();
  assert.equal(fs.existsSync(path.join(dir, 'settings.json')), true);
  assert.equal(fs.existsSync(path.join(dir, 'state.json')), true);

  const r1 = store.dispatchPatch({ type: 'createSpace', name: 'Backend' });
  assert.equal(r1.ok, true);
  assert.equal(r1.state.revision, 1);

  const r2 = store.dispatchPatch({
    type: 'assignProjectToSpace',
    projectId: 'proj-a',
    spaceId: r1.meta.space.id,
  });
  assert.equal(r2.state.revision, 2);

  // Verify reload from disk matches exact revision & no leftover .tmp files
  const files = fs.readdirSync(dir);
  assert.equal(files.some((f) => f.includes('.tmp.')), false);

  const store2 = createLatticeStore({ dataDir: dir });
  const snap = store2.init();
  assert.equal(snap.state.revision, 2);
  assert.equal(snap.state.projectsScope.spaces[0].name, 'Backend');
  assert.equal(snap.state.projectsScope.projectToSpace['proj-a'], r1.meta.space.id);
});

test('cold-start protection prevents wiping mappings when host catalog is empty or not ready', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const store = createLatticeStore({ dataDir: dir });
  const sp = store.dispatchPatch({ type: 'createSpace', name: 'Work' });
  store.dispatchPatch({ type: 'assignProjectToSpace', projectId: 'proj-1', spaceId: sp.meta.space.id });

  // Empty cold start must skip orphan marking
  const cold = store.dispatchPatch({
    type: 'reconcileCatalog',
    fromHostCatalog: true,
    projectIds: [],
    visibleConvIds: [],
    allConvIds: [],
  }, 10_000);
  assert.equal(cold.changed, false);
  assert.equal(cold.state.projectsScope.projectToSpace['proj-1'], sp.meta.space.id);

  // Non-empty catalog missing proj-1 marks orphanedAt first (soft cleanup)
  const soft = store.dispatchPatch({
    type: 'reconcileCatalog',
    fromHostCatalog: true,
    projectIds: ['proj-other'],
    visibleConvIds: ['c-other'],
    allConvIds: ['c-other'],
    graceMs: 1000,
  }, 20_000);
  assert.equal(soft.state.orphans.projects['proj-1'], 20_000);
  assert.equal(soft.state.projectsScope.projectToSpace['proj-1'], sp.meta.space.id);

  // After grace period expires, hard-cleans orphaned projectId
  const hard = store.dispatchPatch({
    type: 'reconcileCatalog',
    fromHostCatalog: true,
    projectIds: ['proj-other'],
    visibleConvIds: ['c-other'],
    allConvIds: ['c-other'],
    graceMs: 1000,
  }, 22_000);
  assert.equal(hard.state.projectsScope.projectToSpace['proj-1'], undefined);
});

test('exportBundle, importBundle, and resetLayout round-trip safely', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const store = createLatticeStore({ dataDir: dir });
  store.updateSettings({
    locale: 'zh-CN',
    compactIndent: true,
    sorting: { mode: 'free', floatSpaces: true, floatConvs: true },
  });
  const sp = store.dispatchPatch({ type: 'createSpace', name: 'Research' });
  const backup = store.exportBundle();

  store.resetLayout();
  assert.equal(store.getState().projectsScope.spaces.length, 0);

  const imp = store.importBundle(backup);
  assert.equal(imp.ok, true);
  assert.equal(store.getSettings().compactIndent, true);
  assert.equal(store.getSettings().spacingMode, 'compact');
  store.updateSettings({ spacingMode: 'native' });
  assert.equal(store.getSettings().spacingMode, 'native');
  assert.equal(store.getSettings().compactIndent, false);
  store.updateSettings({ spacingMode: 'adaptive' });
  assert.equal(store.getSettings().spacingMode, 'adaptive');
  assert.equal(store.getSettings().compactIndent, false);
  assert.equal(store.getSettings().sorting.mode, 'free');
  assert.equal(store.getSettings().sorting.floatSpaces, true);
  assert.equal(store.getSettings().sorting.floatConvs, true);
  assert.equal(store.getSettings().sorting.floatProjects, false);
  assert.equal(store.getState().projectsScope.spaces[0].id, sp.meta.space.id);
});

test('syncActivePool persists activePool across store reloads and skips no-op writes', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const store1 = createLatticeStore({ dataDir: dir });
  const entries = [
    { cascadeId: 'c-active', enteredAt: 1000, settledAt: 0, isSettledRead: false },
    { cascadeId: 'c-settled', enteredAt: 900, settledAt: 1500, isSettledRead: true },
  ];

  const r1 = store1.dispatchPatch({ type: 'syncActivePool', entries });
  assert.equal(r1.ok, true);
  assert.equal(r1.changed, true);
  const revAfterFirst = r1.state.revision;
  assert.equal(r1.state.activePool.length, 2);
  assert.equal(r1.state.activePool[1].cascadeId, 'c-settled');
  assert.equal(r1.state.activePool[1].isSettledRead, true);

  // Identical payload must be a no-op (no revision bump)
  const r2 = store1.dispatchPatch({ type: 'syncActivePool', entries });
  assert.equal(r2.ok, true);
  assert.equal(r2.changed, false);
  assert.equal(r2.state.revision, revAfterFirst);

  // Reload from disk to verify persistence across window/app restarts
  const store2 = createLatticeStore({ dataDir: dir });
  const loaded = store2.getState();
  assert.equal(loaded.activePool.length, 2);
  assert.deepEqual(loaded.activePool, [
    { cascadeId: 'c-active', enteredAt: 1000, settledAt: 0, isSettledRead: false },
    { cascadeId: 'c-settled', enteredAt: 900, settledAt: 1500, isSettledRead: true },
  ]);
});
