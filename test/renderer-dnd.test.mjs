import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { bundleRendererSource } from '../src/cdp/bundle.mjs';
import {
  applyStatePatch,
  buildSidebarViewModel,
  createDefaultSettings,
  createDefaultState,
} from '../src/shared/tree-engine.mjs';

function loadBrowserModules() {
  const { source } = bundleRendererSource();
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Math,
    Date,
    Object,
    Array,
    Map,
    Set,
    JSON,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    Promise,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(source, sandbox);
  return sandbox.__AGY_LATTICE_MODS__;
}

const mods = loadBrowserModules();
const dnd = mods.dnd;
const hostMod = mods.host;

test('DnD evaluateDropTarget enforces cross-scope/cross-project guards and left-edge outdent', () => {
  const badScope = dnd.evaluateDropTarget(
    { kind: 'conv', id: 'c1', scope: 'projects', projectId: 'p1', topicId: '' },
    { kind: 'topic', id: 't-conv', scope: 'conversations', projectId: '' },
    { relY: 0.5, offsetX: 60 }
  );
  assert.equal(badScope.valid, false);
  assert.equal(badScope.reason, 'cross_scope');

  const badProj = dnd.evaluateDropTarget(
    { kind: 'conv', id: 'c1', scope: 'projects', projectId: 'p1', topicId: '' },
    { kind: 'topic', id: 't-p2', scope: 'projects', projectId: 'p2' },
    { relY: 0.5, offsetX: 60 }
  );
  assert.equal(badProj.valid, false);
  assert.equal(badProj.reason, 'cross_project');

  const okIntoTopic = dnd.evaluateDropTarget(
    { kind: 'conv', id: 'c1', scope: 'projects', projectId: 'p1', topicId: '' },
    { kind: 'topic', id: 't-p1', scope: 'projects', projectId: 'p1' },
    { relY: 0.5, offsetX: 60 }
  );
  assert.equal(okIntoTopic.valid, true);
  assert.equal(okIntoTopic.action, 'assignConvToTopic');
  assert.equal(okIntoTopic.topicId, 't-p1');

  const projOutdent = dnd.evaluateDropTarget(
    { kind: 'project', id: 'p1', scope: 'projects', spaceId: 'spc1' },
    { kind: 'space', id: 'spc1', scope: 'projects' },
    { relY: 0.5, offsetX: 12 }
  );
  assert.equal(projOutdent.valid, true);
  assert.equal(projOutdent.action, 'assignProjectToSpace');
  assert.equal(projOutdent.spaceId, null);
  assert.equal(projOutdent.pos, 'outdent');

  const mixedStickActive = dnd.evaluateDropTarget(
    { kind: 'conv', id: 'c1', scope: 'projects', projectId: 'p1', topicId: '', sticked: true },
    { kind: 'topic', id: 't1', scope: 'projects', projectId: 'p1', sticked: true },
    { relY: 0.15, offsetX: 60, sortingMode: 'active' }
  );
  assert.equal(mixedStickActive.valid, true);
  assert.equal(mixedStickActive.action, 'assignConvToTopic');

  const mixedFree = dnd.evaluateDropTarget(
    { kind: 'conv', id: 'c1', scope: 'projects', projectId: 'p1', topicId: '', sticked: true },
    { kind: 'topic', id: 't1', scope: 'projects', projectId: 'p1', sticked: true },
    { relY: 0.15, offsetX: 60, sortingMode: 'free' }
  );
  assert.equal(mixedFree.valid, true);
  assert.equal(mixedFree.action, 'reorderL3');
  assert.equal(mixedFree.pos, 'before');

  // 活跃模式禁止同级排序（Space / Topic / 同容器 Project / 同主题 Conv）
  assert.equal(
    dnd.evaluateDropTarget(
      { kind: 'space', id: 's1', scope: 'projects' },
      { kind: 'space', id: 's2', scope: 'projects' },
      { relY: 0.2, offsetX: 60, sortingMode: 'active' }
    ).valid,
    false
  );
  assert.equal(
    dnd.evaluateDropTarget(
      { kind: 'topic', id: 't1', scope: 'projects', projectId: 'p1', sticked: true },
      { kind: 'topic', id: 't2', scope: 'projects', projectId: 'p1', sticked: true },
      { relY: 0.2, offsetX: 60, sortingMode: 'active' }
    ).valid,
    false
  );
  assert.equal(
    dnd.evaluateDropTarget(
      { kind: 'project', id: 'p1', scope: 'projects', spaceId: 's1', sticked: true },
      { kind: 'project', id: 'p2', scope: 'projects', spaceId: 's1', sticked: true },
      { relY: 0.2, offsetX: 60, sortingMode: 'active' }
    ).valid,
    false
  );

  // 自由模式允许同级任意项排序及跨容器精准落点
  const freeSpace = dnd.evaluateDropTarget(
    { kind: 'space', id: 's1', scope: 'projects' },
    { kind: 'space', id: 's2', scope: 'projects' },
    { relY: 0.8, offsetX: 60, sortingMode: 'free' }
  );
  assert.equal(freeSpace.valid, true);
  assert.equal(freeSpace.action, 'reorderSpace');
  assert.equal(freeSpace.pos, 'after');

  const freeProjMove = dnd.evaluateDropTarget(
    { kind: 'project', id: 'p1', scope: 'projects', spaceId: 's1' },
    { kind: 'project', id: 'p2', scope: 'projects', spaceId: 's2' },
    { relY: 0.2, offsetX: 60, sortingMode: 'free' }
  );
  assert.equal(freeProjMove.valid, true);
  assert.equal(freeProjMove.action, 'reorderProjects');
  assert.equal(freeProjMove.isMove, true);
  assert.equal(freeProjMove.spaceId, 's2');
  assert.equal(freeProjMove.pos, 'before');
});

test('Drag hover auto-expand state machine expands collapsed container, collapses on leave, and restores on endDrag', async () => {
  const snapshots = [];
  const sm = dnd.createDragHoverStateMachine({
    expandDelayMs: 25,
    collapseDelayMs: 25,
    onChange: (set) => snapshots.push([...set]),
  });

  sm.beginDrag(['space:s1', 'topic:t1']);
  sm.hoverTarget('space:s1', ['space:s1']);
  await new Promise((r) => setTimeout(r, 45));
  assert.deepEqual([...sm.getTempExpandedIds()], ['space:s1']);

  sm.hoverTarget('', []);
  await new Promise((r) => setTimeout(r, 45));
  assert.deepEqual([...sm.getTempExpandedIds()], []);

  sm.hoverTarget('topic:t1', ['topic:t1']);
  await new Promise((r) => setTimeout(r, 45));
  assert.deepEqual([...sm.getTempExpandedIds()], ['topic:t1']);
  sm.endDrag();
  assert.deepEqual([...sm.getTempExpandedIds()], []);
  assert.ok(snapshots.length >= 3);
});

test('Host bridge isGroupByProjectsMode detects Group by Projects vs Recent view accurately', () => {
  let mockGroupBy = 'projects';
  const mockStore = {
    getState: () => ({ sidebar: { groupBy: mockGroupBy } }),
    subscribe: () => () => {},
  };
  const mockDoc = {
    querySelector: (sel) => (sel === hostMod.SIDEBAR_SEL ? { children: [] } : null),
    querySelectorAll: () => [],
  };
  const bridge = hostMod.createHostBridge({ win: {}, doc: mockDoc, hostStore: mockStore });

  assert.equal(bridge.isGroupByProjectsMode(), true);
  mockGroupBy = 'recent';
  assert.equal(bridge.isGroupByProjectsMode(), false);
  bridge.dispose();
});

test('Search filtering temporarily expands collapsed Space, Project, and Topic without mutating persisted state', () => {
  let st = createDefaultState();
  const sp = applyStatePatch(st, { type: 'createSpace', name: 'Collapsed Space' }, 1000);
  st = sp.state;
  st = applyStatePatch(st, { type: 'assignProjectToSpace', projectId: 'p1', spaceId: sp.meta.space.id }).state;
  const tp = applyStatePatch(st, { type: 'createTopic', scope: 'projects', projectId: 'p1', name: 'Hidden Topic' }, 1000);
  st = tp.state;
  st = applyStatePatch(st, {
    type: 'assignConvToTopic',
    scope: 'projects',
    projectId: 'p1',
    convId: 'c1',
    topicId: tp.meta.topic.id,
  }).state;

  // Collapse Space, Project, and Topic
  st = applyStatePatch(st, { type: 'setCollapsed', targetType: 'space', id: sp.meta.space.id, collapsed: true }).state;
  st = applyStatePatch(st, { type: 'setCollapsed', targetType: 'project', id: 'p1', collapsed: true }).state;
  st = applyStatePatch(st, { type: 'setCollapsed', targetType: 'topic', id: tp.meta.topic.id, collapsed: true }).state;

  const vmSearch = buildSidebarViewModel({
    state: st,
    settings: createDefaultSettings(),
    projects: [{ id: 'p1', name: 'App' }],
    conversations: [{ cascadeId: 'c1', projectId: 'p1', title: 'Fix OAuth Callback', updatedAt: 2000 }],
    searchQuery: 'oauth',
  });

  const spNode = vmSearch.projectsSection.spaces[0];
  const prNode = spNode.projects[0];
  const tpNode = prNode.topics[0];
  assert.equal(spNode.effectiveCollapsed, false);
  assert.equal(prNode.effectiveCollapsed, false);
  assert.equal(tpNode.effectiveCollapsed, false);
  assert.equal(tpNode.conversations.length, 1);

  // Persisted collapsed state remains true untouched!
  assert.equal(st.projectsScope.spaces[0].collapsed, true);
  assert.equal(st.projectsScope.projectMeta.p1.collapsed, true);
  assert.equal(st.projectsScope.topicsByProject.p1[0].collapsed, true);
});

test('Host bridge excludes sidecar/plugin projects & Outside of Project, routing standalone conversations to L0 Conversations', () => {
  const mockServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [
            {
              id: 'e0070e64-da40-4324-89c2-204134f048a6',
              name: 'agy-lattice',
              projectResources: { resources: [{ folderUri: 'file:///d%3A/Code/Projects/agy-lattice' }] },
            },
            {
              id: '48fe8d28-501e-4f20-9344-49d23706226e',
              name: 'agy-lattice/lattice',
              projectResources: {},
              sidecar: { sidecarId: 'agy-lattice/lattice' },
            },
            {
              id: '7484cd97-47b5-4e69-9f01-434645c6a211',
              name: 'agy-paw-pace/paw-pace',
              projectResources: {},
              sidecar: { sidecarId: 'agy-paw-pace/paw-pace' },
            },
            {
              id: '7ed05652-0e17-4c62-9a5c-b71a8fa1241c',
              name: 'gemini-neko-cockpit/neko-cockpit',
              projectResources: {},
              sidecar: { sidecarId: 'gemini-neko-cockpit/neko-cockpit' },
            },
            {
              id: 'outside-of-project',
              name: 'Outside of Project',
              projectResources: {},
            },
          ],
        },
      },
    },
  };
  const mockStore = {
    getState: () => ({
      trajectorySummaries: {
        summaries: {
          '2231b208-1173-4a72-99b6-2cbdc8414a3f': {
            summary: 'Standalone chat',
            projectId: 'outside-of-project',
            lastModifiedTime: '2026-12-20T10:00:00Z',
          },
          'aaaaaaaa-1111-4444-8888-bbbbbbbbbbbb': {
            summary: 'Workspace chat',
            trajectoryMetadata: { projectId: 'e0070e64-da40-4324-89c2-204134f048a6' },
            lastModifiedTime: '2026-12-20T11:00:00Z',
          },
        },
      },
    }),
    subscribe: () => () => {},
  };
  const mockDoc = {
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  const bridge = hostMod.createHostBridge({
    win: {},
    doc: mockDoc,
    hostStore: mockStore,
    hostServices: mockServices,
  });

  const { projects } = bridge.readProjects();
  assert.deepEqual(
    Array.from(projects, (p) => p.name),
    ['agy-lattice']
  );

  const { visibleConversations } = bridge.readConversations(projects, 'Untitled');
  const standalone = visibleConversations.find((c) => c.cascadeId === '2231b208-1173-4a72-99b6-2cbdc8414a3f');
  const inProj = visibleConversations.find((c) => c.cascadeId === 'aaaaaaaa-1111-4444-8888-bbbbbbbbbbbb');
  assert.equal(standalone.projectId, '');
  assert.equal(inProj.projectId, 'e0070e64-da40-4324-89c2-204134f048a6');

  const vm = buildSidebarViewModel({
    state: createDefaultState(),
    settings: createDefaultSettings(),
    projects,
    conversations: visibleConversations,
  });
  assert.equal(vm.projectsSection.ungroupedProjects.length, 1);
  assert.equal(vm.projectsSection.ungroupedProjects[0].name, 'agy-lattice');
  assert.equal(vm.conversationsSection.items.length, 1);
  assert.equal(vm.conversationsSection.items[0].cascadeId, '2231b208-1173-4a72-99b6-2cbdc8414a3f');
  bridge.dispose();
});

test('L0 root section labels match native Antigravity sidebar (Pinned, Projects, Conversations) in both zh-CN and en', () => {
  assert.equal(mods.i18n.t('section.pinned', null, 'zh-CN'), 'Pinned');
  assert.equal(mods.i18n.t('section.projects', null, 'zh-CN'), 'Projects');
  assert.equal(mods.i18n.t('section.conversations', null, 'zh-CN'), 'Conversations');
  assert.equal(mods.i18n.t('section.pinned', null, 'en'), 'Pinned');
  assert.equal(mods.i18n.t('section.projects', null, 'en'), 'Projects');
  assert.equal(mods.i18n.t('section.conversations', null, 'en'), 'Conversations');
});

function createMiniDom() {
  class MiniEl {
    constructor(tag) {
      this.tagName = String(tag || 'div').toUpperCase();
      this.nodeType = 1;
      this.attrs = new Map();
      this.children = [];
      this.parentNode = null;
      this.textContent = '';
      this.listeners = new Map();
      this.style = {};
      this.classList = {
        add: (...names) => {
          const cur = new Set(String(this.className || '').split(/\s+/).filter(Boolean));
          for (const n of names) cur.add(n);
          this.className = [...cur].join(' ');
        },
        remove: (...names) => {
          const cur = new Set(String(this.className || '').split(/\s+/).filter(Boolean));
          for (const n of names) cur.delete(n);
          this.className = [...cur].join(' ');
        },
      };
    }
    get id() {
      return this.attrs.get('id') || '';
    }
    set id(v) {
      this.attrs.set('id', String(v));
    }
    get className() {
      return this.attrs.get('class') || '';
    }
    set className(v) {
      this.attrs.set('class', String(v));
    }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
    }
    getAttribute(k) {
      return this.attrs.has(k) ? this.attrs.get(k) : null;
    }
    get parentElement() {
      return this.parentNode;
    }
    get previousSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.children.indexOf(this);
      return idx > 0 ? this.parentNode.children[idx - 1] : null;
    }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.children.indexOf(this);
      return idx >= 0 && idx + 1 < this.parentNode.children.length ? this.parentNode.children[idx + 1] : null;
    }
    removeAttribute(k) {
      this.attrs.delete(k);
    }
    appendChild(child) {
      if (!child) return child;
      if (child.parentNode) child.remove();
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    insertBefore(child, ref) {
      if (!child) return child;
      if (child.parentNode) child.remove();
      child.parentNode = this;
      const idx = ref ? this.children.indexOf(ref) : -1;
      if (idx >= 0) this.children.splice(idx, 0, child);
      else this.children.unshift(child);
      return child;
    }
    replaceChildren(...nodes) {
      for (const c of this.children) c.parentNode = null;
      this.children = [];
      for (const n of nodes) this.appendChild(n);
    }
    replaceWith(node) {
      if (!this.parentNode) return;
      const p = this.parentNode;
      const idx = p.children.indexOf(this);
      if (idx >= 0) {
        if (node.parentNode) node.remove();
        node.parentNode = p;
        p.children.splice(idx, 1, node);
        this.parentNode = null;
      }
    }
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.children.indexOf(this);
      if (idx >= 0) this.parentNode.children.splice(idx, 1);
      this.parentNode = null;
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    removeEventListener(type, fn) {
      const list = this.listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    }
    click(extra = {}) {
      const ev = { preventDefault() {}, stopPropagation() {}, target: this, currentTarget: this, detail: 1, clientX: 20, clientY: 20, ...extra };
      for (const fn of [...(this.listeners.get('click') || [])]) fn(ev);
    }
    dispatchEvent(type, extra = {}) {
      const ev = { type, preventDefault() {}, stopPropagation() {}, target: this, currentTarget: this, ...extra };
      for (const fn of [...(this.listeners.get(type) || [])]) fn(ev);
    }
    focus() {
      this._focused = true;
      doc.activeElement = this;
    }
    select() {
      this._selected = true;
    }
    contains(node) {
      let cur = node;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    matches(sel) {
      const combo = sel.match(/^\.([^.[\]]+)\[([^=\]]+)="([^"]*)"\]$/);
      if (combo) {
        return this.className.split(/\s+/).includes(combo[1]) && this.getAttribute(combo[2]) === combo[3];
      }
      const tagAttr = sel.match(/^([a-zA-Z][a-zA-Z0-9_-]*)\[([^=\]]+)(?:="([^"]*)")?\]$/);
      if (tagAttr) {
        const [, tag, k, v] = tagAttr;
        if (this.tagName !== tag.toUpperCase()) return false;
        return v === undefined ? this.attrs.has(k) : this.getAttribute(k) === v;
      }
      if (sel.startsWith('#')) return this.id === sel.slice(1);
      if (sel.startsWith('.')) return this.className.split(/\s+/).includes(sel.slice(1));
      if (/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(sel)) return this.tagName === sel.toUpperCase();
      const attrMatch = sel.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
      if (attrMatch) {
        const [, k, v] = attrMatch;
        return v === undefined ? this.attrs.has(k) : this.getAttribute(k) === v;
      }
      return false;
    }
    closest(sel) {
      let cur = this;
      while (cur) {
        if (cur.matches(sel)) return cur;
        cur = cur.parentNode;
      }
      return null;
    }
    findAll(pred, out = []) {
      for (const c of this.children) {
        if (pred(c)) out.push(c);
        c.findAll(pred, out);
      }
      return out;
    }
    querySelector(sel) {
      return this.findAll((el) => el.matches(sel))[0] || null;
    }
    querySelectorAll(sel) {
      return this.findAll((el) => el.matches(sel));
    }
  }

  const head = new MiniEl('head');
  const body = new MiniEl('body');
  const sidebar = new MiniEl('div');
  sidebar.setAttribute('data-testid', 'conversation-list-sidebar');
  body.appendChild(sidebar);
  const documentElement = new MiniEl('html');
  documentElement.appendChild(head);
  documentElement.appendChild(body);

  const docListeners = new Map();
  const doc = {
    head,
    body,
    documentElement,
    activeElement: body,
    hidden: false,
    hasFocus: () => true,
    createElement: (tag) => new MiniEl(tag),
    createElementNS: (_ns, tag) => new MiniEl(tag),
    getElementById: (id) => documentElement.findAll((el) => el.id === id)[0] || null,
    querySelector: (sel) => documentElement.querySelector(sel),
    querySelectorAll: (sel) => documentElement.querySelectorAll(sel),
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener: (type, fn) => {
      const list = docListeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent: (type, extra = {}) => {
      const ev = { type, preventDefault() {}, stopPropagation() {}, target: body, ...extra };
      for (const fn of [...(docListeners.get(type) || [])]) fn(ev);
    },
  };
  return { doc, sidebar };
}

test('Topic row hides leading topic icon and replaces hover archive button with new-conversation plus that assigns new chat to topic', () => {
  const { doc } = createMiniDom();
  let pathname = '/c/c-existing';
  const navCalls = [];
  const bridgeMessages = [];

  let summaries = {
    'c-existing': {
      summary: 'Old chat',
      projectId: 'p1',
      lastModifiedTime: '2026-12-20T10:00:00Z',
    },
  };

  let initState = createDefaultState();
  const tpProj = applyStatePatch(
    initState,
    { type: 'createTopic', scope: 'projects', projectId: 'p1', name: 'Feature A' },
    1000
  );
  initState = applyStatePatch(tpProj.state, {
    type: 'setCollapsed',
    targetType: 'topic',
    id: tpProj.meta.topic.id,
    collapsed: true,
  }).state;
  const tpConv = applyStatePatch(
    initState,
    { type: 'createTopic', scope: 'conversations', name: 'Inbox Topic' },
    1000
  );
  initState = tpConv.state;

  const win = {
    document: doc,
    location: {
      get pathname() {
        return pathname;
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {},
  };

  const mockServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [{ id: 'p1', name: 'Project One', projectResources: {} }],
        },
      },
    },
  };
  const mockStore = {
    getState: () => ({
      sidebar: { groupBy: 'projects' },
      trajectorySummaries: { summaries },
    }),
    subscribe: () => () => {},
  };
  const mockRouter = {
    navigate: (arg) => {
      navCalls.push(arg);
      if (arg?.to === '/') pathname = '/';
      else if (arg?.to === '/c/$cascadeId') pathname = `/c/${arg.params.cascadeId}`;
      return true;
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    boot: { initialPayload: { state: initState, settings: createDefaultSettings() } },
    hostStore: mockStore,
    hostServices: mockServices,
    hostRouter: mockRouter,
    sendBridge: (raw) => bridgeMessages.push(JSON.parse(raw)),
  });

  const topicRows = doc.querySelectorAll('.lt-row-topic');
  assert.equal(topicRows.length, 2);

  // 1. 取消主题前面的图标（.lt-icon 不再存在），仅保留展开箭头与文字
  for (const row of topicRows) {
    assert.equal(row.querySelector('.lt-icon'), null);
    assert.ok(row.querySelector('.lt-chev'));
    assert.ok(row.querySelector('.lt-row-title'));
  }

  // 2. 主题悬浮按钮从左至右为「更多」与「新建对话（+）」，不再有归档按钮
  const projTopicRow = topicRows.find((r) => r.getAttribute('data-lt-id') === tpProj.meta.topic.id);
  const actionBtns = projTopicRow.querySelectorAll('.lt-icon-btn');
  assert.equal(actionBtns.length, 2);
  assert.equal(actionBtns[0].getAttribute('title'), 'More options');
  assert.equal(actionBtns[1].getAttribute('title'), 'New Conversation');

  // 校验 L2 工作区悬浮按钮从左至右顺序：更多、查看关系图谱、新建主题、新建会话
  const projRow = doc.querySelector('.lt-row-project');
  assert.deepEqual(
    projRow.querySelectorAll('.lt-icon-btn').map((b) => b.getAttribute('title')),
    ['More options', 'View Relation Graph', 'New Topic', 'New Conversation']
  );

  // 3. 点击项目内主题的「+」 -> 导航到该项目新建对话页，新对话创建后自动归入该主题并展开
  actionBtns[1].click();
  assert.deepEqual(JSON.parse(JSON.stringify(navCalls.at(-1))), { to: '/', search: { project: 'p1' } });
  client.render(); // 模拟到达新建对话页 `/`

  summaries = {
    ...summaries,
    'c-new-proj': {
      summary: 'Created inside Feature A',
      projectId: 'p1',
      lastModifiedTime: '2026-12-20T12:00:00Z',
    },
  };
  pathname = '/c/c-new-proj';
  client.render();

  const dbg1 = client.getDebugState();
  assert.equal(dbg1.state.projectsScope.convToTopic['c-new-proj'], tpProj.meta.topic.id);
  assert.equal(dbg1.state.projectsScope.topicsByProject.p1[0].collapsed, false);
  assert.equal(dbg1.pendingNewConvTopic, null);
  assert.ok(
    bridgeMessages.some(
      (m) =>
        m.type === 'patch' &&
        m.payload?.type === 'assignConvToTopic' &&
        m.payload.convId === 'c-new-proj' &&
        m.payload.topicId === tpProj.meta.topic.id
    )
  );

  // 4. 点击 Conversations 独立区主题的「+」 -> 导航到 `/` 并把独立新对话归入该主题
  const convTopicRow = doc
    .querySelectorAll('.lt-row-topic')
    .find((r) => r.getAttribute('data-lt-id') === tpConv.meta.topic.id);
  convTopicRow.querySelectorAll('.lt-icon-btn')[1].click();
  assert.deepEqual(JSON.parse(JSON.stringify(navCalls.at(-1))), { to: '/' });
  client.render();

  summaries = {
    ...summaries,
    'c-new-standalone': {
      summary: 'Standalone in topic',
      projectId: 'outside-of-project',
      lastModifiedTime: '2026-12-20T12:05:00Z',
    },
  };
  pathname = '/c/c-new-standalone';
  client.render();

  assert.equal(client.getDebugState().state.conversationsScope.convToTopic['c-new-standalone'], tpConv.meta.topic.id);

  // 5. 点击主题「+」后如果中途切回已有对话，自动取消待归属状态，后续新建的对话不会被误归属
  const projTopicRow2 = doc
    .querySelectorAll('.lt-row-topic')
    .find((r) => r.getAttribute('data-lt-id') === tpProj.meta.topic.id);
  projTopicRow2.querySelectorAll('.lt-icon-btn')[0].click();
  client.render(); // `/`
  pathname = '/c/c-existing';
  client.render(); // 切回旧对话
  assert.equal(client.getDebugState().pendingNewConvTopic, null);

  summaries = {
    ...summaries,
    'c-later-unrelated': {
      summary: 'Unrelated chat',
      projectId: 'p1',
      lastModifiedTime: '2026-12-20T12:10:00Z',
    },
  };
  pathname = '/c/c-later-unrelated';
  client.render();
  assert.equal(client.getDebugState().state.projectsScope.convToTopic['c-later-unrelated'], undefined);

  client.teardown();
});

