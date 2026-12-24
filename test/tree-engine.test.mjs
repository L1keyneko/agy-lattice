import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyStatePatch,
  buildSidebarViewModel,
  createDefaultSettings,
  createDefaultState,
  extractManualOrderSnapshot,
  generateDefaultName,
  reconcileActivePool,
} from '../src/shared/tree-engine.mjs';

test('default placeholder names increment for Space and Topic while allowing manual duplicates', () => {
  assert.equal(generateDefaultName([], 'Space'), 'Space');
  assert.equal(generateDefaultName(['Space'], 'Space'), 'Space 2');
  assert.equal(generateDefaultName(['Space', 'Space 2'], 'Space'), 'Space 3');
  assert.equal(generateDefaultName(['Topic', 'Topic 2'], 'Topic'), 'Topic 3');

  let st = createDefaultState();
  let r1 = applyStatePatch(st, { type: 'createSpace', name: 'Work' }, 1000);
  assert.equal(r1.changed, true);
  let r2 = applyStatePatch(r1.state, { type: 'createSpace', name: 'Work' }, 2000);
  assert.equal(r2.changed, true);
  assert.equal(r2.state.projectsScope.spaces.length, 2);
  assert.equal(r2.state.projectsScope.spaces[0].name, 'Work');
  assert.equal(r2.state.projectsScope.spaces[1].name, 'Work');
});

test('cross-scope and cross-project conversation moves are strictly rejected', () => {
  let st = createDefaultState();
  const tProj1 = applyStatePatch(st, { type: 'createTopic', scope: 'projects', projectId: 'p1', name: 'T1' }, 1000);
  st = tProj1.state;
  const tConv = applyStatePatch(st, { type: 'createTopic', scope: 'conversations', name: 'CT1' }, 1000);
  st = tConv.state;

  const crossScope = applyStatePatch(st, {
    type: 'assignConvToTopic',
    scope: 'conversations',
    convId: 'c1',
    topicId: tProj1.meta.topic.id,
  });
  assert.equal(crossScope.changed, false);
  assert.match(crossScope.error, /Cross-scope/i);

  const crossProj = applyStatePatch(st, {
    type: 'assignConvToTopic',
    scope: 'projects',
    projectId: 'p2',
    convId: 'c2',
    topicId: tProj1.meta.topic.id,
  });
  assert.equal(crossProj.changed, false);
  assert.match(crossProj.error, /Cross-project/i);
});

