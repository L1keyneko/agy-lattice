import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { bundleRendererSource } from '../src/cdp/bundle.mjs';
import { createLatticeDaemon } from '../src/daemon/lattice-daemon.mjs';
import { createGraphMetricsIndexer, normalizeTrackableFilePath } from '../src/graph/metrics-indexer.mjs';
import { normalizeSettings } from '../src/shared/tree-engine.mjs';
import '../renderer/lattice-graph-engine.js';

const graphEngine = globalThis.__AGY_LATTICE_MODS__.graphEngine;

function makeTmpDir(prefix = 'agy-lattice-graph-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeTranscript(brainDir, convId, lines) {
  const dir = path.join(brainDir, convId, '.system_generated', 'logs');
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, 'transcript.jsonl');
  fs.writeFileSync(filePath, lines.map((l) => JSON.stringify(l)).join('\n') + '\n', 'utf8');
  return filePath;
}

test('normalizeTrackableFilePath filters directories and keeps concrete files', () => {
  assert.equal(normalizeTrackableFilePath('d:/repo/src/'), null);
  assert.equal(normalizeTrackableFilePath('d:/repo/src'), null);
  const f1 = normalizeTrackableFilePath('D:\\Repo\\src\\App.tsx');
  assert.ok(f1);
  assert.equal(f1.basename, 'App.tsx');
  assert.equal(f1.ext, '.tsx');
  const f2 = normalizeTrackableFilePath('/workspace/Dockerfile');
  assert.ok(f2);
  assert.equal(f2.basename, 'Dockerfile');
});