test('Conversation inline rename works on first attempt via double-click (even across DOM re-render) and via context menu', async () => {
  const { doc } = createMiniDom();
  let pathname = '/c/c-other';
  const renamedCalls = [];
  let storeListener = null;

  const summaries = {
    'c-other': {
      summary: 'Other Chat',
      projectId: 'p1',
      lastModifiedTime: '2026-12-20T10:00:00Z',
    },
    'c-target': {
      summary: 'Original Title',
      projectId: 'p1',
      lastModifiedTime: '2026-12-20T11:00:00Z',
    },
  };

  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: {
      get pathname() {
        return pathname;
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {},
  };

  const mockServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [{ id: 'p1', name: 'Project One', projectResources: {} }],
        },
      },
    },
  };
  const mockStore = {
    getState: () => ({
      sidebar: { groupBy: 'projects' },
      trajectorySummaries: { summaries },
    }),
    subscribe: (fn) => {
      storeListener = fn;
      return () => {
        storeListener = null;
      };
    },
  };
  const mockRouter = {
    navigate: (arg) => {
      if (arg?.to === '/c/$cascadeId') {
        pathname = `/c/${arg.params.cascadeId}`;
        // 模拟宿主导航后同步触发 store 更新 -> 整树重绘
        storeListener?.();
      }
      return true;
    },
  };
  const mockClient = {
    updateConversationAnnotations: async (cid, ann, flag) => {
      renamedCalls.push({ cid, ann, flag });
      if (ann?.title && summaries[cid]) summaries[cid].summary = ann.title;
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    boot: { initialPayload: { state: createDefaultState(), settings: createDefaultSettings() } },
    hostStore: mockStore,
    hostServices: mockServices,
    hostRouter: mockRouter,
    hostClient: mockClient,
    sendBridge: () => {},
  });

  // 场景 1：首次双击未选中的会话行（第 1 次点击会触发导航并重绘替换旧 DOM）
  const firstRow = doc.querySelector('.lt-row-conv[data-lt-id="c-target"]');
  assert.ok(firstRow);
  const firstBtn = firstRow.querySelector('.lt-row-btn');
  firstBtn.click({ detail: 1, clientX: 40, clientY: 60 });

  // 验证第 1 次点击切换会话时原地复用同一行 DOM 与右侧操作区（不销毁重建，防止图标闪烁）
  const afterClickRow = doc.querySelector('.lt-row-conv[data-lt-id="c-target"]');
  assert.ok(afterClickRow);
  assert.equal(afterClickRow, firstRow);
  assert.equal(afterClickRow.getAttribute('data-selected'), '1');

  // 紧接着第 2 次点击落在同一 btn 上（模拟常规双击间隔）
  const rebuiltBtn = afterClickRow.querySelector('.lt-row-btn');
  rebuiltBtn.click({ detail: 1, clientX: 41, clientY: 60 });

  const inp1 = afterClickRow.querySelector('.lt-inline-input');
  assert.ok(inp1, 'First double-click should open inline rename input smoothly');
  assert.equal(afterClickRow.getAttribute('data-editing'), '1');
  assert.equal(inp1._focused, true);
  assert.equal(inp1._selected, true);

  // 模拟宿主路由切焦导致初始保护窗内瞬时 blur：不应提前关闭输入框
  doc.activeElement = doc.body;
  inp1.dispatchEvent('blur');
  assert.equal(afterClickRow.getAttribute('data-editing'), '1');
  assert.ok(afterClickRow.querySelector('.lt-inline-input'));

  // 修改标题并回车提交
  inp1.value = 'Renamed Via DblClick';
  inp1.dispatchEvent('keydown', { key: 'Enter' });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(renamedCalls.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(renamedCalls[0])), {
    cid: 'c-target',
    ann: { title: 'Renamed Via DblClick' },
    flag: true,
  });

  // 场景 2：点击「更多」菜单 -> 期间触发重绘（应被菜单态暂缓，不破坏 rowEl）-> 点击「重命名」首次即进入编辑
  const rowAfterDbl = doc.querySelector('.lt-row-conv[data-lt-id="c-target"]');
  const moreBtn = rowAfterDbl.querySelectorAll('.lt-icon-btn')[1];
  moreBtn.click();
  // 模拟菜单打开期间定时轮询触发 render
  client.render();
  assert.equal(doc.querySelector('.lt-row-conv[data-lt-id="c-target"]'), rowAfterDbl);

  const menuItems = doc.querySelectorAll('.lt-popup-item');
  const renameMenuBtn = menuItems.find((b) => b.querySelector('.lt-popup-label')?.textContent === 'Rename');
  assert.ok(renameMenuBtn, 'Rename menu item should exist');
  renameMenuBtn.click();

  const inp2 = rowAfterDbl.querySelector('.lt-inline-input');
  assert.ok(inp2, 'First menu Rename click should open inline rename input');
  assert.equal(rowAfterDbl.getAttribute('data-editing'), '1');
  assert.equal(inp2._focused, true);
  assert.equal(inp2._selected, true);

  // 用户主动点击外部后再触发 blur -> 正常提交
  inp2.value = 'Renamed Via Menu';
  doc.dispatchEvent('pointerdown', { target: doc.body });
  inp2.dispatchEvent('blur');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(renamedCalls.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(renamedCalls[1])), {
    cid: 'c-target',
    ann: { title: 'Renamed Via Menu' },
    flag: true,
  });

  client.teardown();
});

test('Conversation inline rename updates UI immediately via optimistic title and rolls back on RPC failure', async () => {
  const { doc } = createMiniDom();
  let resolveRpc = null;
  let rejectRpc = null;
  const summaries = {
    'c-target': {
      summary: 'Old Name',
      projectId: 'p1',
      lastModifiedTime: '2026-12-20T11:00:00Z',
    },
  };

  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: { pathname: '/c/c-target' },
    addEventListener: () => {},
    removeEventListener: () => {},
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {},
  };

  const mockServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [{ id: 'p1', name: 'Project One', projectResources: {} }],
        },
      },
    },
  };
  const mockStore = {
    getState: () => ({
      sidebar: { groupBy: 'projects' },
      trajectorySummaries: { summaries },
    }),
    subscribe: () => () => {},
  };
  const mockClient = {
    updateConversationAnnotations: () =>
      new Promise((resolve, reject) => {
        resolveRpc = resolve;
        rejectRpc = reject;
      }),
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    boot: { initialPayload: { state: createDefaultState(), settings: createDefaultSettings() } },
    hostStore: mockStore,
    hostServices: mockServices,
    hostClient: mockClient,
    sendBridge: () => {},
  });

  const getTitle = () =>
    doc.querySelector('.lt-row-conv[data-lt-id="c-target"]')?.querySelector('.lt-row-title')?.textContent;
  assert.equal(getTitle(), 'Old Name');

  // 1. 打开重命名并回车提交：在 RPC 未完成且宿主 store 未更新时，UI 应同步立即显示新名称
  const row1 = doc.querySelector('.lt-row-conv[data-lt-id="c-target"]');
  row1.querySelectorAll('.lt-icon-btn')[1].click();
  doc.querySelectorAll('.lt-popup-item').find((b) => b.querySelector('.lt-popup-label')?.textContent === 'Rename').click();
  const inp1 = row1.querySelector('.lt-inline-input');
  inp1.value = 'Instant New Name';
  inp1.dispatchEvent('keydown', { key: 'Enter' });

  assert.equal(getTitle(), 'Instant New Name', 'Title should update synchronously before RPC resolves');

  // 期间即使触发额外重绘（宿主 store 仍是旧标题），也不应闪回旧名称
  client.render();
  assert.equal(getTitle(), 'Instant New Name', 'Intermediate render should not revert to stale host title');

  // RPC 完成但宿主 store 仍滞后时，继续保持乐观标题
  resolveRpc();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(getTitle(), 'Instant New Name');

  // 宿主后续同步完成后，正常承接宿主最新标题
  summaries['c-target'].summary = 'Instant New Name';
  client.render();
  assert.equal(getTitle(), 'Instant New Name');

  // 2. RPC 失败时，应回滚为宿主当前真实标题
  const row2 = doc.querySelector('.lt-row-conv[data-lt-id="c-target"]');
  row2.querySelectorAll('.lt-icon-btn')[1].click();
  doc.querySelectorAll('.lt-popup-item').find((b) => b.querySelector('.lt-popup-label')?.textContent === 'Rename').click();
  const inp2 = row2.querySelector('.lt-inline-input');
  inp2.value = 'Will Fail Name';
  inp2.dispatchEvent('keydown', { key: 'Enter' });

  assert.equal(getTitle(), 'Will Fail Name');
  rejectRpc(new Error('network error'));
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(getTitle(), 'Instant New Name', 'Failed rename RPC should roll back to host title');

  client.teardown();
});

test('Switching conversations preserves row and right-side actions DOM in-place without flicker', () => {
  assert.ok(
    !mods.styles.LATTICE_CSS.includes('.lt-row:focus-within .lt-row-actions') &&
      !mods.styles.LATTICE_CSS.includes('.lt-row:focus-within .lt-row-meta'),
    'Row hover/actions CSS should not use :focus-within which flickers on mouse click focus transfer'
  );
  assert.ok(
    mods.styles.LATTICE_CSS.includes('.lt-row:has(:focus-visible) .lt-row-actions'),
    'Row actions CSS should preserve keyboard accessibility via :has(:focus-visible)'
  );

  const { doc } = createMiniDom();
  let pathname = '/c/c-1';
  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: {
      get pathname() {
        return pathname;
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {},
  };

  const summaries = {
    'c-1': {
      summary: 'First Chat',
      trajectoryMetadata: { projectId: 'p1' },
      lastModifiedTime: '2026-12-20T10:00:00Z',
      annotations: { markedAsUnread: true },
    },
    'c-2': {
      summary: 'Second Chat',
      trajectoryMetadata: { projectId: 'p1' },
      lastModifiedTime: '2026-12-20T10:05:00Z',
      annotations: { markedAsUnread: true },
    },
  };
  let storeListener = null;
  const mockServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [{ id: 'p1', name: 'Workspace', projectResources: {} }],
        },
      },
    },
  };
  const mockStore = {
    getState: () => ({ sidebar: { groupBy: 'projects' }, trajectorySummaries: { summaries } }),
    subscribe: (fn) => {
      storeListener = fn;
      return () => {
        storeListener = null;
      };
    },
  };
  const mockRouter = {
    navigate: (arg) => {
      if (arg?.to === '/c/$cascadeId') {
        pathname = `/c/${arg.params.cascadeId}`;
        storeListener?.();
      }
      return true;
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    boot: { initialPayload: { state: createDefaultState(), settings: createDefaultSettings() } },
    hostStore: mockStore,
    hostServices: mockServices,
    hostRouter: mockRouter,
    hostClient: {},
    sendBridge: () => {},
  });

  const rootEl = doc.getElementById('agy-lattice-root');
  const activeEl = doc.getElementById('agy-lattice-active-root');
  assert.ok(rootEl && activeEl);

  const mainRow1Before = rootEl.querySelector('.lt-row-conv[data-lt-id="c-1"]');
  const mainRow2Before = rootEl.querySelector('.lt-row-conv[data-lt-id="c-2"]');
  const mainActions2Before = mainRow2Before.querySelector('.lt-row-actions');
  const activeRow2Before = activeEl.querySelector('.lt-row-conv[data-lt-id="c-2"]');
  const activeActions2Before = activeRow2Before.querySelector('.lt-row-actions');

  assert.equal(mainRow1Before.getAttribute('data-selected'), '1');
  assert.equal(mainRow2Before.getAttribute('data-selected'), '0');

  // 点击切换到 c-2，并模拟宿主连续多次状态推送与轮询重绘
  mainRow2Before.querySelector('.lt-row-btn').click({ detail: 1, clientX: 20, clientY: 20 });
  summaries['c-2'].annotations.markedAsUnread = false;
  client.render();
  client.render();

  const mainRow1After = rootEl.querySelector('.lt-row-conv[data-lt-id="c-1"]');
  const mainRow2After = rootEl.querySelector('.lt-row-conv[data-lt-id="c-2"]');
  const mainActions2After = mainRow2After.querySelector('.lt-row-actions');
  const activeRow2After = doc.getElementById('agy-lattice-active-root').querySelector('.lt-row-conv[data-lt-id="c-2"]');
  const activeActions2After = activeRow2After.querySelector('.lt-row-actions');

  // 主树与活跃区的行节点及右侧操作图标区必须为同一 DOM 实例
  assert.equal(mainRow1After, mainRow1Before);
  assert.equal(mainRow2After, mainRow2Before);
  assert.equal(mainActions2After, mainActions2Before);
  assert.equal(activeRow2After, activeRow2Before);
  assert.equal(activeActions2After, activeActions2Before);

  // 选中态与未读态正确原地更新
  assert.equal(mainRow1After.getAttribute('data-selected'), '0');
  assert.equal(mainRow2After.getAttribute('data-selected'), '1');
  assert.equal(mainRow2After.getAttribute('data-unread'), '0');
  assert.equal(activeRow2After.getAttribute('data-selected'), '1');

  client.teardown();
});

test('Context menu uses native agy-overlay / agy-overlay-item / div[role="separator"] DOM, :where() CSS fallbacks, and keyboard/highlight sync', () => {
  const { doc } = createMiniDom();
  const win = { innerWidth: 1280, innerHeight: 800 };
  const manager = mods.ui.createMenuManager(win, doc);
  const clicked = [];

  const menuEl = manager.open(
    { left: 40, right: 60, top: 40, bottom: 60 },
    [
      { icon: 'edit', label: 'Rename', onClick: () => clicked.push('rename') },
      { sep: true },
      { icon: 'trash', label: 'Delete', danger: true, onClick: () => clicked.push('delete') },
      { icon: 'copy', label: 'Disabled Action', disabled: true, onClick: () => clicked.push('disabled') },
    ]
  );

  assert.ok(menuEl);
  assert.equal(menuEl.tagName, 'DIV');
  assert.equal(menuEl.getAttribute('role'), 'menu');
  assert.ok(menuEl.className.includes('agy-overlay'));
  assert.ok(menuEl.className.includes('surface-glass'));
  assert.ok(menuEl.className.includes('min-w-[180px]'));
  assert.ok(menuEl.className.includes('fixed'));

  const sepEl = menuEl.querySelector('[role="separator"]');
  assert.ok(sepEl, 'Separator must use div[role="separator"] to match native menu');
  assert.equal(sepEl.tagName, 'DIV');
  assert.ok(sepEl.className.includes('h-px bg-border my-1 -mx-1'));

  const items = menuEl.querySelectorAll('.lt-popup-item');
  assert.equal(items.length, 3);
  assert.equal(items[0].tagName, 'DIV');
  assert.equal(items[0].getAttribute('role'), 'menuitem');
  assert.ok(items[0].className.includes('agy-overlay-item'));
  assert.equal(items[0].querySelector('.lt-popup-icon')?.getAttribute('data-icon'), '1');

  // 禁用项设置 aria-disabled + data-disabled 且点击不触发
  assert.equal(items[2].getAttribute('aria-disabled'), 'true');
  assert.equal(items[2].getAttribute('data-disabled'), '');
  items[2].click();
  assert.deepEqual(clicked, []);

  // 悬停同步原生 data-highlighted 属性，回车键激活菜单项
  items[0].dispatchEvent('pointerenter');
  assert.equal(items[0].getAttribute('data-highlighted'), '');
  items[0].dispatchEvent('keydown', { key: 'Enter' });
  assert.deepEqual(clicked, ['rename']);

  // CSS 基础外观样式包裹在零权重 :where() 中，绝不覆盖宿主原生类
  assert.ok(mods.styles.LATTICE_CSS.includes(':where(.lt-popup)'));
  assert.ok(mods.styles.LATTICE_CSS.includes(':where(.lt-popup-item)'));
  assert.ok(mods.styles.LATTICE_CSS.includes(':where(.lt-popup-sep)'));

  manager.closeAll();
});

test('Host bridge samples native menu computed styles, caches per theme mode, and clears cache on theme switch', () => {
  const { doc } = createMiniDom();
  const cssVars = new Map();
  doc.documentElement.style = {
    setProperty: (k, v) => cssVars.set(k, v),
    removeProperty: (k) => cssVars.delete(k),
  };
  doc.documentElement.setAttribute('data-ag-cs-theme', 'light');

  const storage = new Map();
  const nativeMenu = doc.createElement('div');
  nativeMenu.setAttribute('data-testid', 'context-menu-popup');
  nativeMenu.setAttribute('role', 'menu');
  nativeMenu.className = 'agy-overlay surface-glass bg-card min-w-[180px]';
  nativeMenu.getBoundingClientRect = () => ({ width: 276, height: 180, left: 10, top: 10, right: 286, bottom: 190 });

  const nativeItem = doc.createElement('div');
  nativeItem.setAttribute('role', 'menuitem');
  nativeItem.className = 'agy-overlay-item';
  nativeMenu.appendChild(nativeItem);

  const nativeSep = doc.createElement('div');
  nativeSep.setAttribute('role', 'separator');
  nativeSep.className = 'h-px bg-border my-1 -mx-1';
  nativeMenu.appendChild(nativeSep);
  doc.body.appendChild(nativeMenu);

  const win = {
    document: doc,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
    getComputedStyle: (el) => {
      if (el === nativeMenu) {
        return {
          minWidth: '180px',
          padding: '5px',
          borderRadius: '10px',
          backgroundColor: 'rgb(255, 255, 255)',
          border: '1px solid rgba(10, 10, 12, 0.067)',
          borderTopColor: 'rgba(10, 10, 12, 0.067)',
          boxShadow: 'rgb(255, 255, 255) 0px 1px 0px 0px inset, rgba(10, 10, 12, 0.06) 0px 14px 34px -10px',
          backdropFilter: 'blur(20px) saturate(1.6)',
          gap: '1px',
          fontSize: '14px',
        };
      }
      if (el === nativeItem) {
        return {
          minHeight: '30px',
          height: '30px',
          padding: '4px 9px',
          borderRadius: '8px',
          fontSize: '13px',
          lineHeight: '18.5714px',
          fontWeight: '400',
          gap: '8px',
          color: 'rgb(63, 63, 70)',
        };
      }
      if (el === nativeSep) {
        return {
          height: '1px',
          margin: '4px 8px',
          backgroundColor: 'rgba(0, 0, 0, 0)',
          backgroundImage: 'linear-gradient(90deg, rgba(0, 0, 0, 0), rgba(15, 23, 42, 0.09) 14%, rgba(15, 23, 42, 0.09) 86%, rgba(0, 0, 0, 0))',
        };
      }
      return { getPropertyValue: () => '' };
    },
  };

  const bridge = mods.host.createHostBridge({ win, doc });
  const sampled = bridge.sampleNativeMenuStyles(nativeMenu);
  assert.ok(sampled);
  assert.equal(sampled.themeMode, 'light');
  assert.equal(cssVars.get('--lt-native-menu-min-w'), '180px');
  assert.equal(cssVars.get('--lt-native-menu-radius'), '10px');
  assert.equal(cssVars.get('--lt-native-item-min-h'), '30px');
  assert.equal(cssVars.get('--lt-native-sep-margin'), '4px 8px');
  assert.ok(cssVars.get('--lt-native-sep-bg-img').includes('linear-gradient'));

  // 切换到 dark 主题后不应误用 light 缓存
  doc.documentElement.setAttribute('data-ag-cs-theme', 'dark');
  const restored = bridge.restoreCachedNativeMenuStyles();
  assert.equal(restored, false);
  assert.equal(cssVars.size, 0);

  bridge.dispose();
});

test('Icon system prefers native Antigravity Material Symbols SVG clones without injecting stroke and falls back to native builtin vectors', () => {
  const { doc, sidebar } = createMiniDom();
  const nativeProjHeader = doc.createElement('div');
  nativeProjHeader.setAttribute('data-testid', 'project-header');
  nativeProjHeader.setAttribute('aria-expanded', 'false');

  const iconSlot = doc.createElement('span');
  iconSlot.setAttribute('data-testid', 'project-header-icon');
  const nativeFolderSvg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  nativeFolderSvg.setAttribute('viewBox', '0 -960 960 960');
  nativeFolderSvg.setAttribute('fill', 'currentColor');
  const folderPath = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  folderPath.setAttribute('d', 'M172.31-180H787.69Z');
  nativeFolderSvg.appendChild(folderPath);
  iconSlot.appendChild(nativeFolderSvg);
  nativeProjHeader.appendChild(iconSlot);
  sidebar.appendChild(nativeProjHeader);

  const addProjBtn = doc.createElement('button');
  addProjBtn.setAttribute('data-testid', 'sidebar-add-project-button');
  const addProjSvg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  addProjSvg.setAttribute('viewBox', '0 0 24 24');
  addProjSvg.setAttribute('fill', 'none');
  const addProjPath = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  addProjPath.setAttribute('d', 'M4 18V6H20V18Z');
  addProjPath.setAttribute('fill', 'currentColor');
  addProjSvg.appendChild(addProjPath);
  addProjBtn.appendChild(addProjSvg);
  sidebar.appendChild(addProjBtn);

  const bridge = mods.host.createHostBridge({ win: { document: doc }, doc });
  const collected = bridge.collectNativeIcons();
  assert.equal(collected.changed, true);
  assert.ok(collected.icons.folder);
  assert.ok(collected.icons.addProject);
  assert.equal(collected.icons.plus, undefined);

  mods.ui.setNativeIconRegistry(collected);

  // 已采集到的原生 Material Symbols 图标：保留 0 -960 960 960 与 fill="currentColor"，不误加 stroke
  const clonedFolder = mods.ui.makeIcon(doc, 'folder', 16);
  assert.equal(clonedFolder.getAttribute('data-lt-icon-source'), 'native');
  assert.equal(clonedFolder.getAttribute('viewBox'), '0 -960 960 960');
  assert.equal(clonedFolder.getAttribute('fill'), 'currentColor');
  assert.equal(clonedFolder.getAttribute('stroke'), null);
  assert.equal(clonedFolder.children[0].getAttribute('d'), 'M172.31-180H787.69Z');

  // sidebar-add-project-button 正确映射到 addProject 且保持 path fill="currentColor" 无误加 stroke
  const clonedAddProj = mods.ui.makeIcon(doc, 'addProject', 16);
  assert.equal(clonedAddProj.getAttribute('data-lt-icon-source'), 'native');
  assert.equal(clonedAddProj.getAttribute('viewBox'), '0 0 24 24');
  assert.equal(clonedAddProj.getAttribute('fill'), 'none');
  assert.equal(clonedAddProj.getAttribute('stroke'), null);

  // 未采集到的菜单/扩展图标回退至与宿主 100% 同源的内置 Antigravity Material Symbols 矢量定义
  const fallbackArchive = mods.ui.makeIcon(doc, 'archive', 16);
  assert.equal(fallbackArchive.getAttribute('data-lt-icon-source'), 'native-builtin');
  assert.equal(fallbackArchive.getAttribute('viewBox'), '0 -960 960 960');
  assert.equal(fallbackArchive.getAttribute('fill'), 'currentColor');
  assert.equal(fallbackArchive.getAttribute('stroke'), null);
  assert.equal(fallbackArchive.children[0].tagName, 'PATH');

  mods.ui.setNativeIconRegistry(null);
  bridge.dispose();
});

