/**
 * AGY Lattice 核心纯函数引擎（Node Sidecar 与 Electron 渲染进程同源共享）。
 *
 * 覆盖：
 * 1. Settings / State 规范化与防原型污染校验
 * 2. Single-Writer Patch 指令集（L1 Space / L2 Project / L3 Topic / L4 Conversation）
 * 3. 状态优先级仲裁 (等待确认/报错 > 未读 > 进行中 > 空闲) 与最内层可见容器透传
 * 4. 工作区内部 L3/L4 严格排序（Stick 混排 -> 活跃未分类会话 -> 活跃主题 -> 普通混排）
 * 5. 活跃对话区双模式状态机（模式 A 近期活跃池 / 模式 B 严格即时移出）
 * 6. 冷启动防空保护对账与隐藏空主题自动清理
 */

export const ENGINE_STATUS_LEVEL = Object.freeze({
  IDLE: 'idle',
  RUNNING: 'running',
  UNREAD: 'unread',
  ERROR_OR_WAITING: 'error_or_waiting',
});

export const ENGINE_STATUS_PRIORITY = Object.freeze({
  idle: 0,
  running: 1,
  unread: 2,
  error_or_waiting: 3,
});

export const ENGINE_ORPHAN_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
export const ENGINE_ACTIVE_MAX_MIN = 1;
export const ENGINE_ACTIVE_MAX_MAX = 20;
export const ENGINE_ACTIVE_MAX_DEFAULT = 5;
export const ENGINE_DEFAULT_GITHUB_REPO = 'L1keyneko/agy-lattice';

const GITHUB_REPO_SLUG_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

export function normalizeGithubRepo(raw) {
  if (typeof raw !== 'string') return '';
  let s = raw.trim();
  if (!s) return '';
  s = s.replace(/^https?:\/\/(?:www\.)?github\.com\//i, '');
  s = s.replace(/^git@github\.com:/i, '');
  s = s.replace(/\.git$/i, '');
  s = s.replace(/^\/+|\/+$/g, '');
  const parts = s.split('/').filter(Boolean);
  if (parts.length < 2) return '';
  const slug = `${parts[0]}/${parts[1]}`;
  if (!GITHUB_REPO_SLUG_RE.test(slug) || slug.includes('..')) return '';
  return slug;
}

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_LOCALES = new Set(['auto', 'zh-CN', 'en']);
const VALID_SPACING_MODES = new Set(['native', 'adaptive', 'compact']);
const VALID_STICKY_LEVELS = new Set(['none', 'space', 'project', 'topic']);
const VALID_PRESETS = new Set(['native', 'minimal', 'elevated']);
const VALID_SHINE_PALETTES = new Set(['aurora', 'starlight', 'celadon', 'mist']);
const VALID_ACTIVE_MODES = new Set(['recent_pool', 'strict_remove']);
const VALID_SORTING_MODES = new Set(['active', 'free']);
const UNGROUPED_SPACE_KEY = '__ungrouped__';
const hasOwn = Object.prototype.hasOwnProperty;

function isObj(v) {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function isSafeKey(k) {
  return typeof k === 'string' && k.length > 0 && !FORBIDDEN.has(k);
}

function cleanId(raw, maxLen = 128) {
  if (typeof raw !== 'string') return '';
  const s = raw.trim().slice(0, maxLen);
  return isSafeKey(s) ? s : '';
}

function cleanName(raw, maxLen = 80) {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function toSafeNum(raw, fallback = 0) {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function makeEntityId(prefix, nowMs = Date.now(), seqHint = '') {
  const rand = Math.random().toString(36).slice(2, 7);
  const ts = Math.max(0, Math.floor(nowMs)).toString(36);
  return `${prefix}_${ts}_${rand}${seqHint ? `_${seqHint}` : ''}`;
}

export function createDefaultSettings() {
  return {
    schemaVersion: 1,
    enabled: true,
    locale: 'auto',
    spacingMode: 'adaptive',
    compactIndent: false,
    showIndentGuides: true,
    showDisclosureIcons: true,
    showCounts: true,
    stickyLevel: 'none',
    showArchived: false,
    onlyArchived: false,
    powerSavingMode: false,
    themePreset: 'native',
    activeConversations: {
      shinePalette: 'aurora',
      enabled: true,
      offscreenHint: true,
      collapsed: false,
      mode: 'recent_pool',
      maxItems: ENGINE_ACTIVE_MAX_DEFAULT,
    },
    sorting: {
      mode: 'active',
      floatSpaces: false,
      floatProjects: false,
      floatTopics: false,
      floatConvs: false,
    },
    updater: {
      autoUpdate: true,
      githubRepo: ENGINE_DEFAULT_GITHUB_REPO,
    },
    graph: {
      drawerWidth: 520,
      navOpen: false,
      filters: {
        showTags: false,
        showSharedFiles: false,
        showOrphans: true,
      },
      appearance: {
        showArrows: false,
        showHulls: false,
        showHotMetrics: false,
        textOpacity: 1.0,
        nodeScale: 1.0,
        edgeWidthScale: 1.0,
      },
      forces: {
        centerForce: 0.52,
        repelForce: 10.0,
        linkForce: 1.0,
        linkDistance: 500,
      },
      sharedFiles: {
        enabled: false,
        minSharedConversations: 2,
        ignoredFiles: [
          'package.json',
          'package-lock.json',
          'pnpm-lock.yaml',
          'yarn.lock',
          'bun.lockb',
          'tsconfig.json',
          'jsconfig.json',
          '.gitignore',
          'README.md',
          'AGENTS.md',
          'CLAUDE.md',
        ],
        ignoredExtensions: ['.lock', '.log', '.map'],
      },
    },
  };
}

export function normalizeSettings(raw) {
  const base = createDefaultSettings();
  if (!isObj(raw)) return base;

  const locale = typeof raw.locale === 'string' && VALID_LOCALES.has(raw.locale) ? raw.locale : base.locale;
  const spacingMode =
    typeof raw.spacingMode === 'string' && VALID_SPACING_MODES.has(raw.spacingMode)
      ? raw.spacingMode
      : typeof raw.compactIndent === 'boolean'
        ? raw.compactIndent
          ? 'compact'
          : 'adaptive'
        : base.spacingMode;
  const themePreset =
    typeof raw.themePreset === 'string' && VALID_PRESETS.has(raw.themePreset) ? raw.themePreset : base.themePreset;
  const stickyLevel =
    typeof raw.stickyLevel === 'string' && VALID_STICKY_LEVELS.has(raw.stickyLevel)
      ? raw.stickyLevel
      : base.stickyLevel;

  const ac = isObj(raw.activeConversations) ? raw.activeConversations : {};
  const shinePalette =
    typeof ac.shinePalette === 'string' && VALID_SHINE_PALETTES.has(ac.shinePalette)
      ? ac.shinePalette
      : base.activeConversations.shinePalette;
  const acMode = typeof ac.mode === 'string' && VALID_ACTIVE_MODES.has(ac.mode) ? ac.mode : base.activeConversations.mode;
  const rawMax = Math.round(toSafeNum(ac.maxItems, base.activeConversations.maxItems));
  const maxItems = Math.min(ENGINE_ACTIVE_MAX_MAX, Math.max(ENGINE_ACTIVE_MAX_MIN, rawMax));

  const sorting = isObj(raw.sorting) ? raw.sorting : {};
  const sortingMode =
    typeof sorting.mode === 'string' && VALID_SORTING_MODES.has(sorting.mode)
      ? sorting.mode
      : base.sorting.mode;

  const upd = isObj(raw.updater) ? raw.updater : {};
  const githubRepo = normalizeGithubRepo(upd.githubRepo) || base.updater.githubRepo;

  const gr = isObj(raw.graph) ? raw.graph : {};
  const drawerWidth = Math.min(1400, Math.max(320, Math.round(toSafeNum(gr.drawerWidth, base.graph.drawerWidth))));
  const flt = isObj(gr.filters) ? gr.filters : {};
  const app = isObj(gr.appearance) ? gr.appearance : {};
  const frc = isObj(gr.forces) ? gr.forces : {};
  const sf = isObj(gr.sharedFiles) ? gr.sharedFiles : {};
  const showSharedFiles =
    typeof flt.showSharedFiles === 'boolean'
      ? flt.showSharedFiles
      : typeof sf.enabled === 'boolean'
        ? sf.enabled
        : base.graph.filters.showSharedFiles;
  const minSharedConversations = Math.min(
    20,
    Math.max(2, Math.round(toSafeNum(sf.minSharedConversations, base.graph.sharedFiles.minSharedConversations)))
  );
  const ignoredFiles = Array.isArray(sf.ignoredFiles)
    ? [...new Set(sf.ignoredFiles.map((x) => String(x || '').trim()).filter(Boolean))].slice(0, 200)
    : [...base.graph.sharedFiles.ignoredFiles];
  const ignoredExtensions = Array.isArray(sf.ignoredExtensions)
    ? [
        ...new Set(
          sf.ignoredExtensions
            .map((x) => String(x || '').trim().toLowerCase())
            .filter(Boolean)
            .map((x) => (x.startsWith('.') ? x : `.${x}`))
        ),
      ].slice(0, 64)
    : [...base.graph.sharedFiles.ignoredExtensions];

  const clampNum = (v, lo, hi, def) => Math.min(hi, Math.max(lo, toSafeNum(v, def)));

  const onlyArchived = Boolean(raw.onlyArchived);
  const showArchived = onlyArchived || Boolean(raw.showArchived);

  return {
    schemaVersion: 1,
    enabled: raw.enabled !== false,
    locale,
    spacingMode,
    compactIndent: spacingMode === 'compact',
    showIndentGuides: raw.showIndentGuides !== false,
    showDisclosureIcons: raw.showDisclosureIcons !== false,
    showCounts: raw.showCounts !== false,
    stickyLevel,
    showArchived,
    onlyArchived,
    powerSavingMode: Boolean(raw.powerSavingMode),
    themePreset,
    activeConversations: {
      shinePalette,
      enabled: ac.enabled !== false,
      offscreenHint: ac.offscreenHint !== false,
      collapsed: Boolean(ac.collapsed),
      mode: acMode,
      maxItems,
    },
    sorting: {
      mode: sortingMode,
      floatSpaces: Boolean(sorting.floatSpaces),
      floatProjects: Boolean(sorting.floatProjects),
      floatTopics: Boolean(sorting.floatTopics),
      floatConvs: Boolean(sorting.floatConvs),
    },
    updater: {
      autoUpdate: upd.autoUpdate !== false,
      githubRepo,
    },
    graph: {
      drawerWidth,
      navOpen: Boolean(gr.navOpen),
      filters: {
        showTags: Boolean(flt.showTags),
        showSharedFiles,
        showOrphans: flt.showOrphans !== false,
      },
      appearance: {
        showArrows: Boolean(app.showArrows),
        showHulls: app.showHulls === undefined ? base.graph.appearance.showHulls : Boolean(app.showHulls),
        showHotMetrics: app.showHotMetrics === undefined ? base.graph.appearance.showHotMetrics : Boolean(app.showHotMetrics),
        textOpacity: clampNum(app.textOpacity, 0, 1, base.graph.appearance.textOpacity),
        nodeScale: clampNum(app.nodeScale, 0.1, 5.0, base.graph.appearance.nodeScale),
        edgeWidthScale: clampNum(app.edgeWidthScale, 0.1, 5.0, base.graph.appearance.edgeWidthScale),
      },
      forces: {
        centerForce: clampNum(frc.centerForce, 0, 1, base.graph.forces.centerForce),
        repelForce: clampNum(frc.repelForce, 0, 20, base.graph.forces.repelForce),
        linkForce: clampNum(frc.linkForce, 0, 1, base.graph.forces.linkForce),
        linkDistance: Math.round(clampNum(frc.linkDistance, 20, 1000, base.graph.forces.linkDistance)),
      },
      sharedFiles: {
        enabled: showSharedFiles,
        minSharedConversations,
        ignoredFiles,
        ignoredExtensions,
      },
    },
  };
}

export function createDefaultState() {
  return {
    schemaVersion: 1,
    revision: 0,
    projectsScope: {
      spaces: [],
      projectToSpace: {},
      projectMeta: {},
      projectOrderBySpace: {},
      topicsByProject: {},
      l3OrderByProject: {},
      convOrderByTopic: {},
      convToTopic: {},
      convMeta: {},
    },
    conversationsScope: {
      topics: [],
      l3Order: [],
      convOrderByTopic: {},
      convToTopic: {},
      convMeta: {},
    },
    sectionCollapsed: {
      pinned: false,
      projects: false,
      conversations: false,
    },
    orphans: {
      projects: {},
      conversations: {},
    },
    activePool: [],
  };
}

function normalizeTopicItem(raw, fallbackOrder = 0) {
  if (!isObj(raw)) return null;
  const id = cleanId(raw.id, 96);
  const name = cleanName(raw.name, 80);
  if (!id || !name) return null;
  return {
    id,
    name,
    collapsed: Boolean(raw.collapsed),
    sticked: Boolean(raw.sticked),
    stickOrder: Math.max(0, Math.floor(toSafeNum(raw.stickOrder, 0))),
    manualUnread: Boolean(raw.manualUnread),
    hidden: Boolean(raw.hidden),
    createdAt: Math.max(0, Math.floor(toSafeNum(raw.createdAt, 0))),
    lastActiveAt: Math.max(0, Math.floor(toSafeNum(raw.lastActiveAt, 0))),
    order: Math.max(0, Math.floor(toSafeNum(raw.order, fallbackOrder))),
  };
}

function normalizeStringOrderList(raw, maxLen = 1000, itemMaxLen = 140) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < raw.length && out.length < maxLen; i++) {
    const id = cleanId(raw[i], itemMaxLen);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function normalizeOrderMap(raw, validContainerCheck = null, maxContainers = 1000, maxItems = 1000) {
  const out = {};
  if (!isObj(raw)) return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= maxContainers) break;
    const key = cleanId(k, 128);
    if (!key) continue;
    if (typeof validContainerCheck === 'function' && !validContainerCheck(key)) continue;
    const list = normalizeStringOrderList(v, maxItems, 140);
    if (list.length > 0) {
      out[key] = list;
      count += 1;
    }
  }
  return out;
}

function normalizeConvMetaMap(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 4000) break;
    const cid = cleanId(k, 128);
    if (!cid || !isObj(v)) continue;
    const sticked = Boolean(v.sticked);
    const stickOrder = Math.max(0, Math.floor(toSafeNum(v.stickOrder, 0)));
    if (sticked || stickOrder > 0) {
      out[cid] = { sticked, stickOrder };
      count += 1;
    }
  }
  return out;
}