test('Stage 1: metrics-indexer incrementally parses turns, tokens, subagent merge, shared files, and refs', async () => {
  const tmp = makeTmpDir();
  const dataDir = path.join(tmp, 'data');
  const brainDir = path.join(tmp, 'brain');
  const c1 = '11111111-1111-4111-8111-111111111111';
  const c2 = '22222222-2222-4222-8222-222222222222';
  const sub1 = '33333333-3333-4333-8333-333333333333';

  const t1Path = writeTranscript(brainDir, c1, [
    { type: 'USER_INPUT', step_index: 0, content: 'Inspect core engine' },
    {
      type: 'PLANNER_RESPONSE',
      step_index: 1,
      usage: { inputTokens: 1000, cacheReadTokens: 2000, outputTokens: 500 },
      tool_calls: [
        { name: 'read_file', args: { Path: 'd:/proj/src/core.js' } },
        { name: 'read_file', args: { Path: 'd:/proj/package.json' } },
        { name: 'run_command', args: { Cwd: 'd:/proj/src' } },
      ],
      content: `See conversation://${c2}`,
    },
    // 同 step_index 刷新行应按差值更新，不重复累加
    {
      type: 'PLANNER_RESPONSE',
      step_index: 1,
      usage: { inputTokens: 1000, cacheReadTokens: 2000, outputTokens: 700 },
      content: '',
    },
  ]);

  writeTranscript(brainDir, c2, [
    { type: 'USER_INPUT', step_index: 0, content: 'Fix bug' },
    { type: 'USER_INPUT', step_index: 2, content: 'Verify fix' },
    {
      type: 'PLANNER_RESPONSE',
      step_index: 3,
      usage: { inputTokens: 4000, cacheReadTokens: 0, outputTokens: 1000 },
      tool_calls: [
        { name: 'edit_file', args: { TargetFile: 'd:/proj/src/core.js' } },
        { name: 'read_file', args: { Path: 'd:/proj/package.json' } },
        { name: 'read_file', args: { Path: 'd:/proj/src/only-c2.js' } },
      ],
    },
  ]);

  // 子代理日志，Token 应自动归并到 c1
  writeTranscript(brainDir, sub1, [
    { type: 'SYSTEM_MESSAGE', step_index: 0, content: `sender_conversation_id: ${c1}` },
    {
      type: 'PLANNER_RESPONSE',
      step_index: 1,
      usage: { inputTokens: 800, cacheReadTokens: 200, outputTokens: 300 },
    },
  ]);

  const indexer = createGraphMetricsIndexer({ dataDir, brainDir });
  const r1 = await indexer.refresh({ conversationIds: [c1, c2] });
  assert.equal(r1.updated, 3);
  assert.ok(fs.existsSync(path.join(dataDir, 'graph-metrics-cache.json')));

  const settings = normalizeSettings({});
  const payload = indexer.getMetricsPayload({ conversationIds: [c1, c2], graphSettings: settings.graph });

  // c1 = (1000+2000+700) + sub1(800+200+300) = 5000
  assert.equal(payload.conversations[c1].turns, 1);
  assert.equal(payload.conversations[c1].totalTokens, 5000);
  assert.deepEqual(payload.conversations[c1].refs, [c2]);
  assert.equal(payload.conversations[c2].turns, 2);
  assert.equal(payload.conversations[c2].totalTokens, 5000);
  assert.equal(payload.conversations[sub1], undefined);

  // 共享文件过滤：core.js 命中（2 个会话）；package.json 在忽略名单中被过滤；only-c2.js 只有 1 个会话被过滤
  assert.equal(payload.sharedFiles.length, 1);
  assert.equal(payload.sharedFiles[0].basename, 'core.js');
  assert.equal(payload.sharedFiles[0].conversations.length, 2);

  // 追加新行触发尾部增量续读
  fs.appendFileSync(
    t1Path,
    JSON.stringify({ type: 'USER_INPUT', step_index: 4, content: 'Follow up' }) +
      '\n' +
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        step_index: 5,
        usage: { inputTokens: 500, cacheReadTokens: 0, outputTokens: 500 },
      }) +
      '\n',
    'utf8'
  );
  const r2 = await indexer.refresh({ conversationIds: [c1, c2] });
  assert.equal(r2.updated, 1);
  const payload2 = indexer.getMetricsPayload({ conversationIds: [c1, c2], graphSettings: settings.graph });
  assert.equal(payload2.conversations[c1].turns, 2);
  assert.equal(payload2.conversations[c1].totalTokens, 6000);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Stage 2: energy levels, halo scaling, and convex hull degradation (0/1/2/5 pts)', () => {
  assert.equal(graphEngine.resolveEnergyLevel(0, true).level, 0);
  assert.equal(graphEngine.resolveEnergyLevel(5, true).level, 1);
  assert.equal(graphEngine.resolveEnergyLevel(15, true).level, 2);
  assert.equal(graphEngine.resolveEnergyLevel(30, true).level, 3);
  assert.equal(graphEngine.resolveEnergyLevel(60, false).level, 4);
  assert.notEqual(
    graphEngine.resolveEnergyLevel(15, true, 'aurora').color,
    graphEngine.resolveEnergyLevel(15, true, 'celadon').color
  );

  const singleLow = graphEngine.computeHaloRadius(6.5, 0, false);
  const single100k = graphEngine.computeHaloRadius(6.5, 100_000, false);
  const single1M = graphEngine.computeHaloRadius(6.5, 1_000_000, false);
  const single10M = graphEngine.computeHaloRadius(6.5, 10_000_000, false);
  const singleHuge = graphEngine.computeHaloRadius(6.5, 100_000_000, false);
  const aggSameScale = graphEngine.computeHaloRadius(6.5, 10_000_000, true);
  assert.ok(singleLow >= 6.5 * 1.24);
  // 验证按数量级（100k -> 1M -> 10M）增幅严格等价，且收起态与单会话采用同一比例尺
  assert.ok(Math.abs((single1M - single100k) - (single10M - single1M)) < 0.01);
  assert.equal(aggSameScale, single10M);
  assert.ok(singleHuge <= 6.5 * 11.01);

  assert.equal(graphEngine.computeRoundedHull([]).kind, 'empty');
  assert.equal(graphEngine.computeRoundedHull([{ x: 1, y: 2 }]).kind, 'circle');
  assert.equal(graphEngine.computeRoundedHull([{ x: 0, y: 0 }, { x: 10, y: 0 }]).kind, 'capsule');
  const poly = graphEngine.computeRoundedHull([
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
    { x: 5, y: 5 },
  ]);
  assert.equal(poly.kind, 'polygon');
  assert.equal(poly.points.length, 4);
});