test('L4 conversation context menu follows exact order, submenus (Pin/Copy/Fork/Split/Move to Topic), and conditional items', async () => {
  const { doc, sidebar } = createMiniDom();
  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: { pathname: '/c/c1' },
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  const copied = [];
  const executed = [];
  const pinnedProjects = [];
  let customArchiveKey = '';
  const hostStore = {
    getState: () => ({
      sidebar: { groupBy: 'projects' },
      trajectorySummaries: {
        summaries: {
          c1: { title: 'Auth Migration Plan', projectId: 'p1', lastModifiedTime: Date.now() - 120000 },
          c2: { title: 'Standalone Notes', projectId: 'outside-of-project', lastModifiedTime: Date.now() - 60000 },
        },
      },
    }),
  };
  const hostServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [{ project: { id: 'p1', name: 'Workspace Alpha', path: 'D:/alpha' } }],
        },
        pinProject: async (pid) => {
          pinnedProjects.push(pid);
        },
      },
      keybindingService: {
        lookupKeybinding: (cmd) => (cmd === 'archiveConversation' && customArchiveKey ? { getLabel: () => customArchiveKey } : null),
      },
      commandsService: {
        executeCommand: (cmd, arg) => {
          executed.push([cmd, arg]);
          return true;
        },
      },
    },
    editor: {
      clipboardService: {
        writeText: (text) => copied.push(text),
      },
    },
  };
  const hostClient = {
    updateConversationAnnotations: async () => ({}),
    deleteCascadeTrajectory: async () => ({}),
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore,
    hostServices,
    hostClient,
    boot: {
      initialPayload: {
        settings: { locale: 'en', activeConversations: { enabled: false } },
        state: {
          projectsScope: {
            topicsByProject: {
              p1: [
                { id: 't1', name: 'Backend', collapsed: false },
                { id: 't2', name: 'Frontend', collapsed: false },
              ],
            },
            convToTopic: { c1: 't1' },
          },
        },
      },
    },
  });

  // 1. 有工作区 + 有主题的会话 c1
  const row1 = sidebar.querySelector('.lt-row-conv[data-lt-id="c1"]');
  assert.ok(row1);
  row1.dispatchEvent('contextmenu', { clientX: 80, clientY: 120 });

  const getRootMenu = () => doc.body.querySelectorAll('.lt-popup').find((n) => !n.className.includes('lt-popup-sub'));
  const rootMenu = getRootMenu();
  assert.ok(rootMenu);
  const rootSequence = rootMenu.children.map((ch) =>
    ch.getAttribute('role') === 'separator' ? '---' : ch.querySelector('.lt-popup-label')?.textContent
  );
  assert.deepEqual(rootSequence, [
    'Rename',
    'Pin',
    'Stick',
    'Mark Unread',
    '---',
    'Copy',
    'Fork',
    'Split',
    '---',
    'Move to Topic',
    'Remove from Topic',
    '---',
    'Archive',
    'Delete',
  ]);

  // Archive 默认快捷键 Ctrl+Alt+A，Delete 与其他项同色（无 is-danger）
  const archiveItem = rootMenu.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === 'Archive');
  const deleteItem = rootMenu.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === 'Delete');
  assert.equal(archiveItem.querySelector('.lt-popup-shortcut')?.textContent, 'Ctrl+Alt+A');
  assert.ok(!deleteItem.className.includes('is-danger'));

  const openSubAndRead = (label) => {
    const item = rootMenu.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === label);
    assert.ok(item, `Missing menu item: ${label}`);
    item.click();
    const sub = doc.body.querySelector('.lt-popup-sub');
    assert.ok(sub, `Submenu did not open for: ${label}`);
    return {
      sub,
      seq: sub.children.map((ch) =>
        ch.getAttribute('role') === 'separator' ? '---' : ch.querySelector('.lt-popup-label')?.textContent
      ),
    };
  };

  // Pin 子菜单：无图标、含 Alt+Shift+P 快捷键、点击不默认高亮首项、按压联动微移、Pin Entire Project 触发
  const pinTrigger = rootMenu.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === 'Pin');
  const pinSub = openSubAndRead('Pin');
  assert.deepEqual(pinSub.seq, ['Pin This Conversation', 'Pin Entire Project']);
  const pinSubItems = pinSub.sub.querySelectorAll('.lt-popup-item');
  assert.equal(pinSubItems[0].querySelector('.lt-popup-icon'), null);
  assert.equal(pinSubItems[1].querySelector('.lt-popup-icon'), null);
  assert.equal(pinSubItems[0].getAttribute('data-highlighted'), null, 'Click on submenu trigger should not highlight first child');
  assert.equal(pinSub.sub.getAttribute('data-lt-side'), 'right');
  pinTrigger.dispatchEvent('pointerdown');
  assert.equal(pinTrigger.getAttribute('data-pressed'), '1');
  assert.equal(pinSub.sub.getAttribute('data-parent-pressed'), '1');
  pinTrigger.dispatchEvent('pointerup');
  assert.equal(pinTrigger.getAttribute('data-pressed'), null);
  assert.equal(pinSub.sub.getAttribute('data-parent-pressed'), null);
  assert.equal(pinSubItems[0].querySelector('.lt-popup-shortcut')?.textContent, 'Alt+Shift+P');
  pinSubItems[1].click();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(pinnedProjects, ['p1']);

  // Copy 子菜单：无图标、包含 4 项且逐一复制到剪贴板
  row1.dispatchEvent('contextmenu', { clientX: 80, clientY: 120 });
  const rootMenu2 = getRootMenu();
  const copyTrigger = rootMenu2.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === 'Copy');
  copyTrigger.click();
  const copySub = doc.body.querySelector('.lt-popup-sub');
  const copySubItems = copySub.querySelectorAll('.lt-popup-item');
  assert.deepEqual(
    copySubItems.map((el) => el.querySelector('.lt-popup-label')?.textContent),
    ['Conversation Name', 'Conversation ID', 'Topic Name', 'Project Name']
  );
  assert.ok(copySubItems.every((el) => el.querySelector('.lt-popup-icon') === null));
  copySubItems[2].click(); // Topic Name -> Backend
  assert.deepEqual(copied, ['Backend']);

  // Fork 子菜单：无图标 + Fork in Current Folder 触发
  row1.dispatchEvent('contextmenu', { clientX: 80, clientY: 120 });
  const rootMenu3 = getRootMenu();
  rootMenu3.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === 'Fork').click();
  const forkSub = doc.body.querySelector('.lt-popup-sub');
  const forkSubItems = forkSub.querySelectorAll('.lt-popup-item');
  assert.deepEqual(
    forkSubItems.map((el) => el.querySelector('.lt-popup-label')?.textContent),
    ['Fork in Current Folder']
  );
  assert.equal(forkSubItems[0].querySelector('.lt-popup-icon'), null);
  forkSubItems[0].click();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(executed[0][1], 'c1');

  // Split（无图标、含快捷键 + Replace with New）& Move to Topic（主题无图标、New Topic 保留图标）
  row1.dispatchEvent('contextmenu', { clientX: 80, clientY: 120 });
  const rootMenu4 = getRootMenu();
  rootMenu4.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === 'Split').click();
  const splitSubItems = doc.body.querySelector('.lt-popup-sub').querySelectorAll('.lt-popup-item');
  assert.deepEqual(
    splitSubItems.map((el) => el.querySelector('.lt-popup-label')?.textContent),
    ['Split Right', 'Split Down', 'Replace with New']
  );
  assert.ok(splitSubItems.every((el) => el.querySelector('.lt-popup-icon') === null));
  assert.equal(splitSubItems[0].querySelector('.lt-popup-shortcut')?.textContent, 'Ctrl+D');
  assert.equal(splitSubItems[1].querySelector('.lt-popup-shortcut')?.textContent, 'Ctrl+Shift+D');
  splitSubItems[2].click();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(executed[executed.length - 1][0], 'replaceConvoWithNew');
  assert.equal(executed[executed.length - 1][1], 'c1');

  // 原生快捷键设置变更时实时同步
  customArchiveKey = 'Ctrl+Shift+E';
  row1.dispatchEvent('contextmenu', { clientX: 80, clientY: 120 });
  const rootMenu5 = getRootMenu();
  const syncedArchive = rootMenu5.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === 'Archive');
  assert.equal(syncedArchive.querySelector('.lt-popup-shortcut')?.textContent, 'Ctrl+Shift+E');

  rootMenu5.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === 'Move to Topic').click();
  const topicSub = doc.body.querySelector('.lt-popup-sub');
  assert.deepEqual(
    topicSub.children.map((ch) =>
      ch.getAttribute('role') === 'separator' ? '---' : ch.querySelector('.lt-popup-label')?.textContent
    ),
    ['Backend', 'Frontend', '---', 'New Topic']
  );
  const topicSubItems = topicSub.querySelectorAll('.lt-popup-item');
  assert.equal(topicSubItems[0].querySelector('.lt-popup-icon'), null);
  assert.equal(topicSubItems[1].querySelector('.lt-popup-icon'), null);
  assert.ok(topicSubItems[2].querySelector('.lt-popup-icon'), 'New Topic should keep its plus icon');

  // 2. 独立会话 c2（无工作区、无主题）：Pin 不含 Pin Entire Project，Copy 不含 Topic Name / Project Name，无 Remove from Topic
  const row2 = sidebar.querySelector('.lt-row-conv[data-lt-id="c2"]');
  assert.ok(row2);
  row2.dispatchEvent('contextmenu', { clientX: 80, clientY: 180 });
  const rootMenuC2 = getRootMenu();
  const c2Labels = rootMenuC2.querySelectorAll('.lt-popup-item').map((el) => el.querySelector('.lt-popup-label')?.textContent);
  assert.ok(!c2Labels.includes('Remove from Topic'));
  rootMenuC2.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === 'Pin').click();
  assert.deepEqual(
    doc.body.querySelector('.lt-popup-sub').querySelectorAll('.lt-popup-item').map((el) => el.querySelector('.lt-popup-label')?.textContent),
    ['Pin This Conversation']
  );
  rootMenuC2.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === 'Copy').click();
  assert.deepEqual(
    doc.body.querySelector('.lt-popup-sub').querySelectorAll('.lt-popup-item').map((el) => el.querySelector('.lt-popup-label')?.textContent),
    ['Conversation Name', 'Conversation ID']
  );

  client.teardown();
});

test('L4 conversation hover shows right-side native-styled hover card with full title, project, optional topic, and updated time', async () => {
  const { doc, sidebar } = createMiniDom();
  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: { pathname: '/' },
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  const now = Date.now();
  const hostStore = {
    getState: () => ({
      sidebar: { groupBy: 'projects' },
      trajectorySummaries: {
        summaries: {
          c1: { title: 'Very Long Full Conversation Title For Hover Inspection', projectId: 'p1', lastModifiedTime: now - 5 * 60 * 1000 },
          c2: { title: 'Uncategorized Project Chat', projectId: 'p1', lastModifiedTime: now - 10 * 60 * 1000 },
        },
      },
    }),
  };
  const hostServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [{ project: { id: 'p1', name: 'Lattice Repo', path: 'D:/lattice' } }],
        },
      },
    },
  };
  const hostClient = {
    updateConversationAnnotations: async () => ({}),
    deleteCascadeTrajectory: async () => ({}),
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore,
    hostServices,
    hostClient,
    boot: {
      initialPayload: {
        settings: { locale: 'zh-CN', activeConversations: { enabled: false } },
        state: {
          projectsScope: {
            topicsByProject: { p1: [{ id: 't1', name: 'UI 细节', collapsed: false }] },
            convToTopic: { c1: 't1' },
          },
        },
      },
    },
  });

  const row1 = sidebar.querySelector('.lt-row-conv[data-lt-id="c1"]');
  const row2 = sidebar.querySelector('.lt-row-conv[data-lt-id="c2"]');
  assert.ok(row1 && row2);

  // 不再挂载浏览器原生 title 属性避免与浮窗重叠
  assert.equal(row1.querySelector('.lt-row-title').getAttribute('title'), null);

  // 悬浮 c1（含工作区 + 主题），验证浮窗贴在左侧边栏右缘外侧（292px），绝不被全宽外层容器推到窗口最右侧
  const splitWrapper = doc.createElement('div');
  splitWrapper.setAttribute('data-testid', 'sidebar-split');
  splitWrapper.getBoundingClientRect = () => ({ left: 0, right: 1280, top: 0, bottom: 800, width: 1280, height: 800 });
  sidebar.parentNode.appendChild(splitWrapper);
  splitWrapper.appendChild(sidebar);
  sidebar.getBoundingClientRect = () => ({ left: 0, right: 280, top: 0, bottom: 800, width: 280, height: 800 });
  row1.getBoundingClientRect = () => ({ left: 12, right: 264, top: 100, bottom: 128, width: 252, height: 28 });
  row1.dispatchEvent('pointerenter');
  await new Promise((r) => setTimeout(r, 360));
  const card1 = doc.body.querySelector('.lt-hover-card');
  assert.ok(card1, 'Hover card should appear on pointerenter');
  assert.equal(card1.getAttribute('data-hover-card-popup'), '');
  assert.ok(card1.className.includes('agy-overlay'));
  assert.ok(card1.className.includes('surface-glass'));
  assert.equal(parseInt(card1.style.left, 10), 284, 'Hover card should align closely outside left sidebar right edge');
  assert.equal(card1.querySelector('.lt-hover-card-title')?.textContent, 'Very Long Full Conversation Title For Hover Inspection');
  assert.equal(card1.querySelector('[data-lt-hover-field="project"]')?.querySelector('.lt-hover-card-text')?.textContent, 'Lattice Repo');
  assert.equal(card1.querySelector('[data-lt-hover-field="topic"]')?.querySelector('.lt-hover-card-text')?.textContent, 'UI 细节');
  const updatedLabel = card1.querySelector('[data-lt-hover-field="updatedAt"]')?.querySelector('.lt-hover-card-text')?.textContent || '';
  assert.match(updatedLabel, /^Updated (?:\d{4}年)?\d{1,2}月\d{1,2}日, \d{2}:\d{2}$/);
  assert.ok(!mods.styles.LATTICE_CSS.includes('.lt-hover-card-time {\n  color: var(--lt-fg-muted);\n  font-size: 11.5px;\n  padding-top:'));

  // 移动到未分类会话 c2（含工作区、无主题 -> 不显示主题行）
  row1.dispatchEvent('pointerleave');
  row2.dispatchEvent('pointerenter');
  await new Promise((r) => setTimeout(r, 100));
  const card2 = doc.body.querySelector('.lt-hover-card');
  assert.ok(card2, 'Hover card should smoothly switch to next row');
  assert.equal(card2.querySelector('.lt-hover-card-title')?.textContent, 'Uncategorized Project Chat');
  assert.equal(card2.querySelector('[data-lt-hover-field="project"]')?.querySelector('.lt-hover-card-text')?.textContent, 'Lattice Repo');
  assert.equal(card2.querySelector('[data-lt-hover-field="topic"]'), null);

  // 右键打开菜单时浮窗立即关闭
  row2.dispatchEvent('contextmenu', { clientX: 80, clientY: 160 });
  assert.equal(doc.body.querySelector('.lt-hover-card'), null);

  client.teardown();
});

test('Expanding and collapsing sidebar workspaces preserves scroll position in place', () => {
  const { doc, sidebar } = createMiniDom();
  const scrollContainer = doc.createElement('div');
  scrollContainer.scrollTop = 0;
  scrollContainer.scrollLeft = 0;
  sidebar.remove();
  scrollContainer.appendChild(sidebar);
  doc.body.appendChild(scrollContainer);

  const rafQueue = [];
  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: { pathname: '/' },
    addEventListener: () => {},
    removeEventListener: () => {},
    requestAnimationFrame: (fn) => {
      rafQueue.push(fn);
      return rafQueue.length;
    },
    cancelAnimationFrame: (id) => {
      if (id >= 1 && id <= rafQueue.length) rafQueue[id - 1] = null;
    },
  };

  const now = Date.now();
  const hostStore = {
    getState: () => ({
      sidebar: { groupBy: 'projects' },
      trajectorySummaries: {
        summaries: {
          c1: { title: 'Chat 1', projectId: 'p1', lastModifiedTime: now - 1000 },
          c2: { title: 'Chat 2', projectId: 'p2', lastModifiedTime: now - 2000 },
        },
      },
    }),
  };
  const hostServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [
            { project: { id: 'p1', name: 'Workspace One', path: 'D:/p1' } },
            { project: { id: 'p2', name: 'Workspace Two', path: 'D:/p2' } },
          ],
        },
      },
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore,
    hostServices,
    boot: {
      initialPayload: {
        settings: { locale: 'zh-CN', activeConversations: { enabled: false } },
        state: {
          projectsScope: {
            spaces: [{ id: 's1', name: 'Space A', collapsed: false }],
            projectToSpace: { p1: 's1' },
            projectMeta: { p1: { collapsed: false }, p2: { collapsed: true } },
            topicsByProject: { p1: [{ id: 't1', name: 'Topic 1', collapsed: false }] },
            convToTopic: { c1: 't1' },
          },
        },
      },
    },
  });

  const rootEl = doc.getElementById('agy-lattice-root');
  assert.ok(rootEl);
  rootEl.offsetHeight = 960;

  // 模拟真实浏览器：只要复用 conv row 从旧 rootEl 被拔出（remove），
  // 或者 rootEl.replaceChildren 清空子节点，滚动容器都会因高度塌陷立刻被 clamp 到 0
  const attachCollapseResetHook = () => {
    for (const convRow of rootEl.querySelectorAll('.lt-row-conv')) {
      if (convRow.__resetHooked) continue;
      convRow.__resetHooked = true;
      const origRemove = convRow.remove.bind(convRow);
      convRow.remove = () => {
        const res = origRemove();
        if (!rootEl.style.minHeight) {
          scrollContainer.scrollTop = 0;
          sidebar.scrollTop = 0;
        }
        return res;
      };
    }
  };
  attachCollapseResetHook();

  const origReplaceChildren = rootEl.replaceChildren.bind(rootEl);
  rootEl.replaceChildren = (...nodes) => {
    scrollContainer.scrollTop = 0;
    sidebar.scrollTop = 0;
    const res = origReplaceChildren(...nodes);
    attachCollapseResetHook();
    return res;
  };

  // 1. 滚动到列表中间，收起/展开主题 t1 -> 保持在 320px 原地不动
  scrollContainer.scrollTop = 320;
  sidebar.scrollTop = 140;
  const topicBtnCollapse = rootEl.querySelector('.lt-row-topic[data-lt-id="t1"]')?.querySelector('.lt-row-btn');
  assert.ok(topicBtnCollapse);
  topicBtnCollapse.click();
  assert.equal(scrollContainer.scrollTop, 320);
  assert.equal(sidebar.scrollTop, 140);

  const topicBtnExpand = rootEl.querySelector('.lt-row-topic[data-lt-id="t1"]')?.querySelector('.lt-row-btn');
  assert.ok(topicBtnExpand);
  topicBtnExpand.click();
  assert.equal(scrollContainer.scrollTop, 320);
  assert.equal(sidebar.scrollTop, 140);

  // 2. 收起/展开工作区 p1 -> 保持在 320px 原地不动
  const projBtnCollapse = rootEl.querySelector('.lt-row-project[data-lt-id="p1"]')?.querySelector('.lt-row-btn');
  assert.ok(projBtnCollapse);
  projBtnCollapse.click();
  assert.equal(scrollContainer.scrollTop, 320);
  assert.equal(sidebar.scrollTop, 140);

  const projBtnExpand = rootEl.querySelector('.lt-row-project[data-lt-id="p1"]')?.querySelector('.lt-row-btn');
  assert.ok(projBtnExpand);
  projBtnExpand.click();
  assert.equal(scrollContainer.scrollTop, 320);
  assert.equal(sidebar.scrollTop, 140);

  // 3. 折叠/展开 Space 和 Section 同样保持原地不动
  const spaceBtn = rootEl.querySelector('.lt-row-space[data-lt-id="s1"]')?.querySelector('.lt-row-btn');
  assert.ok(spaceBtn);
  spaceBtn.click();
  assert.equal(scrollContainer.scrollTop, 320);
  assert.equal(sidebar.scrollTop, 140);

  const spaceBtnExpand = rootEl.querySelector('.lt-row-space[data-lt-id="s1"]')?.querySelector('.lt-row-btn');
  assert.ok(spaceBtnExpand);
  spaceBtnExpand.click();
  assert.equal(scrollContainer.scrollTop, 320);
  assert.equal(sidebar.scrollTop, 140);

  const sectionToggle = rootEl.querySelector('[data-lt-section="projects"]')?.querySelector('.lt-section-toggle');
  assert.ok(sectionToggle);
  sectionToggle.click();
  assert.equal(scrollContainer.scrollTop, 320);
  assert.equal(sidebar.scrollTop, 140);

  const sectionToggleExpand = rootEl.querySelector('[data-lt-section="projects"]')?.querySelector('.lt-section-toggle');
  assert.ok(sectionToggleExpand);
  sectionToggleExpand.click();
  assert.equal(scrollContainer.scrollTop, 320);
  assert.equal(sidebar.scrollTop, 140);

  // 4. 移动项目（移出空间 / 移入空间，含连续两次 dispatchPatch）同样保持原地不动
  client.dispatchPatch({ type: 'assignProjectToSpace', projectId: 'p1', spaceId: null });
  assert.equal(scrollContainer.scrollTop, 320);
  assert.equal(sidebar.scrollTop, 140);

  client.dispatchPatch({ type: 'assignProjectToSpace', projectId: 'p2', spaceId: 's1' });
  client.dispatchPatch({ type: 'expandPath', scope: 'projects', spaceId: 's1', projectId: 'p2', clearManualUnread: false });
  assert.equal(scrollContainer.scrollTop, 320);
  assert.equal(sidebar.scrollTop, 140);

  // 5. 即使异步帧前被宿主重置为 0，rAF 兜底也能拉回原地
  scrollContainer.scrollTop = 0;
  while (rafQueue.length) {
    const fn = rafQueue.shift();
    if (fn) fn();
  }
  assert.equal(scrollContainer.scrollTop, 320);

  client.teardown();
});

test('Power saving mode defaults to off (animations keep playing when unfocused) and pauses motion on blur/hidden when enabled', () => {
  const { doc } = createMiniDom();
  let focused = false;
  doc.hidden = false;
  doc.hasFocus = () => focused;

  const winListeners = new Map();
  const win = {
    document: doc,
    location: { pathname: '/' },
    innerWidth: 1200,
    innerHeight: 800,
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {},
    addEventListener: (type, fn) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent: (type, evt = {}) => {
      for (const fn of winListeners.get(type) || []) fn(evt);
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore: { getState: () => ({ sidebar: { groupBy: 'projects' }, trajectorySummaries: { summaries: {} } }) },
    hostServices: {},
    boot: {
      initialPayload: {
        settings: {},
        state: {},
      },
    },
  });

  // 默认非省电模式：即使窗口失焦或隐藏，也持续播放动效
  assert.equal(doc.documentElement.getAttribute('data-lattice-motion-paused'), null);
  win.dispatchEvent('blur');
  assert.equal(doc.documentElement.getAttribute('data-lattice-motion-paused'), null);

  doc.hidden = true;
  doc.dispatchEvent('visibilitychange', {});
  assert.equal(doc.documentElement.getAttribute('data-lattice-motion-paused'), null);

  // 开启省电模式：窗口隐藏/失焦时立即冻结动效
  client.applySync({ settings: { powerSavingMode: true } });
  assert.equal(doc.documentElement.getAttribute('data-lattice-motion-paused'), '1');

  // 窗口恢复可见且聚焦：解除冻结
  doc.hidden = false;
  focused = true;
  win.dispatchEvent('focus');
  assert.equal(doc.documentElement.getAttribute('data-lattice-motion-paused'), null);

  // 窗口失焦：再次冻结
  focused = false;
  win.dispatchEvent('blur');
  assert.equal(doc.documentElement.getAttribute('data-lattice-motion-paused'), '1');

  // 关闭省电模式：即便仍处于失焦状态，也立即恢复动效
  client.applySync({ settings: { powerSavingMode: false } });
  assert.equal(doc.documentElement.getAttribute('data-lattice-motion-paused'), null);

  client.teardown();
});