function normalizeActivePool(raw, maxLen = 100) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < raw.length && out.length < maxLen; i++) {
    const item = raw[i];
    if (!isObj(item)) continue;
    const cascadeId = cleanId(item.cascadeId, 128);
    if (!cascadeId || seen.has(cascadeId)) continue;
    seen.add(cascadeId);
    out.push({
      cascadeId,
      enteredAt: Math.max(0, Math.floor(toSafeNum(item.enteredAt, 0))),
      settledAt: Math.max(0, Math.floor(toSafeNum(item.settledAt, 0))),
      isSettledRead: Boolean(item.isSettledRead),
    });
  }
  return out;
}

export function normalizeState(raw) {
  const base = createDefaultState();
  if (!isObj(raw)) return base;

  const revision = Math.max(0, Math.floor(toSafeNum(raw.revision, 0)));
  const pScopeRaw = isObj(raw.projectsScope) ? raw.projectsScope : {};
  const cScopeRaw = isObj(raw.conversationsScope) ? raw.conversationsScope : {};

  // 1. Spaces
  const spaces = [];
  const validSpaceIds = new Set();
  if (Array.isArray(pScopeRaw.spaces)) {
    for (let i = 0; i < pScopeRaw.spaces.length && spaces.length < 200; i++) {
      const s = pScopeRaw.spaces[i];
      if (!isObj(s)) continue;
      const id = cleanId(s.id, 96);
      const name = cleanName(s.name, 80);
      if (!id || !name || validSpaceIds.has(id)) continue;
      validSpaceIds.add(id);
      spaces.push({
        id,
        name,
        collapsed: Boolean(s.collapsed),
        sticked: Boolean(s.sticked),
        stickOrder: Math.max(0, Math.floor(toSafeNum(s.stickOrder, 0))),
        manualUnread: Boolean(s.manualUnread),
        createdAt: Math.max(0, Math.floor(toSafeNum(s.createdAt, 0))),
        order: Math.max(0, Math.floor(toSafeNum(s.order, spaces.length))),
      });
    }
  }
  spaces.sort((a, b) => a.order - b.order);
  spaces.forEach((s, idx) => {
    s.order = idx;
  });

  // 2. projectToSpace
  const projectToSpace = {};
  if (isObj(pScopeRaw.projectToSpace)) {
    let count = 0;
    for (const [k, v] of Object.entries(pScopeRaw.projectToSpace)) {
      if (count >= 1000) break;
      const pid = cleanId(k, 128);
      const sid = cleanId(v, 96);
      if (!pid || !sid || !validSpaceIds.has(sid)) continue;
      projectToSpace[pid] = sid;
      count += 1;
    }
  }

  // 3. projectMeta
  const projectMeta = {};
  if (isObj(pScopeRaw.projectMeta)) {
    let count = 0;
    for (const [k, v] of Object.entries(pScopeRaw.projectMeta)) {
      if (count >= 1000) break;
      const pid = cleanId(k, 128);
      if (!pid || !isObj(v)) continue;
      projectMeta[pid] = {
        collapsed: Boolean(v.collapsed),
        sticked: Boolean(v.sticked),
        stickOrder: Math.max(0, Math.floor(toSafeNum(v.stickOrder, 0))),
        manualUnread: Boolean(v.manualUnread),
      };
      count += 1;
    }
  }

  // 4. topicsByProject
  const topicsByProject = {};
  const validProjectTopicIds = new Map(); // topicId -> projectId
  if (isObj(pScopeRaw.topicsByProject)) {
    let projCount = 0;
    for (const [k, list] of Object.entries(pScopeRaw.topicsByProject)) {
      if (projCount >= 1000) break;
      const pid = cleanId(k, 128);
      if (!pid || !Array.isArray(list)) continue;
      const seenT = new Set();
      const normalizedList = [];
      for (let i = 0; i < list.length && normalizedList.length < 300; i++) {
        const item = normalizeTopicItem(list[i], normalizedList.length);
        if (!item || seenT.has(item.id) || validProjectTopicIds.has(item.id)) continue;
        seenT.add(item.id);
        validProjectTopicIds.set(item.id, pid);
        normalizedList.push(item);
      }
      if (normalizedList.length > 0) {
        topicsByProject[pid] = normalizedList;
        projCount += 1;
      }
    }
  }

  // 5. projectsScope.convToTopic
  const pConvToTopic = {};
  if (isObj(pScopeRaw.convToTopic)) {
    let count = 0;
    for (const [k, v] of Object.entries(pScopeRaw.convToTopic)) {
      if (count >= 5000) break;
      const cid = cleanId(k, 128);
      const tid = cleanId(v, 96);
      if (!cid || !tid || !validProjectTopicIds.has(tid)) continue;
      pConvToTopic[cid] = tid;
      count += 1;
    }
  }

  // 6. conversationsScope.topics
  const cTopics = [];
  const validConvTopicIds = new Set();
  if (Array.isArray(cScopeRaw.topics)) {
    for (let i = 0; i < cScopeRaw.topics.length && cTopics.length < 300; i++) {
      const item = normalizeTopicItem(cScopeRaw.topics[i], cTopics.length);
      if (!item || validConvTopicIds.has(item.id)) continue;
      validConvTopicIds.add(item.id);
      cTopics.push(item);
    }
  }

  // 7. conversationsScope.convToTopic
  const cConvToTopic = {};
  if (isObj(cScopeRaw.convToTopic)) {
    let count = 0;
    for (const [k, v] of Object.entries(cScopeRaw.convToTopic)) {
      if (count >= 5000) break;
      const cid = cleanId(k, 128);
      const tid = cleanId(v, 96);
      if (!cid || !tid || !validConvTopicIds.has(tid)) continue;
      cConvToTopic[cid] = tid;
      count += 1;
    }
  }

  // 8. sectionCollapsed
  const secRaw = isObj(raw.sectionCollapsed) ? raw.sectionCollapsed : {};
  const sectionCollapsed = {
    pinned: Boolean(secRaw.pinned),
    projects: Boolean(secRaw.projects),
    conversations: Boolean(secRaw.conversations),
  };

  // 9. orphans
  const orphansRaw = isObj(raw.orphans) ? raw.orphans : {};
  const orphanProjects = {};
  if (isObj(orphansRaw.projects)) {
    for (const [k, ts] of Object.entries(orphansRaw.projects)) {
      const pid = cleanId(k, 128);
      const t = Math.floor(toSafeNum(ts, 0));
      if (pid && t > 0) orphanProjects[pid] = t;
    }
  }
  const orphanConvs = {};
  if (isObj(orphansRaw.conversations)) {
    for (const [k, ts] of Object.entries(orphansRaw.conversations)) {
      const cid = cleanId(k, 128);
      const t = Math.floor(toSafeNum(ts, 0));
      if (cid && t > 0) orphanConvs[cid] = t;
    }
  }

  const projectOrderBySpace = normalizeOrderMap(
    pScopeRaw.projectOrderBySpace,
    (k) => k === UNGROUPED_SPACE_KEY || validSpaceIds.has(k),
    250,
    1000
  );
  const l3OrderByProject = normalizeOrderMap(pScopeRaw.l3OrderByProject, null, 1000, 1500);
  const pConvOrderByTopic = normalizeOrderMap(
    pScopeRaw.convOrderByTopic,
    (tid) => validProjectTopicIds.has(tid),
    1000,
    1500
  );
  const cL3Order = normalizeStringOrderList(cScopeRaw.l3Order, 1500, 140);
  const cConvOrderByTopic = normalizeOrderMap(
    cScopeRaw.convOrderByTopic,
    (tid) => validConvTopicIds.has(tid),
    300,
    1500
  );

  return {
    schemaVersion: 1,
    revision,
    projectsScope: {
      spaces,
      projectToSpace,
      projectMeta,
      projectOrderBySpace,
      topicsByProject,
      l3OrderByProject,
      convOrderByTopic: pConvOrderByTopic,
      convToTopic: pConvToTopic,
      convMeta: normalizeConvMetaMap(pScopeRaw.convMeta),
    },
    conversationsScope: {
      topics: cTopics,
      l3Order: cL3Order,
      convOrderByTopic: cConvOrderByTopic,
      convToTopic: cConvToTopic,
      convMeta: normalizeConvMetaMap(cScopeRaw.convMeta),
    },
    sectionCollapsed,
    orphans: {
      projects: orphanProjects,
      conversations: orphanConvs,
    },
    activePool: normalizeActivePool(raw.activePool),
  };
}

/**
 * 新建空间/主题默认占位命名：Space, Space 2, Space 3 / Topic, Topic 2...（允许用户手动重名）
 */
export function generateDefaultName(existingNames, baseName = 'Space') {
  const base = cleanName(baseName, 40) || 'Space';
  const taken = new Set(
    (Array.isArray(existingNames) ? existingNames : [])
      .map((n) => String(n || '').trim().toLowerCase())
      .filter(Boolean)
  );
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; i < 10000; i++) {
    const cand = `${base} ${i}`;
    if (!taken.has(cand.toLowerCase())) return cand;
  }
  return `${base} ${Date.now().toString(36)}`;
}

function getNextStickOrder(items) {
  let maxOrder = -1;
  for (const item of items) {
    if (item && item.sticked) {
      maxOrder = Math.max(maxOrder, toSafeNum(item.stickOrder, 0));
    }
  }
  return maxOrder + 1;
}

function ensureProjectMeta(state, projectId) {
  const pm = state.projectsScope.projectMeta;
  if (!hasOwn.call(pm, projectId) || !isObj(pm[projectId])) {
    pm[projectId] = {
      collapsed: false,
      sticked: false,
      stickOrder: 0,
      manualUnread: false,
    };
  }
  return pm[projectId];
}

function getTopicsList(state, scope, projectId) {
  if (scope === 'conversations') {
    return state.conversationsScope.topics;
  }
  const pid = cleanId(projectId, 128);
  if (!pid) return null;
  if (!Array.isArray(state.projectsScope.topicsByProject[pid])) {
    state.projectsScope.topicsByProject[pid] = [];
  }
  return state.projectsScope.topicsByProject[pid];
}

function getConvScopeBucket(state, scope) {
  return scope === 'conversations' ? state.conversationsScope : state.projectsScope;
}

/**
 * 查找指定 topicId 所属的 scope 和 projectId。
 */
export function locateTopic(state, topicId) {
  const tid = cleanId(topicId, 96);
  if (!tid || !isObj(state)) return null;
  const cList = state.conversationsScope?.topics || [];
  for (const item of cList) {
    if (item.id === tid) return { scope: 'conversations', projectId: '', topic: item };
  }
  const byProj = state.projectsScope?.topicsByProject || {};
  for (const [pid, list] of Object.entries(byProj)) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (item.id === tid) return { scope: 'projects', projectId: pid, topic: item };
    }
  }
  return null;
}

/**
 * Single-Writer 权威状态 Patch 应用函数（纯函数，返回 { state, changed, meta, error? }）。
 */