test('Stage 2: 4 lattice views, collapsed halo aggregation, facet filter, and Barnes-Hut coordinate inheritance', () => {
  const state = {
    projectsScope: {
      spaces: [{ id: 'sp1', name: 'Alpha Space' }],
      projectToSpace: { p1: 'sp1' },
      topicsByProject: { p1: [{ id: 't1', name: 'Auth Topic' }] },
      convToTopic: { c1: 't1', c2: 't1' },
    },
    conversationsScope: { topics: [], convToTopic: {} },
  };
  const catalog = {
    projects: [
      { id: 'p1', name: 'Project One' },
      { id: 'p2', name: 'Ungrouped Project' },
    ],
    conversations: [
      { cascadeId: 'c1', projectId: 'p1', title: 'Login Flow', updatedAt: 1000 },
      { cascadeId: 'c2', projectId: 'p1', title: 'JWT Refresh', updatedAt: 2000 },
      { cascadeId: 'c3', projectId: 'p1', title: 'Free Spark', updatedAt: 3000 },
      { cascadeId: 'c4', projectId: 'p2', title: 'Other Task', updatedAt: 4000 },
    ],
  };
  const metrics = {
    conversations: {
      c1: { turns: 4, totalTokens: 12000, refs: ['c2'], tags: ['auth'] },
      c2: { turns: 12, totalTokens: 48000, refs: [], tags: ['auth'] },
      c3: { turns: 1, totalTokens: 5000, refs: [], tags: [] },
      c4: { turns: 25, totalTokens: 90000, refs: [], tags: [] },
    },
    sharedFiles: [
      { id: 'file:d:/a.ts', path: 'd:/a.ts', basename: 'a.ts', ext: '.ts', conversations: ['c1', 'c2'] },
    ],
  };
  const graphSettings = normalizeSettings({ graph: { filters: { showSharedFiles: true } } }).graph;
  // 校验默认配置值符合外观规范
  const defaultGraph = normalizeSettings({}).graph;
  assert.equal(defaultGraph.filters.showTags, false);
  assert.equal(defaultGraph.filters.showSharedFiles, false);
  assert.equal(defaultGraph.filters.showOrphans, true);
  assert.equal(defaultGraph.appearance.showArrows, false);
  assert.equal(defaultGraph.appearance.textOpacity, 1.0);
  assert.equal(defaultGraph.appearance.nodeScale, 1.0);
  assert.equal(defaultGraph.appearance.edgeWidthScale, 1.0);
  assert.equal(defaultGraph.forces.centerForce, 0.52);
  assert.equal(defaultGraph.forces.repelForce, 10.0);
  assert.equal(defaultGraph.forces.linkForce, 1.0);
  assert.equal(defaultGraph.forces.linkDistance, 500);

  // 1. 全景晶阵 (L-1)：显示 L1 + L2 + L3 + 游离簇占位 + L2 凸包
  const gGlobal = graphEngine.buildLatticeGraph({ view: { kind: 'global' }, state, catalog, metrics, graphSettings });
  assert.ok(gGlobal.nodeMap.has('space:sp1'));
  assert.ok(gGlobal.nodeMap.has('project:p1'));
  assert.ok(gGlobal.nodeMap.has('topic:projects:p1:t1'));
  assert.ok(gGlobal.nodeMap.has('freeCluster:p1'));
  assert.equal(gGlobal.hullGroups.length, 2);

  // 2. 基底视图 (L0)：默认全展开炸屏，L2 + L4 + 跨晶键
  const gSub = graphEngine.buildLatticeGraph({
    view: { kind: 'substrate', scope: 'projects' },
    state,
    catalog,
    metrics,
    graphSettings,
  });
  assert.ok(gSub.nodeMap.has('project:p1'));
  assert.ok(gSub.nodeMap.has('conv:c1'));
  assert.ok(gSub.nodeMap.has('file:d:/a.ts'));

  // 3. 晶域视图 (L1) & 收起态 Token 汇总光晕
  const gDomExpanded = graphEngine.buildLatticeGraph({
    view: { kind: 'domain', spaceId: 'sp1' },
    state,
    catalog,
    metrics,
    graphSettings: defaultGraph,
  });
  assert.equal(gDomExpanded.nodeMap.get('topic:projects:p1:t1').showHalo, false);
  assert.equal(gDomExpanded.nodeMap.get('conv:c1').showHalo, true);

  const gDomCollapsed = graphEngine.buildLatticeGraph({
    view: { kind: 'domain', spaceId: 'sp1' },
    state,
    catalog,
    metrics,
    graphSettings,
    collapsedIds: new Set(['topic:projects:p1:t1']),
  });
  const collapsedTopic = gDomCollapsed.nodeMap.get('topic:projects:p1:t1');
  assert.equal(collapsedTopic.showHalo, true);
  assert.equal(collapsedTopic.haloAggregated, true);
  assert.equal(collapsedTopic.haloTokens, 60000); // c1(12000) + c2(48000)
  assert.equal(gDomCollapsed.nodeMap.has('conv:c1'), false);

  // 4. 晶核视图 (L2) + 晶面预留筛选 + 坐标继承
  const gCore = graphEngine.buildLatticeGraph({
    view: { kind: 'core', projectId: 'p1' },
    state,
    catalog,
    metrics,
    graphSettings,
    selectedFacets: new Set(['auth']),
  });
  assert.equal(gCore.nodeMap.get('conv:c1').facetMatched, true);
  assert.equal(gCore.nodeMap.get('conv:c3').facetMatched, false);
  assert.ok(gCore.edges.some((e) => e.type === 'ref'));
  assert.ok(gCore.edges.some((e) => e.type === 'file'));

  // 5. 搜索筛选仅保留命中标题的节点；关闭孤立晶点开关隐藏度为 0 的节点
  const gSearch = graphEngine.buildLatticeGraph({
    view: { kind: 'core', projectId: 'p1' },
    state,
    catalog,
    metrics,
    graphSettings,
    searchQuery: 'Login',
  });
  assert.deepEqual(gSearch.nodes.map((n) => n.id), ['conv:c1']);

  const gNoOrphans = graphEngine.buildLatticeGraph({
    view: { kind: 'core', projectId: 'p1' },
    state,
    catalog,
    metrics,
    graphSettings: normalizeSettings({ graph: { filters: { showOrphans: false, showSharedFiles: false } } }).graph,
  });
  assert.equal(gNoOrphans.nodeMap.has('conv:c3'), false);
  assert.equal(gNoOrphans.nodeMap.has('conv:c1'), true);

  const sim1 = graphEngine.createForceSimulation({ nodes: gDomExpanded.nodes, edges: gDomExpanded.edges });
  sim1.tick(10);
  const snap = sim1.snapshotPositions();
  const c1Prev = snap.get('conv:c1');
  const sim2 = graphEngine.createForceSimulation({
    nodes: gCore.nodes,
    edges: gCore.edges,
    prevPositions: snap,
    isViewSwitch: true,
  });
  assert.equal(sim2.byId.get('conv:c1').x, c1Prev.x);
  assert.equal(sim2.byId.get('conv:c1').y, c1Prev.y);
  // 新淡入的文件节点初始透明度为 0
  assert.equal(sim2.byId.get('file:d:/a.ts').opacity, 0);
  sim2.tick(5);
  assert.ok(sim2.byId.get('file:d:/a.ts').opacity > 0);
});