test('L4 unread syncs with native markers, background completion, active viewing, and propagates to L1-L3', async () => {
  const { doc, sidebar } = createMiniDom();
  const now = Date.now();

  let currentPath = '/c/c2';
  const win = {
    document: doc,
    location: { get pathname() { return currentPath; } },
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame: (fn) => { fn(); return 1; },
    cancelAnimationFrame() {},
  };

  // 原生隐藏会话行（用来验证跟随原生未读属性实时刷新）
  const nativeRow3 = doc.createElement('div');
  nativeRow3.setAttribute('data-testid', 'conversation-row-sidebar');
  nativeRow3.setAttribute('data-cascade-id', 'c3');
  nativeRow3.setAttribute('data-unread', 'false');
  sidebar.appendChild(nativeRow3);

  const summaries = {
    c1: {
      title: 'Background Task',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_RUNNING',
      lastModifiedTime: now - 5000,
      annotations: { lastUserViewTime: now - 10000 },
    },
    c2: {
      title: 'Current Active Chat',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_IDLE',
      lastModifiedTime: now - 1000,
      annotations: { lastUserViewTime: now - 10000 },
    },
    c3: {
      title: 'Native Driven Chat',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_IDLE',
      lastModifiedTime: now - 20000,
      annotations: { lastUserViewTime: now - 15000 },
    },
    c4: {
      title: 'Timestamp Unread Chat',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_IDLE',
      lastModifiedTime: now - 2000,
      annotations: { lastUserViewTime: now - 12000 },
    },
  };

  const annotationCalls = [];
  const hostStore = {
    getState: () => ({
      sidebar: { groupBy: 'projects' },
      trajectorySummaries: { summaries },
    }),
  };
  const hostServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [{ project: { id: 'p1', name: 'Workspace One', path: 'D:/p1' } }],
        },
      },
    },
  };
  const hostClient = {
    updateConversationAnnotations: async (cid, ann) => {
      annotationCalls.push({ cid, ann });
      summaries[cid].annotations = { ...(summaries[cid].annotations || {}), ...ann };
    },
    deleteCascadeTrajectory: async () => {},
  };

  const bridge = mods.host.createHostBridge({ win, doc, hostStore, hostServices, hostClient });
  const { projects } = bridge.readProjects();

  // 1. 初始：c1 正在运行(不算未读)、c2 是当前激活会话(不算未读)、c3 原生 data-unread=false、c4 仅靠 lastModifiedTime > lastUserViewTime(无 hasUnreadResponse) 即应判定未读
  const pass1 = new Map(bridge.readConversations(projects, 'Untitled').visibleConversations.map((c) => [c.cascadeId, c]));
  assert.equal(pass1.get('c1').running, true);
  assert.equal(pass1.get('c1').unread, false);
  assert.equal(pass1.get('c2').unread, false);
  assert.equal(pass1.get('c3').unread, false);
  assert.equal(pass1.get('c4').unread, true);

  // 2. 用户仍在 c2 工作，后台 c1 完成（且故意清掉 lastUserViewTime 模拟宿主未及时落盘），原生 c3 变为未读
  summaries.c1.status = 'CASCADE_RUN_STATUS_IDLE';
  summaries.c1.lastModifiedTime = now + 2000;
  summaries.c1.annotations.lastUserViewTime = 0;
  nativeRow3.setAttribute('data-unread', 'true');

  const pass2 = new Map(bridge.readConversations(projects, 'Untitled').visibleConversations.map((c) => [c.cascadeId, c]));
  assert.equal(pass2.get('c1').running, false);
  assert.equal(pass2.get('c1').unread, true, 'background completed conversation must show unread');
  assert.equal(pass2.get('c3').unread, true, 'conversation must follow native unread marker');

  // 3. 验证 L4 未读透传到折叠的 L3/L2/L1
  const vm = mods.engine.buildSidebarViewModel({
    state: {
      projectsScope: {
        spaces: [{ id: 's1', name: 'Space 1', collapsed: true }],
        projectToSpace: { p1: 's1' },
        projectMeta: { p1: { collapsed: true } },
        topicsByProject: { p1: [{ id: 't1', name: 'Topic 1', collapsed: true }] },
        convToTopic: { c1: 't1' },
      },
    },
    settings: {},
    projects,
    conversations: Array.from(pass2.values()),
    activeCascadeId: 'c2',
  });
  assert.equal(vm.projectsSection.spaces[0].displayIndicator.status, 'unread');
  assert.equal(vm.projectsSection.spaces[0].projects[0].displayIndicator.status, 'unread');
  assert.equal(vm.projectsSection.spaces[0].projects[0].topics[0].displayIndicator.status, 'unread');

  // 4. 切进 c1 查看后，未读自动清除；再切回 c2 不会误复燃
  currentPath = '/c/c1';
  const pass3 = new Map(bridge.readConversations(projects, 'Untitled').visibleConversations.map((c) => [c.cascadeId, c]));
  assert.equal(pass3.get('c1').unread, false);

  currentPath = '/c/c2';
  const pass4 = new Map(bridge.readConversations(projects, 'Untitled').visibleConversations.map((c) => [c.cascadeId, c]));
  assert.equal(pass4.get('c1').unread, false);

  // 5. 右键对自动未读的 c4 标为已读：同步写入 lastUserViewTime 且立刻变已读
  await bridge.setConversationUnread('c4', false);
  assert.equal(annotationCalls.length, 1);
  assert.equal(annotationCalls[0].ann.markedAsUnread, false);
  assert.ok(annotationCalls[0].ann.lastUserViewTime);
  const pass5 = new Map(bridge.readConversations(projects, 'Untitled').visibleConversations.map((c) => [c.cascadeId, c]));
  assert.equal(pass5.get('c4').unread, false);

  bridge.dispose();
});

test('Marking conversation as read after marking unread falls back when host rejects lastUserViewTime and updates immediately', async () => {
  const { doc } = createMiniDom();
  const now = Date.now();
  const summaries = {
    c1: {
      title: 'Manual Unread Target',
      projectId: 'p1',
      status: 'IDLE',
      lastModifiedTime: now - 5000,
      annotations: { markedAsUnread: false, lastUserViewTime: { seconds: Math.floor((now - 1000) / 1000), nanos: 0 } },
    },
  };
  const annotationCalls = [];
  const bridge = mods.host.createHostBridge({
    win: { document: doc, location: { pathname: '/' } },
    doc,
    hostStore: { getState: () => ({ trajectorySummaries: { summaries } }) },
    hostClient: {
      updateConversationAnnotations: async (cid, ann) => {
        annotationCalls.push({ cid, ann });
        // 模拟真实宿主 Protobuf 拒绝携带 lastUserViewTime 的合并请求
        if ('lastUserViewTime' in ann) {
          throw new Error('Invalid field lastUserViewTime');
        }
        if ('markedAsUnread' in ann) {
          summaries[cid].annotations.markedAsUnread = Boolean(ann.markedAsUnread);
        }
        return {};
      },
      deleteCascadeTrajectory: async () => ({}),
    },
  });

  const projects = [{ id: 'p1', name: 'P1', pathKeys: [] }];

  // 1. 标为未读
  const r1 = await bridge.setConversationUnread('c1', true);
  assert.equal(r1.ok, true);
  assert.equal(summaries.c1.annotations.markedAsUnread, true);
  assert.equal(bridge.readConversations(projects, 'Untitled').visibleConversations[0].unread, true);

  // 2. 右键标为已读：先尝试携带 Protobuf Timestamp，被拒后自动降级为仅传 { markedAsUnread: false }
  const r2 = await bridge.setConversationUnread('c1', false);
  assert.equal(r2.ok, true);
  assert.equal(annotationCalls.length, 3);
  assert.equal(typeof annotationCalls[1].ann.lastUserViewTime, 'object');
  assert.equal(annotationCalls[2].ann.markedAsUnread, false);
  assert.equal('lastUserViewTime' in annotationCalls[2].ann, false);
  assert.equal(summaries.c1.annotations.markedAsUnread, false);
  assert.equal(bridge.readConversations(projects, 'Untitled').visibleConversations[0].unread, false);

  bridge.dispose();
});

test('Running conversation replaces archive button with flow-gradient stop icon that stops the conversation, and restores archive when idle', async () => {
  const { doc, sidebar } = createMiniDom();
  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: { pathname: '/' },
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  let convStatus = 'RUNNING';
  const stoppedIds = [];
  const archivedIds = [];
  const nativeConvRow = doc.createElement('div');
  nativeConvRow.setAttribute('data-testid', 'conversation-row-sidebar');
  nativeConvRow.setAttribute('data-cascade-id', 'c1');
  const nativeMenuBtn = doc.createElement('button');
  nativeMenuBtn.setAttribute('aria-haspopup', 'menu');
  nativeMenuBtn.__reactFiber$test = {
    memoizedProps: {},
    return: {
      memoizedProps: {
        onStopConversation: (cid) => {
          stoppedIds.push(cid);
          convStatus = 'IDLE';
        },
      },
      return: null,
    },
  };
  nativeConvRow.appendChild(nativeMenuBtn);
  sidebar.appendChild(nativeConvRow);

  const hostStore = {
    getState: () => ({
      sidebar: { groupBy: 'projects' },
      trajectorySummaries: {
        summaries: {
          c1: { title: 'Working Chat', projectId: 'p1', status: convStatus, lastModifiedTime: Date.now() },
        },
      },
    }),
  };
  const hostServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [{ project: { id: 'p1', name: 'Workspace', path: 'D:/ws' } }],
        },
      },
    },
  };
  const hostClient = {
    updateConversationAnnotations: async (cid, ann) => {
      if (ann?.archived) archivedIds.push(cid);
      return {};
    },
    deleteCascadeTrajectory: async () => ({}),
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore,
    hostServices,
    hostClient,
    boot: {
      initialPayload: {
        settings: { locale: 'zh-CN', activeConversations: { enabled: false } },
        state: {},
      },
    },
  });

  const row = sidebar.querySelector('.lt-row-conv[data-lt-id="c1"]');
  assert.ok(row);
  const primaryBtn = row.querySelectorAll('.lt-icon-btn')[0];
  assert.ok(primaryBtn);

  // 运行态：归档按钮替换为流光停止图标
  assert.equal(primaryBtn.getAttribute('data-lt-action'), 'stop');
  assert.ok(primaryBtn.className.includes('lt-stop-btn'));
  assert.ok(primaryBtn.querySelector('.lt-stop-flow-icon'), 'Should render flow-gradient stop icon');
  assert.ok(mods.styles.LATTICE_CSS.includes('.lt-stop-flow-icon'));

  // 点击后调用停止会话（不触发归档），停止后原地切回归档图标
  primaryBtn.click();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(stoppedIds, ['c1']);
  assert.deepEqual(archivedIds, []);
  assert.equal(primaryBtn.getAttribute('data-lt-action'), 'archive');
  assert.ok(!primaryBtn.className.includes('lt-stop-btn'));
  assert.equal(primaryBtn.querySelector('.lt-stop-flow-icon'), null);
  assert.ok(primaryBtn.querySelector('svg'), 'Should restore archive SVG icon when idle');

  client.teardown();
});

test('stopConversation reuses shared native sidebar menu stop callback even when target row is off-screen', async () => {
  const { doc, sidebar } = createMiniDom();
  const nativeStopped = [];

  // 仅挂载另一个可见的原生会话行（目标 c-offscreen 不在原生 DOM 视口中），父级 Fiber 挂共享原生菜单回调
  const otherRow = doc.createElement('div');
  otherRow.setAttribute('data-testid', 'conversation-row-sidebar');
  otherRow.setAttribute('data-cascade-id', 'c-other');
  const menuBtn = doc.createElement('button');
  menuBtn.setAttribute('aria-haspopup', 'menu');
  menuBtn.__reactFiber$test = {
    memoizedProps: {},
    return: {
      memoizedProps: {
        onStopConversation: (cid) => {
          nativeStopped.push(cid);
        },
      },
      return: null,
    },
  };
  otherRow.appendChild(menuBtn);
  sidebar.appendChild(otherRow);

  const bridge = mods.host.createHostBridge({
    win: { document: doc, location: { pathname: '/' } },
    doc,
    hostStore: { getState: () => ({}) },
    hostClient: {
      updateConversationAnnotations: async () => ({}),
      deleteCascadeTrajectory: async () => ({}),
    },
  });

  const res = await bridge.stopConversation('c-offscreen');
  assert.equal(res.ok, true);
  assert.equal(res.viaNativeMenuCallback, 'onStopConversation');
  assert.deepEqual(nativeStopped, ['c-offscreen']);

  // 当原生侧栏 Fiber 无停止 prop 时，自动按原型链与参数特征回退到宿主 client.cancelCascadeInvocation({ cascadeId })
  otherRow.remove();
  const clientStopped = [];
  class MockHostClient {
    async updateConversationAnnotations() { return {}; }
    async deleteCascadeTrajectory() { return {}; }
    async cancelCascadeInvocation(req) {
      if (!req || typeof req.cascadeId !== 'string') throw new TypeError('cascadeId required');
      clientStopped.push(req.cascadeId);
      return {};
    }
  }
  const bridge2 = mods.host.createHostBridge({
    win: { document: doc, location: { pathname: '/' } },
    doc,
    hostStore: { getState: () => ({}) },
    hostClient: new MockHostClient(),
  });
  const res2 = await bridge2.stopConversation('c-proto');
  assert.equal(res2.ok, true);
  assert.equal(res2.viaClientMethod, 'cancelCascadeInvocation');
  assert.deepEqual(clientStopped, ['c-proto']);

  bridge2.dispose();
  bridge.dispose();
});

test('Running shine ring starts blue-dominant, ramps heat over time up to 1.00, and desyncs phase per conversation', () => {
  const { doc } = createMiniDom();
  const now = Date.now();
  const win = {
    document: doc,
    location: { pathname: '/' },
    innerWidth: 1200,
    innerHeight: 800,
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame: (fn) => { fn(); return 1; },
    cancelAnimationFrame() {},
  };

  const summaries = {
    'conv-fresh': {
      title: 'Fresh Run',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_RUNNING',
      currentRunStartTime: now - 1000,
      lastModifiedTime: now,
    },
    'conv-mid': {
      title: 'Mid Run',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_RUNNING',
      currentRunStartTime: now - 150000,
      lastModifiedTime: now,
    },
    'conv-long': {
      title: 'Long Run',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_RUNNING',
      currentRunStartTime: now - 600000,
      lastModifiedTime: now,
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore: { getState: () => ({ sidebar: { groupBy: 'projects' }, trajectorySummaries: { summaries } }) },
    hostServices: {
      core: {
        projectManagementService: {
          projectsStateProvider: {
            getState: () => [{ project: { id: 'p1', name: 'Workspace One', path: 'D:/p1' } }],
          },
        },
      },
    },
    boot: {
      initialPayload: {
        settings: { activeConversations: { enabled: false } },
        state: {},
      },
    },
  });

  const rootEl = doc.getElementById('agy-lattice-root');
  assert.equal(rootEl.getAttribute('data-lattice-shine'), 'aurora');
  client.applySync({ settings: { activeConversations: { enabled: false, shinePalette: 'celadon' } } });
  assert.equal(rootEl.getAttribute('data-lattice-shine'), 'celadon');
  client.applySync({ settings: { activeConversations: { enabled: false, shinePalette: 'invalid_palette' } } });
  assert.equal(rootEl.getAttribute('data-lattice-shine'), 'aurora');
  const selectedRuleMatch = mods.styles.LATTICE_CSS.match(/\.lt-row\[data-selected="1"\]\s*\{[\s\S]*?\}/);
  assert.ok(selectedRuleMatch, 'selected conversation row CSS rule should exist');
  assert.ok(
    selectedRuleMatch[0].includes('linear-gradient(') &&
      selectedRuleMatch[0].includes('--lt-shine-c1') &&
      selectedRuleMatch[0].includes('--lt-shine-indigo') &&
      selectedRuleMatch[0].includes('--lt-shine-magenta'),
    'selected conversation row should render a soft left-side gradient following the active shine palette'
  );
  assert.ok(
    !mods.styles.LATTICE_CSS.includes('.lt-row[data-selected="1"]:not([data-drop-pos="before"]):not([data-editing="1"])::before') &&
      mods.styles.LATTICE_CSS.includes('@keyframes lt-shine-enter-from-left'),
    'selected conversation row should omit static shine border while preserving running shine enter animation'
  );
  const getRing = (cid) => rootEl.querySelector(`.lt-row-conv[data-lt-id="${cid}"]`)?.querySelector('.lt-shine-ring');

  const rFresh = getRing('conv-fresh');
  const rMid = getRing('conv-mid');
  const rLong = getRing('conv-long');
  assert.ok(rFresh && rMid && rLong);

  const heatFresh = Number(rFresh.style['--lt-shine-heat']);
  const heatMid = Number(rMid.style['--lt-shine-heat']);
  const heatLong = Number(rLong.style['--lt-shine-heat']);
  assert.ok(heatFresh >= 0 && heatFresh <= 0.05, `fresh heat should start near 0, got ${heatFresh}`);
  assert.ok(heatMid >= 0.45 && heatMid <= 0.55, `mid heat should be near 0.5, got ${heatMid}`);
  assert.equal(heatLong, 1, 'long running conversation should cap heat at 1.00');

  const delays = new Set([
    rFresh.style['--lt-shine-delay'],
    rMid.style['--lt-shine-delay'],
    rLong.style['--lt-shine-delay'],
  ]);
  assert.equal(delays.size, 3, 'different running conversations should have distinct phase offsets');

  // 模拟 conv-fresh 后台完成 -> 触发流光向右收束退场 + 右侧未读圆点汇聚绽放
  summaries['conv-fresh'].status = 'CASCADE_RUN_STATUS_IDLE';
  summaries['conv-fresh'].lastModifiedTime = now + 2000;
  client.scheduleRender(true);

  const freshRow = rootEl.querySelector('.lt-row-conv[data-lt-id="conv-fresh"]');
  const exitingRing = freshRow?.querySelector('.lt-shine-ring');
  const convergingDot = freshRow?.querySelector('.lt-glow-dot');
  assert.ok(String(exitingRing?.className || '').includes('is-exiting'), 'completed conversation should play right-converging exit animation on shine ring');
  assert.ok(String(convergingDot?.className || '').includes('is-converging'), 'unread dot should play converging pop-in animation');
  assert.equal(freshRow?.__ltParts?.metaTextEl, null, 'relative updated time should be hidden while unread dot is shown');

  client.teardown();
});

test('New conversation toolbar inserts Topic dropdown selector after project trigger, switches/clears Topic, and reclaims space when unset', () => {
  const { doc } = createMiniDom();
  let pathname = '/';
  let summaries = {};

  // 构造宿主新会话页顶部工具栏：This Computer | [div > project-selector-trigger] | Local Checkout
  const toolbar = doc.createElement('div');
  const locTrigger = doc.createElement('button');
  locTrigger.setAttribute('data-testid', 'location-selector-trigger');
  locTrigger.textContent = 'This Computer';
  const projectWrap = doc.createElement('div');
  const projectTrigger = doc.createElement('button');
  projectTrigger.setAttribute('data-testid', 'project-selector-trigger');
  projectTrigger.setAttribute('data-project-selection', 'project');
  projectTrigger.textContent = 'agy-lattice';
  projectWrap.appendChild(projectTrigger);
  const checkoutTrigger = doc.createElement('button');
  checkoutTrigger.textContent = 'Local Checkout';
  toolbar.appendChild(locTrigger);
  toolbar.appendChild(projectWrap);
  toolbar.appendChild(checkoutTrigger);
  doc.body.appendChild(toolbar);

  let initState = createDefaultState();
  const tpA = applyStatePatch(
    initState,
    { type: 'createTopic', scope: 'projects', projectId: 'p1', name: 'Topic Alpha' },
    1000
  );
  const tpB = applyStatePatch(
    tpA.state,
    { type: 'createTopic', scope: 'projects', projectId: 'p1', name: 'Topic Beta' },
    1001
  );
  initState = tpB.state;

  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: {
      get pathname() {
        return pathname;
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {},
  };

  const mockServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [
            { id: 'p1', name: 'agy-lattice', projectResources: {} },
            { id: 'p2', name: 'other-repo', projectResources: {} },
          ],
        },
      },
    },
  };
  const mockStore = {
    getState: () => ({
      sidebar: { groupBy: 'projects' },
      trajectorySummaries: { summaries },
    }),
    subscribe: () => () => {},
  };
  const mockRouter = {
    navigate: (arg) => {
      if (arg?.to === '/') pathname = '/';
      else if (arg?.to === '/c/$cascadeId') pathname = `/c/${arg.params.cascadeId}`;
      return true;
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    boot: { initialPayload: { state: initState, settings: createDefaultSettings() } },
    hostStore: mockStore,
    hostServices: mockServices,
    hostRouter: mockRouter,
    sendBridge: () => {},
  });

  // 1. 初始无归属 Topic 时，不插入节点、不留空白占位
  assert.equal(doc.getElementById('agy-lattice-new-conv-topic'), null);
  assert.equal(projectWrap.children.length, 1);

  // 2. 点击 Topic Alpha 的「+」进入新会话 -> 在 project-selector-trigger 后插入 Topic 下拉按钮
  const rowA = doc.querySelector(`.lt-row-topic[data-lt-id="${tpA.meta.topic.id}"]`);
  const plusBtn = rowA.querySelectorAll('.lt-icon-btn')[1];
  plusBtn.click();
  client.render();

  const topicBtn = doc.getElementById('agy-lattice-new-conv-topic');
  assert.ok(topicBtn, 'Topic selector button should be inserted after project trigger');
  assert.equal(topicBtn.parentNode, projectWrap);
  assert.equal(projectWrap.children[0], projectTrigger);
  assert.equal(projectWrap.children[1], topicBtn);
  assert.equal(topicBtn.querySelector('.lt-composer-topic-label')?.textContent, 'Topic Alpha');

  // 3. 点击下拉按钮 -> 弹出菜单包含 Topic Alpha（已勾选）、Topic Beta、以及取消归属项
  topicBtn.click();
  const menuEl = doc.querySelector('.lt-popup');
  assert.ok(menuEl, 'Topic dropdown menu should open');
  const menuItems = menuEl.querySelectorAll('[role="menuitem"]');
  assert.equal(menuItems.length, 3);
  assert.equal(menuItems[0].querySelector('.lt-popup-label')?.textContent, 'Topic Alpha');
  assert.ok(menuItems[0].querySelector('.lt-popup-hint'), 'Current topic should show checkmark');
  assert.equal(menuItems[1].querySelector('.lt-popup-label')?.textContent, 'Topic Beta');
  assert.equal(menuItems[1].querySelector('.lt-popup-hint'), null);

  // 4. 切换到 Topic Beta -> 按钮文案立即更新，且新会话创建后归属到 Topic Beta
  menuItems[1].click();
  assert.equal(doc.getElementById('agy-lattice-new-conv-topic')?.querySelector('.lt-composer-topic-label')?.textContent, 'Topic Beta');
  assert.equal(client.getDebugState().pendingNewConvTopic?.topicId, tpB.meta.topic.id);

  // 5. 再次打开菜单点击「取消归属」-> 立即移除节点并回收空白
  doc.getElementById('agy-lattice-new-conv-topic').click();
  const clearItem = doc.querySelector('.lt-popup').querySelectorAll('[role="menuitem"]')[2];
  clearItem.click();
  assert.equal(doc.getElementById('agy-lattice-new-conv-topic'), null);
  assert.equal(projectWrap.children.length, 1);
  assert.equal(client.getDebugState().pendingNewConvTopic, null);

  // 6. 重新点选 Topic Alpha，然后模拟用户手动在顶部栏切换为另一个项目 -> 自动清除并回收空白
  plusBtn.click();
  client.render();
  assert.ok(doc.getElementById('agy-lattice-new-conv-topic'));
  projectTrigger.textContent = 'other-repo';
  client.render();
  assert.equal(doc.getElementById('agy-lattice-new-conv-topic'), null);
  assert.equal(projectWrap.children.length, 1);
  assert.equal(client.getDebugState().pendingNewConvTopic, null);

  // 7. 切回原项目并再次点选 Topic Alpha，再通过下拉切到 Topic Beta 后发送消息 -> 归属 Topic Beta 且按钮消失
  projectTrigger.textContent = 'agy-lattice';
  plusBtn.click();
  client.render();
  doc.getElementById('agy-lattice-new-conv-topic').click();
  doc.querySelector('.lt-popup').querySelectorAll('[role="menuitem"]')[1].click();
  summaries = {
    'c-switched': {
      summary: 'Switched to Beta',
      projectId: 'p1',
      lastModifiedTime: '2026-12-22T12:00:00Z',
    },
  };
  pathname = '/c/c-switched';
  client.render();
  assert.equal(doc.getElementById('agy-lattice-new-conv-topic'), null);
  assert.equal(client.getDebugState().state.projectsScope.convToTopic['c-switched'], tpB.meta.topic.id);

  client.teardown();
});