export function applyStatePatch(prevState, patch, nowMs = Date.now()) {
  const state = normalizeState(prevState);
  if (!isObj(patch) || typeof patch.type !== 'string') {
    return { state, changed: false, error: 'Invalid patch payload' };
  }

  let changed = false;
  const meta = {};
  const type = patch.type;

  switch (type) {
    case 'createSpace': {
      const existingNames = state.projectsScope.spaces.map((s) => s.name);
      const rawName = cleanName(patch.name, 80);
      const name = rawName || generateDefaultName(existingNames, 'Space');
      const id = cleanId(patch.id, 96) || makeEntityId('spc', nowMs);
      if (state.projectsScope.spaces.some((s) => s.id === id)) {
        return { state, changed: false, error: 'Space ID already exists' };
      }
      const space = {
        id,
        name,
        collapsed: false,
        sticked: false,
        stickOrder: 0,
        manualUnread: false,
        createdAt: Math.floor(nowMs),
        order: state.projectsScope.spaces.length,
      };
      state.projectsScope.spaces.push(space);
      const assignPid = cleanId(patch.assignProjectId, 128);
      if (assignPid) {
        state.projectsScope.projectToSpace[assignPid] = id;
      }
      meta.space = space;
      changed = true;
      break;
    }

    case 'renameSpace': {
      const sid = cleanId(patch.spaceId, 96);
      const name = cleanName(patch.name, 80);
      if (!sid || !name) return { state, changed: false, error: 'Space ID and non-empty name required' };
      const space = state.projectsScope.spaces.find((s) => s.id === sid);
      if (!space) return { state, changed: false, error: 'Space not found' };
      if (space.name !== name) {
        space.name = name;
        changed = true;
      }
      meta.space = space;
      break;
    }

    case 'deleteSpace': {
      const sid = cleanId(patch.spaceId, 96);
      const idx = state.projectsScope.spaces.findIndex((s) => s.id === sid);
      if (idx < 0) return { state, changed: false, error: 'Space not found' };
      const [removed] = state.projectsScope.spaces.splice(idx, 1);
      delete state.projectsScope.projectOrderBySpace[sid];
      state.projectsScope.spaces.forEach((s, i) => {
        s.order = i;
      });
      const affectedProjectIds = [];
      for (const pid of Object.keys(state.projectsScope.projectToSpace)) {
        if (state.projectsScope.projectToSpace[pid] === sid) {
          affectedProjectIds.push(pid);
          delete state.projectsScope.projectToSpace[pid];
        }
      }
      if (patch.removeContainedProjects === true) {
        for (const pid of affectedProjectIds) {
          delete state.projectsScope.projectMeta[pid];
          const topics = state.projectsScope.topicsByProject[pid] || [];
          const tSet = new Set(topics.map((t) => t.id));
          delete state.projectsScope.topicsByProject[pid];
          for (const cid of Object.keys(state.projectsScope.convToTopic)) {
            if (tSet.has(state.projectsScope.convToTopic[cid])) {
              delete state.projectsScope.convToTopic[cid];
              delete state.projectsScope.convMeta[cid];
            }
          }
          delete state.orphans.projects[pid];
        }
      }
      meta.removedSpace = removed;
      meta.affectedProjectIds = affectedProjectIds;
      changed = true;
      break;
    }

    case 'reorderSpaces': {
      const hasSplit = Array.isArray(patch.stickedIds) || Array.isArray(patch.normalIds);
      if (hasSplit) {
        const stickedIds = Array.isArray(patch.stickedIds)
          ? patch.stickedIds.map((x) => cleanId(x, 96)).filter(Boolean)
          : [];
        const normalIds = Array.isArray(patch.normalIds)
          ? patch.normalIds.map((x) => cleanId(x, 96)).filter(Boolean)
          : [];
        const byId = new Map(state.projectsScope.spaces.map((s) => [s.id, s]));
        const next = [];
        const seen = new Set();
        let sRank = 0;
        for (const id of stickedIds) {
          if (!byId.has(id) || seen.has(id)) continue;
          seen.add(id);
          const s = byId.get(id);
          if (!s.sticked || s.stickOrder !== sRank) changed = true;
          s.sticked = true;
          s.stickOrder = sRank++;
          next.push(s);
        }
        for (const id of normalIds) {
          if (!byId.has(id) || seen.has(id)) continue;
          seen.add(id);
          const s = byId.get(id);
          if (s.sticked || s.stickOrder !== 0) changed = true;
          s.sticked = false;
          s.stickOrder = 0;
          next.push(s);
        }
        for (const s of state.projectsScope.spaces) {
          if (!seen.has(s.id)) {
            if (s.sticked) {
              if (s.stickOrder !== sRank) changed = true;
              s.stickOrder = sRank++;
            }
            next.push(s);
          }
        }
        next.forEach((s, idx) => {
          if (s.order !== idx) changed = true;
          s.order = idx;
        });
        state.projectsScope.spaces = next;
        break;
      }
      const ids = Array.isArray(patch.orderedIds) ? patch.orderedIds.map((x) => cleanId(x, 96)).filter(Boolean) : [];
      if (ids.length === 0) return { state, changed: false };
      const byId = new Map(state.projectsScope.spaces.map((s) => [s.id, s]));
      const next = [];
      const seen = new Set();
      for (const id of ids) {
        if (byId.has(id) && !seen.has(id)) {
          seen.add(id);
          next.push(byId.get(id));
        }
      }
      for (const s of state.projectsScope.spaces) {
        if (!seen.has(s.id)) next.push(s);
      }
      const stickRank = { v: 0 };
      next.forEach((s, idx) => {
        if (s.order !== idx) changed = true;
        s.order = idx;
        if (s.sticked) {
          if (s.stickOrder !== stickRank.v) changed = true;
          s.stickOrder = stickRank.v++;
        }
      });
      state.projectsScope.spaces = next;
      break;
    }

    case 'reorderProjects': {
      const sid = patch.spaceId === null || patch.spaceId === '' ? '' : cleanId(patch.spaceId, 96);
      const bucketKey = sid || UNGROUPED_SPACE_KEY;
      if (sid && !state.projectsScope.spaces.some((s) => s.id === sid)) {
        return { state, changed: false, error: 'Target Space not found' };
      }
      const movePid = cleanId(patch.moveProjectId, 128);
      if (movePid) {
        const prevSid = state.projectsScope.projectToSpace[movePid] || '';
        const prevKey = prevSid || UNGROUPED_SPACE_KEY;
        if (prevKey !== bucketKey && Array.isArray(state.projectsScope.projectOrderBySpace[prevKey])) {
          state.projectsScope.projectOrderBySpace[prevKey] = state.projectsScope.projectOrderBySpace[prevKey].filter(
            (id) => id !== movePid
          );
          if (state.projectsScope.projectOrderBySpace[prevKey].length === 0) {
            delete state.projectsScope.projectOrderBySpace[prevKey];
          }
        }
        if (sid) {
          if (prevSid !== sid) {
            state.projectsScope.projectToSpace[movePid] = sid;
            changed = true;
          }
          const space = state.projectsScope.spaces.find((s) => s.id === sid);
          if (space && patch.expandTarget !== false && space.collapsed) {
            space.collapsed = false;
            changed = true;
          }
        } else if (prevSid) {
          delete state.projectsScope.projectToSpace[movePid];
          changed = true;
        }
      }
      const stickedIds = Array.isArray(patch.stickedIds)
        ? patch.stickedIds.map((x) => cleanId(x, 128)).filter(Boolean)
        : [];
      const normalIds = Array.isArray(patch.normalIds)
        ? patch.normalIds.map((x) => cleanId(x, 128)).filter(Boolean)
        : [];
      const combined = [];
      const seen = new Set();
      let sRank = 0;
      for (const pid of stickedIds) {
        if (seen.has(pid)) continue;
        seen.add(pid);
        const pm = ensureProjectMeta(state, pid);
        if (!pm.sticked || pm.stickOrder !== sRank) changed = true;
        pm.sticked = true;
        pm.stickOrder = sRank++;
        combined.push(pid);
      }
      for (const pid of normalIds) {
        if (seen.has(pid)) continue;
        seen.add(pid);
        const pm = state.projectsScope.projectMeta[pid];
        if (pm && (pm.sticked || pm.stickOrder !== 0)) {
          pm.sticked = false;
          pm.stickOrder = 0;
          changed = true;
        }
        combined.push(pid);
      }
      const prevOrder = state.projectsScope.projectOrderBySpace[bucketKey] || [];
      if (JSON.stringify(prevOrder) !== JSON.stringify(combined)) {
        if (combined.length > 0) state.projectsScope.projectOrderBySpace[bucketKey] = combined;
        else delete state.projectsScope.projectOrderBySpace[bucketKey];
        changed = true;
      }
      break;
    }

    case 'reorderL3Items': {
      const scope = patch.scope === 'conversations' ? 'conversations' : 'projects';
      const pid = scope === 'projects' ? cleanId(patch.projectId, 128) : '';
      if (scope === 'projects' && !pid) {
        return { state, changed: false, error: 'Project ID required for projects-scope reorderL3Items' };
      }
      const bucket = getConvScopeBucket(state, scope);
      const moveCid = cleanId(patch.moveConvId, 128);
      if (moveCid) {
        const prevTid = bucket.convToTopic[moveCid] || '';
        if (prevTid) {
          delete bucket.convToTopic[moveCid];
          if (Array.isArray(bucket.convOrderByTopic[prevTid])) {
            bucket.convOrderByTopic[prevTid] = bucket.convOrderByTopic[prevTid].filter((id) => id !== moveCid);
            if (bucket.convOrderByTopic[prevTid].length === 0) delete bucket.convOrderByTopic[prevTid];
          }
          changed = true;
        }
      }
      const stickedItems = Array.isArray(patch.stickedItems) ? patch.stickedItems : [];
      const normalItems = Array.isArray(patch.normalItems) ? patch.normalItems : [];
      const combinedKeys = [];
      const seen = new Set();
      let sRank = 0;
      const applyItemStick = (entry, nextSticked) => {
        if (!isObj(entry)) return;
        const kind = entry.kind === 'topic' ? 'topic' : entry.kind === 'conv' ? 'conv' : '';
        const id = cleanId(entry.id, 128);
        if (!kind || !id) return;
        const key = `${kind}:${id}`;
        if (seen.has(key)) return;
        seen.add(key);
        if (kind === 'topic') {
          const found = locateTopic(state, id);
          if (found) {
            const rank = nextSticked ? sRank++ : 0;
            if (found.topic.sticked !== nextSticked || found.topic.stickOrder !== rank) {
              found.topic.sticked = nextSticked;
              found.topic.stickOrder = rank;
              changed = true;
            }
          }
        } else {
          const cur = bucket.convMeta[id];
          if (nextSticked) {
            const rank = sRank++;
            if (!cur || !cur.sticked || cur.stickOrder !== rank) {
              bucket.convMeta[id] = { sticked: true, stickOrder: rank };
              changed = true;
            }
          } else if (cur && (cur.sticked || cur.stickOrder !== 0)) {
            delete bucket.convMeta[id];
            changed = true;
          }
        }
        combinedKeys.push(key);
      };
      for (const it of stickedItems) applyItemStick(it, true);
      for (const it of normalItems) applyItemStick(it, false);
      if (scope === 'conversations') {
        if (JSON.stringify(state.conversationsScope.l3Order) !== JSON.stringify(combinedKeys)) {
          state.conversationsScope.l3Order = combinedKeys;
          changed = true;
        }
      } else {
        const prevOrder = state.projectsScope.l3OrderByProject[pid] || [];
        if (JSON.stringify(prevOrder) !== JSON.stringify(combinedKeys)) {
          if (combinedKeys.length > 0) state.projectsScope.l3OrderByProject[pid] = combinedKeys;
          else delete state.projectsScope.l3OrderByProject[pid];
          changed = true;
        }
      }
      break;
    }

    case 'reorderTopicConvs': {
      const scope = patch.scope === 'conversations' ? 'conversations' : 'projects';
      const tid = cleanId(patch.topicId, 96);
      const convProjectId = scope === 'projects' ? cleanId(patch.projectId, 128) : '';
      if (!tid) return { state, changed: false, error: 'Topic ID required' };
      const target = locateTopic(state, tid);
      if (!target) return { state, changed: false, error: 'Target Topic not found' };
      if (target.scope !== scope) return { state, changed: false, error: 'Cross-scope move is forbidden' };
      if (scope === 'projects' && convProjectId && target.projectId !== convProjectId) {
        return { state, changed: false, error: 'Cross-project move is forbidden' };
      }
      const bucket = getConvScopeBucket(state, scope);
      const moveCid = cleanId(patch.moveConvId, 128);
      if (moveCid) {
        const prevTid = bucket.convToTopic[moveCid] || '';
        if (prevTid && prevTid !== tid && Array.isArray(bucket.convOrderByTopic[prevTid])) {
          bucket.convOrderByTopic[prevTid] = bucket.convOrderByTopic[prevTid].filter((id) => id !== moveCid);
          if (bucket.convOrderByTopic[prevTid].length === 0) delete bucket.convOrderByTopic[prevTid];
        }
        if (prevTid !== tid) {
          bucket.convToTopic[moveCid] = tid;
          changed = true;
        }
        if (target.topic.hidden) {
          target.topic.hidden = false;
          changed = true;
        }
        if (patch.expandTarget !== false && target.topic.collapsed) {
          target.topic.collapsed = false;
          changed = true;
        }
      }
      const stickedIds = Array.isArray(patch.stickedIds)
        ? patch.stickedIds.map((x) => cleanId(x, 128)).filter(Boolean)
        : [];
      const normalIds = Array.isArray(patch.normalIds)
        ? patch.normalIds.map((x) => cleanId(x, 128)).filter(Boolean)
        : [];
      const combined = [];
      const seen = new Set();
      let sRank = 0;
      for (const cid of stickedIds) {
        if (seen.has(cid)) continue;
        seen.add(cid);
        const cur = bucket.convMeta[cid];
        const rank = sRank++;
        if (!cur || !cur.sticked || cur.stickOrder !== rank) {
          bucket.convMeta[cid] = { sticked: true, stickOrder: rank };
          changed = true;
        }
        combined.push(cid);
      }
      for (const cid of normalIds) {
        if (seen.has(cid)) continue;
        seen.add(cid);
        const cur = bucket.convMeta[cid];
        if (cur && (cur.sticked || cur.stickOrder !== 0)) {
          delete bucket.convMeta[cid];
          changed = true;
        }
        combined.push(cid);
      }
      const prevOrder = bucket.convOrderByTopic[tid] || [];
      if (JSON.stringify(prevOrder) !== JSON.stringify(combined)) {
        if (combined.length > 0) bucket.convOrderByTopic[tid] = combined;
        else delete bucket.convOrderByTopic[tid];
        changed = true;
      }
      break;
    }

    case 'freezeManualOrder': {
      // 从活跃模式切入自由模式时，冻结切换前当前视图顺序作为基础手动顺序
      if (Array.isArray(patch.spaceIds) && patch.spaceIds.length > 0) {
        const ids = patch.spaceIds.map((x) => cleanId(x, 96)).filter(Boolean);
        const byId = new Map(state.projectsScope.spaces.map((s) => [s.id, s]));
        const next = [];
        const seen = new Set();
        for (const id of ids) {
          if (byId.has(id) && !seen.has(id)) {
            seen.add(id);
            next.push(byId.get(id));
          }
        }
        for (const s of state.projectsScope.spaces) {
          if (!seen.has(s.id)) next.push(s);
        }
        next.forEach((s, idx) => {
          if (s.order !== idx) changed = true;
          s.order = idx;
        });
        if (JSON.stringify(state.projectsScope.spaces.map((s) => s.id)) !== JSON.stringify(next.map((s) => s.id))) {
          changed = true;
        }
        state.projectsScope.spaces = next;
      }
      if (isObj(patch.projectOrderBySpace)) {
        const nextMap = normalizeOrderMap(patch.projectOrderBySpace, null, 250, 1000);
        if (JSON.stringify(state.projectsScope.projectOrderBySpace) !== JSON.stringify(nextMap)) {
          state.projectsScope.projectOrderBySpace = nextMap;
          changed = true;
        }
      }
      if (isObj(patch.l3OrderByProject)) {
        const nextMap = normalizeOrderMap(patch.l3OrderByProject, null, 1000, 1500);
        if (JSON.stringify(state.projectsScope.l3OrderByProject) !== JSON.stringify(nextMap)) {
          state.projectsScope.l3OrderByProject = nextMap;
          changed = true;
        }
      }
      if (isObj(patch.projectConvOrderByTopic)) {
        const nextMap = normalizeOrderMap(patch.projectConvOrderByTopic, null, 1000, 1500);
        if (JSON.stringify(state.projectsScope.convOrderByTopic) !== JSON.stringify(nextMap)) {
          state.projectsScope.convOrderByTopic = nextMap;
          changed = true;
        }
      }
      if (Array.isArray(patch.convL3Order)) {
        const nextArr = normalizeStringOrderList(patch.convL3Order, 1500, 140);
        if (JSON.stringify(state.conversationsScope.l3Order) !== JSON.stringify(nextArr)) {
          state.conversationsScope.l3Order = nextArr;
          changed = true;
        }
      }
      if (isObj(patch.convOrderByTopic)) {
        const nextMap = normalizeOrderMap(patch.convOrderByTopic, null, 300, 1500);
        if (JSON.stringify(state.conversationsScope.convOrderByTopic) !== JSON.stringify(nextMap)) {
          state.conversationsScope.convOrderByTopic = nextMap;
          changed = true;
        }
      }
      break;
    }

    case 'floatManualItems': {
      // 自由模式方案 A：将新触发活跃/未读/等待确认的非 Stick 项移至对应容器普通区最顶部（Stick 下方）
      const promoteFront = (list, itemsToFront) => {
        const front = [];
        const frontSet = new Set();
        for (const id of itemsToFront) {
          if (id && !frontSet.has(id)) {
            frontSet.add(id);
            front.push(id);
          }
        }
        const rest = (Array.isArray(list) ? list : []).filter((id) => !frontSet.has(id));
        return [...front, ...rest];
      };

      if (Array.isArray(patch.spaces) && patch.spaces.length > 0) {
        const promoteIds = patch.spaces
          .map((x) => cleanId(x, 96))
          .filter((id) => {
            const sp = state.projectsScope.spaces.find((s) => s.id === id);
            return Boolean(sp && !sp.sticked);
          });
        if (promoteIds.length > 0) {
          const sticked = state.projectsScope.spaces.filter((s) => s.sticked);
          const normal = state.projectsScope.spaces.filter((s) => !s.sticked);
          const byId = new Map(normal.map((s) => [s.id, s]));
          const nextNormalIds = promoteFront(
            normal.map((s) => s.id),
            promoteIds
          );
          const next = [...sticked, ...nextNormalIds.map((id) => byId.get(id)).filter(Boolean)];
          const prevIds = state.projectsScope.spaces.map((s) => s.id);
          const nextIds = next.map((s) => s.id);
          if (JSON.stringify(prevIds) !== JSON.stringify(nextIds)) {
            next.forEach((s, idx) => {
              s.order = idx;
            });
            state.projectsScope.spaces = next;
            changed = true;
          }
        }
      }

      if (Array.isArray(patch.projects) && patch.projects.length > 0) {
        const grouped = new Map();
        for (const entry of patch.projects) {
          if (!isObj(entry)) continue;
          const pid = cleanId(entry.projectId, 128);
          if (!pid) continue;
          const pm = state.projectsScope.projectMeta[pid];
          if (pm && pm.sticked) continue;
          const sid = state.projectsScope.projectToSpace[pid] || '';
          const bKey = sid || UNGROUPED_SPACE_KEY;
          if (!grouped.has(bKey)) grouped.set(bKey, []);
          grouped.get(bKey).push(pid);
        }
        for (const [bKey, pids] of grouped.entries()) {
          const prev = state.projectsScope.projectOrderBySpace[bKey] || [];
          const next = promoteFront(prev, pids);
          if (JSON.stringify(prev) !== JSON.stringify(next)) {
            state.projectsScope.projectOrderBySpace[bKey] = next;
            changed = true;
          }
        }
      }

      if (Array.isArray(patch.l3) && patch.l3.length > 0) {
        const grouped = new Map();
        for (const entry of patch.l3) {
          if (!isObj(entry)) continue;
          const scope = entry.scope === 'conversations' ? 'conversations' : 'projects';
          const pid = scope === 'projects' ? cleanId(entry.projectId, 128) : '';
          if (scope === 'projects' && !pid) continue;
          const key = cleanId(entry.key, 140);
          if (!key) continue;
          if (key.startsWith('topic:')) {
            const tid = key.slice(6);
            const found = locateTopic(state, tid);
            if (!found || found.topic.sticked) continue;
          } else if (key.startsWith('conv:')) {
            const cid = key.slice(5);
            const bucket = getConvScopeBucket(state, scope);
            if (bucket.convMeta[cid]?.sticked) continue;
          } else {
            continue;
          }
          const gKey = `${scope}:${pid}`;
          if (!grouped.has(gKey)) grouped.set(gKey, { scope, pid, keys: [] });
          grouped.get(gKey).keys.push(key);
        }
        for (const { scope, pid, keys } of grouped.values()) {
          if (scope === 'conversations') {
            const prev = state.conversationsScope.l3Order || [];
            const next = promoteFront(prev, keys);
            if (JSON.stringify(prev) !== JSON.stringify(next)) {
              state.conversationsScope.l3Order = next;
              changed = true;
            }
          } else {
            const prev = state.projectsScope.l3OrderByProject[pid] || [];
            const next = promoteFront(prev, keys);
            if (JSON.stringify(prev) !== JSON.stringify(next)) {
              state.projectsScope.l3OrderByProject[pid] = next;
              changed = true;
            }
          }
        }
      }

      if (Array.isArray(patch.topicConvs) && patch.topicConvs.length > 0) {
        const grouped = new Map();
        for (const entry of patch.topicConvs) {
          if (!isObj(entry)) continue;
          const scope = entry.scope === 'conversations' ? 'conversations' : 'projects';
          const tid = cleanId(entry.topicId, 96);
          const cid = cleanId(entry.convId, 128);
          if (!tid || !cid) continue;
          const bucket = getConvScopeBucket(state, scope);
          if (bucket.convMeta[cid]?.sticked) continue;
          const gKey = `${scope}:${tid}`;
          if (!grouped.has(gKey)) grouped.set(gKey, { scope, tid, cids: [] });
          grouped.get(gKey).cids.push(cid);
        }
        for (const { scope, tid, cids } of grouped.values()) {
          const bucket = getConvScopeBucket(state, scope);
          const prev = bucket.convOrderByTopic[tid] || [];
          const next = promoteFront(prev, cids);
          if (JSON.stringify(prev) !== JSON.stringify(next)) {
            bucket.convOrderByTopic[tid] = next;
            changed = true;
          }
        }
      }
      break;
    }

    case 'assignProjectToSpace': {
      const pid = cleanId(patch.projectId, 128);
      const sid = patch.spaceId === null || patch.spaceId === '' ? '' : cleanId(patch.spaceId, 96);
      if (!pid) return { state, changed: false, error: 'Project ID required' };
      const prevSid = state.projectsScope.projectToSpace[pid] || '';
      if (!sid) {
        if (prevSid) {
          delete state.projectsScope.projectToSpace[pid];
          changed = true;
        }
      } else {
        const space = state.projectsScope.spaces.find((s) => s.id === sid);
        if (!space) return { state, changed: false, error: 'Target Space not found' };
        if (prevSid !== sid) {
          state.projectsScope.projectToSpace[pid] = sid;
          changed = true;
        }
        if (patch.expandTarget !== false && space.collapsed) {
          space.collapsed = false;
          changed = true;
        }
      }
      break;
    }

    case 'createTopic': {
      const scope = patch.scope === 'conversations' ? 'conversations' : 'projects';
      const pid = scope === 'projects' ? cleanId(patch.projectId, 128) : '';
      if (scope === 'projects' && !pid) {
        return { state, changed: false, error: 'Project ID required for projects-scope Topic' };
      }
      const list = getTopicsList(state, scope, pid);
      const rawName = cleanName(patch.name, 80);
      const name = rawName || generateDefaultName(list.map((t) => t.name), 'Topic');
      const id = cleanId(patch.id, 96) || makeEntityId('tpc', nowMs);
      if (locateTopic(state, id)) {
        return { state, changed: false, error: 'Topic ID already exists' };
      }
      const topic = {
        id,
        name,
        collapsed: false,
        sticked: false,
        stickOrder: 0,
        manualUnread: false,
        hidden: false,
        createdAt: Math.floor(nowMs),
        lastActiveAt: Math.floor(nowMs),
        order: list.length,
      };
      list.push(topic);
      if (scope === 'projects') {
        const pm = ensureProjectMeta(state, pid);
        if (pm.collapsed) pm.collapsed = false;
      }
      const assignConvId = cleanId(patch.assignConvId, 128);
      if (assignConvId) {
        getConvScopeBucket(state, scope).convToTopic[assignConvId] = id;
      }
      meta.topic = topic;
      changed = true;
      break;
    }

    case 'renameTopic': {
      const found = locateTopic(state, patch.topicId);
      const name = cleanName(patch.name, 80);
      if (!found) return { state, changed: false, error: 'Topic not found' };
      if (!name) return { state, changed: false, error: 'Non-empty Topic name required' };
      if (found.topic.name !== name) {
        found.topic.name = name;
        changed = true;
      }
      meta.topic = found.topic;
      break;
    }

    case 'deleteTopic': {
      const found = locateTopic(state, patch.topicId);
      if (!found) return { state, changed: false, error: 'Topic not found' };
      const list = getTopicsList(state, found.scope, found.projectId);
      const idx = list.findIndex((t) => t.id === found.topic.id);
      if (idx >= 0) {
        list.splice(idx, 1);
        if (found.scope === 'projects' && list.length === 0) {
          delete state.projectsScope.topicsByProject[found.projectId];
        }
      }
      const bucket = getConvScopeBucket(state, found.scope);
      delete bucket.convOrderByTopic[found.topic.id];
      const affectedConvIds = [];
      for (const cid of Object.keys(bucket.convToTopic)) {
        if (bucket.convToTopic[cid] === found.topic.id) {
          affectedConvIds.push(cid);
          delete bucket.convToTopic[cid];
          if (patch.removeContainedConvs === true) {
            delete bucket.convMeta[cid];
            delete state.orphans.conversations[cid];
          }
        }
      }
      meta.removedTopic = found.topic;
      meta.affectedConvIds = affectedConvIds;
      changed = true;
      break;
    }

    case 'setTopicHidden': {
      const found = locateTopic(state, patch.topicId);
      if (!found) return { state, changed: false, error: 'Topic not found' };
      const nextHidden = Boolean(patch.hidden);
      if (found.topic.hidden !== nextHidden) {
        found.topic.hidden = nextHidden;
        changed = true;
      }
      break;
    }

    case 'assignConvToTopic': {
      const scope = patch.scope === 'conversations' ? 'conversations' : 'projects';
      const cid = cleanId(patch.convId, 128);
      const tid = patch.topicId === null || patch.topicId === '' ? '' : cleanId(patch.topicId, 96);
      const convProjectId = scope === 'projects' ? cleanId(patch.projectId, 128) : '';
      if (!cid) return { state, changed: false, error: 'Conversation ID required' };
      const bucket = getConvScopeBucket(state, scope);
      const prevTid = bucket.convToTopic[cid] || '';

      if (!tid) {
        if (prevTid) {
          delete bucket.convToTopic[cid];
          changed = true;
        }
      } else {
        const target = locateTopic(state, tid);
        if (!target) return { state, changed: false, error: 'Target Topic not found' };
        // 严禁跨 scope 与跨工作区移入
        if (target.scope !== scope) {
          return { state, changed: false, error: 'Cross-scope move is forbidden' };
        }
        if (scope === 'projects' && convProjectId && target.projectId !== convProjectId) {
          return { state, changed: false, error: 'Cross-project move is forbidden' };
        }
        if (prevTid !== tid) {
          bucket.convToTopic[cid] = tid;
          changed = true;
        }
        if (target.topic.hidden) {
          target.topic.hidden = false;
          changed = true;
        }
        if (patch.expandTarget !== false && target.topic.collapsed) {
          target.topic.collapsed = false;
          changed = true;
        }
      }
      break;
    }

    case 'toggleStick': {
      const targetType = patch.targetType;
      const id = cleanId(patch.id, 128);
      if (!id) return { state, changed: false, error: 'Target ID required' };

      if (targetType === 'space') {
        const space = state.projectsScope.spaces.find((s) => s.id === id);
        if (!space) return { state, changed: false, error: 'Space not found' };
        const next = typeof patch.sticked === 'boolean' ? patch.sticked : !space.sticked;
        if (space.sticked !== next) {
          space.sticked = next;
          space.stickOrder = next ? getNextStickOrder(state.projectsScope.spaces) : 0;
          changed = true;
        }
      } else if (targetType === 'project') {
        const pm = ensureProjectMeta(state, id);
        const spaceId = state.projectsScope.projectToSpace[id] || '';
        const siblingMetas = Object.entries(state.projectsScope.projectMeta)
          .filter(([pid]) => (state.projectsScope.projectToSpace[pid] || '') === spaceId)
          .map(([, m]) => m);
        const next = typeof patch.sticked === 'boolean' ? patch.sticked : !pm.sticked;
        if (pm.sticked !== next) {
          pm.sticked = next;
          pm.stickOrder = next ? getNextStickOrder(siblingMetas) : 0;
          changed = true;
        }
      } else if (targetType === 'topic') {
        const found = locateTopic(state, id);
        if (!found) return { state, changed: false, error: 'Topic not found' };
        const list = getTopicsList(state, found.scope, found.projectId) || [];
        const bucket = getConvScopeBucket(state, found.scope);
        // 补充确定项：工作区（或 Conversations）内部已标记的主题与已标记的未分类会话混排，共享 stickOrder
        const peerItems = [...list];
        const peerConvIds = Array.isArray(patch.peerUncategorizedConvIds)
          ? patch.peerUncategorizedConvIds.map((c) => cleanId(c, 128)).filter(Boolean)
          : Object.keys(bucket.convMeta).filter((cid) => !bucket.convToTopic[cid]);
        for (const cid of peerConvIds) {
          if (bucket.convMeta[cid]) peerItems.push(bucket.convMeta[cid]);
        }
        const next = typeof patch.sticked === 'boolean' ? patch.sticked : !found.topic.sticked;
        if (found.topic.sticked !== next) {
          found.topic.sticked = next;
          found.topic.stickOrder = next ? getNextStickOrder(peerItems) : 0;
          changed = true;
        }
      } else if (targetType === 'conv') {
        const scope = patch.scope === 'conversations' ? 'conversations' : 'projects';
        const bucket = getConvScopeBucket(state, scope);
        const cur = bucket.convMeta[id] || { sticked: false, stickOrder: 0 };
        const topicId = bucket.convToTopic[id] || '';
        const peerItems = [];
        if (topicId) {
          // 主题内部同级会话 Stick
          for (const [cid, tid] of Object.entries(bucket.convToTopic)) {
            if (tid === topicId && bucket.convMeta[cid]) peerItems.push(bucket.convMeta[cid]);
          }
        } else {
          // 未分类会话与同工作区（或 Conversations）的 Topic 混排，共享 stickOrder
          const pid = scope === 'projects' ? cleanId(patch.projectId, 128) : '';
          const topics = scope === 'conversations' ? state.conversationsScope.topics : state.projectsScope.topicsByProject[pid] || [];
          peerItems.push(...topics);
          const peerConvIds = Array.isArray(patch.peerUncategorizedConvIds)
            ? patch.peerUncategorizedConvIds.map((c) => cleanId(c, 128)).filter(Boolean)
            : Object.keys(bucket.convMeta).filter((cid) => !bucket.convToTopic[cid]);
          for (const cid of peerConvIds) {
            if (bucket.convMeta[cid]) peerItems.push(bucket.convMeta[cid]);
          }
        }
        const next = typeof patch.sticked === 'boolean' ? patch.sticked : !cur.sticked;
        if (cur.sticked !== next) {
          if (next) {
            bucket.convMeta[id] = { sticked: true, stickOrder: getNextStickOrder(peerItems) };
          } else {
            delete bucket.convMeta[id];
          }
          changed = true;
        }
      } else {
        return { state, changed: false, error: 'Unsupported targetType for toggleStick' };
      }
      break;
    }

    case 'reorderSticked': {
      const items = Array.isArray(patch.orderedItems) ? patch.orderedItems : [];
      const scope = patch.scope === 'conversations' ? 'conversations' : 'projects';
      let rank = 0;
      for (const entry of items) {
        if (!isObj(entry)) continue;
        const id = cleanId(entry.id, 128);
        if (!id) continue;
        if (entry.type === 'space') {
          const s = state.projectsScope.spaces.find((x) => x.id === id);
          if (s && s.sticked) {
            if (s.stickOrder !== rank) changed = true;
            s.stickOrder = rank++;
          }
        } else if (entry.type === 'project') {
          const pm = state.projectsScope.projectMeta[id];
          if (pm && pm.sticked) {
            if (pm.stickOrder !== rank) changed = true;
            pm.stickOrder = rank++;
          }
        } else if (entry.type === 'topic') {
          const found = locateTopic(state, id);
          if (found && found.topic.sticked) {
            if (found.topic.stickOrder !== rank) changed = true;
            found.topic.stickOrder = rank++;
          }
        } else if (entry.type === 'conv') {
          const bucket = getConvScopeBucket(state, scope);
          const cm = bucket.convMeta[id];
          if (cm && cm.sticked) {
            if (cm.stickOrder !== rank) changed = true;
            cm.stickOrder = rank++;
          }
        }
      }
      break;
    }

    case 'setManualUnread': {
      const targetType = patch.targetType;
      const id = cleanId(patch.id, 128);
      const unread = Boolean(patch.unread);
      if (!id) return { state, changed: false, error: 'Target ID required' };
      if (targetType === 'space') {
        const s = state.projectsScope.spaces.find((x) => x.id === id);
        if (!s) return { state, changed: false, error: 'Space not found' };
        if (s.manualUnread !== unread) {
          s.manualUnread = unread;
          changed = true;
        }
      } else if (targetType === 'project') {
        const pm = ensureProjectMeta(state, id);
        if (pm.manualUnread !== unread) {
          pm.manualUnread = unread;
          changed = true;
        }
      } else if (targetType === 'topic') {
        const found = locateTopic(state, id);
        if (!found) return { state, changed: false, error: 'Topic not found' };
        if (found.topic.manualUnread !== unread) {
          found.topic.manualUnread = unread;
          changed = true;
        }
      }
      break;
    }

    case 'setCollapsed': {
      const targetType = patch.targetType;
      const id = cleanId(patch.id, 128);
      const collapsed = Boolean(patch.collapsed);
      if (targetType === 'section') {
        if (id === 'pinned' || id === 'projects' || id === 'conversations') {
          if (state.sectionCollapsed[id] !== collapsed) {
            state.sectionCollapsed[id] = collapsed;
            changed = true;
          }
        }
      } else if (targetType === 'space') {
        const s = state.projectsScope.spaces.find((x) => x.id === id);
        if (!s) return { state, changed: false, error: 'Space not found' };
        if (s.collapsed !== collapsed) {
          s.collapsed = collapsed;
          changed = true;
        }
        // 双轨未读清除规则：点击标题执行展开操作时自动清除容器手动未读
        if (!collapsed && patch.clearManualUnreadOnExpand !== false && s.manualUnread) {
          s.manualUnread = false;
          changed = true;
        }
      } else if (targetType === 'project') {
        const pm = ensureProjectMeta(state, id);
        if (pm.collapsed !== collapsed) {
          pm.collapsed = collapsed;
          changed = true;
        }
        if (!collapsed && patch.clearManualUnreadOnExpand !== false && pm.manualUnread) {
          pm.manualUnread = false;
          changed = true;
        }
      } else if (targetType === 'topic') {
        const found = locateTopic(state, id);
        if (!found) return { state, changed: false, error: 'Topic not found' };
        if (found.topic.collapsed !== collapsed) {
          found.topic.collapsed = collapsed;
          changed = true;
        }
        if (!collapsed && patch.clearManualUnreadOnExpand !== false && found.topic.manualUnread) {
          found.topic.manualUnread = false;
          changed = true;
        }
      }
      break;
    }

    case 'expandPath': {
      const scope = patch.scope === 'conversations' ? 'conversations' : 'projects';
      if (scope === 'conversations') {
        if (state.sectionCollapsed.conversations) {
          state.sectionCollapsed.conversations = false;
          changed = true;
        }
      } else {
        if (state.sectionCollapsed.projects) {
          state.sectionCollapsed.projects = false;
          changed = true;
        }
        const sid = cleanId(patch.spaceId, 96);
        if (sid) {
          const s = state.projectsScope.spaces.find((x) => x.id === sid);
          if (s) {
            if (s.collapsed) {
              s.collapsed = false;
              changed = true;
            }
            if (patch.clearManualUnread && s.manualUnread) {
              s.manualUnread = false;
              changed = true;
            }
          }
        }
        const pid = cleanId(patch.projectId, 128);
        if (pid) {
          const pm = ensureProjectMeta(state, pid);
          if (pm.collapsed) {
            pm.collapsed = false;
            changed = true;
          }
          if (patch.clearManualUnread && pm.manualUnread) {
            pm.manualUnread = false;
            changed = true;
          }
        }
      }
      const tid = cleanId(patch.topicId, 96);
      if (tid) {
        const found = locateTopic(state, tid);
        if (found) {
          if (found.topic.collapsed) {
            found.topic.collapsed = false;
            changed = true;
          }
          if (patch.clearManualUnread && found.topic.manualUnread) {
            found.topic.manualUnread = false;
            changed = true;
          }
        }
      }
      break;
    }

    case 'touchTopicActive': {
      const found = locateTopic(state, patch.topicId);
      if (!found) return { state, changed: false };
      const ts = Math.max(0, Math.floor(toSafeNum(patch.activeAt, nowMs)));
      if (ts > found.topic.lastActiveAt) {
        found.topic.lastActiveAt = ts;
        changed = true;
      }
      break;
    }

    case 'reconcileCatalog': {
      // 冷启动防空保护：只有宿主目录就绪且非空时，才执行孤儿软清理与空隐藏主题回收
      const fromHostCatalog = patch.fromHostCatalog === true;
      const projectIds = new Set(Array.isArray(patch.projectIds) ? patch.projectIds.map((x) => cleanId(x, 128)).filter(Boolean) : []);
      const visibleConvIds = new Set(Array.isArray(patch.visibleConvIds) ? patch.visibleConvIds.map((x) => cleanId(x, 128)).filter(Boolean) : []);
      const allConvIds = new Set(
        Array.isArray(patch.allConvIds)
          ? patch.allConvIds.map((x) => cleanId(x, 128)).filter(Boolean)
          : [...visibleConvIds]
      );
      const graceMs = Math.max(0, Math.floor(toSafeNum(patch.graceMs, ENGINE_ORPHAN_GRACE_MS)));

      if (!fromHostCatalog || (projectIds.size === 0 && allConvIds.size === 0)) {
        return { state, changed: false, meta: { skippedColdStart: true } };
      }

      // 1. Project 软清理对账
      if (projectIds.size > 0) {
        const knownReferencedPids = new Set([
          ...Object.keys(state.projectsScope.projectToSpace),
          ...Object.keys(state.projectsScope.projectMeta),
          ...Object.keys(state.projectsScope.topicsByProject),
          ...Object.keys(state.orphans.projects),
        ]);
        for (const pid of knownReferencedPids) {
          if (projectIds.has(pid)) {
            if (hasOwn.call(state.orphans.projects, pid)) {
              delete state.orphans.projects[pid];
              changed = true;
            }
          } else {
            const firstOrphaned = state.orphans.projects[pid] || 0;
            if (!firstOrphaned) {
              state.orphans.projects[pid] = Math.floor(nowMs);
              changed = true;
            } else if (nowMs - firstOrphaned >= graceMs) {
              delete state.projectsScope.projectToSpace[pid];
              delete state.projectsScope.projectMeta[pid];
              const topics = state.projectsScope.topicsByProject[pid] || [];
              const tSet = new Set(topics.map((t) => t.id));
              delete state.projectsScope.topicsByProject[pid];
              for (const cid of Object.keys(state.projectsScope.convToTopic)) {
                if (tSet.has(state.projectsScope.convToTopic[cid])) {
                  delete state.projectsScope.convToTopic[cid];
                }
              }
              delete state.orphans.projects[pid];
              changed = true;
            }
          }
        }
      }

      // 2. Conversation 软清理对账
      if (allConvIds.size > 0) {
        const scopes = [state.projectsScope, state.conversationsScope];
        const referencedCids = new Set(Object.keys(state.orphans.conversations));
        for (const sc of scopes) {
          for (const cid of Object.keys(sc.convToTopic)) referencedCids.add(cid);
          for (const cid of Object.keys(sc.convMeta)) referencedCids.add(cid);
        }
        for (const cid of referencedCids) {
          if (allConvIds.has(cid)) {
            if (hasOwn.call(state.orphans.conversations, cid)) {
              delete state.orphans.conversations[cid];
              changed = true;
            }
          } else {
            const firstOrphaned = state.orphans.conversations[cid] || 0;
            if (!firstOrphaned) {
              state.orphans.conversations[cid] = Math.floor(nowMs);
              changed = true;
            } else if (nowMs - firstOrphaned >= graceMs) {
              for (const sc of scopes) {
                delete sc.convToTopic[cid];
                delete sc.convMeta[cid];
              }
              delete state.orphans.conversations[cid];
              changed = true;
            }
          }
        }
      }

      // 3. 隐藏主题自动显隐与彻底空主题自动删除（第 7 节确定项）
      // 规则：若主题处于 hidden 状态，且其下既无可见会话也无已归档会话（allConvIds 中归属计数为 0），则自动删除该主题；
      //      若归属其下的会话重新变为可见（例如用户取消归档），则自动取消 hidden。
      const reconcileTopicList = (topics, convToTopic) => {
        if (!Array.isArray(topics) || topics.length === 0) return topics;
        const visibleCountByTopic = new Map();
        const totalCountByTopic = new Map();
        for (const [cid, tid] of Object.entries(convToTopic)) {
          if (allConvIds.has(cid)) {
            totalCountByTopic.set(tid, (totalCountByTopic.get(tid) || 0) + 1);
          }
          if (visibleConvIds.has(cid)) {
            visibleCountByTopic.set(tid, (visibleCountByTopic.get(tid) || 0) + 1);
          }
        }
        const kept = [];
        for (const topic of topics) {
          const visCnt = visibleCountByTopic.get(topic.id) || 0;
          const totCnt = totalCountByTopic.get(topic.id) || 0;
          if (topic.hidden) {
            if (visCnt > 0) {
              topic.hidden = false;
              changed = true;
              kept.push(topic);
            } else if (totCnt === 0) {
              // 隐藏且既无可见内容也无归档内容 -> 自动删除主题
              changed = true;
              for (const [cid, tid] of Object.entries(convToTopic)) {
                if (tid === topic.id) delete convToTopic[cid];
              }
            } else {
              kept.push(topic);
            }
          } else {
            kept.push(topic);
          }
        }
        return kept;
      };

      for (const pid of Object.keys(state.projectsScope.topicsByProject)) {
        const nextList = reconcileTopicList(state.projectsScope.topicsByProject[pid], state.projectsScope.convToTopic);
        if (nextList.length === 0) {
          delete state.projectsScope.topicsByProject[pid];
        } else {
          state.projectsScope.topicsByProject[pid] = nextList;
        }
      }
      state.conversationsScope.topics = reconcileTopicList(
        state.conversationsScope.topics,
        state.conversationsScope.convToTopic
      );
      break;
    }

    case 'syncActivePool': {
      const nextPool = normalizeActivePool(patch.entries);
      const prevPool = Array.isArray(state.activePool) ? state.activePool : [];
      let same = prevPool.length === nextPool.length;
      if (same) {
        for (let i = 0; i < prevPool.length; i++) {
          const a = prevPool[i];
          const b = nextPool[i];
          if (
            a.cascadeId !== b.cascadeId ||
            a.enteredAt !== b.enteredAt ||
            a.settledAt !== b.settledAt ||
            Boolean(a.isSettledRead) !== Boolean(b.isSettledRead)
          ) {
            same = false;
            break;
          }
        }
      }
      if (!same) {
        state.activePool = nextPool;
        changed = true;
      }
      break;
    }

    case 'resetLayout': {
      const next = createDefaultState();
      next.revision = state.revision + 1;
      return { state: next, changed: true, meta: { reset: true } };
    }

    default:
      return { state, changed: false, error: `Unknown patch type: ${type}` };
  }

  if (changed) {
    state.revision += 1;
  }
  return { state, changed, meta };
}