test('Stage 3: bundle includes graph modules and daemon serves /api/graph-metrics without polluting state.json', async () => {
  const { source } = bundleRendererSource();
  assert.ok(source.includes('graphEngine'));
  assert.ok(source.includes('graphCanvas'));
  assert.ok(source.includes('graphDrawer'));
  // 校验打包产物语法合法
  assert.doesNotThrow(() => new Function(source));

  const tmp = makeTmpDir();
  const dataDir = path.join(tmp, 'data');
  const brainDir = path.join(tmp, 'brain');
  const daemon = createLatticeDaemon({
    dataDir,
    brainDir,
    enableCdp: false,
    enableHttp: true,
    enableAutoUpdate: false,
    httpPort: 0,
  });
  try {
    await daemon.start({ registerSignals: false });
    const addr = daemon.httpServer.getAddress();
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/graph-metrics`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.ok, true);
    assert.ok(json.metrics && typeof json.metrics.conversations === 'object');

    // state.json 不应包含图谱指标缓存
    const rawState = JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8'));
    assert.equal(rawState.sharedFiles, undefined);
    assert.equal(rawState.graphMetrics, undefined);

    // Aux Pane 关系图谱页 /graph.html 底层复用校验
    const graphRes = await fetch(`http://127.0.0.1:${addr.port}/graph.html`);
    assert.equal(graphRes.status, 200);
    const graphHtml = await graphRes.text();
    assert.ok(graphHtml.includes('renderer/lattice-graph-engine.js'));
    assert.ok(graphHtml.includes('renderer/lattice-graph-canvas.js'));
    assert.ok(graphHtml.includes('renderer/lattice-graph-drawer.js'));
    assert.ok(graphHtml.includes('embedded: true'));
    assert.ok(graphHtml.includes('rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,'));

    // POST /api/graph-action 鉴权校验
    const unauth = await fetch(`http://127.0.0.1:${addr.port}/api/graph-action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'locateNode', node: { kind: 'conv', entityId: 'c1' } }),
    });
    assert.equal(unauth.status, 401);

    const auth = await fetch(`http://127.0.0.1:${addr.port}/api/graph-action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-lattice-token': daemon.httpServer.authToken,
      },
      body: JSON.stringify({ type: 'locateNode', node: { kind: 'conv', entityId: 'c1' } }),
    });
    assert.equal(auth.status, 200);
    const authJson = await auth.json();
    assert.equal(authJson.ok, true);

    // sidecar.json 声明了第二个 Aux Pane 图谱视图（Lattice Graph）
    const sidecarCfg = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'sidecars/lattice/sidecar.json'), 'utf8')
    );
    assert.ok(
      Array.isArray(sidecarCfg?.ui_config?.views) &&
        sidecarCfg.ui_config.views.some(
          (v) => v.title === 'Lattice Graph' && v.path === '/graph.html' && v.entrypoint === 'SIDECAR_UI_ENTRYPOINT_AUX_PANE'
        )
    );
  } finally {
    await daemon.stop({ teardownDom: false });
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Stage 3+: CDP drawer aligns to sidebar/header without shadow and toggles same view vs switches different view', async () => {
  await import('../renderer/lattice-styles.js');
  await import('../renderer/lattice-ui.js');
  await import('../renderer/lattice-graph-drawer.js');

  const styles = globalThis.__AGY_LATTICE_MODS__.styles;
  assert.ok(styles.LATTICE_CSS.includes('box-shadow: none;'));
  assert.ok(styles.LATTICE_CSS.includes('.lt-graph-drawer.is-open'));
  assert.ok(styles.LATTICE_CSS.includes('.lt-graph-drawer.is-embedded'));
  assert.ok(styles.LATTICE_CSS.includes('.lt-row[data-graph-active="1"] .lt-row-actions'));

  const makeEl = (tag) => {
    const classes = new Set();
    const attrs = new Map();
    const children = [];
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      style: {},
      children,
      classList: {
        add: (...names) => names.forEach((n) => classes.add(n)),
        remove: (...names) => names.forEach((n) => classes.delete(n)),
        toggle: (n, force) => {
          if (force === undefined) {
            if (classes.has(n)) classes.delete(n);
            else classes.add(n);
          } else if (force) classes.add(n);
          else classes.delete(n);
        },
        contains: (n) => classes.has(n),
      },
      get className() {
        return [...classes].join(' ');
      },
      set className(v) {
        classes.clear();
        String(v || '')
          .split(/\s+/)
          .filter(Boolean)
          .forEach((c) => classes.add(c));
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      appendChild: (ch) => {
        children.push(ch);
        return ch;
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      remove: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 980, bottom: 700, width: 980, height: 700 }),
      offsetWidth: 980,
      innerHTML: '',
      textContent: '',
      title: '',
    };
    return el;
  };

  const sidebarRect = { left: 0, top: 0, right: 280, bottom: 800, width: 280, height: 800 };
  const headerRect = { left: 280, top: 0, right: 1280, bottom: 54, width: 1000, height: 54 };
  const fakeHeader = {
    closest: () => null,
    getBoundingClientRect: () => headerRect,
  };
  const doc = {
    body: makeEl('body'),
    createElement: (tag) => makeEl(tag),
    createElementNS: (_ns, tag) => makeEl(tag),
    querySelector: (sel) => {
      if (sel.includes('conversation-list-sidebar')) {
        return { getBoundingClientRect: () => sidebarRect };
      }
      return null;
    },
    querySelectorAll: () => [fakeHeader],
  };
  const win = {
    innerWidth: 1280,
    innerHeight: 800,
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  let resizedTo = null;
  const fakeGraphCanvas = {
    createGraphCanvasRenderer: () => ({
      resize: (w, h) => {
        resizedTo = { w, h };
      },
      setAppearanceAndForces: () => {},
      setGraph: () => {},
      fitToBounds: () => {},
      setPinnedFocus: () => {},
      stopGrowthAnimation: () => {},
      isGrowing: () => false,
      destroy: () => {},
    }),
  };

  const drawer = globalThis.__AGY_LATTICE_MODS__.graphDrawer.createGraphDrawer({
    win,
    doc,
    Ui: globalThis.__AGY_LATTICE_MODS__.ui,
    graphEngine,
    graphCanvas: fakeGraphCanvas,
  });

  // 1. 首次点击触发：打开并贴齐左侧边栏右边缘（1280 - 280 = 1000px）、上界对齐标题栏下沿（54px）
  assert.equal(drawer.toggle({ kind: 'domain', spaceId: 'sp1' }), true);
  assert.equal(drawer.isOpen(), true);
  assert.equal(drawer.getViewKey(), 'domain:sp1');
  const drawerEl = doc.body.children.find((c) => c.id === 'agy-lattice-graph-drawer');
  assert.equal(drawerEl.style.width, '1000px');
  assert.equal(drawerEl.style.top, '54px');
  assert.equal(drawerEl.classList.contains('is-open'), true);
  assert.ok(resizedTo);

  // 2. 触发不同视图：保持打开并跳转到目标视图
  assert.equal(drawer.toggle({ kind: 'core', projectId: 'p1' }), true);
  assert.equal(drawer.isOpen(), true);
  assert.equal(drawer.getViewKey(), 'core:p1');

  // 3. 触发相同视图：关闭抽屉并移除 is-open 触发淡出动效
  assert.equal(drawer.toggle({ kind: 'core', projectId: 'p1' }), false);
  assert.equal(drawer.isOpen(), false);
  assert.equal(drawerEl.classList.contains('is-open'), false);

  drawer.destroy();
});