test('L2 project menu order, Pin Project action, Playlist Add icon, and zh-CN Project translation', async () => {
  const { doc, sidebar } = createMiniDom();
  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: { pathname: '/' },
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };

  // 原生项目行占位，提供 onSettingsClick / onRevealClick 回调供 getNativeProjectCallbacks 采集
  const nativeProjRow = doc.createElement('div');
  nativeProjRow.setAttribute('data-sidebar-section-drop-id', 'p1');
  const nativeProjHeader = doc.createElement('div');
  nativeProjHeader.setAttribute('data-testid', 'project-header');
  const nativeMenuBtn = doc.createElement('button');
  nativeMenuBtn.setAttribute('aria-haspopup', 'menu');
  nativeMenuBtn.__reactFiber$test = {
    memoizedProps: {
      onSettingsClick: () => {},
      onRevealClick: () => {},
      onCopyClick: () => {},
    },
    return: null,
  };
  nativeProjHeader.appendChild(nativeMenuBtn);
  nativeProjRow.appendChild(nativeProjHeader);
  sidebar.appendChild(nativeProjRow);

  let projPinned = false;
  const pinCalls = [];

  const hostStore = {
    getState: () => ({
      sidebar: { groupBy: 'projects' },
      trajectorySummaries: {
        summaries: {
          c1: { title: 'Task 1', projectId: 'p1', lastModifiedTime: Date.now() - 60000 },
        },
      },
    }),
  };
  const hostServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [{ project: { id: 'p1', name: 'Workspace Alpha', path: 'D:/alpha', pinned: projPinned } }],
        },
        pinProject: async (pid) => {
          pinCalls.push(['pin', pid]);
          projPinned = true;
        },
        unpinProject: async (pid) => {
          pinCalls.push(['unpin', pid]);
          projPinned = false;
        },
      },
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore,
    hostServices,
    hostClient: { updateConversationAnnotations: async () => ({}) },
    boot: {
      initialPayload: {
        settings: { locale: 'en', activeConversations: { enabled: false } },
        state: {
          projectsScope: {
            spaces: [{ id: 'sp1', name: 'Work', collapsed: false }],
            projectToSpace: { p1: 'sp1' },
          },
        },
      },
    },
  });

  // 1. 校验新建主题按钮图标为 Playlist Add
  const projRow = sidebar.querySelector('.lt-row-project[data-lt-id="p1"]');
  assert.ok(projRow);
  const newTopicBtn = projRow.querySelectorAll('.lt-icon-btn').find((b) => b.getAttribute('title') === 'New Topic');
  assert.ok(newTopicBtn);
  const topicAddPath = newTopicBtn.querySelector('path')?.getAttribute('d') || '';
  assert.ok(topicAddPath.startsWith('M140-330v-60h280v60H140Z'), 'New Topic icon should use Material Symbols playlist_add path');

  // 2. 打开 L2 Project 更多菜单并校验英文完整顺位
  projRow.dispatchEvent('contextmenu', { clientX: 80, clientY: 120 });
  const getRootMenu = () => doc.body.querySelectorAll('.lt-popup').find((n) => !n.className.includes('lt-popup-sub'));
  const rootMenu = getRootMenu();
  assert.ok(rootMenu);
  const seq = rootMenu.children.map((ch) =>
    ch.getAttribute('role') === 'separator' ? '---' : ch.querySelector('.lt-popup-label')?.textContent
  );
  assert.deepEqual(seq, [
    'Pin Project',
    'Stick',
    'View Relation Graph',
    'Copy Project Name',
    'Project Settings',
    'Show in File Explorer',
    '---',
    'Move to Space',
    'Remove from Space',
    '---',
    'Delete Project',
  ]);

  // 3. 点击 Pin Project -> 触发 pinProject('p1')
  rootMenu.querySelectorAll('.lt-popup-item')[0].click();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(pinCalls, [['pin', 'p1']]);

  // 4. 校验 zh-CN 翻译中除明确保留「工作区」的提示与排序设置项外，其余均使用 Project
  const zhDict = mods.i18n.MESSAGES['zh-CN'];
  const allowedWorkspaceKeys = new Set([
    'settings.freeFloat.projects',
    'settings.stickyLevel.project',
    'toast.spaceDeleted',
    'toast.invalidCrossScopeDrop',
  ]);
  for (const [k, v] of Object.entries(zhDict)) {
    if (allowedWorkspaceKeys.has(k)) continue;
    assert.ok(!String(v).includes('工作区'), `zh-CN key "${k}" should not contain 工作区: ${v}`);
  }
  assert.equal(zhDict['settings.freeFloat.projects'], '工作区');
  assert.equal(mods.i18n.MESSAGES.en['settings.freeFloat.projects'], 'Project');
  assert.equal(zhDict['action.pinProject'], '置顶 Project');
  assert.equal(zhDict['action.unpinProject'], '取消置顶 Project');
  assert.equal(zhDict['action.copyProjectName'], '复制 Project 名称');
  assert.equal(zhDict['action.projectSettings'], 'Project 设置');
  assert.equal(zhDict['action.deleteProject'], '删除 Project');
  assert.equal(zhDict['action.moveToSpace'], '移入空间');

  client.teardown();
});

test('Waiting and error states share unified alert shine ring and aurora alert dot', () => {
  const { doc } = createMiniDom();
  const now = Date.now();
  const win = {
    document: doc,
    location: { pathname: '/' },
    innerWidth: 1200,
    innerHeight: 800,
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame: (fn) => { fn(); return 1; },
    cancelAnimationFrame() {},
  };

  const summaries = {
    'c-wait': {
      title: 'Waiting Chat',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_WAITING_FOR_USER',
      waitingForUser: true,
      lastModifiedTime: now,
    },
    'c-err': {
      title: 'Error Chat',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_ERROR',
      hasError: true,
      lastModifiedTime: now - 1000,
    },
    'c-trans': {
      title: 'Running To Waiting',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_RUNNING',
      lastModifiedTime: now - 2000,
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore: { getState: () => ({ sidebar: { groupBy: 'projects' }, trajectorySummaries: { summaries } }) },
    hostServices: {
      core: {
        projectManagementService: {
          projectsStateProvider: {
            getState: () => [{ project: { id: 'p1', name: 'Workspace One', path: 'D:/p1' } }],
          },
        },
      },
    },
    boot: {
      initialPayload: {
        settings: { activeConversations: { enabled: false } },
        state: {},
      },
    },
  });

  const rootEl = doc.getElementById('agy-lattice-root');
  const waitRow = rootEl.querySelector('.lt-row-conv[data-lt-id="c-wait"]');
  const errRow = rootEl.querySelector('.lt-row-conv[data-lt-id="c-err"]');
  const transRow = rootEl.querySelector('.lt-row-conv[data-lt-id="c-trans"]');

  // 等待中与错误使用完全相同的 alert 流光描边 + alert 极光圆点，不再加静态描边类
  assert.equal(waitRow?.querySelector('.lt-shine-ring')?.getAttribute('data-tone'), 'alert');
  assert.equal(waitRow?.querySelector('.lt-glow-dot')?.getAttribute('data-tone'), 'alert');
  assert.equal(errRow?.querySelector('.lt-shine-ring')?.getAttribute('data-tone'), 'alert');
  assert.equal(errRow?.querySelector('.lt-glow-dot')?.getAttribute('data-tone'), 'alert');
  assert.ok(!String(waitRow?.className || '').includes('lt-indicator-waiting'));
  assert.ok(!String(errRow?.className || '').includes('lt-indicator-error'));

  // 从 running 切到 waiting 时原地复用流光节点并切换为 alert 色系
  const ringBefore = transRow?.querySelector('.lt-shine-ring');
  assert.equal(ringBefore?.getAttribute('data-tone'), 'running');
  summaries['c-trans'].status = 'CASCADE_RUN_STATUS_WAITING_FOR_USER';
  summaries['c-trans'].waitingForUser = true;
  client.scheduleRender(true);
  const ringAfter = transRow?.querySelector('.lt-shine-ring');
  assert.equal(ringAfter, ringBefore, 'running -> waiting should reuse shine ring element in place');
  assert.equal(ringAfter?.getAttribute('data-tone'), 'alert');
  assert.equal(transRow?.querySelector('.lt-glow-dot')?.getAttribute('data-tone'), 'alert');

  client.teardown();
});

test('Switching sorting mode between active and free preserves current order without jump in bundled renderer', () => {
  assert.equal(typeof mods.engine.extractManualOrderSnapshot, 'function');

  const { doc } = createMiniDom();
  const win = {
    location: { pathname: '/' },
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };

  const now = Date.now();
  const summaries = {
    'c-old': {
      cascadeId: 'c-old',
      projectId: 'p1',
      summary: 'Old Conv',
      lastModifiedTime: new Date(now - 500_000).toISOString(),
    },
    'c-new': {
      cascadeId: 'c-new',
      projectId: 'p1',
      summary: 'New Conv',
      lastModifiedTime: new Date(now - 10_000).toISOString(),
    },
    'c-p2': {
      cascadeId: 'c-p2',
      projectId: 'p2',
      summary: 'P2 Newest',
      lastModifiedTime: new Date(now - 1_000).toISOString(),
    },
  };

  const bridgeMsgs = [];
  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    sendBridge: (raw) => bridgeMsgs.push(JSON.parse(raw)),
    hostStore: { getState: () => ({ sidebar: { groupBy: 'projects' }, trajectorySummaries: { summaries } }) },
    hostServices: {
      core: {
        projectManagementService: {
          projectsStateProvider: {
            getState: () => [
              { project: { id: 'p1', name: 'Project One', path: 'D:/p1' } },
              { project: { id: 'p2', name: 'Project Two', path: 'D:/p2' } },
            ],
          },
        },
      },
    },
    boot: {
      initialPayload: {
        settings: { activeConversations: { enabled: false }, sorting: { mode: 'active' } },
        state: {},
      },
    },
  });

  const readOrder = () => {
    const vm = client.getDebugState().viewModel;
    return {
      projects: [...vm.projectsSection.ungroupedProjects.map((p) => p.id)],
      p1Items: [...vm.projectsSection.ungroupedProjects.find((p) => p.id === 'p1').items.map((it) => `${it.kind}:${it.id}`)],
    };
  };

  // 1. 活跃模式初始顺序：p2 (最新) 在 p1 前；p1 内 c-new 在 c-old 前
  const activeOrder = readOrder();
  assert.deepEqual(activeOrder.projects, ['p2', 'p1']);
  assert.deepEqual(activeOrder.p1Items, ['conv:c-new', 'conv:c-old']);

  // 2. 通过 applySync 从 active 切换到 free -> 顺序必须完全保持不变，且发出 freezeManualOrder patch
  client.applySync({
    settings: { activeConversations: { enabled: false }, sorting: { mode: 'free' } },
    state: client.getDebugState().state,
  });
  assert.ok(bridgeMsgs.some((m) => m.type === 'patch' && m.payload?.type === 'freezeManualOrder'));
  const freeOrder = readOrder();
  assert.deepEqual(freeOrder, activeOrder);

  // 3. 再切回 active -> 顺序依然一致
  client.applySync({
    settings: { activeConversations: { enabled: false }, sorting: { mode: 'active' } },
    state: client.getDebugState().state,
  });
  assert.deepEqual(readOrder(), activeOrder);

  // 4. 再次切回 free -> 顺序依然一致
  client.applySync({
    settings: { activeConversations: { enabled: false }, sorting: { mode: 'free' } },
    state: client.getDebugState().state,
  });
  assert.deepEqual(readOrder(), activeOrder);

  client.teardown();
});

test('Auto-sorting (active float, Stick, Pin) triggers FLIP float-up animation without false triggers on collapse or reduced motion', () => {
  const { doc } = createMiniDom();
  let reducedMotion = false;
  const win = {
    location: { pathname: '/' },
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    matchMedia: (q) => ({ matches: String(q).includes('prefers-reduced-motion') ? reducedMotion : false }),
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };

  // 为测试 DOM 动态计算垂直几何坐标（按可视树序每行 28px）
  const origCreateEl = doc.createElement.bind(doc);
  const attachLayoutRect = (el) => {
    el.getBoundingClientRect = () => {
      const root = doc.getElementById('agy-lattice-root');
      const activeRoot = doc.getElementById('agy-lattice-active-root');
      let y = 0;
      let foundTop = null;
      const walk = (node) => {
        if (!node || node.getAttribute?.('hidden') !== null) return;
        const isRow = String(node.className || '').includes('lt-row');
        const isNode = String(node.className || '').includes('lt-node');
        if (node === el) {
          foundTop = y;
        }
        if (isRow) y += 28;
        for (const ch of node.children || []) {
          walk(ch);
        }
        if (isNode && node === el && foundTop === null) {
          foundTop = y;
        }
      };
      if (activeRoot) walk(activeRoot);
      if (root) walk(root);
      if (foundTop === null) return { top: 0, height: 0, bottom: 0, left: 0, right: 0, width: 0 };
      return { top: foundTop, height: 28, bottom: foundTop + 28, left: 0, right: 240, width: 240 };
    };
    return el;
  };
  doc.createElement = (tag) => attachLayoutRect(origCreateEl(tag));

  const now = Date.now();
  const summaries = {
    c1: {
      cascadeId: 'c1',
      projectId: 'p1',
      summary: 'First Conv',
      lastModifiedTime: new Date(now - 10_000).toISOString(),
    },
    c2: {
      cascadeId: 'c2',
      projectId: 'p1',
      summary: 'Second Conv',
      lastModifiedTime: new Date(now - 20_000).toISOString(),
    },
    c3: {
      cascadeId: 'c3',
      projectId: 'p1',
      summary: 'Third Conv',
      lastModifiedTime: new Date(now - 30_000).toISOString(),
    },
  };
  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore: {
      getState: () => ({
        sidebar: { groupBy: 'projects' },
        trajectorySummaries: { summaries },
      }),
    },
    hostServices: {
      core: {
        projectManagementService: {
          projectsStateProvider: {
            getState: () => [
              { project: { id: 'p1', name: 'Project One', path: 'D:/p1' } },
              { project: { id: 'p2', name: 'Project Two', path: 'D:/p2' } },
            ],
          },
        },
      },
    },
    boot: {
      initialPayload: {
        settings: { activeConversations: { enabled: true }, sorting: { mode: 'active' } },
        state: {},
      },
    },
  });

  const rootEl = doc.getElementById('agy-lattice-root');
  const getRow = (cid) => rootEl.querySelector(`.lt-row-conv[data-lt-id="${cid}"]`);
  const hasCls = (el, cls) => String(el?.className || '').split(/\s+/).includes(cls);

  // 首次渲染不应触发排序动画
  assert.equal(hasCls(getRow('c1'), 'lt-sort-float-up'), false);
  assert.equal(hasCls(getRow('c3'), 'lt-sort-float-up'), false);

  // 1. 活跃置顶：c3 变为 running 上浮到首位，c1/c2 下移让位
  summaries.c3.status = 'CASCADE_RUN_STATUS_RUNNING';
  summaries.c3.lastModifiedTime = new Date(now + 1000).toISOString();
  client.scheduleRender(true);

  const c3AfterActive = getRow('c3');
  const c1AfterActive = getRow('c1');
  assert.equal(hasCls(c3AfterActive, 'lt-sort-float-up'), true, 'active-floated conversation should play float-up');
  assert.ok(parseFloat(c3AfterActive.style['--lt-float-dy']) > 0, 'float-up dy should be positive');
  assert.ok(parseFloat(c3AfterActive.style['--lt-float-tilt']) > 0, 'float-up tilt should be clockwise (right trailing down)');
  assert.equal(hasCls(c1AfterActive, 'lt-sort-shift'), true, 'displaced sibling should play smooth shift');
  assert.ok(parseFloat(c1AfterActive.style['--lt-float-dy']) < 0, 'shift dy should be negative');
  assert.ok(parseFloat(c1AfterActive.style['--lt-float-tilt']) < 0, 'shift-down tilt should be counter-clockwise (right trailing up)');

  // 活跃区内新出现的 c3 应触发轻盈上浮入场（26px 上浮位移）
  const activeRootEl = doc.getElementById('agy-lattice-active-root');
  const activeC3 = activeRootEl?.querySelector('.lt-row-conv[data-lt-id="c3"]');
  assert.equal(hasCls(activeC3, 'lt-sort-float-enter'), true, 'newly active conv in Active Zone should float-enter');
  assert.equal(parseFloat(activeC3.style['--lt-float-dy']), 26);

  // 活跃区已有会话时，再新增一个活跃会话 c1：c1 上浮入场、c3 下移让位
  summaries.c1.status = 'CASCADE_RUN_STATUS_WAITING_FOR_USER';
  summaries.c1.waitingForUser = true;
  summaries.c1.lastModifiedTime = new Date(now + 2000).toISOString();
  client.scheduleRender(true);
  const activeC1 = activeRootEl?.querySelector('.lt-row-conv[data-lt-id="c1"]');
  const activeC3Shifted = activeRootEl?.querySelector('.lt-row-conv[data-lt-id="c3"]');
  assert.equal(hasCls(activeC1, 'lt-sort-float-enter'), true, 'second newly active conv should float-enter in Active Zone');
  assert.equal(hasCls(activeC3Shifted, 'lt-sort-shift'), true, 'existing active conv should shift smoothly');

  // 2. Stick 局部置顶：将最底部的 c2 Stick，应上浮到最上方
  client.dispatchPatch({
    type: 'toggleStick',
    targetType: 'conv',
    scope: 'projects',
    projectId: 'p1',
    id: 'c2',
  });
  const c2AfterStick = getRow('c2');
  assert.equal(hasCls(c2AfterStick, 'lt-sort-float-up'), true, 'sticked conversation should play float-up');
  assert.ok(parseFloat(c2AfterStick.style['--lt-float-dy']) > 0);

  // 3. Pin 原生置顶：将 c1 原生置顶到顶部 Pinned 分区，应跨容器上浮
  summaries.c1.annotations = { pinned: true };
  client.scheduleRender(true);
  const c1AfterPin = getRow('c1');
  assert.equal(hasCls(c1AfterPin, 'lt-sort-float-up'), true, 'pinned conversation should float up into Pinned section');
  assert.ok(parseFloat(c1AfterPin.style['--lt-float-dy']) > 0);

  // 3.5 折叠再展开 Pinned L0 分区：不应多播一次上浮入场或排序动画
  client.dispatchPatch({ type: 'setCollapsed', targetType: 'section', id: 'pinned', collapsed: true });
  client.dispatchPatch({ type: 'setCollapsed', targetType: 'section', id: 'pinned', collapsed: false });
  const c1AfterPinnedExpand = getRow('c1');
  assert.equal(hasCls(c1AfterPinnedExpand, 'lt-sort-float-enter'), false, 'expanding Pinned L0 should not play float-enter');
  assert.equal(hasCls(c1AfterPinnedExpand, 'lt-sort-float-up'), false, 'expanding Pinned L0 should not play float-up');
  assert.equal(hasCls(c1AfterPinnedExpand, 'lt-sort-shift'), false, 'expanding Pinned L0 should not play shift');

  // 4. 折叠上方工作区 p1：下方工作区 p2 序位未变，不应误触上浮或让位动效
  client.dispatchPatch({ type: 'setCollapsed', targetType: 'project', id: 'p1', collapsed: true });
  const p2Node = rootEl.querySelector('.lt-node[data-lt-node-key="project:p2"]');
  assert.equal(hasCls(p2Node, 'lt-sort-float-up'), false, 'collapsing above should not trigger float-up');
  assert.equal(hasCls(p2Node, 'lt-sort-shift'), false, 'collapsing above should not trigger shift');

  // 5. prefers-reduced-motion: reduce 开启时完全禁止排序动效
  client.dispatchPatch({ type: 'setCollapsed', targetType: 'project', id: 'p1', collapsed: false });
  reducedMotion = true;
  client.dispatchPatch({
    type: 'toggleStick',
    targetType: 'conv',
    scope: 'projects',
    projectId: 'p1',
    id: 'c2',
  });
  assert.equal(hasCls(getRow('c2'), 'lt-sort-float-up'), false);
  assert.equal(hasCls(getRow('c2'), 'lt-sort-shift'), false);

  client.teardown();
});

test('Manual DnD pulls out cloned title/expanded-branch card with grab-point anchor, lagging inertia, and smooth settle', () => {
  const { doc } = createMiniDom();
  const winListeners = new Map();
  const rafQueue = [];
  let fakeNow = 1000;
  const win = {
    performance: { now: () => fakeNow },
    requestAnimationFrame: (fn) => {
      rafQueue.push(fn);
      return rafQueue.length;
    },
    cancelAnimationFrame: () => {},
    addEventListener: (ev, fn) => {
      if (!winListeners.has(ev)) winListeners.set(ev, new Set());
      winListeners.get(ev).add(fn);
    },
    removeEventListener: (ev, fn) => {
      winListeners.get(ev)?.delete(fn);
    },
  };
  const emitWin = (ev, payload) => {
    for (const fn of winListeners.get(ev) || []) fn(payload);
  };
  const emitDoc = (ev, payload) => {
    doc.dispatchEvent(ev, payload);
  };

  // 为 MiniEl 添加 cloneNode(deep) 支持以验证卡片子树克隆与清理
  const addCloneSupport = (el) => {
    el.cloneNode = (deep) => {
      const copy = doc.createElement(el.tagName.toLowerCase());
      for (const [k, v] of el.attrs.entries()) copy.setAttribute(k, v);
      copy.textContent = el.textContent;
      addCloneSupport(copy);
      if (deep) {
        for (const ch of el.children) {
          addCloneSupport(ch);
          copy.appendChild(ch.cloneNode(true));
        }
      }
      return copy;
    };
    return el;
  };

  // 构造一个已展开的 Project 大层级（含 4 条会话，触发限高裁切渐隐 + 角标）
  const branch = addCloneSupport(doc.createElement('div'));
  branch.className = 'lt-node';
  branch.setAttribute('data-lt-node-key', 'project:p1');
  branch.getBoundingClientRect = () => ({ left: 10, top: 40, width: 230, height: 190 });

  const projRow = addCloneSupport(doc.createElement('div'));
  projRow.className = 'lt-row lt-row-project';
  projRow.setAttribute('data-lt-kind', 'project');
  projRow.setAttribute('data-lt-id', 'p1');
  projRow.setAttribute('data-lt-scope', 'projects');
  projRow.setAttribute('data-lt-label', 'Project Alpha');
  projRow.setAttribute('data-lt-draggable', '1');
  projRow.getBoundingClientRect = () => ({ left: 10, top: 40, width: 230, height: 28 });

  const actions = addCloneSupport(doc.createElement('div'));
  actions.className = 'lt-row-actions';
  projRow.appendChild(actions);

  const childrenWrap = addCloneSupport(doc.createElement('div'));
  childrenWrap.className = 'lt-children';
  let firstConvRow = null;
  for (let i = 1; i <= 4; i++) {
    const cRow = addCloneSupport(doc.createElement('div'));
    cRow.className = 'lt-row lt-row-conv';
    cRow.setAttribute('data-lt-kind', 'conv');
    cRow.setAttribute('data-lt-id', `c${i}`);
    cRow.setAttribute('data-lt-scope', 'projects');
    cRow.setAttribute('data-lt-project-id', 'p1');
    cRow.setAttribute('data-lt-label', `Conv ${i}`);
    cRow.setAttribute('data-lt-draggable', '1');
    cRow.getBoundingClientRect = () => ({ left: 24, top: 68 + (i - 1) * 28, width: 216, height: 28 });
    cRow.textContent = `Conv ${i}`;
    if (i === 1) firstConvRow = cRow;
    childrenWrap.appendChild(cRow);
  }
  branch.appendChild(projRow);
  branch.appendChild(childrenWrap);
  doc.body.appendChild(branch);

  const ctrl = dnd.createDndController({
    win,
    doc,
    getCollapsedContainerKeys: () => [],
    getSortingMode: () => 'free',
    onTempExpandedChange: () => {},
    onDropAction: () => {},
    onInvalidDrop: () => {},
  });

  // 按实际点击点 (50, 52) 抓起并快速向右下拖动
  emitDoc('pointerdown', { button: 0, target: projRow, clientX: 50, clientY: 52 });
  emitWin('pointermove', { clientX: 110, clientY: 92 });

  const ghost = doc.body.querySelector('.lt-drag-ghost');
  assert.ok(ghost, 'drag card should be mounted');
  assert.equal(ghost.getAttribute('data-lt-drag-card'), 'branch', 'expanded project should clone full branch card');
  assert.equal(branch.getAttribute('data-dragging-branch'), '1', 'original expanded branch should be dimmed');
  assert.equal(ghost.style.transformOrigin, '40px 12px', 'transformOrigin should match actual grab point');
  assert.equal(ghost.querySelector('.lt-row-actions'), null, 'cloned card should strip hover action buttons');
  assert.equal(ghost.querySelector('.lt-drag-card-badge')?.textContent, '+4', 'branch card should show child count badge');
  assert.ok(
    String(ghost.querySelector('.lt-drag-card-body')?.className || '').includes('is-clipped'),
    'branch card with >=4 children should enable clipped fade mask'
  );

  // 步进一帧物理 rAF（16ms）：应呈现滞后追随坐标与非零惯性摆角
  fakeNow += 16;
  const tick1 = rafQueue.shift();
  assert.equal(typeof tick1, 'function');
  tick1(fakeNow);
  const tf = String(ghost.style.transform || '');
  const m = tf.match(/translate3d\(([-\d.]+)px,\s*([-\d.]+)px,\s*0\)\s*rotate\(([-\d.]+)deg\)/);
  assert.ok(m, `expected translate3d + rotate transform, got: ${tf}`);
  const curX = parseFloat(m[1]);
  const curAngle = parseFloat(m[3]);
  // 目标 X = 110 - 40 = 70，起点 X = 10 -> 滞后一帧应严格落在 (10, 70) 之间
  assert.ok(curX > 10 && curX < 70, `expected lagging curX between 10 and 70, got ${curX}`);
  assert.ok(Math.abs(curAngle) > 0.05, `expected non-zero inertial tilt angle, got ${curAngle}`);

  // 松手后进入平滑收尾状态，且清理原树占位标记
  emitWin('pointerup', {});
  assert.equal(branch.getAttribute('data-dragging-branch'), null);
  assert.ok(String(ghost.className || '').includes('is-settling'), 'released card should enter settling fade-out');

  // 拖拽大层级内部的单条会话：应仅拉出单行标题卡片（row），绝不误克隆外层 Project 分支
  // 同时验证方案 A 呼吸空槽让位：悬停在 c3 上半区（before）时，c1/c2 向上让位 -8px，c3/c4 向下让位 +8px
  const convRows = childrenWrap.children;
  const thirdConvRow = convRows[2];
  thirdConvRow.setAttribute('data-lt-drop-target', '1');
  doc.elementFromPoint = () => thirdConvRow;

  emitDoc('pointerdown', { button: 0, target: firstConvRow, clientX: 44, clientY: 80 });
  // c3 静态 top = 68 + 2 * 28 = 124，高度 28 -> y=128 位于上半区（before）
  emitWin('pointermove', { clientX: 60, clientY: 128 });
  const convGhost = doc.body.querySelector('.lt-drag-ghost');
  assert.equal(convGhost?.getAttribute('data-lt-drag-card'), 'row', 'dragging child conv must create single-row card');
  assert.equal(branch.getAttribute('data-dragging-branch'), null, 'parent branch must not dim when dragging child conv');
  assert.equal(thirdConvRow.getAttribute('data-drop-pos'), 'before');
  assert.equal(convRows[0].style['--lt-drop-shift'], '-8px', 'siblings above insert gap should shift up -8px');
  assert.equal(convRows[1].style['--lt-drop-shift'], '-8px', 'siblings above insert gap should shift up -8px');
  assert.equal(convRows[2].style['--lt-drop-shift'], '8px', 'target and siblings below insert gap should shift down +8px');
  assert.equal(convRows[3].style['--lt-drop-shift'], '8px', 'target and siblings below insert gap should shift down +8px');

  // 松手有效落位后应立即清除临时视觉让位，避免与真实重排叠加
  emitWin('pointerup', {});
  assert.equal(convRows[2].style['--lt-drop-shift'], undefined);
  assert.equal(String(convRows[2].className || '').includes('lt-drop-displaced'), false);

  // 验证垂直拖拽力矩方向与幅度随捏持点横向位置变化（左侧负角、正中趋零、右侧正角）
  doc.elementFromPoint = () => null;
  const measureVerticalPullAngle = (grabX) => {
    rafQueue.length = 0;
    emitDoc('pointerdown', { button: 0, target: firstConvRow, clientX: grabX, clientY: 80 });
    // 纯垂直向下拖动 28px（firstConvRow left=24, width=216 -> 中心 x=132）
    emitWin('pointermove', { clientX: grabX, clientY: 108 });
    const g = doc.body.querySelector('.lt-drag-ghost');
    fakeNow += 16;
    const t = rafQueue.shift();
    t(fakeNow);
    const match = String(g?.style?.transform || '').match(/rotate\(([-\d.]+)deg\)/);
    emitWin('pointerup', {});
    return match ? parseFloat(match[1]) : NaN;
  };
  const leftAngle = measureVerticalPullAngle(36);    // 靠左侧（gripBias ≈ -0.89）
  const centerAngle = measureVerticalPullAngle(132); // 正中（gripBias = 0）
  const rightAngle = measureVerticalPullAngle(228);  // 靠右侧（gripBias ≈ +0.89）
  assert.ok(leftAngle < -0.1, `pulling down from left side should tilt counter-clockwise, got ${leftAngle}`);
  assert.ok(Math.abs(centerAngle) < 0.05, `pulling down from center should stay level, got ${centerAngle}`);
  assert.ok(rightAngle > 0.1, `pulling down from right side should tilt clockwise, got ${rightAngle}`);

  ctrl.destroy();
});