/**
 * 判定单条会话状态级别与优先级。
 * 优先级：等待确认/报错 (3) > 未读 (2) > 进行中 (1) > 空闲 (0)
 */
export function resolveConversationStatus(conv) {
  if (!isObj(conv)) {
    return { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' };
  }
  if (conv.hasError || conv.waitingForConfirmation || conv.needsAttention) {
    return {
      status: ENGINE_STATUS_LEVEL.ERROR_OR_WAITING,
      priority: ENGINE_STATUS_PRIORITY.error_or_waiting,
      subtype: conv.hasError ? 'error' : 'waiting',
    };
  }
  if (conv.unread) {
    return {
      status: ENGINE_STATUS_LEVEL.UNREAD,
      priority: ENGINE_STATUS_PRIORITY.unread,
      subtype: 'unread',
    };
  }
  if (conv.running) {
    return {
      status: ENGINE_STATUS_LEVEL.RUNNING,
      priority: ENGINE_STATUS_PRIORITY.running,
      subtype: 'running',
      runningSince: toSafeNum(conv.runningSince, 0),
    };
  }
  return { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' };
}

function minPositiveTs(a, b) {
  const na = toSafeNum(a, 0);
  const nb = toSafeNum(b, 0);
  if (na > 0 && nb > 0) return Math.min(na, nb);
  return na > 0 ? na : nb;
}

function maxStatus(a, b) {
  const aHasRunning = Boolean(a?.hasRunning || a?.status === ENGINE_STATUS_LEVEL.RUNNING);
  const bHasRunning = Boolean(b?.hasRunning || b?.status === ENGINE_STATUS_LEVEL.RUNNING);
  const hasRunning = aHasRunning || bHasRunning;
  const runningSince = minPositiveTs(
    aHasRunning ? a?.runningSince : 0,
    bHasRunning ? b?.runningSince : 0
  );
  const pa = a?.priority || 0;
  const pb = b?.priority || 0;
  const winner =
    pb > pa
      ? b
      : pa === pb &&
          a?.status === ENGINE_STATUS_LEVEL.ERROR_OR_WAITING &&
          b?.subtype === 'error' &&
          a?.subtype !== 'error'
        ? b
        : a;
  if (!hasRunning) return winner;
  return {
    ...winner,
    hasRunning: true,
    runningSince,
  };
}

function combineWithManualUnread(childAgg, manualUnread) {
  const base = childAgg || { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' };
  if (!manualUnread) return base;
  if (base.priority >= ENGINE_STATUS_PRIORITY.unread) return base;
  const hasRunning = Boolean(base.hasRunning || base.status === ENGINE_STATUS_LEVEL.RUNNING);
  return {
    status: ENGINE_STATUS_LEVEL.UNREAD,
    priority: ENGINE_STATUS_PRIORITY.unread,
    subtype: 'manual_unread',
    ...(hasRunning ? { hasRunning: true, runningSince: toSafeNum(base.runningSince, 0) } : {}),
  };
}

/**
 * 同级会话排序辅助（同级未读中：新未读 > 旧未读）。
 */
function compareActiveOrNormalTimestamp(a, b) {
  const aTs = Math.max(toSafeNum(a.unreadAt, 0), toSafeNum(a.updatedAt, 0));
  const bTs = Math.max(toSafeNum(b.unreadAt, 0), toSafeNum(b.updatedAt, 0));
  if (bTs !== aTs) return bTs - aTs;
  const aCreated = toSafeNum(a.createdAt, 0);
  const bCreated = toSafeNum(b.createdAt, 0);
  if (bCreated !== aCreated) return bCreated - aCreated;
  return String(a.id || a.cascadeId || '').localeCompare(String(b.id || b.cascadeId || ''));
}

function buildOrderIndexMap(list) {
  const map = new Map();
  if (!Array.isArray(list)) return map;
  for (let i = 0; i < list.length; i++) {
    map.set(list[i], i);
  }
  return map;
}

/**
 * 构建单个工作区（或 Conversations 容器）内部的 L3/L4 排序列表。
 * - 活跃模式（active）：Stick 混排 -> 活跃优先级 + 最新时间混排（空主题按创建时间兜底）
 * - 自由模式（free）：Stick 混排 -> 手动顺序（新增项排在队尾；活跃上浮通过方案 A 改写手动顺序实现）
 */
function buildContainerL3Items({
  scope,
  projectId,
  topics,
  convs,
  convToTopic,
  convMeta,
  l3Order = [],
  convOrderByTopic = {},
  sortingMode = 'active',
  searchQueryLower,
  tempExpandedIds,
  showArchived = false,
  onlyArchived = false,
}) {
  const isFree = sortingMode === 'free';
  const l3Index = isFree ? buildOrderIndexMap(l3Order) : null;
  const byTopic = new Map();
  const includeHiddenTopics = Boolean(showArchived || onlyArchived);
  const visibleTopics = (Array.isArray(topics) ? topics : []).filter((t) => includeHiddenTopics || !t.hidden);
  for (const t of visibleTopics) {
    byTopic.set(t.id, []);
  }

  const uncategorized = [];
  for (const rawConv of Array.isArray(convs) ? convs : []) {
    // 原生 Pinned 会话互斥：移入 Pinned 后原位置不显示，且不向原工作区/主题透传状态
    if (rawConv.pinned) continue;
    const statusInfo = resolveConversationStatus(rawConv);
    const meta = convMeta[rawConv.cascadeId] || {};
    const convNode = {
      kind: 'conv',
      id: rawConv.cascadeId,
      cascadeId: rawConv.cascadeId,
      scope,
      projectId,
      title: rawConv.title || '',
      updatedAt: toSafeNum(rawConv.updatedAt, 0),
      unreadAt: toSafeNum(rawConv.unreadAt, toSafeNum(rawConv.updatedAt, 0)),
      running: Boolean(rawConv.running),
      runningSince: toSafeNum(rawConv.runningSince, 0),
      unread: Boolean(rawConv.unread),
      hasError: Boolean(rawConv.hasError),
      waitingForConfirmation: Boolean(rawConv.waitingForConfirmation),
      archived: Boolean(rawConv.archived),
      pinned: false,
      sticked: Boolean(meta.sticked),
      stickOrder: toSafeNum(meta.stickOrder, 0),
      status: statusInfo.status,
      statusPriority: statusInfo.priority,
      statusSubtype: statusInfo.subtype,
      isActive: statusInfo.priority > 0,
      topicId: '',
    };

    const tid = convToTopic[rawConv.cascadeId] || '';
    if (tid && byTopic.has(tid)) {
      convNode.topicId = tid;
      byTopic.get(tid).push(convNode);
    } else {
      uncategorized.push(convNode);
    }
  }

  // 构建主题节点
  const topicNodes = [];
  for (const t of visibleTopics) {
    const rawChildren = byTopic.get(t.id) || [];
    if (t.hidden && rawChildren.length === 0) continue;
    if (onlyArchived && rawChildren.length === 0) continue;
    const topicNameMatched = searchQueryLower ? t.name.toLowerCase().includes(searchQueryLower) : false;
    const filteredChildren = searchQueryLower && !topicNameMatched
      ? rawChildren.filter((c) => c.title.toLowerCase().includes(searchQueryLower))
      : rawChildren;

    if (searchQueryLower && !topicNameMatched && filteredChildren.length === 0) {
      continue;
    }

    // 主题内部会话排序
    if (isFree) {
      const cIdx = buildOrderIndexMap(convOrderByTopic[t.id]);
      filteredChildren.sort((a, b) => {
        if (a.sticked !== b.sticked) return a.sticked ? -1 : 1;
        if (a.sticked && b.sticked) return a.stickOrder - b.stickOrder;
        const ai = cIdx.has(a.id) ? cIdx.get(a.id) : Number.MAX_SAFE_INTEGER;
        const bi = cIdx.has(b.id) ? cIdx.get(b.id) : Number.MAX_SAFE_INTEGER;
        if (ai !== bi) return ai - bi;
        // 未记录顺序的新增项按时间升序放队尾
        if (a.updatedAt !== b.updatedAt) return a.updatedAt - b.updatedAt;
        return String(a.id).localeCompare(String(b.id));
      });
    } else {
      filteredChildren.sort((a, b) => {
        if (a.sticked !== b.sticked) return a.sticked ? -1 : 1;
        if (a.sticked && b.sticked) return a.stickOrder - b.stickOrder;
        if (a.statusPriority !== b.statusPriority) return b.statusPriority - a.statusPriority;
        return compareActiveOrNormalTimestamp(a, b);
      });
    }

    let childAgg = { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' };
    let maxChildUpdatedAt = 0;
    let maxChildActiveAt = 0;
    let runningCount = 0;
    for (const c of rawChildren) {
      childAgg = maxStatus(childAgg, {
        status: c.status,
        priority: c.statusPriority,
        subtype: c.statusSubtype,
        hasRunning: Boolean(c.running),
        runningSince: c.runningSince,
      });
      if (c.updatedAt > maxChildUpdatedAt) maxChildUpdatedAt = c.updatedAt;
      if (c.isActive && c.updatedAt > maxChildActiveAt) maxChildActiveAt = c.updatedAt;
      if (c.running) runningCount += 1;
    }

    const effectiveAgg = combineWithManualUnread(childAgg, t.manualUnread);
    const hasSearchChildMatch = Boolean(searchQueryLower && filteredChildren.length > 0);
    const tempExpanded = Boolean(tempExpandedIds && tempExpandedIds.has(`topic:${t.id}`));
    const effectiveCollapsed = hasSearchChildMatch || tempExpanded ? false : Boolean(t.collapsed);

    // 透传原则：仅在最内层可见容器显示，折叠时向上一级透传
    const displayIndicator = effectiveCollapsed
      ? effectiveAgg
      : t.manualUnread
        ? { status: ENGINE_STATUS_LEVEL.UNREAD, priority: ENGINE_STATUS_PRIORITY.unread, subtype: 'manual_unread' }
        : { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' };

    const effectiveUpdatedAt = rawChildren.length > 0
      ? Math.max(maxChildUpdatedAt, maxChildActiveAt)
      : 0;

    topicNodes.push({
      kind: 'topic',
      id: t.id,
      scope,
      projectId,
      name: t.name,
      collapsed: Boolean(t.collapsed),
      effectiveCollapsed,
      searchTempExpanded: hasSearchChildMatch && Boolean(t.collapsed),
      sticked: Boolean(t.sticked),
      stickOrder: toSafeNum(t.stickOrder, 0),
      manualUnread: Boolean(t.manualUnread),
      createdAt: toSafeNum(t.createdAt, 0),
      order: toSafeNum(t.order, 0),
      lastActiveAt: Math.max(toSafeNum(t.lastActiveAt, 0), maxChildActiveAt),
      updatedAt: effectiveUpdatedAt,
      unreadAt: effectiveUpdatedAt,
      status: effectiveAgg.status,
      statusPriority: effectiveAgg.priority,
      statusSubtype: effectiveAgg.subtype,
      runningSince: toSafeNum(effectiveAgg.runningSince, 0),
      childStatus: childAgg.status,
      childStatusPriority: childAgg.priority,
      displayIndicator,
      isActive: effectiveAgg.priority > 0,
      hasActiveChild: childAgg.priority > 0,
      runningCount,
      totalConvCount: rawChildren.length,
      conversations: filteredChildren,
    });
  }

  const filteredUncategorized = searchQueryLower
    ? uncategorized.filter((c) => c.title.toLowerCase().includes(searchQueryLower))
    : uncategorized;

  // L3 混排排序（主题 + 未分类会话）
  const sticked = [];
  const normalMixed = [];

  for (const c of filteredUncategorized) {
    if (c.sticked) sticked.push(c);
    else normalMixed.push(c);
  }
  for (const t of topicNodes) {
    if (t.sticked) sticked.push(t);
    else normalMixed.push(t);
  }

  sticked.sort((a, b) => a.stickOrder - b.stickOrder || compareActiveOrNormalTimestamp(a, b));

  if (isFree) {
    const keyOf = (it) => `${it.kind}:${it.id}`;
    normalMixed.sort((a, b) => {
      const ai = l3Index.has(keyOf(a)) ? l3Index.get(keyOf(a)) : Number.MAX_SAFE_INTEGER;
      const bi = l3Index.has(keyOf(b)) ? l3Index.get(keyOf(b)) : Number.MAX_SAFE_INTEGER;
      if (ai !== bi) return ai - bi;
      // 未记录手动顺序的新增项按创建时间/更新时间升序排在队尾
      const aTs = toSafeNum(a.createdAt, 0) || toSafeNum(a.updatedAt, 0);
      const bTs = toSafeNum(b.createdAt, 0) || toSafeNum(b.updatedAt, 0);
      if (aTs !== bTs) return aTs - bTs;
      return keyOf(a).localeCompare(keyOf(b));
    });
  } else {
    // 活跃模式：主题与未分类会话同级混排，按状态优先级 -> 最新会话时间倒序 -> 空主题创建时间倒序
    normalMixed.sort((a, b) => {
      if (a.statusPriority !== b.statusPriority) return b.statusPriority - a.statusPriority;
      return compareActiveOrNormalTimestamp(a, b);
    });
  }

  const orderedItems = [...sticked, ...normalMixed];

  // 计算该容器（Project / Conversations）所有未过滤子项的聚合状态
  let agg = { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' };
  let maxUpdatedAt = 0;
  let totalRunning = 0;
  let totalConvs = 0;
  for (const c of uncategorized) {
    agg = maxStatus(agg, {
      status: c.status,
      priority: c.statusPriority,
      subtype: c.statusSubtype,
      hasRunning: Boolean(c.running),
      runningSince: c.runningSince,
    });
    if (c.updatedAt > maxUpdatedAt) maxUpdatedAt = c.updatedAt;
    if (c.running) totalRunning += 1;
    totalConvs += 1;
  }
  for (const t of topicNodes) {
    agg = maxStatus(agg, {
      status: t.status,
      priority: t.statusPriority,
      subtype: t.statusSubtype,
      hasRunning: t.runningCount > 0,
      runningSince: t.runningSince,
    });
    if (t.updatedAt > maxUpdatedAt) maxUpdatedAt = t.updatedAt;
    totalRunning += t.runningCount;
    totalConvs += t.totalConvCount;
  }

  return {
    items: orderedItems,
    topics: topicNodes,
    agg,
    maxUpdatedAt,
    totalRunning,
    totalConvs,
  };
}

/**
 * 构建完整 L0-L4 左侧栏视图模型。
 */
export function buildSidebarViewModel({
  state: rawState,
  settings: rawSettings,
  projects = [],
  conversations = [],
  searchQuery = '',
  tempExpandedIds = null,
  activeCascadeId = '',
} = {}) {
  const state = normalizeState(rawState);
  const settings = normalizeSettings(rawSettings);
  const sortingMode = settings.sorting?.mode === 'free' ? 'free' : 'active';
  const isFree = sortingMode === 'free';
  const showArchived = Boolean(settings.showArchived || settings.onlyArchived);
  const onlyArchived = Boolean(settings.onlyArchived);
  const qLower = String(searchQuery || '').trim().toLowerCase();

  const projectMap = new Map();
  const projectList = [];
  for (let i = 0; i < projects.length; i++) {
    const p = projects[i];
    if (!isObj(p) || !p.id) continue;
    const rec = {
      id: String(p.id),
      name: String(p.name || p.id),
      pathKeys: Array.isArray(p.pathKeys) ? p.pathKeys : [],
      pinned: Boolean(p.pinned),
      archived: Boolean(p.archived),
      nativeOrder: i,
    };
    projectMap.set(rec.id, rec);
    projectList.push(rec);
  }

  // 分流会话：Pinned / Projects Scope / Conversations Scope
  const pinnedConvs = [];
  const convsByProject = new Map();
  const standaloneConvs = [];

  for (const p of projectList) convsByProject.set(p.id, []);

  for (const c of Array.isArray(conversations) ? conversations : []) {
    if (!isObj(c) || !c.cascadeId) continue;
    if (c.pinned) {
      const st = resolveConversationStatus(c);
      if (!qLower || String(c.title || '').toLowerCase().includes(qLower)) {
        pinnedConvs.push({
          ...c,
          id: c.cascadeId,
          status: st.status,
          statusPriority: st.priority,
          statusSubtype: st.subtype,
          isActive: st.priority > 0,
        });
      }
      continue;
    }
    if (c.projectId && convsByProject.has(c.projectId)) {
      convsByProject.get(c.projectId).push(c);
    } else {
      standaloneConvs.push(c);
    }
  }

  pinnedConvs.sort((a, b) => compareActiveOrNormalTimestamp(a, b));

  // 构建 L2 Project 节点
  const buildProjectNode = (proj) => {
    const pm = state.projectsScope.projectMeta[proj.id] || {
      collapsed: false,
      sticked: false,
      stickOrder: 0,
      manualUnread: false,
    };
    const projNameMatched = qLower ? proj.name.toLowerCase().includes(qLower) : false;
    const topics = state.projectsScope.topicsByProject[proj.id] || [];
    const convs = convsByProject.get(proj.id) || [];

    const l3 = buildContainerL3Items({
      scope: 'projects',
      projectId: proj.id,
      topics,
      convs,
      convToTopic: state.projectsScope.convToTopic,
      convMeta: state.projectsScope.convMeta,
      l3Order: state.projectsScope.l3OrderByProject[proj.id] || [],
      convOrderByTopic: state.projectsScope.convOrderByTopic,
      sortingMode,
      searchQueryLower: projNameMatched ? '' : qLower,
      tempExpandedIds,
      showArchived,
      onlyArchived,
    });

    if (onlyArchived && !proj.archived && l3.items.length === 0) {
      return null;
    }

    if (qLower && !projNameMatched && l3.items.length === 0) {
      return null;
    }

    const effectiveAgg = combineWithManualUnread(l3.agg, pm.manualUnread);
    const hasSearchMatchInside = Boolean(qLower && !projNameMatched && l3.items.length > 0);
    const tempExpanded = Boolean(tempExpandedIds && tempExpandedIds.has(`project:${proj.id}`));
    const effectiveCollapsed = hasSearchMatchInside || tempExpanded ? false : Boolean(pm.collapsed);

    const displayIndicator = effectiveCollapsed
      ? effectiveAgg
      : pm.manualUnread
        ? { status: ENGINE_STATUS_LEVEL.UNREAD, priority: ENGINE_STATUS_PRIORITY.unread, subtype: 'manual_unread' }
        : { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' };

    return {
      kind: 'project',
      id: proj.id,
      name: proj.name,
      spaceId: state.projectsScope.projectToSpace[proj.id] || '',
      nativeOrder: proj.nativeOrder,
      pinned: Boolean(proj.pinned),
      archived: Boolean(proj.archived),
      collapsed: Boolean(pm.collapsed),
      effectiveCollapsed,
      searchTempExpanded: hasSearchMatchInside && Boolean(pm.collapsed),
      sticked: Boolean(pm.sticked),
      stickOrder: toSafeNum(pm.stickOrder, 0),
      manualUnread: Boolean(pm.manualUnread),
      updatedAt: l3.maxUpdatedAt,
      unreadAt: l3.maxUpdatedAt,
      status: effectiveAgg.status,
      statusPriority: effectiveAgg.priority,
      statusSubtype: effectiveAgg.subtype,
      runningSince: toSafeNum(effectiveAgg.runningSince, 0),
      displayIndicator,
      isActive: effectiveAgg.priority > 0,
      runningCount: l3.totalRunning,
      totalConvCount: l3.totalConvs,
      items: l3.items,
      topics: l3.topics,
    };
  };

  const sortProjects = (list, spaceKey = UNGROUPED_SPACE_KEY) => {
    if (isFree) {
      const pIdx = buildOrderIndexMap(state.projectsScope.projectOrderBySpace[spaceKey]);
      return list.sort((a, b) => {
        if (a.sticked !== b.sticked) return a.sticked ? -1 : 1;
        if (a.sticked && b.sticked) return a.stickOrder - b.stickOrder;
        const ai = pIdx.has(a.id) ? pIdx.get(a.id) : Number.MAX_SAFE_INTEGER;
        const bi = pIdx.has(b.id) ? pIdx.get(b.id) : Number.MAX_SAFE_INTEGER;
        if (ai !== bi) return ai - bi;
        return a.nativeOrder - b.nativeOrder;
      });
    }
    // 活跃模式：Stick 置顶 -> 状态优先级降序 -> 最新会话时间倒序 -> 空工作区按原生顺序兜底
    return list.sort((a, b) => {
      if (a.sticked !== b.sticked) return a.sticked ? -1 : 1;
      if (a.sticked && b.sticked) return a.stickOrder - b.stickOrder;
      if (a.statusPriority !== b.statusPriority) return b.statusPriority - a.statusPriority;
      if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
      return a.nativeOrder - b.nativeOrder;
    });
  };

  const projectsBySpace = new Map();
  for (const s of state.projectsScope.spaces) projectsBySpace.set(s.id, []);
  const ungroupedProjects = [];
  const pinnedProjectsRaw = [];

  for (const proj of projectList) {
    if (proj.pinned) {
      pinnedProjectsRaw.push(proj);
      continue;
    }
    const sid = state.projectsScope.projectToSpace[proj.id] || '';
    if (sid && projectsBySpace.has(sid)) {
      projectsBySpace.get(sid).push(proj);
    } else {
      ungroupedProjects.push(proj);
    }
  }

  const pinnedProjectNodes = [];
  for (const p of pinnedProjectsRaw) {
    const node = buildProjectNode(p);
    if (node) pinnedProjectNodes.push(node);
  }

  // 构建 L1 Space 节点
  const spaceNodes = [];
  for (const s of state.projectsScope.spaces) {
    const spaceNameMatched = qLower ? s.name.toLowerCase().includes(qLower) : false;
    const rawSpaceProjects = projectsBySpace.get(s.id) || [];
    const builtProjects = [];
    let spaceChildAgg = { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' };
    let maxUpdatedAt = 0;
    let totalRunning = 0;
    let totalConvs = 0;

    for (const p of rawSpaceProjects) {
      const node = buildProjectNode(p);
      if (!node) continue;
      builtProjects.push(node);
      spaceChildAgg = maxStatus(spaceChildAgg, {
        status: node.status,
        priority: node.statusPriority,
        subtype: node.statusSubtype,
        hasRunning: node.runningCount > 0,
        runningSince: node.runningSince,
      });
      if (node.updatedAt > maxUpdatedAt) maxUpdatedAt = node.updatedAt;
      totalRunning += node.runningCount;
      totalConvs += node.totalConvCount;
    }

    if (onlyArchived && builtProjects.length === 0) {
      continue;
    }

    if (qLower && !spaceNameMatched && builtProjects.length === 0) {
      continue;
    }

    sortProjects(builtProjects, s.id);

    const effectiveAgg = combineWithManualUnread(spaceChildAgg, s.manualUnread);
    const hasSearchMatchInside = Boolean(qLower && !spaceNameMatched && builtProjects.length > 0);
    const tempExpanded = Boolean(tempExpandedIds && tempExpandedIds.has(`space:${s.id}`));
    const effectiveCollapsed = hasSearchMatchInside || tempExpanded ? false : Boolean(s.collapsed);

    const displayIndicator = effectiveCollapsed
      ? effectiveAgg
      : s.manualUnread
        ? { status: ENGINE_STATUS_LEVEL.UNREAD, priority: ENGINE_STATUS_PRIORITY.unread, subtype: 'manual_unread' }
        : { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' };

    spaceNodes.push({
      kind: 'space',
      id: s.id,
      name: s.name,
      order: s.order,
      createdAt: toSafeNum(s.createdAt, 0),
      collapsed: Boolean(s.collapsed),
      effectiveCollapsed,
      searchTempExpanded: hasSearchMatchInside && Boolean(s.collapsed),
      sticked: Boolean(s.sticked),
      stickOrder: toSafeNum(s.stickOrder, 0),
      manualUnread: Boolean(s.manualUnread),
      updatedAt: maxUpdatedAt,
      status: effectiveAgg.status,
      statusPriority: effectiveAgg.priority,
      statusSubtype: effectiveAgg.subtype,
      runningSince: toSafeNum(effectiveAgg.runningSince, 0),
      displayIndicator,
      isActive: effectiveAgg.priority > 0,
      runningCount: totalRunning,
      totalProjectCount: rawSpaceProjects.length,
      totalConvCount: totalConvs,
      projects: builtProjects,
    });
  }

  // Space 排序
  if (isFree) {
    spaceNodes.sort((a, b) => {
      if (a.sticked !== b.sticked) return a.sticked ? -1 : 1;
      if (a.sticked && b.sticked) return a.stickOrder - b.stickOrder;
      return a.order - b.order;
    });
  } else {
    // 活跃模式：Stick 置顶 -> 状态优先级降序 -> 内部最新会话时间倒序 -> 空空间按创建时间倒序 -> order 兜底
    spaceNodes.sort((a, b) => {
      if (a.sticked !== b.sticked) return a.sticked ? -1 : 1;
      if (a.sticked && b.sticked) return a.stickOrder - b.stickOrder;
      if (a.statusPriority !== b.statusPriority) return b.statusPriority - a.statusPriority;
      if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
      if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt;
      return a.order - b.order;
    });
  }

  const builtUngrouped = [];
  for (const p of ungroupedProjects) {
    const node = buildProjectNode(p);
    if (node) builtUngrouped.push(node);
  }
  sortProjects(builtUngrouped, UNGROUPED_SPACE_KEY);

  // Conversations L0（同构 L2 容器）
  const convL3 = buildContainerL3Items({
    scope: 'conversations',
    projectId: '',
    topics: state.conversationsScope.topics,
    convs: standaloneConvs,
    convToTopic: state.conversationsScope.convToTopic,
    convMeta: state.conversationsScope.convMeta,
    l3Order: state.conversationsScope.l3Order,
    convOrderByTopic: state.conversationsScope.convOrderByTopic,
    sortingMode,
    searchQueryLower: qLower,
    tempExpandedIds,
    showArchived,
    onlyArchived,
  });

  const projectsSectionCollapsed = qLower ? false : Boolean(state.sectionCollapsed.projects);
  const convsSectionCollapsed = qLower ? false : Boolean(state.sectionCollapsed.conversations);
  const pinnedSectionCollapsed = qLower ? false : Boolean(state.sectionCollapsed.pinned);

  let projectsAgg = { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' };
  for (const s of spaceNodes) {
    projectsAgg = maxStatus(projectsAgg, {
      status: s.status,
      priority: s.statusPriority,
      subtype: s.statusSubtype,
      hasRunning: s.runningCount > 0,
      runningSince: s.runningSince,
    });
  }
  for (const p of builtUngrouped) {
    projectsAgg = maxStatus(projectsAgg, {
      status: p.status,
      priority: p.statusPriority,
      subtype: p.statusSubtype,
      hasRunning: p.runningCount > 0,
      runningSince: p.runningSince,
    });
  }

  return {
    activeCascadeId: String(activeCascadeId || ''),
    searchQuery: String(searchQuery || '').trim(),
    pinned: {
      collapsed: pinnedSectionCollapsed,
      items: pinnedConvs,
      projects: pinnedProjectNodes,
    },
    projectsSection: {
      collapsed: projectsSectionCollapsed,
      displayIndicator: projectsSectionCollapsed
        ? projectsAgg
        : { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' },
      spaces: spaceNodes,
      ungroupedProjects: builtUngrouped,
    },
    conversationsSection: {
      collapsed: convsSectionCollapsed,
      displayIndicator: convsSectionCollapsed
        ? convL3.agg
        : { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' },
      items: convL3.items,
      topics: convL3.topics,
    },
  };
}

/**
 * 从当前 SidebarViewModel 提取所有层级的视图顺序快照，用于从活跃模式切入自由模式时冻结基础顺序。
 */
export function extractManualOrderSnapshot(vm) {
  if (!vm || typeof vm !== 'object') return null;
  const spaceIds = [];
  const projectOrderBySpace = {};
  const l3OrderByProject = {};
  const projectConvOrderByTopic = {};
  const convL3Order = [];
  const convOrderByTopic = {};

  const collectL3 = (items, l3Target, topicConvMap) => {
    for (const it of Array.isArray(items) ? items : []) {
      l3Target.push(`${it.kind}:${it.id}`);
      if (it.kind === 'topic') {
        const cids = (Array.isArray(it.conversations) ? it.conversations : []).map((c) => c.id);
        if (cids.length > 0) topicConvMap[it.id] = cids;
      }
    }
  };

  for (const sp of vm.projectsSection?.spaces || []) {
    spaceIds.push(sp.id);
    const pids = [];
    for (const p of sp.projects || []) {
      pids.push(p.id);
      const l3List = [];
      collectL3(p.items, l3List, projectConvOrderByTopic);
      if (l3List.length > 0) l3OrderByProject[p.id] = l3List;
    }
    if (pids.length > 0) projectOrderBySpace[sp.id] = pids;
  }

  const ungroupedPids = [];
  for (const p of vm.projectsSection?.ungroupedProjects || []) {
    ungroupedPids.push(p.id);
    const l3List = [];
    collectL3(p.items, l3List, projectConvOrderByTopic);
    if (l3List.length > 0) l3OrderByProject[p.id] = l3List;
  }
  if (ungroupedPids.length > 0) projectOrderBySpace[UNGROUPED_SPACE_KEY] = ungroupedPids;

  collectL3(vm.conversationsSection?.items || [], convL3Order, convOrderByTopic);

  return {
    type: 'freezeManualOrder',
    spaceIds,
    projectOrderBySpace,
    l3OrderByProject,
    projectConvOrderByTopic,
    convL3Order,
    convOrderByTopic,
  };
}

/**
 * 活跃对话区（Active Conversations）双模式状态机。
 *
 * - 排序优先级：等待确认/报错 > 未读 > 进行中 > 已读
 * - 模式 A (recent_pool)：变为已读且会话级失焦后留在活跃区末尾；超限时仅按最旧顺序淘汰已读项；活跃项永不淘汰，超出 maxItems 折叠为 +N 更多
 * - 模式 B (strict_remove)：变为已读且会话级失焦后立即移出；超出 maxItems 的活跃项按优先级折叠为 +N 更多
 */
export function reconcileActivePool({
  prevPool = [],
  conversations = [],
  activeCascadeId = '',
  prevActiveCascadeId = '',
  settings: rawSettings,
  expandedMore = false,
  nowMs = Date.now(),
} = {}) {
  const settings = normalizeSettings(rawSettings);
  const mode = settings.activeConversations.mode;
  const maxItems = settings.activeConversations.maxItems;

  const convMap = new Map();
  for (const c of Array.isArray(conversations) ? conversations : []) {
    if (isObj(c) && c.cascadeId) convMap.set(c.cascadeId, c);
  }

  const prevMap = new Map();
  for (const entry of Array.isArray(prevPool) ? prevPool : []) {
    if (isObj(entry) && entry.cascadeId) prevMap.set(entry.cascadeId, entry);
  }

  const nextPoolMap = new Map();
  const focusChanged = Boolean(prevActiveCascadeId && prevActiveCascadeId !== activeCascadeId);

  // 1. 纳入所有当前活跃会话（等待确认/报错、未读、进行中）
  for (const [cid, conv] of convMap.entries()) {
    const st = resolveConversationStatus(conv);
    const prev = prevMap.get(cid);
    if (st.priority > 0) {
      nextPoolMap.set(cid, {
        cascadeId: cid,
        status: st.status,
        priority: st.priority,
        subtype: st.subtype,
        updatedAt: toSafeNum(conv.updatedAt, 0),
        unreadAt: toSafeNum(conv.unreadAt, toSafeNum(conv.updatedAt, 0)),
        enteredAt: prev ? toSafeNum(prev.enteredAt, nowMs) : nowMs,
        settledAt: 0,
        isSettledRead: false,
      });
    }
  }

  // 2. 处理原本在池中、现已变为已读/空闲的会话
  for (const [cid, prev] of prevMap.entries()) {
    if (nextPoolMap.has(cid)) continue;
    const conv = convMap.get(cid);
    if (!conv) continue; // 会话已被删除或归档

    const isFocusedNow = Boolean(activeCascadeId && activeCascadeId === cid);
    const justBlurred = focusChanged && prevActiveCascadeId === cid;
    const alreadySettled = Boolean(prev.isSettledRead);

    // 正在聚焦的会话尚未“会话级失焦”，先保留在原位置等待失焦
    if (isFocusedNow && !alreadySettled) {
      nextPoolMap.set(cid, {
        cascadeId: cid,
        status: ENGINE_STATUS_LEVEL.IDLE,
        priority: 0,
        subtype: 'read_focused',
        updatedAt: toSafeNum(conv.updatedAt, 0),
        unreadAt: toSafeNum(conv.unreadAt, 0),
        enteredAt: toSafeNum(prev.enteredAt, nowMs),
        settledAt: 0,
        isSettledRead: false,
      });
      continue;
    }

    // 已经变为已读且会话级失焦（非当前聚焦会话）
    if (mode === 'strict_remove') {
      // 模式 B：严格即时移出
      continue;
    }

    // 模式 A：近期活跃池，保留在末尾并记录失焦时间
    const settledAt = alreadySettled && prev.settledAt > 0
      ? prev.settledAt
      : justBlurred
        ? nowMs
        : Math.max(1, toSafeNum(prev.settledAt, nowMs));

    nextPoolMap.set(cid, {
      cascadeId: cid,
      status: ENGINE_STATUS_LEVEL.IDLE,
      priority: 0,
      subtype: 'read_settled',
      updatedAt: toSafeNum(conv.updatedAt, 0),
      unreadAt: toSafeNum(conv.unreadAt, 0),
      enteredAt: toSafeNum(prev.enteredAt, nowMs),
      settledAt,
      isSettledRead: true,
    });
  }

  // 3. 分离活跃项与已读保留项并排序
  const activeEntries = [];
  const focusedReadEntries = [];
  const settledReadEntries = [];

  for (const item of nextPoolMap.values()) {
    if (item.priority > 0) activeEntries.push(item);
    else if (!item.isSettledRead) focusedReadEntries.push(item);
    else settledReadEntries.push(item);
  }

  activeEntries.sort((a, b) => b.priority - a.priority || compareActiveOrNormalTimestamp(a, b));
  focusedReadEntries.sort((a, b) => b.updatedAt - a.updatedAt);
  // 近期活跃池末尾按最近失焦在前/淘汰最旧，因此淘汰时删除 settledAt 最小的项
  settledReadEntries.sort((a, b) => b.settledAt - a.settledAt);

  // 4. 模式 A 超限淘汰：仅按最旧顺序淘汰不活跃（已读失焦）项，活跃项绝不被淘汰
  const keptNonSettledCount = activeEntries.length + focusedReadEntries.length;
  let keptSettled = settledReadEntries;
  if (mode === 'recent_pool') {
    const remainingSlots = Math.max(0, maxItems - keptNonSettledCount);
    if (settledReadEntries.length > remainingSlots) {
      keptSettled = settledReadEntries.slice(0, remainingSlots);
    }
  } else {
    keptSettled = [];
  }

  const orderedPool = [...activeEntries, ...focusedReadEntries, ...keptSettled];
  const enriched = orderedPool.map((entry) => {
    const conv = convMap.get(entry.cascadeId);
    return {
      ...entry,
      title: conv?.title || '',
      projectId: conv?.projectId || '',
      pinned: Boolean(conv?.pinned),
      running: Boolean(conv?.running),
      runningSince: toSafeNum(conv?.runningSince, 0),
      unread: Boolean(conv?.unread),
      hasError: Boolean(conv?.hasError),
      waitingForConfirmation: Boolean(conv?.waitingForConfirmation),
    };
  });

  const visibleItems = expandedMore ? enriched : enriched.slice(0, maxItems);
  const hiddenCount = Math.max(0, enriched.length - visibleItems.length);
  const topAgg = activeEntries.length > 0
    ? {
        status: activeEntries[0].status,
        priority: activeEntries[0].priority,
        subtype: activeEntries[0].subtype,
        runningSince: toSafeNum(convMap.get(activeEntries[0].cascadeId)?.runningSince, 0),
      }
    : { status: ENGINE_STATUS_LEVEL.IDLE, priority: 0, subtype: '' };

  return {
    pool: orderedPool,
    allItems: enriched,
    visibleItems,
    hiddenCount,
    activeCount: activeEntries.length,
    topIndicator: topAgg,
  };
}