test('Stage 3+: territory repulsion separates children of different parents without interlacing', () => {
  // 构造两个不同父节点，故意让它们的子节点在初始位置完全交错重叠
  const nodes = [
    { id: 'topic:a', kind: 'topic', radius: 5.2, parentId: '' },
    { id: 'topic:b', kind: 'topic', radius: 5.2, parentId: '' },
    { id: 'conv:a1', kind: 'conv', radius: 3.2, parentId: 'topic:a' },
    { id: 'conv:a2', kind: 'conv', radius: 3.2, parentId: 'topic:a' },
    { id: 'conv:a3', kind: 'conv', radius: 3.2, parentId: 'topic:a' },
    { id: 'conv:b1', kind: 'conv', radius: 3.2, parentId: 'topic:b' },
    { id: 'conv:b2', kind: 'conv', radius: 3.2, parentId: 'topic:b' },
    { id: 'conv:b3', kind: 'conv', radius: 3.2, parentId: 'topic:b' },
  ];
  const edges = [
    { source: 'topic:a', target: 'conv:a1', distFactor: 0.34, baseStrength: 0.72 },
    { source: 'topic:a', target: 'conv:a2', distFactor: 0.34, baseStrength: 0.72 },
    { source: 'topic:a', target: 'conv:a3', distFactor: 0.34, baseStrength: 0.72 },
    { source: 'topic:b', target: 'conv:b1', distFactor: 0.34, baseStrength: 0.72 },
    { source: 'topic:b', target: 'conv:b2', distFactor: 0.34, baseStrength: 0.72 },
    { source: 'topic:b', target: 'conv:b3', distFactor: 0.34, baseStrength: 0.72 },
  ];
  const hullGroups = [
    { id: 'topic:a', memberIds: ['topic:a', 'conv:a1', 'conv:a2', 'conv:a3'] },
    { id: 'topic:b', memberIds: ['topic:b', 'conv:b1', 'conv:b2', 'conv:b3'] },
  ];
  // 故意交叉初始化坐标
  const prevPositions = new Map([
    ['topic:a', { x: -10, y: 0, vx: 0, vy: 0 }],
    ['topic:b', { x: 10, y: 0, vx: 0, vy: 0 }],
    ['conv:a1', { x: 15, y: 5, vx: 0, vy: 0 }],
    ['conv:a2', { x: 12, y: -6, vx: 0, vy: 0 }],
    ['conv:a3', { x: 8, y: 8, vx: 0, vy: 0 }],
    ['conv:b1', { x: -15, y: -5, vx: 0, vy: 0 }],
    ['conv:b2', { x: -12, y: 6, vx: 0, vy: 0 }],
    ['conv:b3', { x: -8, y: -8, vx: 0, vy: 0 }],
  ]);

  const sim = graphEngine.createForceSimulation({
    nodes,
    edges,
    hullGroups,
    prevPositions,
    isViewSwitch: false,
  });
  sim.tick(90);

  const aMembers = ['topic:a', 'conv:a1', 'conv:a2', 'conv:a3'].map((id) => sim.byId.get(id));
  const bMembers = ['topic:b', 'conv:b1', 'conv:b2', 'conv:b3'].map((id) => sim.byId.get(id));
  const ca = {
    x: aMembers.reduce((s, n) => s + n.x, 0) / aMembers.length,
    y: aMembers.reduce((s, n) => s + n.y, 0) / aMembers.length,
  };
  const cb = {
    x: bMembers.reduce((s, n) => s + n.x, 0) / bMembers.length,
    y: bMembers.reduce((s, n) => s + n.y, 0) / bMembers.length,
  };
  // 验证每个子节点都更靠近自己的父领地质心，而非对方领地质心（零穿插）
  for (const n of aMembers) {
    assert.ok(Math.hypot(n.x - ca.x, n.y - ca.y) < Math.hypot(n.x - cb.x, n.y - cb.y));
  }
  for (const n of bMembers) {
    assert.ok(Math.hypot(n.x - cb.x, n.y - cb.y) < Math.hypot(n.x - ca.x, n.y - ca.y));
  }
});