test('Pin Project via shared native onTogglePin (even when off-screen) moves project into L0 Pinned and restores to Space on Unpin', async () => {
  const { doc, sidebar } = createMiniDom();
  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: { pathname: '/' },
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };

  // 模拟真实 Antigravity React 闭包语义：每次状态变更重新生成捕获最新 pinnedIds 快照的 onTogglePin 闭包，
  // 且当项目 p1 被 Pin 移出普通列表 DOM 视口后，仅活着的兄弟行 p3 上有最新闭包。
  // 若误用了 p1 置顶前缓存的过期闭包（snapshot 不含 p1），取消置顶会错误执行重加！
  let pinnedIds = [];
  const toggledIds = [];
  const makeClosuredTogglePin = (snapshot) => (pid) => {
    toggledIds.push(pid);
    const wasPinned = snapshot.includes(pid);
    pinnedIds = wasPinned ? pinnedIds.filter((x) => x !== pid) : (pinnedIds.includes(pid) ? pinnedIds : [...pinnedIds, pid]);
    syncNativeDomFibers();
  };

  const nativeRowP1 = doc.createElement('div');
  nativeRowP1.setAttribute('data-sidebar-section-drop-id', 'p1');
  const nativeHeaderP1 = doc.createElement('div');
  nativeHeaderP1.setAttribute('data-testid', 'project-header');
  const nativeBtnP1 = doc.createElement('button');
  nativeBtnP1.setAttribute('aria-haspopup', 'menu');
  nativeHeaderP1.appendChild(nativeBtnP1);
  nativeRowP1.appendChild(nativeHeaderP1);
  sidebar.appendChild(nativeRowP1);

  const nativeRowP3 = doc.createElement('div');
  nativeRowP3.setAttribute('data-sidebar-section-drop-id', 'p3');
  const nativeHeaderP3 = doc.createElement('div');
  nativeHeaderP3.setAttribute('data-testid', 'project-header');
  const nativeBtnP3 = doc.createElement('button');
  nativeBtnP3.setAttribute('aria-haspopup', 'menu');
  nativeHeaderP3.appendChild(nativeBtnP3);
  nativeRowP3.appendChild(nativeHeaderP3);
  sidebar.appendChild(nativeRowP3);

  function syncNativeDomFibers() {
    const freshToggle = makeClosuredTogglePin([...pinnedIds]);
    // 模拟 p1 被 Pin 后移出原生普通列表（从 DOM 移除）
    if (pinnedIds.includes('p1')) {
      if (nativeRowP1.parentNode) nativeRowP1.remove();
    } else if (!nativeRowP1.parentNode) {
      sidebar.appendChild(nativeRowP1);
    }
    if (nativeRowP1.parentNode) {
      nativeBtnP1.__reactFiber$test = {
        memoizedProps: { onPinClick: () => freshToggle('p1'), isPinned: pinnedIds.includes('p1') },
        return: { memoizedProps: { projectId: 'p1', isPinned: pinnedIds.includes('p1'), onTogglePin: freshToggle }, return: null },
      };
    }
    nativeBtnP3.__reactFiber$test = {
      memoizedProps: { onPinClick: () => freshToggle('p3'), isPinned: pinnedIds.includes('p3') },
      return: { memoizedProps: { projectId: 'p3', isPinned: pinnedIds.includes('p3'), onTogglePin: freshToggle }, return: null },
    };
  }
  syncNativeDomFibers();

  const hostStore = {
    getState: () => ({
      sidebar: { groupBy: 'projects' },
      trajectorySummaries: {
        summaries: {
          c1: { title: 'Conv in P1', projectId: 'p1', lastModifiedTime: Date.now() - 60000 },
          c2: { title: 'Conv in P2', projectId: 'p2', lastModifiedTime: Date.now() - 30000 },
        },
      },
    }),
  };
  const hostServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [
            { project: { id: 'p1', name: 'Project One', path: 'D:/p1', pinned: pinnedIds.includes('p1') } },
            { project: { id: 'p2', name: 'Project Two', path: 'D:/p2', pinned: pinnedIds.includes('p2') } },
            { project: { id: 'p3', name: 'Project Three', path: 'D:/p3', pinned: pinnedIds.includes('p3') } },
          ],
        },
      },
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore,
    hostServices,
    hostClient: { updateConversationAnnotations: async () => ({}) },
    boot: {
      initialPayload: {
        settings: { locale: 'en', activeConversations: { enabled: false } },
        state: {
          projectsScope: {
            spaces: [{ id: 'sp1', name: 'My Space', collapsed: false }],
            projectToSpace: { p2: 'sp1' },
          },
        },
      },
    },
  });

  const getRootMenu = () => doc.body.querySelectorAll('.lt-popup').find((n) => !n.className.includes('lt-popup-sub'));

  // 1. 初始态：无 Pinned 分区，p2 位于 Projects 分区（My Space 下）
  assert.equal(sidebar.querySelector('[data-lt-section="pinned"]'), null);
  assert.ok(sidebar.querySelector('[data-lt-section="projects"]')?.querySelector('.lt-row-project[data-lt-id="p2"]'));

  // 2. 通过会话 c2 的右键菜单 -> Pin -> Pin Entire Project 置顶离屏项目 p2
  const conv2Row = sidebar.querySelector('.lt-row-conv[data-lt-id="c2"]');
  assert.ok(conv2Row);
  conv2Row.dispatchEvent('contextmenu', { clientX: 80, clientY: 160 });
  const convMenu = getRootMenu();
  convMenu.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === 'Pin').click();
  const pinSub = doc.body.querySelector('.lt-popup-sub');
  const pinProjItem = pinSub.querySelectorAll('.lt-popup-item').find((el) => el.querySelector('.lt-popup-label')?.textContent === 'Pin Entire Project');
  assert.ok(pinProjItem);
  pinProjItem.click();
  await new Promise((r) => setTimeout(r, 20));
  client.render();

  assert.deepEqual(toggledIds, ['p2']);
  assert.equal(pinnedIds.includes('p2'), true);

  // 3. p2 已移入 L0 Pinned 分区，并从 Projects 分区互斥隐藏
  const pinnedSec = sidebar.querySelector('[data-lt-section="pinned"]');
  assert.ok(pinnedSec, 'L0 Pinned section should appear when a project is pinned');
  assert.ok(pinnedSec.querySelector('.lt-row-project[data-lt-id="p2"]'), 'Pinned project should render inside Pinned section');
  assert.equal(sidebar.querySelector('[data-lt-section="projects"]')?.querySelector('.lt-row-project[data-lt-id="p2"]'), null);

  // 4. 在 Pinned 分区内打开 p2 菜单，首位应为 Unpin Project，点击后恢复回原 Space
  const pinnedP2Row = pinnedSec.querySelector('.lt-row-project[data-lt-id="p2"]');
  pinnedP2Row.dispatchEvent('contextmenu', { clientX: 80, clientY: 100 });
  const p2Menu = getRootMenu();
  const firstItem = p2Menu.querySelectorAll('.lt-popup-item')[0];
  assert.equal(firstItem.querySelector('.lt-popup-label')?.textContent, 'Unpin Project');
  firstItem.click();
  await new Promise((r) => setTimeout(r, 20));
  client.render();

  assert.deepEqual(toggledIds, ['p2', 'p2']);
  assert.equal(pinnedIds.includes('p2'), false);
  assert.equal(sidebar.querySelector('[data-lt-section="pinned"]'), null);
  assert.ok(sidebar.querySelector('[data-lt-section="projects"]')?.querySelector('.lt-row-project[data-lt-id="p2"]'));

  // 5. 测试曾存在于原生 DOM、置顶后被移出普通列表的 p1：取消置顶时必须读取活着的兄弟行最新闭包，绝不误用旧闭包导致重加
  const p1Row = sidebar.querySelector('[data-lt-section="projects"]')?.querySelector('.lt-row-project[data-lt-id="p1"]');
  assert.ok(p1Row);
  p1Row.dispatchEvent('contextmenu', { clientX: 80, clientY: 90 });
  getRootMenu().querySelectorAll('.lt-popup-item')[0].click();
  await new Promise((r) => setTimeout(r, 20));
  client.render();
  assert.equal(pinnedIds.includes('p1'), true);
  assert.equal(nativeRowP1.parentNode, null, 'p1 should be unmounted from native normal list after pin');

  const pinnedP1Row = sidebar.querySelector('[data-lt-section="pinned"]')?.querySelector('.lt-row-project[data-lt-id="p1"]');
  assert.ok(pinnedP1Row);
  pinnedP1Row.dispatchEvent('contextmenu', { clientX: 80, clientY: 90 });
  const unpinP1Btn = getRootMenu().querySelectorAll('.lt-popup-item')[0];
  assert.equal(unpinP1Btn.querySelector('.lt-popup-label')?.textContent, 'Unpin Project');
  unpinP1Btn.click();
  await new Promise((r) => setTimeout(r, 20));
  client.render();
  assert.equal(pinnedIds.includes('p1'), false, 'Unpinning p1 must use fresh closure and NOT re-pin p1');
  assert.equal(sidebar.querySelector('[data-lt-section="pinned"]'), null);

  client.teardown();
});