test('Active mode sorting: sticked mixed -> active & normal L3 mixed by priority/latest conv -> empty fallback', () => {
  let st = createDefaultState();
  const tStick = applyStatePatch(st, { type: 'createTopic', scope: 'projects', projectId: 'p1', name: 'Topic Stick' }, 1000);
  st = tStick.state;
  const tActive = applyStatePatch(st, { type: 'createTopic', scope: 'projects', projectId: 'p1', name: 'Topic Active' }, 1000);
  st = tActive.state;
  const tNormal = applyStatePatch(st, { type: 'createTopic', scope: 'projects', projectId: 'p1', name: 'Topic Normal' }, 1000);
  st = tNormal.state;

  // Stick order: Topic Stick (0) -> Conv Stick (1) -> verify mixed ordering
  st = applyStatePatch(st, { type: 'toggleStick', targetType: 'topic', id: tStick.meta.topic.id }, 1100).state;
  st = applyStatePatch(st, { type: 'toggleStick', targetType: 'conv', scope: 'projects', projectId: 'p1', id: 'c-stick' }, 1200).state;

  st = applyStatePatch(st, {
    type: 'assignConvToTopic',
    scope: 'projects',
    projectId: 'p1',
    convId: 'c-in-active-topic',
    topicId: tActive.meta.topic.id,
  }).state;
  st = applyStatePatch(st, {
    type: 'assignConvToTopic',
    scope: 'projects',
    projectId: 'p1',
    convId: 'c-in-normal-topic',
    topicId: tNormal.meta.topic.id,
  }).state;

  const projects = [{ id: 'p1', name: 'Alpha' }];
  const conversations = [
    { cascadeId: 'c-stick', projectId: 'p1', title: 'Sticked Conv', updatedAt: 100, unread: false, running: false },
    { cascadeId: 'c-wait', projectId: 'p1', title: 'Waiting Conv', updatedAt: 200, waitingForConfirmation: true },
    { cascadeId: 'c-unread-new', projectId: 'p1', title: 'Unread New', updatedAt: 500, unread: true, unreadAt: 500 },
    { cascadeId: 'c-unread-old', projectId: 'p1', title: 'Unread Old', updatedAt: 400, unread: true, unreadAt: 400 },
    { cascadeId: 'c-running', projectId: 'p1', title: 'Running Conv', updatedAt: 300, running: true },
    { cascadeId: 'c-in-active-topic', projectId: 'p1', title: 'Running In Topic', updatedAt: 900, running: true },
    { cascadeId: 'c-normal-new', projectId: 'p1', title: 'Normal New', updatedAt: 1500 },
    { cascadeId: 'c-in-normal-topic', projectId: 'p1', title: 'Normal In Topic', updatedAt: 600 },
  ];

  const vm = buildSidebarViewModel({
    state: st,
    settings: createDefaultSettings(),
    projects,
    conversations,
  });

  const p1 = vm.projectsSection.ungroupedProjects[0];
  const orderedIds = p1.items.map((it) => `${it.kind}:${it.id}`);
  assert.deepEqual(orderedIds, [
    `topic:${tStick.meta.topic.id}`, // 1. sticked topic
    'conv:c-stick', // 1. sticked uncategorized conv (mixed!)
    'conv:c-wait', // 2. waiting > unread > running (L3 topic & uncategorized conv mixed)
    'conv:c-unread-new', // 2. new unread > old unread
    'conv:c-unread-old',
    `topic:${tActive.meta.topic.id}`, // 2. running topic (updatedAt 900) > running conv (updatedAt 300)
    'conv:c-running',
    'conv:c-normal-new', // 3. normal mixed (updatedAt 1500)
    `topic:${tNormal.meta.topic.id}`, // 3. normal mixed (updatedAt 600)
  ]);

  // Verify topic order follows latest conversation timestamp when finished
  const afterFinish = conversations.map((c) =>
    c.cascadeId === 'c-in-active-topic' ? { ...c, running: false, updatedAt: 5000 } : c
  );
  const vm2 = buildSidebarViewModel({
    state: st,
    settings: createDefaultSettings(),
    projects,
    conversations: afterFinish,
  });
  const normalSection = vm2.projectsSection.ungroupedProjects[0].items.slice(6).map((x) => `${x.kind}:${x.id}`);
  assert.deepEqual(normalSection, [
    `topic:${tActive.meta.topic.id}`,
    'conv:c-normal-new',
    `topic:${tNormal.meta.topic.id}`,
  ]);
});