test('stickFilled icon renders unique SVG linearGradient bound to active shinePalette CSS variables', () => {
  const { doc } = createMiniDom();
  const svg1 = mods.ui.makeIcon(doc, 'stickFilled', 13);
  const svg2 = mods.ui.makeIcon(doc, 'stickFilled', 13);

  const grad1 = svg1.querySelector('linearGradient');
  const grad2 = svg2.querySelector('linearGradient');
  assert.ok(grad1 && grad2, 'stickFilled icons should embed linearGradient defs');
  assert.notEqual(grad1.getAttribute('id'), grad2.getAttribute('id'), 'each stickFilled icon should have a unique gradient id');
  assert.equal(svg1.getAttribute('fill'), `url(#${grad1.getAttribute('id')})`);

  const stops = grad1.querySelectorAll('stop');
  assert.deepEqual(
    stops.map((s) => s.getAttribute('class')),
    ['lt-stick-stop-1', 'lt-stick-stop-2', 'lt-stick-stop-3']
  );

  for (const palette of ['aurora', 'starlight', 'celadon', 'mist']) {
    assert.match(mods.styles.LATTICE_CSS, new RegExp(`\\[data-lattice-shine="${palette}"\\][\\s\\S]*?--lt-stick-c1:`));
  }
  assert.match(mods.styles.LATTICE_CSS, /\.lt-stick-stop-1\s*\{\s*stop-color:\s*var\(--lt-stick-c1/);
});

test('Count badge is minimal inline next to title, collapsed-only, includes L2 (topics + ungrouped L4), and yields to dots', () => {
  // 方案 A：去胶囊化，无背景底色与阴影
  const countBlockMatch = mods.styles.LATTICE_CSS.match(/\.lt-section-count,\s*\.lt-row-count\s*\{([^}]*)\}/);
  assert.ok(countBlockMatch, 'count style block should exist');
  assert.ok(!countBlockMatch[1].includes('background'), 'count should not have pill background');
  assert.ok(!countBlockMatch[1].includes('box-shadow'), 'count should not have box-shadow');

  // 方案 C：仅折叠态显示，展开态隐藏
  assert.match(
    mods.styles.LATTICE_CSS,
    /\.lt-section-toggle\[aria-expanded="true"\] \.lt-section-count,\s*\.lt-row-btn\[aria-expanded="true"\] \.lt-row-count\s*\{\s*display:\s*none !important;/
  );

  // 提示点避让规则
  assert.match(
    mods.styles.LATTICE_CSS,
    /\.lt-row\[data-lt-has-dot="1"\] \.lt-row-count[\s\S]*?\.lt-section-head\[data-lt-has-dot="1"\] \.lt-section-count[\s\S]*?display:\s*none !important;/
  );
  assert.match(
    mods.styles.LATTICE_CSS,
    /\.lt-row:has\(> \.lt-row-btn > \.lt-row-meta \.lt-glow-dot\) \.lt-row-count[\s\S]*?\.lt-section-head:has\(> \.lt-row-meta \.lt-glow-dot\) \.lt-section-count[\s\S]*?display:\s*none !important;/
  );

  const { doc } = createMiniDom();
  const win = {
    location: { pathname: '/' },
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };

  const now = Date.now();
  const summaries = {
    'c-unread': {
      title: 'Unread conv',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_IDLE',
      lastModifiedTime: now - 5_000,
    },
    'c-wait': {
      title: 'Waiting conv',
      projectId: 'p2',
      status: 'CASCADE_RUN_STATUS_WAITING_FOR_USER',
      waitingForUser: true,
      lastModifiedTime: now - 4_000,
    },
    'c-run': {
      title: 'Running conv',
      projectId: 'p3',
      status: 'CASCADE_RUN_STATUS_RUNNING',
      lastModifiedTime: now - 3_000,
    },
    'c-idle-in-topic-1': {
      title: 'Topic conv 1',
      projectId: 'p4',
      status: 'CASCADE_RUN_STATUS_IDLE',
      lastModifiedTime: now - 2_000,
    },
    'c-idle-in-topic-2': {
      title: 'Topic conv 2',
      projectId: 'p4',
      status: 'CASCADE_RUN_STATUS_IDLE',
      lastModifiedTime: now - 1_500,
    },
    'c-idle-ungrouped': {
      title: 'Ungrouped L4 conv',
      projectId: 'p4',
      status: 'CASCADE_RUN_STATUS_IDLE',
      lastModifiedTime: now - 1_000,
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore: { getState: () => ({ sidebar: { groupBy: 'projects' }, trajectorySummaries: { summaries } }) },
    hostServices: {
      core: {
        projectManagementService: {
          projectsStateProvider: {
            getState: () => [
              { project: { id: 'p1', name: 'P1', path: 'D:/p1' } },
              { project: { id: 'p2', name: 'P2', path: 'D:/p2' } },
              { project: { id: 'p3', name: 'P3', path: 'D:/p3' } },
              { project: { id: 'p4', name: 'P4', path: 'D:/p4' } },
            ],
          },
        },
      },
    },
    boot: {
      initialPayload: {
        settings: {
          showCounts: true,
          activeConversations: { enabled: true, collapsed: true },
        },
        state: {
          projectsScope: {
            spaces: [
              { id: 'sp-unread', name: 'Space Unread', collapsed: true, manualUnread: true },
              { id: 'sp-wait', name: 'Space Wait', collapsed: true },
              { id: 'sp-run', name: 'Space Run', collapsed: true },
              { id: 'sp-idle', name: 'Space Idle', collapsed: false },
            ],
            projectToSpace: {
              p1: 'sp-unread',
              p2: 'sp-wait',
              p3: 'sp-run',
              p4: 'sp-idle',
            },
            projectMeta: {
              p4: { collapsed: true },
            },
            topicsByProject: {
              p4: [{ id: 't-p4', name: 'Topic in P4', collapsed: true }],
            },
            convToTopic: {
              'c-idle-in-topic-1': 't-p4',
              'c-idle-in-topic-2': 't-p4',
            },
          },
          conversationsScope: {
            topics: [
              { id: 't-unread', name: 'Topic Unread', collapsed: true, manualUnread: true },
              { id: 't-idle', name: 'Topic Idle', collapsed: true },
            ],
          },
        },
      },
    },
  });

  const rootEl = doc.getElementById('agy-lattice-root');
  const activeHead = doc.getElementById('agy-lattice-active-root')?.querySelector('.lt-section-head');
  const activeCountEl = activeHead?.querySelector('.lt-title-group')?.querySelector('.lt-section-count');
  assert.ok(activeCountEl, 'active count should sit inside title-group');
  assert.ok(activeHead?.querySelector('.lt-glow-dot'), 'collapsed active header should render alert/unread dot');
  assert.equal(activeHead?.getAttribute('data-lt-has-dot'), '1', 'active header with dot should hide count');

  const spUnread = rootEl.querySelector('.lt-row-space[data-lt-id="sp-unread"]');
  const spWait = rootEl.querySelector('.lt-row-space[data-lt-id="sp-wait"]');
  const spRun = rootEl.querySelector('.lt-row-space[data-lt-id="sp-run"]');
  const spIdle = rootEl.querySelector('.lt-row-space[data-lt-id="sp-idle"]');

  // 方案 B：L1 Space 计数位于 .lt-title-group 内，不再位于 .lt-row-meta 内
  assert.ok(spUnread?.querySelector('.lt-title-group')?.querySelector('.lt-row-count'));
  assert.equal(spUnread?.querySelector('.lt-row-meta')?.querySelector('.lt-row-count'), null);
  assert.equal(spUnread?.getAttribute('data-lt-has-dot'), '1', 'unread space row should mark data-lt-has-dot');
  assert.equal(spWait?.getAttribute('data-lt-has-dot'), '1', 'waiting/error space row should mark data-lt-has-dot');
  assert.equal(spRun?.getAttribute('data-lt-has-dot'), null, 'running-only space row has no dot so count stays visible');
  assert.equal(spIdle?.getAttribute('data-lt-has-dot'), null, 'idle space row has no dot');
  assert.equal(spIdle?.querySelector('.lt-row-btn')?.getAttribute('aria-expanded'), 'true', 'expanded space hides count via aria-expanded=true');

  // L2 Project：显示直接子项计数（1 个 L3 主题 + 1 个无主题 L4 会话 = 2），且位于 .lt-title-group 内
  const projP4 = rootEl.querySelector('.lt-row-project[data-lt-id="p4"]');
  const projCountEl = projP4?.querySelector('.lt-title-group')?.querySelector('.lt-row-count');
  assert.ok(projCountEl, 'L2 project row should render count inside title-group');
  assert.equal(projP4?.querySelector('.lt-row-meta')?.querySelector('.lt-row-count'), null);
  assert.equal(projCountEl.textContent, '2', 'L2 count should equal L3 topics + ungrouped L4 conversations');
  assert.equal(projP4?.querySelector('.lt-row-btn')?.getAttribute('aria-expanded'), 'false');

  // L3 Topic：计数位于 .lt-title-group 内
  const tUnread = rootEl.querySelector('.lt-row-topic[data-lt-id="t-unread"]');
  const tIdle = rootEl.querySelector('.lt-row-topic[data-lt-id="t-idle"]');
  assert.ok(tUnread?.querySelector('.lt-title-group')?.querySelector('.lt-row-count'));
  assert.equal(tUnread?.querySelector('.lt-row-meta')?.querySelector('.lt-row-count'), null);
  assert.equal(tUnread?.getAttribute('data-lt-has-dot'), '1', 'unread topic row should mark data-lt-has-dot');
  assert.equal(tIdle?.getAttribute('data-lt-has-dot'), null, 'idle topic row has no dot so count stays visible');

  // 等待中切为进行中（仅有流光环无提示点）时，data-lt-has-dot 同步移除，恢复内容计数显示
  summaries['c-wait'].status = 'CASCADE_RUN_STATUS_RUNNING';
  summaries['c-wait'].waitingForUser = false;
  client.scheduleRender(true);
  const spWaitAfter = rootEl.querySelector('.lt-row-space[data-lt-id="sp-wait"]');
  assert.equal(spWaitAfter?.querySelector('.lt-glow-dot'), null);
  assert.equal(spWaitAfter?.getAttribute('data-lt-has-dot'), null, 'clearing alert dot should restore count visibility');

  client.teardown();
});

test('L1/L2/L3 containers show both unread dot and running shine ring when containing both unread and running conversations', () => {
  const { doc } = createMiniDom();
  const now = Date.now();
  const win = {
    document: doc,
    location: { pathname: '/' },
    innerWidth: 1200,
    innerHeight: 800,
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame: (fn) => { fn(); return 1; },
    cancelAnimationFrame() {},
  };

  const summaries = {
    'c-run': {
      title: 'Running Conv',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_RUNNING',
      currentRunStartTime: now - 30000,
      lastModifiedTime: now,
    },
    'c-unread': {
      title: 'Unread Conv',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_IDLE',
      lastModifiedTime: now - 1000,
      annotations: { markedAsUnread: true },
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore: { getState: () => ({ sidebar: { groupBy: 'projects' }, trajectorySummaries: { summaries } }) },
    hostServices: {
      core: {
        projectManagementService: {
          projectsStateProvider: {
            getState: () => [{ project: { id: 'p1', name: 'Workspace One', path: 'D:/p1' } }],
          },
        },
      },
    },
    boot: {
      initialPayload: {
        settings: { activeConversations: { enabled: false } },
        state: {
          projectsScope: {
            spaces: [{ id: 's1', name: 'Space 1', collapsed: false }],
            projectToSpace: { p1: 's1' },
            projectMeta: { p1: { collapsed: false } },
            topicsByProject: { p1: [{ id: 't1', name: 'Topic 1', collapsed: true }] },
            convToTopic: { 'c-run': 't1', 'c-unread': 't1' },
          },
        },
      },
    },
  });

  const rootEl = doc.getElementById('agy-lattice-root');

  // 1. L3 Topic 折叠：同时显示 running 流光描边 + unread 极光提示点
  const tRow = rootEl.querySelector('.lt-row-topic[data-lt-id="t1"]');
  assert.equal(tRow?.querySelector('.lt-shine-ring')?.getAttribute('data-tone'), 'running');
  assert.equal(tRow?.querySelector('.lt-glow-dot')?.getAttribute('data-tone'), 'unread');
  assert.equal(tRow?.getAttribute('data-lt-has-dot'), '1');

  // 2. L2 Project 折叠：向上透传后同时显示 running 流光描边 + unread 极光提示点
  client.applySync({
    state: {
      projectsScope: {
        spaces: [{ id: 's1', name: 'Space 1', collapsed: false }],
        projectToSpace: { p1: 's1' },
        projectMeta: { p1: { collapsed: true } },
        topicsByProject: { p1: [{ id: 't1', name: 'Topic 1', collapsed: true }] },
        convToTopic: { 'c-run': 't1', 'c-unread': 't1' },
      },
    },
  });
  const pRow = rootEl.querySelector('.lt-row-project[data-lt-id="p1"]');
  assert.equal(pRow?.querySelector('.lt-shine-ring')?.getAttribute('data-tone'), 'running');
  assert.equal(pRow?.querySelector('.lt-glow-dot')?.getAttribute('data-tone'), 'unread');

  // 3. L1 Space 折叠：向上透传后同时显示 running 流光描边 + unread 极光提示点
  client.applySync({
    state: {
      projectsScope: {
        spaces: [{ id: 's1', name: 'Space 1', collapsed: true }],
        projectToSpace: { p1: 's1' },
        projectMeta: { p1: { collapsed: true } },
        topicsByProject: { p1: [{ id: 't1', name: 'Topic 1', collapsed: true }] },
        convToTopic: { 'c-run': 't1', 'c-unread': 't1' },
      },
    },
  });
  const sRow = rootEl.querySelector('.lt-row-space[data-lt-id="s1"]');
  assert.equal(sRow?.querySelector('.lt-shine-ring')?.getAttribute('data-tone'), 'running');
  assert.equal(sRow?.querySelector('.lt-glow-dot')?.getAttribute('data-tone'), 'unread');

  // 4. 当运行中会话完成后，L1 Space 流光描边退场，保留未读提示点
  summaries['c-run'].status = 'CASCADE_RUN_STATUS_IDLE';
  summaries['c-run'].lastModifiedTime = now + 2000;
  client.scheduleRender(true);
  const sRowAfter = rootEl.querySelector('.lt-row-space[data-lt-id="s1"]');
  assert.ok(String(sRowAfter?.querySelector('.lt-shine-ring')?.className || '').includes('is-exiting'));
  assert.equal(sRowAfter?.querySelector('.lt-glow-dot')?.getAttribute('data-tone'), 'unread');

  client.teardown();
});

test('Active conversation stays unread after finishing or manual mark until page interaction or switching away and back', async () => {
  const { doc, sidebar } = createMiniDom();
  const now = Date.now();
  let currentPath = '/c/c1';
  const win = {
    document: doc,
    location: { get pathname() { return currentPath; } },
    innerWidth: 1200,
    innerHeight: 800,
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame: (fn) => { fn(); return 1; },
    cancelAnimationFrame() {},
  };

  // 模拟主聊天区页面和输入框
  const mainPane = doc.createElement('main');
  const chatInput = doc.createElement('textarea');
  mainPane.appendChild(chatInput);
  doc.body.appendChild(mainPane);

  // 原生侧边栏给 c1 标 data-unread="false"（模拟原生把当前打开会话直接视作已读）
  const nativeRow1 = doc.createElement('div');
  nativeRow1.setAttribute('data-testid', 'conversation-row-sidebar');
  nativeRow1.setAttribute('data-cascade-id', 'c1');
  nativeRow1.setAttribute('data-unread', 'false');
  sidebar.appendChild(nativeRow1);

  const summaries = {
    c1: {
      title: 'Current Active Chat',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_RUNNING',
      lastModifiedTime: now - 1000,
      annotations: {},
    },
    c2: {
      title: 'Other Chat',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_IDLE',
      lastModifiedTime: now - 5000,
      annotations: {},
    },
  };

  const annCalls = [];
  const hostClient = {
    updateConversationAnnotations: async (cid, ann) => {
      annCalls.push({ cid, ann });
      summaries[cid].annotations = { ...(summaries[cid].annotations || {}), ...ann };
    },
    deleteCascadeTrajectory: async () => {},
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore: { getState: () => ({ sidebar: { groupBy: 'projects' }, trajectorySummaries: { summaries } }) },
    hostServices: {
      core: {
        projectManagementService: {
          projectsStateProvider: {
            getState: () => [{ project: { id: 'p1', name: 'Workspace One', path: 'D:/p1' } }],
          },
        },
      },
    },
    hostClient,
    boot: {
      initialPayload: {
        settings: { activeConversations: { enabled: false } },
        state: {},
      },
    },
  });

  const rootEl = doc.getElementById('agy-lattice-root');
  const getC1Dot = () => rootEl.querySelector('.lt-row-conv[data-lt-id="c1"]')?.querySelector('.lt-glow-dot');

  // 1. 当前打开的 c1 从 running 变为 idle 完成 -> 必须显示未读提示点（即使原生 data-unread="false"）
  summaries.c1.status = 'CASCADE_RUN_STATUS_IDLE';
  summaries.c1.lastModifiedTime = now + 2000;
  client.scheduleRender(true);
  assert.equal(getC1Dot()?.getAttribute('data-tone'), 'unread', 'active conversation finishing must show unread dot');

  // 2. 在侧边栏内点击或滚动 -> 不应误消 c1 的未读状态
  const c1Row = rootEl.querySelector('.lt-row-conv[data-lt-id="c1"]');
  doc.dispatchEvent('pointerdown', { target: c1Row });
  doc.dispatchEvent('wheel', { target: rootEl });
  assert.equal(getC1Dot()?.getAttribute('data-tone'), 'unread', 'sidebar interaction must not mark active conv read');

  // 3. 在打开的会话页面滑动滚轮 -> 立即变为已读
  doc.dispatchEvent('wheel', { target: mainPane });
  assert.equal(getC1Dot(), null, 'scrolling main conversation page should mark active conv read');

  // 4. 再次运行完成 -> 切到其他会话 c2 时 c1 仍保持未读 -> 切回 c1 后变为已读
  summaries.c1.status = 'CASCADE_RUN_STATUS_RUNNING';
  client.scheduleRender(true);
  summaries.c1.status = 'CASCADE_RUN_STATUS_IDLE';
  summaries.c1.lastModifiedTime = now + 6000;
  client.scheduleRender(true);
  assert.equal(getC1Dot()?.getAttribute('data-tone'), 'unread');

  currentPath = '/c/c2';
  client.scheduleRender(true);
  assert.equal(getC1Dot()?.getAttribute('data-tone'), 'unread', 'switching away without interacting keeps c1 unread');

  currentPath = '/c/c1';
  client.scheduleRender(true);
  assert.equal(getC1Dot(), null, 'switching back to c1 marks it read');

  // 5. 手动标记未读同样遵循该规则：点击输入框或切走再切回后自动已读并同步宿主
  summaries.c1.annotations.markedAsUnread = true;
  client.scheduleRender(true);
  assert.equal(getC1Dot()?.getAttribute('data-tone'), 'unread');

  doc.dispatchEvent('pointerdown', { target: chatInput });
  await new Promise((r) => setTimeout(r, 10));
  client.scheduleRender(true);
  assert.equal(getC1Dot(), null, 'clicking composer input clears manual unread');
  assert.ok(annCalls.some((c) => c.cid === 'c1' && c.ann.markedAsUnread === false), 'host markedAsUnread should be cleared');

  // 手动标记未读后切到 c2 再切回 c1 -> 同样清除手动未读
  summaries.c1.annotations.markedAsUnread = true;
  client.scheduleRender(true);
  assert.equal(getC1Dot()?.getAttribute('data-tone'), 'unread');
  currentPath = '/c/c2';
  client.scheduleRender(true);
  assert.equal(getC1Dot()?.getAttribute('data-tone'), 'unread');
  currentPath = '/c/c1';
  client.scheduleRender(true);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(getC1Dot(), null, 'switching away and back clears manual unread');

  client.teardown();
});

test('Active sessions persist via syncActivePool and survive cold-start empty catalog on reopen', () => {
  const { doc, sidebar } = createMiniDom();
  const nav = doc.createElement('div');
  nav.setAttribute('data-testid', 'sidebar-navigation-items');
  nav.insertAdjacentElement = (_pos, el) => {
    doc.body.insertBefore(el, sidebar);
    return el;
  };
  const projHeader = doc.createElement('span');
  projHeader.textContent = 'Projects';
  sidebar.appendChild(projHeader);
  doc.body.insertBefore(nav, sidebar);

  let summaries = {};
  const hostStore = {
    getState: () => ({
      trajectorySummaries: { summaries },
      sidebar: { groupBy: 'projects' },
    }),
  };
  const hostServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [{ id: 'p1', name: 'Workspace A', path: 'd:/p1' }],
        },
      },
    },
  };
  const bridged = [];
  const win = {
    document: doc,
    location: { pathname: '/', href: 'http://localhost/' },
    addEventListener: () => {},
    removeEventListener: () => {},
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {},
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    hostStore,
    hostServices,
    sendBridge: (raw) => bridged.push(JSON.parse(raw)),
    boot: {
      initialPayload: {
        settings: { locale: 'zh-CN', activeConversations: { enabled: true, mode: 'recent_pool', maxItems: 5 } },
        state: {
          revision: 3,
          activePool: [
            { cascadeId: 'c-prev', enteredAt: 1000, settledAt: 2000, isSettledRead: true },
          ],
        },
      },
    },
  });

  // 1. 冷启动首帧 summaries 为空：绝不清空持久化 activePool，也不派发空的 syncActivePool
  client.render();
  assert.equal(client.getDebugState().activePool.length, 1);
  assert.equal(client.getDebugState().activePool[0].cascadeId, 'c-prev');
  assert.equal(
    bridged.some((m) => m.type === 'patch' && m.payload?.type === 'syncActivePool'),
    false,
    'cold start with empty summaries must not wipe persisted activePool'
  );

  // 2. 宿主会话摘要加载完成后，原有已读保留项自动恢复显示在活跃会话区
  const now = Date.now();
  summaries = {
    'c-prev': {
      title: 'Previous Active Chat',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_IDLE',
      lastModifiedTime: now - 5000,
    },
    'c-new': {
      title: 'Running Chat',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_RUNNING',
      lastModifiedTime: now,
    },
  };
  client.render();

  const activeRoot = doc.getElementById('agy-lattice-active-root');
  assert.ok(activeRoot, 'active root should be mounted');
  const rows = activeRoot.querySelectorAll('.lt-row-conv');
  const ids = rows.map((r) => r.getAttribute('data-lt-id'));
  assert.deepEqual(ids, ['c-new', 'c-prev']);

  // 3. 池内容变化时应派发一次 syncActivePool 落盘；后续无变化重复 render 不重复派发
  const syncPatches = bridged.filter((m) => m.type === 'patch' && m.payload?.type === 'syncActivePool');
  assert.equal(syncPatches.length, 1);
  assert.deepEqual(
    syncPatches[0].payload.entries.map((e) => e.cascadeId),
    ['c-new', 'c-prev']
  );

  client.render();
  const syncPatchesAfter = bridged.filter((m) => m.type === 'patch' && m.payload?.type === 'syncActivePool');
  assert.equal(syncPatchesAfter.length, 1, 'no-op render should not re-dispatch syncActivePool');

  // 4. 点击活跃会话项跳转定位：在安全可视区域内不滚动；落在底部 1.5 行淡化区时仅微调露出，不强行居中
  const mainTargetRow = doc.getElementById('agy-lattice-root')?.querySelector('.lt-row-conv[data-lt-id="c-prev"]');
  assert.ok(mainTargetRow, 'target conversation row should exist in main list');
  const scrollToCalls = [];
  sidebar.scrollTop = 100;
  sidebar.scrollHeight = 800;
  sidebar.clientHeight = 300;
  sidebar.getBoundingClientRect = () => ({ top: 0, bottom: 300, height: 300, left: 0, right: 240, width: 240 });
  sidebar.scrollTo = (opts) => {
    scrollToCalls.push({ ...opts });
    if (typeof opts?.top === 'number') sidebar.scrollTop = opts.top;
  };
  const activePrevBtn = activeRoot.querySelector('.lt-row-conv[data-lt-id="c-prev"]')?.querySelector('.lt-row-btn');
  assert.ok(activePrevBtn, 'active session row button should exist');

  // 4a. 已在安全可视区域内（top=120, bottom=148，远离顶部 24px 与底部 48px 淡化区）-> 不滚动，立即播放从左往右配色渐变流动
  mainTargetRow.getBoundingClientRect = () => ({ top: 120, bottom: 148, height: 28, left: 0, right: 240, width: 240 });
  activePrevBtn.click();
  client.render();
  assert.equal(scrollToCalls.length, 0, 'row already inside safe viewport should not scroll');
  assert.equal(sidebar.scrollTop, 100);
  assert.ok(mainTargetRow.querySelector('.lt-locate-sweep'), 'sweep highlight should play immediately when no scroll is needed');

  // 4b. 落在底部 1.5 行淡化遮挡区（top=260, bottom=288 > 300 - 48 = 252）-> 仅向下微调 36px 露出，且等滚动完成后才播放流动动效
  const liveTargetRow = doc.getElementById('agy-lattice-root')?.querySelector('.lt-row-conv[data-lt-id="c-prev"]');
  liveTargetRow.querySelector('.lt-locate-sweep')?.remove();
  liveTargetRow.removeAttribute('data-locate-flash');
  liveTargetRow.getBoundingClientRect = () => ({ top: 260, bottom: 288, height: 28, left: 0, right: 240, width: 240 });
  activePrevBtn.click();
  client.render();
  assert.equal(scrollToCalls.length, 1);
  assert.deepEqual(scrollToCalls[0], { top: 136, behavior: 'smooth' });
  assert.equal(liveTargetRow.querySelector('.lt-locate-sweep'), null, 'sweep highlight must wait until scroll settles');

  sidebar.dispatchEvent('scrollend');
  assert.ok(liveTargetRow.querySelector('.lt-locate-sweep'), 'sweep highlight should play once scrollend fires');
  assert.ok(mods.styles.LATTICE_CSS.includes('scroll-margin-top: 34px;'));
  assert.ok(mods.styles.LATTICE_CSS.includes('scroll-margin-bottom: 48px;'));
  assert.ok(mods.styles.LATTICE_CSS.includes('@keyframes lt-locate-sweep-flow'));

  // 5. 活跃会话移出规则：活跃态（运行中/未读/错误）隐藏移出图标且不可移出；活跃区不显示更多操作按钮；不活跃项显示移出图标且移出不影响原会话
  const activeNewRow = activeRoot.querySelector('.lt-row-conv[data-lt-id="c-new"]');
  const activeNewActionBtns = activeNewRow?.querySelector('.lt-row-actions')?.querySelectorAll('button') || [];
  assert.equal(activeNewActionBtns.length, 1, 'active session row should not render more-options button');
  const activeNewRemoveBtn = activeNewActionBtns[0];
  assert.equal(activeNewRemoveBtn?.getAttribute('aria-label'), '移出活跃');
  assert.equal(activeNewRemoveBtn?.getAttribute('hidden'), '', 'running active conversation must hide remove button');
  assert.equal(activeNewRow?.getAttribute('data-no-actions'), '1');
  // 即使代码直接触发点击也不允许移出活跃态会话
  activeNewRemoveBtn.click();
  client.render();
  assert.deepEqual(
    activeRoot.querySelectorAll('.lt-row-conv').map((r) => r.getAttribute('data-lt-id')),
    ['c-new', 'c-prev'],
    'active conversation must not be removable'
  );

  // 不活跃项 c-prev 显示移出图标
  const activePrevRow = activeRoot.querySelector('.lt-row-conv[data-lt-id="c-prev"]');
  const activePrevRemoveBtn = activePrevRow?.querySelector('.lt-row-actions')?.querySelector('button');
  assert.equal(activePrevRemoveBtn?.getAttribute('hidden'), null, 'inactive settled conversation should show remove button');
  assert.equal(activePrevRow?.getAttribute('data-no-actions'), null);

  // 6. 清空按钮规则：仅移出不活跃会话，保留活跃会话；无可移出项时隐藏；strict_remove 模式下始终屏蔽
  const clearBtn = activeRoot.querySelector('.lt-active-clear-btn');
  assert.ok(clearBtn, 'active header should have clear-all button');
  assert.equal(clearBtn.getAttribute('aria-label'), '清空活跃');
  assert.equal(clearBtn.getAttribute('hidden'), null, 'clear-all should be available when inactive items exist in recent_pool');
  clearBtn.click();
  client.render();
  assert.deepEqual(
    activeRoot.querySelectorAll('.lt-row-conv').map((r) => r.getAttribute('data-lt-id')),
    ['c-new'],
    'clear-all must only remove inactive items and keep active conversations'
  );
  assert.equal(clearBtn.getAttribute('hidden'), '', 'clear-all button must hide when no removable inactive items remain');
  assert.ok(
    doc.getElementById('agy-lattice-root')?.querySelector('.lt-row-conv[data-lt-id="c-prev"]'),
    'removing from active zone must not affect original conversations in main list'
  );

  // 切换为即时活跃模式（strict_remove）：即使存在不活跃项也屏蔽清空按钮
  client.applySync({
    settings: { locale: 'zh-CN', activeConversations: { enabled: true, mode: 'strict_remove', maxItems: 5 } },
  });
  client.render();
  assert.equal(clearBtn.getAttribute('hidden'), '', 'clear-all button must stay hidden in strict_remove mode');
  assert.ok(mods.styles.LATTICE_CSS.includes('.lt-active-root .lt-section-head:hover .lt-active-clear-btn'));

  // 7. 切回近期活跃模式并放入 3 条不活跃会话：清空时生成退场替身并按从下到上依次递增 --lt-exit-delay
  summaries['c-old-1'] = { title: 'Old 1', projectId: 'p1', status: 'CASCADE_RUN_STATUS_IDLE', lastModifiedTime: now - 3000 };
  summaries['c-old-2'] = { title: 'Old 2', projectId: 'p1', status: 'CASCADE_RUN_STATUS_IDLE', lastModifiedTime: now - 2000 };
  summaries['c-old-3'] = { title: 'Old 3', projectId: 'p1', status: 'CASCADE_RUN_STATUS_IDLE', lastModifiedTime: now - 1000 };
  client.applySync({
    settings: { locale: 'zh-CN', activeConversations: { enabled: true, mode: 'recent_pool', maxItems: 5 } },
    state: {
      revision: 99,
      activePool: [
        { cascadeId: 'c-new', enteredAt: 1000, settledAt: 0, isSettledRead: false },
        { cascadeId: 'c-old-3', enteredAt: 900, settledAt: 3000, isSettledRead: true },
        { cascadeId: 'c-old-2', enteredAt: 800, settledAt: 2000, isSettledRead: true },
        { cascadeId: 'c-old-1', enteredAt: 700, settledAt: 1000, isSettledRead: true },
      ],
    },
  });
  client.render();
  assert.deepEqual(
    activeRoot.querySelectorAll('.lt-row-conv').map((r) => r.getAttribute('data-lt-id')),
    ['c-new', 'c-old-3', 'c-old-2', 'c-old-1']
  );

  clearBtn.click();
  client.render();
  const exitGhosts = activeRoot
    .querySelectorAll('.lt-sort-float-exit-batch')
    .filter((g) => String(g.getAttribute('data-lt-exit-id') || '').startsWith('c-old-'));
  assert.equal(exitGhosts.length, 3, 'all 3 inactive rows should play batch vertical exit animation');
  assert.deepEqual(
    exitGhosts.map((g) => g.getAttribute('data-lt-exit-id')),
    ['c-old-3', 'c-old-2', 'c-old-1']
  );
  const delays = exitGhosts.map((g) => parseInt(String(g.style['--lt-exit-delay'] || '0'), 10));
  assert.ok(delays[2] === 0 && delays[1] > delays[2] && delays[0] > delays[1], 'clear-all exit delays must stagger from bottom to top');
  assert.equal(exitGhosts[0].style['--lt-float-tilt'], undefined, 'batch exit should drop vertically without tilt');
  assert.ok(mods.styles.LATTICE_CSS.includes('@keyframes lt-sort-float-exit'));
  assert.ok(mods.styles.LATTICE_CSS.includes('@keyframes lt-sort-float-exit-batch'));
  assert.ok(mods.styles.LATTICE_CSS.includes('@keyframes lt-dia-text-reveal'));
  assert.ok(mods.styles.LATTICE_CSS.includes('.lt-active-root .lt-section-body:not([hidden])'));

  // 8. 标记未读进入活跃区后触发 lt-sort-float-enter，紧接着的同序重绘（如 syncActivePool 回流）绝不能打断入场动效
  summaries['c-unread-enter'] = {
    title: 'Newly Unread Chat',
    projectId: 'p1',
    status: 'CASCADE_RUN_STATUS_IDLE',
    annotations: { markedAsUnread: true },
    lastModifiedTime: now + 5000,
  };
  const origCreateEl = doc.createElement.bind(doc);
  doc.createElement = (tag) => {
    const node = origCreateEl(tag);
    node.getBoundingClientRect = () => ({ top: 40, bottom: 68, height: 28, left: 0, right: 240, width: 240 });
    return node;
  };
  client.render();
  doc.createElement = origCreateEl;
  const enteredRow = activeRoot.querySelector('.lt-row-conv[data-lt-id="c-unread-enter"]');
  assert.ok(
    String(enteredRow?.className || '').includes('lt-sort-float-enter'),
    'marking conversation unread into active zone must trigger lt-sort-float-enter'
  );
  // 模拟紧接着 10ms 后 sidecar applySync 回流重绘：入场动效不得被误杀
  client.render();
  assert.ok(
    String(enteredRow?.className || '').includes('lt-sort-float-enter'),
    'subsequent same-order render must not cancel in-progress lt-sort-float-enter animation'
  );

  client.teardown();
});

test('deleteConversation navigates away from active conversation before deleting trajectory data', async () => {
  const { doc } = createMiniDom();
  let pathname = '/c/c-active-del';
  const events = [];

  const win = {
    document: doc,
    location: {
      get pathname() {
        return pathname;
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout,
    clearTimeout,
  };

  const mockRouter = {
    navigate: (arg) => {
      events.push(`nav:${arg?.to || ''}`);
      return new Promise((resolve) => {
        setTimeout(() => {
          if (arg?.to === '/') pathname = '/';
          events.push('nav:settled');
          resolve();
        }, 10);
      });
    },
  };

  const mockClient = {
    updateConversationAnnotations: async () => {},
    deleteCascadeTrajectory: async (cid) => {
      events.push(`delete:${cid}@${pathname}`);
    },
  };

  const host = mods.host.createHostBridge({
    win,
    doc,
    hostStore: { getState: () => ({ trajectorySummaries: { summaries: {} } }), subscribe: () => () => {} },
    hostClient: mockClient,
    hostRouter: mockRouter,
  });

  // 1. 删除当前打开的会话：必须先 navigate('/') 并等路由落定，再 deleteCascadeTrajectory
  const r1 = await host.deleteConversation('c-active-del');
  assert.equal(r1.ok, true);
  assert.deepEqual(events, ['nav:/', 'nav:settled', 'delete:c-active-del@/']);

  // 2. 删除非当前打开的会话：不触发额外导航，直接删除
  events.length = 0;
  pathname = '/c/c-other';
  const r2 = await host.deleteConversation('c-inactive-del');
  assert.equal(r2.ok, true);
  assert.deepEqual(events, ['delete:c-inactive-del@/c/c-other']);
  assert.equal(pathname, '/c/c-other');

  host.dispose();
});

test('Offscreen active hints show top/bottom color-scheme pills, jump with locate sweep, and respect offscreenHint setting', async () => {
  const { doc, sidebar } = createMiniDom();
  // 包裹一个可垂直滚动的祖先容器
  const scrollWrap = doc.createElement('div');
  scrollWrap.scrollHeight = 1200;
  scrollWrap.clientHeight = 300;
  scrollWrap.scrollTop = 260;
  let lastScrollTo = null;
  scrollWrap.scrollTo = (opts) => {
    lastScrollTo = opts;
    if (opts && typeof opts.top === 'number') scrollWrap.scrollTop = opts.top;
  };
  scrollWrap.getBoundingClientRect = () => ({ left: 0, top: 100, right: 260, bottom: 400, width: 260, height: 300 });
  const sidebarParent = sidebar.parentNode;
  sidebar.remove();
  scrollWrap.appendChild(sidebar);
  sidebarParent.appendChild(scrollWrap);

  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: { pathname: '/' },
    getComputedStyle: (el) => (el === scrollWrap ? { overflowY: 'auto' } : { overflowY: 'visible' }),
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };

  const summaries = {
    'c-above-alert': {
      summary: 'Above Waiting',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_WAITING_FOR_USER',
      lastModifiedTime: '2026-12-30T12:00:00Z',
    },
    'c-visible-unread': {
      summary: 'Visible Unread',
      projectId: 'p1',
      lastModifiedTime: '2026-12-30T11:55:00Z',
      annotations: { lastUserViewTime: '2026-12-30T11:00:00Z' },
    },
    'c-below-unread': {
      summary: 'Below Unread',
      projectId: 'p1',
      lastModifiedTime: '2026-12-30T11:50:00Z',
      annotations: { lastUserViewTime: '2026-12-30T11:00:00Z' },
    },
  };

  const mockServices = {
    core: {
      projectManagementService: {
        projectsStateProvider: {
          getState: () => [{ id: 'p1', name: 'Workspace A', projectResources: {} }],
        },
      },
    },
  };

  const hostStore = {
    getState: () => ({
      sidebar: { groupBy: 'projects' },
      trajectorySummaries: { summaries },
    }),
    subscribe: () => () => {},
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    boot: {
      initialPayload: {
        settings: {
          locale: 'zh-CN',
          activeConversations: { enabled: true, offscreenHint: true, shinePalette: 'celadon' },
        },
        state: {},
      },
    },
    hostStore,
    hostServices: mockServices,
    sendBridge: () => {},
  });

  client.render();
  const rootEl = doc.getElementById('agy-lattice-root');
  assert.ok(rootEl);

  const rowAbove = rootEl.querySelector('.lt-row-conv[data-lt-id="c-above-alert"]');
  const rowVisible = rootEl.querySelector('.lt-row-conv[data-lt-id="c-visible-unread"]');
  const rowBelow = rootEl.querySelector('.lt-row-conv[data-lt-id="c-below-unread"]');
  assert.ok(rowAbove && rowVisible && rowBelow);

  // 模拟三行分别在滚动可视区上方、内部、下方
  rowAbove.getBoundingClientRect = () => ({ left: 6, top: 20, right: 250, bottom: 48, width: 244, height: 28 });
  rowVisible.getBoundingClientRect = () => ({ left: 6, top: 200, right: 250, bottom: 228, width: 244, height: 28 });
  rowBelow.getBoundingClientRect = () => ({ left: 6, top: 460, right: 250, bottom: 488, width: 244, height: 28 });

  client.render();

  const layer = doc.getElementById('agy-lattice-offscreen-layer');
  assert.ok(layer, 'offscreen hint layer should be mounted');
  assert.equal(layer.hidden, false);
  assert.equal(layer.getAttribute('data-lattice-shine'), 'celadon');

  const topEdge = layer.querySelector('.is-top');
  const bottomEdge = layer.querySelector('.is-bottom');
  assert.equal(topEdge.getAttribute('data-visible'), '1');
  assert.equal(topEdge.getAttribute('data-tone'), 'alert');
  assert.equal(topEdge.querySelector('.lt-offscreen-indicator').getAttribute('data-kind'), 'ring');
  assert.equal(topEdge.querySelector('.lt-offscreen-text').textContent, '1 待确认');

  assert.equal(bottomEdge.getAttribute('data-visible'), '1');
  assert.equal(bottomEdge.getAttribute('data-tone'), 'unread');
  assert.equal(bottomEdge.querySelector('.lt-offscreen-indicator').getAttribute('data-kind'), 'dot');
  assert.equal(bottomEdge.querySelector('.lt-offscreen-text').textContent, '1 未读');

  // 点击下方胶囊应触发平滑滚动定位到 c-below-unread
  bottomEdge.querySelector('.lt-offscreen-pill').click();
  assert.ok(lastScrollTo && lastScrollTo.behavior === 'smooth', 'clicking pill should smooth-scroll to offscreen active row');

  // 模拟下方先只有进行中（data-tone="running"，无极光圆点），随后新增未读 -> 切换为未读并触发圆点出现动效
  summaries['c-below-running'] = {
    summary: 'Below Running',
    projectId: 'p1',
    status: 'CASCADE_RUN_STATUS_RUNNING',
    lastModifiedTime: '2026-12-30T11:45:00Z',
  };
  delete summaries['c-below-unread'];
  client.render();
  const rowBelowRunning = rootEl.querySelector('.lt-row-conv[data-lt-id="c-below-running"]');
  rowBelowRunning.getBoundingClientRect = () => ({ left: 6, top: 460, right: 250, bottom: 488, width: 244, height: 28 });
  client.render();
  assert.equal(bottomEdge.getAttribute('data-tone'), 'running');
  assert.equal(bottomEdge.querySelector('.lt-offscreen-indicator').getAttribute('data-kind'), 'ring');
  assert.equal(bottomEdge.querySelector('.lt-offscreen-text').textContent, '1 进行中');

  // 同一侧同时出现工作中和未读 -> 优先以未读显示，极光圆环切换为极光圆点
  summaries['c-below-unread'] = {
    summary: 'Below Unread',
    projectId: 'p1',
    lastModifiedTime: '2026-12-30T11:50:00Z',
    annotations: { lastUserViewTime: '2026-12-30T11:00:00Z' },
  };
  client.render();
  const rowBelowUnread2 = rootEl.querySelector('.lt-row-conv[data-lt-id="c-below-unread"]');
  rowBelowUnread2.getBoundingClientRect = () => ({ left: 6, top: 500, right: 250, bottom: 528, width: 244, height: 28 });
  client.render();
  assert.equal(bottomEdge.getAttribute('data-tone'), 'unread');
  assert.equal(bottomEdge.querySelector('.lt-offscreen-indicator').getAttribute('data-kind'), 'dot');
  assert.equal(bottomEdge.querySelector('.lt-offscreen-text').textContent, '1 未读');
  assert.ok(
    String(bottomEdge.querySelector('.lt-offscreen-dot').className || '').includes('is-appearing'),
    'transition from ring (running) to dot (unread) should trigger dot appear animation'
  );

  // 未读被清除、仅剩进行中 -> 极光圆点平滑形变回极光圆环
  delete summaries['c-below-unread'];
  client.render();
  assert.equal(bottomEdge.getAttribute('data-tone'), 'running');
  assert.equal(bottomEdge.querySelector('.lt-offscreen-indicator').getAttribute('data-kind'), 'ring');
  assert.ok(
    String(bottomEdge.querySelector('.lt-offscreen-ring').className || '').includes('is-morph-in'),
    'transition from dot (unread) to ring (running) should trigger ring morph-in animation'
  );

  // 同一侧同时存在错误与待确认 -> 错误优先于待确认
  summaries['c-above-error'] = {
    summary: 'Above Error',
    projectId: 'p1',
    status: 'CASCADE_RUN_STATUS_ERROR',
    lastModifiedTime: '2026-12-30T12:05:00Z',
  };
  client.render();
  const rowAboveErr = rootEl.querySelector('.lt-row-conv[data-lt-id="c-above-error"]');
  rowAboveErr.getBoundingClientRect = () => ({ left: 6, top: -20, right: 250, bottom: 8, width: 244, height: 28 });
  client.render();
  assert.equal(topEdge.getAttribute('data-tone'), 'alert');
  assert.equal(topEdge.querySelector('.lt-offscreen-indicator').getAttribute('data-kind'), 'dot');
  assert.equal(topEdge.querySelector('.lt-offscreen-text').textContent, '1 错误');

  // 侧栏收起滑出视口或宽度收缩时，胶囊必须立即同步隐藏，不得滞留
  const origScrollRect = scrollWrap.getBoundingClientRect;
  scrollWrap.getBoundingClientRect = () => ({ left: -260, top: 100, right: 0, bottom: 400, width: 260, height: 300 });
  client.render();
  assert.equal(layer.hidden, true, 'offscreen layer should hide immediately when sidebar slides out of viewport');

  // 侧栏重新展开回到视口后，胶囊恢复显示
  scrollWrap.getBoundingClientRect = origScrollRect;
  client.render();
  assert.equal(layer.hidden, false, 'offscreen layer should restore when sidebar reopens');

  // 关闭 offscreenHint 开关后应立即隐藏
  client.applySync({
    settings: {
      locale: 'zh-CN',
      activeConversations: { enabled: true, offscreenHint: false, shinePalette: 'celadon' },
    },
  });
  assert.equal(layer.hidden, true);
  assert.equal(topEdge.getAttribute('data-visible'), '0');
  assert.equal(bottomEdge.getAttribute('data-visible'), '0');

  client.teardown();
  assert.equal(doc.getElementById('agy-lattice-offscreen-layer'), null);
});

test('L0 section headers stick to top on scroll, offset top offscreen hint, and preserve safe top margin on jump', () => {
  assert.match(
    mods.styles.LATTICE_CSS,
    /\.lt-root \.lt-section-head\s*\{[\s\S]*?position:\s*sticky;[\s\S]*?top:\s*0;/,
    'L0 .lt-root .lt-section-head should use sticky top positioning'
  );
  assert.match(
    mods.styles.LATTICE_CSS,
    /\.lt-root \.lt-section-head::before\s*\{[\s\S]*?background:\s*var\(--lt-surface-solid\);/,
    'sticky L0 header should have opaque backdrop mask to prevent scrolling rows bleeding through'
  );

  const { doc, sidebar } = createMiniDom();
  const scrollWrap = doc.createElement('div');
  scrollWrap.scrollHeight = 1200;
  scrollWrap.clientHeight = 300;
  scrollWrap.scrollTop = 200;
  let lastScrollTo = null;
  scrollWrap.scrollTo = (opts) => {
    lastScrollTo = opts;
    if (opts && typeof opts.top === 'number') scrollWrap.scrollTop = opts.top;
  };
  scrollWrap.getBoundingClientRect = () => ({ left: 0, top: 100, right: 260, bottom: 400, width: 260, height: 300 });
  const sidebarParent = sidebar.parentNode;
  sidebar.remove();
  scrollWrap.appendChild(sidebar);
  sidebarParent.appendChild(scrollWrap);

  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: { pathname: '/' },
    getComputedStyle: (el) => (el === scrollWrap ? { overflowY: 'auto' } : { overflowY: 'visible' }),
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };

  const summaries = {
    'c-behind-sticky': {
      summary: 'Behind Sticky Header',
      projectId: 'p1',
      status: 'CASCADE_RUN_STATUS_WAITING_FOR_USER',
      lastModifiedTime: '2026-12-30T12:00:00Z',
    },
  };

  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    boot: {
      initialPayload: {
        settings: {
          locale: 'zh-CN',
          activeConversations: { enabled: true, offscreenHint: true },
        },
        state: {},
      },
    },
    hostStore: {
      getState: () => ({
        sidebar: { groupBy: 'projects' },
        trajectorySummaries: { summaries },
      }),
      subscribe: () => () => {},
    },
    hostServices: {
      core: {
        projectManagementService: {
          projectsStateProvider: {
            getState: () => [{ id: 'p1', name: 'Workspace A', projectResources: {} }],
          },
        },
      },
    },
    sendBridge: () => {},
  });

  client.render();
  const rootEl = doc.getElementById('agy-lattice-root');
  const projectsSection = rootEl.querySelector('[data-lt-section="projects"]');
  const projectsHead = projectsSection?.querySelector('.lt-section-head');
  const rowBehind = rootEl.querySelector('.lt-row-conv[data-lt-id="c-behind-sticky"]');
  assert.ok(projectsHead && rowBehind);

  // 模拟 Projects L0 行吸顶在滚动容器顶部（top: 100..128），而会话行正好滑入其背后（top: 100..128）
  projectsHead.getBoundingClientRect = () => ({ left: 6, top: 100, right: 254, bottom: 128, width: 248, height: 28 });
  rowBehind.getBoundingClientRect = () => ({ left: 6, top: 100, right: 254, bottom: 128, width: 248, height: 28 });

  client.render();

  const layer = doc.getElementById('agy-lattice-offscreen-layer');
  const topEdge = layer.querySelector('.is-top');
  assert.equal(layer.hidden, false);
  assert.equal(topEdge.getAttribute('data-visible'), '1', 'row hidden behind sticky L0 header should trigger top offscreen hint');
  assert.equal(topEdge.style.top, '28px', 'top offscreen pill should sit below sticky L0 header');

  // 点击顶部离屏胶囊定位时，应滚动到 sticky L0 行下方并保留安全间距（top >= 100 + 28 + 6 = 134，故 delta = 100 - 134 = -34）
  topEdge.querySelector('.lt-offscreen-pill').click();
  assert.ok(lastScrollTo && lastScrollTo.behavior === 'smooth');
  assert.equal(lastScrollTo.top, 166, 'scrollRowIntoSafeView should clear sticky L0 header height plus breathing room');

  // 切换到 L3 主题吸顶（stickyLevel: 'topic'），L0 + L1 + L2 + L3 级联吸顶均应生效
  assert.match(
    mods.styles.LATTICE_CSS,
    /\.lt-root:is\(\[data-lattice-sticky="space"\], \[data-lattice-sticky="project"\], \[data-lattice-sticky="topic"\]\)\s*\.lt-row-space:has\(> \.lt-row-btn\[aria-expanded="true"\]\)/
  );
  assert.match(
    mods.styles.LATTICE_CSS,
    /\.lt-root:is\(\[data-lattice-sticky="project"\], \[data-lattice-sticky="topic"\]\)\s*\.lt-row-project:has\(> \.lt-row-btn\[aria-expanded="true"\]\)/
  );
  assert.match(
    mods.styles.LATTICE_CSS,
    /\.lt-root\[data-lattice-sticky="topic"\]\s*\.lt-row-topic:has\(> \.lt-row-btn\[aria-expanded="true"\]\)/
  );

  client.applySync({
    settings: {
      locale: 'zh-CN',
      stickyLevel: 'topic',
      activeConversations: { enabled: true, offscreenHint: true },
    },
    state: {
      projectsScope: {
        spaces: [{ id: 'sp1', name: 'Space 1', order: 0, collapsed: false }],
        projectToSpace: { p1: 'sp1' },
        projectMeta: { p1: { collapsed: false } },
        topicsByProject: { p1: [{ id: 't1', name: 'Topic 1', order: 0, collapsed: false }] },
        convToTopic: { 'c-behind-sticky': 't1' },
      },
    },
  });
  assert.equal(rootEl.getAttribute('data-lattice-sticky'), 'topic');

  const projSec2 = rootEl.querySelector('[data-lt-section="projects"]');
  const l0Head2 = projSec2?.querySelector('.lt-section-head');
  const l1Space = rootEl.querySelector('.lt-row-space[data-lt-id="sp1"]');
  const l2Project = rootEl.querySelector('.lt-row-project[data-lt-id="p1"]');
  const l3Topic = rootEl.querySelector('.lt-row-topic[data-lt-id="t1"]');
  const convInTopic = rootEl.querySelector('.lt-row-conv[data-lt-id="c-behind-sticky"]');
  assert.ok(l0Head2 && l1Space && l2Project && l3Topic && convInTopic);

  // 模拟 L0 (100..128) + L1 (128..156) + L2 (156..184) + L3 (184..212) 级联吸顶（总计 112px）
  l0Head2.getBoundingClientRect = () => ({ left: 6, top: 100, right: 254, bottom: 128, width: 248, height: 28 });
  l1Space.getBoundingClientRect = () => ({ left: 6, top: 128, right: 254, bottom: 156, width: 248, height: 28 });
  l2Project.getBoundingClientRect = () => ({ left: 20, top: 156, right: 254, bottom: 184, width: 234, height: 28 });
  l3Topic.getBoundingClientRect = () => ({ left: 34, top: 184, right: 254, bottom: 212, width: 220, height: 28 });
  // 会话行滑入 L3 吸顶行背后（184..212）
  convInTopic.getBoundingClientRect = () => ({ left: 48, top: 184, right: 254, bottom: 212, width: 206, height: 28 });

  scrollWrap.scrollTop = 260;
  lastScrollTo = null;
  client.render();

  assert.equal(topEdge.getAttribute('data-visible'), '1');
  assert.equal(topEdge.style.top, '112px', 'top offscreen pill should clear stacked L0+L1+L2+L3 sticky headers');

  // 模拟真实浏览器中 HTMLCollection（无 .find 方法，仅可迭代）的 children，确保点击离屏跳转不抛 TypeError
  const toHtmlCollection = (arr) => {
    const col = { length: arr.length, [Symbol.iterator]: () => arr[Symbol.iterator]() };
    arr.forEach((item, idx) => { col[idx] = item; });
    return col;
  };
  const spaceNodeEl = l1Space.parentNode;
  const origSpaceChildren = spaceNodeEl.children;
  spaceNodeEl.children = toHtmlCollection(origSpaceChildren);

  // 点击顶部离屏胶囊定位时，目标行应滚至 100 + 112 + 6 = 218，delta = 184 - 218 = -34 -> 260 - 34 = 226
  topEdge.querySelector('.lt-offscreen-pill').click();
  spaceNodeEl.children = origSpaceChildren;
  assert.ok(lastScrollTo && lastScrollTo.behavior === 'smooth');
  assert.equal(lastScrollTo.top, 226, 'scrollRowIntoSafeView should clear stacked L0+L1+L2+L3 sticky headers');

  client.teardown();
});

test('L0 Projects sidebar settings menu opens Aux Pane settings and toggles showArchived / onlyArchived with switch controls', () => {
  const { doc } = createMiniDom();
  const dispatchedActions = [];

  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: { pathname: '/c/dc950d09-2073-411f-84e4-f62f7162ada2' },
    getComputedStyle: () => ({ overflowY: 'visible' }),
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };

  const summaries = {
    'c-active': {
      summary: 'Active Conv',
      projectId: 'p1',
      lastModifiedTime: '2026-12-30T12:00:00Z',
    },
    'c-archived': {
      summary: 'Archived Conv',
      projectId: 'p1',
      annotations: { archived: true },
      lastModifiedTime: '2026-12-29T12:00:00Z',
    },
    'c-p2-active': {
      summary: 'Other Project Conv',
      projectId: 'p2',
      lastModifiedTime: '2026-12-30T11:00:00Z',
    },
  };

  const bridgePatches = [];
  const client = mods.client.createLatticeClient({
    win,
    doc,
    mods,
    boot: {
      initialPayload: {
        httpPort: 1096,
        settings: { locale: 'zh-CN', activeConversations: { enabled: false } },
        state: {
          projectsScope: {
            projectMeta: { p1: { collapsed: false }, p2: { collapsed: false } },
            topicsByProject: { p1: [{ id: 't-hidden', name: 'Hidden Archived Topic', hidden: true, collapsed: false }] },
            convToTopic: { 'c-archived': 't-hidden' },
          },
        },
      },
    },
    hostStore: {
      getState: () => ({
        sidebar: { groupBy: 'projects' },
        trajectorySummaries: { summaries },
        sidePanelV2: {
          conversationPanes: {
            'dc950d09-2073-411f-84e4-f62f7162ada2': {
              tabs: [],
              closedTabs: [
                {
                  tab: {
                    id: 'sidecar__agy-lattice/lattice__/settings.html',
                    content: {
                      type: 'sidecarView',
                      sidecarView: {
                        sidecarId: 'agy-lattice/lattice',
                        path: '/settings.html',
                        url: 'plugin://agy-lattice--lattice-1096/settings.html?token=testtoken',
                        title: 'Lattice Sidebar',
                      },
                    },
                  },
                },
              ],
            },
          },
        },
      }),
      dispatch: (action) => {
        dispatchedActions.push(action);
        return action;
      },
      subscribe: () => () => {},
    },
    hostServices: {
      core: {
        projectManagementService: {
          projectsStateProvider: {
            getState: () => [
              { id: 'p1', name: 'Project One', projectResources: {} },
              { id: 'p2', name: 'Project Two', projectResources: {} },
              { id: 'p-arch', name: 'Archived Project', archived: true, projectResources: {} },
            ],
          },
        },
      },
    },
    sendBridge: (raw) => {
      bridgePatches.push(JSON.parse(raw));
    },
  });

  client.render();
  const rootEl = doc.getElementById('agy-lattice-root');
  const projSection = rootEl.querySelector('[data-lt-section="projects"]');
  const projHead = projSection?.querySelector('.lt-section-head');
  const actionBtns = projHead?.querySelector('.lt-section-actions')?.querySelectorAll('button') || [];
  assert.equal(actionBtns.length, 3, 'L0 Projects should have newSpace, newProject, and sidebarSettings buttons');
  const customizeBtn = actionBtns[2];
  assert.equal(customizeBtn.getAttribute('title'), '边栏设置');

  // 默认状态：不显示已归档会话与已归档项目
  assert.ok(rootEl.querySelector('.lt-row-conv[data-lt-id="c-active"]'));
  assert.equal(rootEl.querySelector('.lt-row-conv[data-lt-id="c-archived"]'), null);
  assert.equal(rootEl.querySelector('.lt-row-project[data-lt-id="p-arch"]'), null);

  // 点击「边栏设置」按钮打开菜单
  customizeBtn.click();
  const popup = doc.body.querySelector('.lt-popup');
  assert.ok(popup, 'sidebar customize menu should open');
  assert.equal(popup.children.length, 4, 'menu should have settings item, separator, showArchived, onlyArchived');
  assert.equal(popup.children[0].querySelector('.lt-popup-label').textContent, 'Lattice 侧栏设置');
  assert.equal(popup.children[1].getAttribute('role'), 'separator');
  assert.equal(popup.children[2].querySelector('.lt-popup-label').textContent, '显示已归档');
  assert.equal(popup.children[2].getAttribute('role'), 'menuitemcheckbox');
  assert.equal(popup.children[2].getAttribute('aria-checked'), 'false');
  assert.ok(popup.children[2].querySelector('.lt-popup-switch'));
  assert.equal(popup.children[3].querySelector('.lt-popup-label').textContent, '仅显示已归档');
  assert.equal(popup.children[3].getAttribute('role'), 'menuitemcheckbox');
  assert.equal(popup.children[3].getAttribute('aria-checked'), 'false');

  // 开启「显示已归档」：菜单保持打开，侧栏立即显示已归档会话（含隐藏主题）与已归档项目
  popup.children[2].click();
  assert.ok(doc.body.querySelector('.lt-popup'), 'toggling switch should keep menu open');
  assert.equal(popup.children[2].getAttribute('aria-checked'), 'true');
  assert.equal(popup.children[3].getAttribute('aria-checked'), 'false');
  assert.ok(rootEl.querySelector('.lt-row-conv[data-lt-id="c-active"]'));
  const archConvRow = rootEl.querySelector('.lt-row-conv[data-lt-id="c-archived"]');
  assert.ok(archConvRow, 'archived conv should become visible when showArchived is on');
  assert.equal(archConvRow.getAttribute('data-archived'), '1');
  assert.equal(archConvRow.querySelector('[data-lt-action]')?.getAttribute('data-lt-action'), 'unarchive');
  assert.ok(rootEl.querySelector('.lt-row-project[data-lt-id="p-arch"]'));

  // 开启「仅显示已归档」：仅保留已归档项，隐藏未归档会话与无归档项的 Project Two
  popup.children[3].click();
  assert.equal(popup.children[2].getAttribute('aria-checked'), 'true');
  assert.equal(popup.children[3].getAttribute('aria-checked'), 'true');
  assert.equal(rootEl.querySelector('.lt-row-conv[data-lt-id="c-active"]'), null);
  assert.equal(rootEl.querySelector('.lt-row-project[data-lt-id="p2"]'), null);
  assert.ok(rootEl.querySelector('.lt-row-conv[data-lt-id="c-archived"]'));
  assert.ok(rootEl.querySelector('.lt-row-project[data-lt-id="p-arch"]'));

  // 关闭「显示已归档」：联动关闭「仅显示已归档」，侧栏恢复只显示未归档项
  popup.children[2].click();
  assert.equal(popup.children[2].getAttribute('aria-checked'), 'false');
  assert.equal(popup.children[3].getAttribute('aria-checked'), 'false');
  assert.ok(rootEl.querySelector('.lt-row-conv[data-lt-id="c-active"]'));
  assert.equal(rootEl.querySelector('.lt-row-conv[data-lt-id="c-archived"]'), null);

  // 点击「Lattice 侧栏设置」：关闭菜单并派发原生 sidePanelV2/setContent + sidePanel/setSidePanelOpen 唤起右侧面板
  popup.children[0].click();
  assert.equal(doc.body.querySelector('.lt-popup'), null);
  assert.equal(dispatchedActions.length, 2, 'should dispatch sidePanelV2/setContent and sidePanel/setSidePanelOpen');
  assert.equal(dispatchedActions[0].type, 'sidePanelV2/setContent');
  assert.equal(dispatchedActions[0].payload.panelScope.cascadeId, 'dc950d09-2073-411f-84e4-f62f7162ada2');
  assert.equal(dispatchedActions[0].payload.tabId, 'sidecar__agy-lattice/lattice__/settings.html');
  assert.equal(
    dispatchedActions[0].payload.content.sidecarView.url,
    'plugin://agy-lattice--lattice-1096/settings.html?token=testtoken'
  );
  assert.equal(dispatchedActions[1].type, 'sidePanel/setSidePanelOpen');
  assert.equal(dispatchedActions[1].payload.isOpen, true);

  assert.ok(bridgePatches.some((p) => p.type === 'updateSettings' && p.payload?.onlyArchived === true));

  client.teardown();
});