test('Free mode sorting: freezeManualOrder, manual reorder with Stick conversion, new items appended, and Scheme A floatManualItems', () => {
  let st = createDefaultState();
  const s1 = applyStatePatch(st, { type: 'createSpace', name: 'S1' }, 1000);
  st = s1.state;
  const s2 = applyStatePatch(st, { type: 'createSpace', name: 'S2' }, 2000);
  st = s2.state;
  st = applyStatePatch(st, { type: 'assignProjectToSpace', projectId: 'p1', spaceId: s1.meta.space.id }).state;
  st = applyStatePatch(st, { type: 'assignProjectToSpace', projectId: 'p2', spaceId: s1.meta.space.id }).state;
  const t1 = applyStatePatch(st, { type: 'createTopic', scope: 'projects', projectId: 'p1', name: 'T1' }, 1000);
  st = t1.state;
  st = applyStatePatch(st, { type: 'assignConvToTopic', scope: 'projects', projectId: 'p1', convId: 'c1', topicId: t1.meta.topic.id }).state;
  st = applyStatePatch(st, { type: 'assignConvToTopic', scope: 'projects', projectId: 'p1', convId: 'c2', topicId: t1.meta.topic.id }).state;

  const projects = [
    { id: 'p1', name: 'P1' },
    { id: 'p2', name: 'P2' },
    { id: 'p-empty-1', name: 'Empty1' },
    { id: 'p-empty-2', name: 'Empty2' },
  ];
  const conversations = [
    { cascadeId: 'c1', projectId: 'p1', title: 'C1', updatedAt: 100 },
    { cascadeId: 'c2', projectId: 'p1', title: 'C2', updatedAt: 500 },
    { cascadeId: 'c3', projectId: 'p1', title: 'C3', updatedAt: 300 },
    { cascadeId: 'c4', projectId: 'p2', title: 'C4', updatedAt: 900 },
  ];

  // 1. 活跃模式：p2(900) 在 p1(500) 前；空工作区按 nativeOrder 兜底；t1 内 c2(500) 在 c1(100) 前
  const activeVm = buildSidebarViewModel({
    state: st,
    settings: createDefaultSettings(),
    projects,
    conversations,
  });
  assert.deepEqual(
    activeVm.projectsSection.spaces[0].projects.map((p) => p.id),
    ['p2', 'p1']
  );
  assert.deepEqual(
    activeVm.projectsSection.ungroupedProjects.map((p) => p.id),
    ['p-empty-1', 'p-empty-2']
  );

  // 2. 切入自由模式前冻结当前顺序
  const freezePatch = extractManualOrderSnapshot(activeVm);
  st = applyStatePatch(st, freezePatch).state;
  const freeSettings = { ...createDefaultSettings(), sorting: { mode: 'free', floatSpaces: false, floatProjects: false, floatTopics: false, floatConvs: false } };

  // 3. 即使 c1 更新时间飙升到 9999 且变为 unread，自由模式下不自动换位
  const updatedConvs = [
    ...conversations.map((c) => (c.cascadeId === 'c1' ? { ...c, updatedAt: 9999, unread: true, unreadAt: 9999 } : c)),
    { cascadeId: 'c-new', projectId: 'p1', title: 'New Conv', updatedAt: 12000 },
  ];
  const freeVm1 = buildSidebarViewModel({
    state: st,
    settings: freeSettings,
    projects,
    conversations: updatedConvs,
  });
  const p1Free = freeVm1.projectsSection.spaces[0].projects.find((p) => p.id === 'p1');
  assert.deepEqual(
    p1Free.topics[0].conversations.map((c) => c.id),
    ['c2', 'c1']
  );
  // 新增未分类会话 c-new 默认排在队尾
  assert.equal(p1Free.items[p1Free.items.length - 1].id, 'c-new');

  // 4. 自由模式下 Stick 与普通项双向转换 + 手动重排
  st = applyStatePatch(st, {
    type: 'reorderTopicConvs',
    scope: 'projects',
    projectId: 'p1',
    topicId: t1.meta.topic.id,
    stickedIds: ['c1'],
    normalIds: ['c2'],
  }).state;
  const freeVm2 = buildSidebarViewModel({ state: st, settings: freeSettings, projects, conversations: updatedConvs });
  const p1Free2 = freeVm2.projectsSection.spaces[0].projects.find((p) => p.id === 'p1');
  assert.deepEqual(
    p1Free2.topics[0].conversations.map((c) => `${c.id}:${c.sticked ? 'S' : 'N'}`),
    ['c1:S', 'c2:N']
  );

  // 5. 方案 A 上浮：将 p1 提到 s1 内工作区最顶部（非 Stick），上浮后依然可以被用户手动拖回底部
  st = applyStatePatch(st, {
    type: 'floatManualItems',
    projects: [{ spaceId: s1.meta.space.id, projectId: 'p1' }],
  }).state;
  const freeVm3 = buildSidebarViewModel({ state: st, settings: freeSettings, projects, conversations: updatedConvs });
  assert.deepEqual(
    freeVm3.projectsSection.spaces[0].projects.map((p) => p.id),
    ['p1', 'p2']
  );
});

test('native pinned isolation, restoration to original topic after unpin, and innermost-visible indicator propagation', () => {
  let st = createDefaultState();
  const sp = applyStatePatch(st, { type: 'createSpace', name: 'Core' }, 1000);
  st = sp.state;
  st = applyStatePatch(st, { type: 'assignProjectToSpace', projectId: 'p1', spaceId: sp.meta.space.id }).state;
  const tp = applyStatePatch(st, { type: 'createTopic', scope: 'projects', projectId: 'p1', name: 'Auth' }, 1000);
  st = tp.state;
  st = applyStatePatch(st, {
    type: 'assignConvToTopic',
    scope: 'projects',
    projectId: 'p1',
    convId: 'c1',
    topicId: tp.meta.topic.id,
  }).state;

  // Case 1: c1 is native Pinned -> moves to Pinned, does NOT propagate unread to Auth/p1/Core
  const vmPinned = buildSidebarViewModel({
    state: st,
    settings: createDefaultSettings(),
    projects: [{ id: 'p1', name: 'App' }],
    conversations: [{ cascadeId: 'c1', projectId: 'p1', title: 'Login', updatedAt: 2000, pinned: true, unread: true }],
  });
  assert.equal(vmPinned.pinned.items.length, 1);
  assert.equal(vmPinned.projectsSection.spaces[0].projects[0].topics[0].conversations.length, 0);
  assert.equal(vmPinned.projectsSection.spaces[0].status, 'idle');

  // Case 2: c1 is unpinned -> automatically returns to Auth topic; when all expanded, only conv row displays badge (not topic/project/space)
  const convUnpinned = [{ cascadeId: 'c1', projectId: 'p1', title: 'Login', updatedAt: 2000, pinned: false, running: true }];
  const vmExpanded = buildSidebarViewModel({
    state: st,
    settings: createDefaultSettings(),
    projects: [{ id: 'p1', name: 'App' }],
    conversations: convUnpinned,
  });
  const spaceExp = vmExpanded.projectsSection.spaces[0];
  const projExp = spaceExp.projects[0];
  const topicExp = projExp.topics[0];
  assert.equal(topicExp.conversations.length, 1);
  assert.equal(topicExp.displayIndicator.status, 'idle');
  assert.equal(projExp.displayIndicator.status, 'idle');
  assert.equal(spaceExp.displayIndicator.status, 'idle');

  // Case 3: Collapse topic -> propagates to topic row only
  st = applyStatePatch(st, { type: 'setCollapsed', targetType: 'topic', id: tp.meta.topic.id, collapsed: true }).state;
  const vmTopicCol = buildSidebarViewModel({
    state: st,
    settings: createDefaultSettings(),
    projects: [{ id: 'p1', name: 'App' }],
    conversations: convUnpinned,
  });
  assert.equal(vmTopicCol.projectsSection.spaces[0].projects[0].topics[0].displayIndicator.status, 'running');
  assert.equal(vmTopicCol.projectsSection.spaces[0].projects[0].displayIndicator.status, 'idle');

  // Case 4: Collapse space -> propagates up to space row
  st = applyStatePatch(st, { type: 'setCollapsed', targetType: 'space', id: sp.meta.space.id, collapsed: true }).state;
  const vmSpaceCol = buildSidebarViewModel({
    state: st,
    settings: createDefaultSettings(),
    projects: [{ id: 'p1', name: 'App' }],
    conversations: convUnpinned,
  });
  assert.equal(vmSpaceCol.projectsSection.spaces[0].displayIndicator.status, 'running');

  // Case 5: Manual unread on space clears upon expanding space
  st = applyStatePatch(st, { type: 'setManualUnread', targetType: 'space', id: sp.meta.space.id, unread: true }).state;
  assert.equal(st.projectsScope.spaces[0].manualUnread, true);
  st = applyStatePatch(st, { type: 'setCollapsed', targetType: 'space', id: sp.meta.space.id, collapsed: false }).state;
  assert.equal(st.projectsScope.spaces[0].manualUnread, false);
});

test('hidden archived topic stays hidden while archived convs exist, reappears if unarchived, auto-deletes when empty', () => {
  let st = createDefaultState();
  const tp = applyStatePatch(st, { type: 'createTopic', scope: 'projects', projectId: 'p1', name: 'Sprint' }, 1000);
  st = tp.state;
  const tid = tp.meta.topic.id;
  st = applyStatePatch(st, { type: 'assignConvToTopic', scope: 'projects', projectId: 'p1', convId: 'c1', topicId: tid }).state;
  st = applyStatePatch(st, { type: 'setTopicHidden', topicId: tid, hidden: true }).state;

  // c1 is archived (in allConvIds, not in visibleConvIds) -> topic stays hidden, not deleted
  st = applyStatePatch(st, {
    type: 'reconcileCatalog',
    fromHostCatalog: true,
    projectIds: ['p1'],
    visibleConvIds: ['c-other'],
    allConvIds: ['c-other', 'c1'],
    archivedConvIds: ['c1'],
  }).state;
  assert.equal(st.projectsScope.topicsByProject.p1.length, 1);
  assert.equal(st.projectsScope.topicsByProject.p1[0].hidden, true);

  // c1 is unarchived (appears in visibleConvIds) -> topic auto-unhides
  let unhidden = applyStatePatch(st, {
    type: 'reconcileCatalog',
    fromHostCatalog: true,
    projectIds: ['p1'],
    visibleConvIds: ['c-other', 'c1'],
    allConvIds: ['c-other', 'c1'],
    archivedConvIds: [],
  }).state;
  assert.equal(unhidden.projectsScope.topicsByProject.p1[0].hidden, false);

  // c1 permanently deleted while topic is hidden (not in allConvIds) -> topic auto-deleted
  const cleaned = applyStatePatch(st, {
    type: 'reconcileCatalog',
    fromHostCatalog: true,
    projectIds: ['p1'],
    visibleConvIds: ['c-other'],
    allConvIds: ['c-other'],
    archivedConvIds: [],
  }).state;
  assert.equal(cleaned.projectsScope.topicsByProject.p1, undefined);
});

test('Active Conversations Mode A (recent_pool) and Mode B (strict_remove) lifecycle', () => {
  const settingsA = createDefaultSettings();
  settingsA.activeConversations.mode = 'recent_pool';
  settingsA.activeConversations.maxItems = 2;

  // Step 1: c1 unread, c2 running
  let r1 = reconcileActivePool({
    prevPool: [],
    conversations: [
      { cascadeId: 'c1', title: 'One', unread: true, updatedAt: 100 },
      { cascadeId: 'c2', title: 'Two', running: true, updatedAt: 200 },
    ],
    activeCascadeId: 'c1',
    prevActiveCascadeId: '',
    settings: settingsA,
    nowMs: 1000,
  });
  assert.deepEqual(r1.visibleItems.map((x) => x.cascadeId), ['c1', 'c2']);

  // Step 2: c1 becomes read & unfocused (user switches to c3); c3 is waiting -> total 3 > max 2 -> c1 (read) evicted, active items kept!
  let r2 = reconcileActivePool({
    prevPool: r1.pool,
    conversations: [
      { cascadeId: 'c1', title: 'One', unread: false, updatedAt: 100 },
      { cascadeId: 'c2', title: 'Two', running: true, updatedAt: 200 },
      { cascadeId: 'c3', title: 'Three', waitingForConfirmation: true, updatedAt: 300 },
    ],
    activeCascadeId: 'c3',
    prevActiveCascadeId: 'c1',
    settings: settingsA,
    nowMs: 2000,
  });
  assert.deepEqual(r2.allItems.map((x) => x.cascadeId), ['c3', 'c2']);

  // Step 3: 3 active items with maxItems=2 -> none evicted, 1 collapsed into +1 more
  let r3 = reconcileActivePool({
    prevPool: r2.pool,
    conversations: [
      { cascadeId: 'c1', title: 'One', unread: true, updatedAt: 400 },
      { cascadeId: 'c2', title: 'Two', running: true, updatedAt: 200 },
      { cascadeId: 'c3', title: 'Three', waitingForConfirmation: true, updatedAt: 300 },
    ],
    activeCascadeId: 'c3',
    prevActiveCascadeId: 'c3',
    settings: settingsA,
    nowMs: 3000,
  });
  assert.equal(r3.allItems.length, 3);
  assert.equal(r3.visibleItems.length, 2);
  assert.equal(r3.hiddenCount, 1);

  // Mode B: strict_remove removes read & unfocused item immediately even when under maxItems
  const settingsB = createDefaultSettings();
  settingsB.activeConversations.mode = 'strict_remove';
  settingsB.activeConversations.maxItems = 5;
  let b1 = reconcileActivePool({
    prevPool: [],
    conversations: [{ cascadeId: 'c1', title: 'One', unread: true, updatedAt: 100 }],
    activeCascadeId: 'c1',
    prevActiveCascadeId: '',
    settings: settingsB,
    nowMs: 1000,
  });
  let b2 = reconcileActivePool({
    prevPool: b1.pool,
    conversations: [{ cascadeId: 'c1', title: 'One', unread: false, updatedAt: 100 }],
    activeCascadeId: 'c-other',
    prevActiveCascadeId: 'c1',
    settings: settingsB,
    nowMs: 2000,
  });
  assert.equal(b2.allItems.length, 0);
});
