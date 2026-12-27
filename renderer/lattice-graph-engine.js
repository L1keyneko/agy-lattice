// AGY Lattice - Heterogeneous Lattice Graph Model, Convex Hull & Barnes-Hut Force Engine (Zero-Dep)
(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  // 分层梯度清晰的节点层级基准半径（严格层级权重：L1 > L2 > L3 > L4 > 文件/标签）
  const NODE_RADIUS = Object.freeze({
    space: 11.0,
    project: 8.0,
    topic: 5.2,
    conv: 3.2,
    freeCluster: 4.0,
    file: 2.4,
    tag: 2.8,
  });

  // 异构边相对距离系数（遵循亲近法则：大幅收紧父子层级间距并增强骨架拉力，确保族内紧密、族间留白）
  const EDGE_PHYSICS = Object.freeze({
    fork: Object.freeze({ distFactor: 0.24, strength: 0.88 }),
    ref: Object.freeze({ distFactor: 0.28, strength: 0.80 }),
    topicConv: Object.freeze({ distFactor: 0.26, strength: 0.82 }),
    tag: Object.freeze({ distFactor: 0.40, strength: 0.34 }),
    projectConv: Object.freeze({ distFactor: 0.34, strength: 0.68 }),
    projectTopic: Object.freeze({ distFactor: 0.50, strength: 0.66 }),
    spaceProject: Object.freeze({ distFactor: 0.72, strength: 0.62 }),
    file: Object.freeze({ distFactor: 1.15, strength: 0.045 }),
  });

  // 对话轮次 -> 5 档星等明度阶梯（跟随插件 4 套流光配色方案，感知明度严格单调递增）
  const ENERGY_THRESHOLDS = Object.freeze([0, 3, 9, 21, 46]);
  const ENERGY_PALETTES_BY_SHINE = Object.freeze({
    aurora: Object.freeze({
      dark: Object.freeze([
        { color: '#3B4454', halo: 'rgba(59, 68, 84, 0.45)' },
        { color: '#3A6F94', halo: 'rgba(58, 111, 148, 0.56)' },
        { color: '#49A8D6', halo: 'rgba(73, 168, 214, 0.64)' },
        { color: '#82E2FF', halo: 'rgba(130, 226, 255, 0.72)' },
        { color: '#EBFCFF', halo: 'rgba(215, 248, 255, 0.80)' },
      ]),
      light: Object.freeze([
        { color: '#CBD5E1', halo: 'rgba(148, 163, 184, 0.28)' },
        { color: '#7DD3FC', halo: 'rgba(56, 189, 248, 0.36)' },
        { color: '#0EA5E9', halo: 'rgba(14, 165, 233, 0.42)' },
        { color: '#0369A1', halo: 'rgba(3, 105, 161, 0.46)' },
        { color: '#0C4A6E', halo: 'rgba(12, 74, 110, 0.50)' },
      ]),
    }),
    starlight: Object.freeze({
      dark: Object.freeze([
        { color: '#3D4257', halo: 'rgba(61, 66, 87, 0.45)' },
        { color: '#4C56A8', halo: 'rgba(76, 86, 168, 0.56)' },
        { color: '#7082EB', halo: 'rgba(112, 130, 235, 0.64)' },
        { color: '#A8B4FF', halo: 'rgba(168, 180, 255, 0.72)' },
        { color: '#EEF0FF', halo: 'rgba(224, 229, 255, 0.80)' },
      ]),
      light: Object.freeze([
        { color: '#CBD5E1', halo: 'rgba(148, 163, 184, 0.28)' },
        { color: '#A5B4FC', halo: 'rgba(129, 140, 248, 0.36)' },
        { color: '#6366F1', halo: 'rgba(99, 102, 241, 0.42)' },
        { color: '#4338CA', halo: 'rgba(67, 56, 202, 0.46)' },
        { color: '#312E81', halo: 'rgba(49, 46, 129, 0.50)' },
      ]),
    }),
    celadon: Object.freeze({
      dark: Object.freeze([
        { color: '#3B4947', halo: 'rgba(59, 73, 71, 0.45)' },
        { color: '#2F7568', halo: 'rgba(47, 117, 104, 0.56)' },
        { color: '#4EB89F', halo: 'rgba(78, 184, 159, 0.64)' },
        { color: '#8CF2CE', halo: 'rgba(140, 242, 206, 0.72)' },
        { color: '#ECFFF7', halo: 'rgba(218, 255, 242, 0.80)' },
      ]),
      light: Object.freeze([
        { color: '#CBD5E1', halo: 'rgba(148, 163, 184, 0.28)' },
        { color: '#6EE7B7', halo: 'rgba(52, 211, 153, 0.36)' },
        { color: '#10B981', halo: 'rgba(16, 185, 129, 0.42)' },
        { color: '#047857', halo: 'rgba(4, 120, 87, 0.46)' },
        { color: '#064E3B', halo: 'rgba(6, 78, 59, 0.50)' },
      ]),
    }),
    mist: Object.freeze({
      dark: Object.freeze([
        { color: '#3F4552', halo: 'rgba(63, 69, 82, 0.44)' },
        { color: '#667085', halo: 'rgba(102, 112, 133, 0.54)' },
        { color: '#98A2B3', halo: 'rgba(152, 162, 179, 0.62)' },
        { color: '#CFD7E3', halo: 'rgba(207, 215, 227, 0.70)' },
        { color: '#F8FAFC', halo: 'rgba(241, 245, 249, 0.78)' },
      ]),
      light: Object.freeze([
        { color: '#D5DBE5', halo: 'rgba(148, 163, 184, 0.26)' },
        { color: '#94A3B8', halo: 'rgba(100, 116, 139, 0.34)' },
        { color: '#64748B', halo: 'rgba(71, 85, 105, 0.40)' },
        { color: '#334155', halo: 'rgba(51, 65, 85, 0.44)' },
        { color: '#0F172A', halo: 'rgba(15, 23, 42, 0.48)' },
      ]),
    }),
  });

  function getEnergyPalette(isDark = true, paletteKey = 'aurora') {
    const scheme = ENERGY_PALETTES_BY_SHINE[String(paletteKey || 'aurora')] || ENERGY_PALETTES_BY_SHINE.aurora;
    const raw = isDark ? scheme.dark : scheme.light;
    return raw.map((item, idx) => ({
      level: idx,
      minTurns: ENERGY_THRESHOLDS[idx],
      color: item.color,
      halo: item.halo,
    }));
  }

  const ENERGY_PALETTE = Object.freeze({
    dark: Object.freeze(getEnergyPalette(true, 'aurora')),
    light: Object.freeze(getEnergyPalette(false, 'aurora')),
  });

  function resolveEnergyLevel(turns, isDark = true, paletteKey = 'aurora') {
    const t = Math.max(0, Number(turns) || 0);
    const list = getEnergyPalette(isDark, paletteKey);
    let picked = list[0];
    for (let i = 1; i < list.length; i++) {
      if (t >= list[i].minTurns) picked = list[i];
    }
    return picked;
  }

  function computeHaloRadius(nodeRadius, tokens, _isAggregated = false) {
    const r = Math.max(2.5, Number(nodeRadius) || 3.6);
    const tok = Math.max(0, Number(tokens) || 0);
    if (tok <= 0) return r * 1.25;
    // 统一单会话与收起汇总节点的光晕比例尺：按 10k -> 100k -> 1M -> 10M -> 100M 等价递增（2.0x ~ 11.0x，每 10x 增幅 +2.25x）
    const u = Math.min(1, Math.max(0, (Math.log10(Math.max(10_000, tok)) - 4) / 4));
    const mult = 2.0 + 9.0 * u;
    return r * mult;
  }

  function computeRoundedHull(points, padding = 22) {
    const valid = [];
    for (const p of points || []) {
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
        valid.push({ x: p.x, y: p.y });
      }
    }
    if (valid.length === 0) return { kind: 'empty', points: [], padding };
    if (valid.length === 1) {
      return { kind: 'circle', cx: valid[0].x, cy: valid[0].y, r: padding, points: valid, padding };
    }
    if (valid.length === 2) {
      return { kind: 'capsule', p1: valid[0], p2: valid[1], r: padding, points: valid, padding };
    }

    const sorted = valid
      .slice()
      .sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));

    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [];
    for (const p of sorted) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
        lower.pop();
      }
      lower.push(p);
    }
    const upper = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
      const p = sorted[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
        upper.pop();
      }
      upper.push(p);
    }
    upper.pop();
    lower.pop();
    const hull = lower.concat(upper);
    if (hull.length < 3) {
      return hull.length === 2
        ? { kind: 'capsule', p1: hull[0], p2: hull[1], r: padding, points: hull, padding }
        : { kind: 'circle', cx: hull[0].x, cy: hull[0].y, r: padding, points: hull, padding };
    }

    let cx = 0;
    let cy = 0;
    for (const p of hull) {
      cx += p.x;
      cy += p.y;
    }
    cx /= hull.length;
    cy /= hull.length;

    const expanded = hull.map((p) => {
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d = Math.hypot(dx, dy) || 1;
      return { x: p.x + (dx / d) * padding, y: p.y + (dy / d) * padding };
    });

    return { kind: 'polygon', points: expanded, cx, cy, padding };
  }

  function matchGlobSimple(text, pattern) {
    const s = String(text || '').toLowerCase();
    const p = String(pattern || '').trim().toLowerCase();
    if (!p) return false;
    if (!p.includes('*')) return s === p || s.endsWith(`/${p}`);
    const escaped = p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    try {
      return new RegExp(`^${escaped}$`, 'i').test(s) || new RegExp(`(?:^|/)${escaped}$`, 'i').test(s);
    } catch {
      return false;
    }
  }

  function filterSharedFilesForView(sharedFiles, visibleConvSet, graphSettings) {
    const flt = graphSettings && graphSettings.filters ? graphSettings.filters : {};
    const sfCfg = graphSettings && graphSettings.sharedFiles ? graphSettings.sharedFiles : {};
    const enabled =
      typeof flt.showSharedFiles === 'boolean' ? flt.showSharedFiles : Boolean(sfCfg.enabled);
    if (!enabled) return [];
    const minShared = Math.max(2, Math.floor(Number(sfCfg.minSharedConversations) || 2));
    const ignoredFiles = Array.isArray(sfCfg.ignoredFiles) ? sfCfg.ignoredFiles : [];
    const ignoredExts = Array.isArray(sfCfg.ignoredExtensions) ? sfCfg.ignoredExtensions : [];

    const out = [];
    for (const f of sharedFiles || []) {
      if (!f || !f.id || !Array.isArray(f.conversations)) continue;
      const basename = String(f.basename || f.path || '').trim();
      const fullPath = String(f.path || basename).trim();
      const ext = String(f.ext || '').toLowerCase();

      let ignored = false;
      for (const pat of ignoredFiles) {
        if (matchGlobSimple(basename, pat) || matchGlobSimple(fullPath, pat)) {
          ignored = true;
          break;
        }
      }
      if (!ignored) {
        for (const rawExt of ignoredExts) {
          const e = String(rawExt || '').trim().toLowerCase();
          if (!e) continue;
          const normExt = e.startsWith('.') ? e : `.${e}`;
          if (ext === normExt || basename.toLowerCase().endsWith(normExt)) {
            ignored = true;
            break;
          }
        }
      }
      if (ignored) continue;

      const matchedConvs = [];
      for (const cid of f.conversations) {
        const key = String(cid || '').toLowerCase();
        if (visibleConvSet.has(key)) matchedConvs.push(key);
      }
      if (matchedConvs.length >= minShared) {
        out.push({
          id: f.id,
          path: fullPath,
          basename: basename || fullPath,
          ext,
          conversations: matchedConvs,
        });
      }
    }
    // 按关联会话数降序，限制单视图最大跨晶键文件数（默认 80），避免边数爆炸拖慢渲染
    const maxFiles = Math.max(10, Math.floor(Number(sfCfg.maxFiles) || 80));
    out.sort((a, b) => b.conversations.length - a.conversations.length || a.basename.localeCompare(b.basename));
    return out.length > maxFiles ? out.slice(0, maxFiles) : out;
  }

  function buildLatticeGraph({
    view = { kind: 'global' },
    state = {},
    catalog = { projects: [], conversations: [] },
    metrics = { conversations: {}, sharedFiles: [] },
    graphSettings = {},
    searchQuery = '',
    collapsedIds = new Set(),
    selectedFacets = new Set(),
    labels = {},
  } = {}) {
    const spaces = Array.isArray(state?.projectsScope?.spaces) ? state.projectsScope.spaces : [];
    const projectToSpace = state?.projectsScope?.projectToSpace || {};
    const topicsByProject = state?.projectsScope?.topicsByProject || {};
    const projConvToTopic = state?.projectsScope?.convToTopic || {};
    const convTopics = Array.isArray(state?.conversationsScope?.topics) ? state.conversationsScope.topics : [];
    const convConvToTopic = state?.conversationsScope?.convToTopic || {};

    const projects = Array.isArray(catalog?.projects) ? catalog.projects : [];
    const conversations = Array.isArray(catalog?.conversations) ? catalog.conversations : [];
    const metricsByCid = metrics?.conversations || {};
    const rawSharedFiles = Array.isArray(metrics?.sharedFiles) ? metrics.sharedFiles : [];

    const flt = graphSettings?.filters || {};
    const showTags = Boolean(flt.showTags);
    const showOrphans = flt.showOrphans !== false;
    const normSearch = String(searchQuery || '').trim().toLowerCase();

    const spaceById = new Map(spaces.map((s) => [s.id, s]));
    const projectById = new Map(projects.map((p) => [p.id, p]));
    const convsByProject = new Map();
    const standaloneConvs = [];
    for (const c of conversations) {
      if (!c || !c.cascadeId) continue;
      if (c.projectId && projectById.has(c.projectId)) {
        let arr = convsByProject.get(c.projectId);
        if (!arr) {
          arr = [];
          convsByProject.set(c.projectId, arr);
        }
        arr.push(c);
      } else {
        standaloneConvs.push(c);
      }
    }

    const getConvMetric = (cid) => {
      const m = metricsByCid[String(cid || '').toLowerCase()] || metricsByCid[cid] || null;
      return {
        turns: Math.max(0, Number(m?.turns) || 0),
        totalTokens: Math.max(0, Number(m?.totalTokens) || 0),
        refs: Array.isArray(m?.refs) ? m.refs : [],
        forkParentId: m?.forkParentId || null,
        tags: Array.isArray(m?.tags) ? m.tags : [],
      };
    };

    const getConvCreatedAt = (c) => Number(c?.createdAt || c?.updatedAt || 0) || 0;

    const minCreatedAt = (list) => {
      let best = Infinity;
      for (const c of list || []) {
        const ts = getConvCreatedAt(c);
        if (ts > 0 && ts < best) best = ts;
      }
      return Number.isFinite(best) ? best : 0;
    };

    const sumConvsTokens = (list) => {
      let total = 0;
      for (const c of list || []) {
        total += getConvMetric(c.cascadeId).totalTokens;
      }
      return total;
    };

    const nodes = [];
    const nodeMap = new Map();
    const edges = [];
    const edgeSet = new Set();
    const hullGroups = [];

    const addNode = (node) => {
      if (!node || !node.id || nodeMap.has(node.id)) return nodeMap.get(node?.id) || null;
      const full = {
        id: node.id,
        kind: node.kind,
        entityId: node.entityId || '',
        scope: node.scope || 'projects',
        projectId: node.projectId || '',
        spaceId: node.spaceId || '',
        topicId: node.topicId || '',
        parentId: node.parentId || '',
        label: String(node.label || ''),
        radius: NODE_RADIUS[node.kind] || 3.6,
        createdAt: Number(node.createdAt) || 0,
        turns: Number(node.turns) || 0,
        tokens: Number(node.tokens) || 0,
        showHalo: Boolean(node.showHalo),
        haloTokens: Number(node.haloTokens) || 0,
        haloAggregated: Boolean(node.haloAggregated),
        aggregatedConvCount: Number(node.aggregatedConvCount) || 0,
        childCount: Number(node.childCount) || 0,
        projectCount: Number(node.projectCount) || 0,
        topicCount: Number(node.topicCount) || 0,
        collapsible: Boolean(node.collapsible),
        collapsed: Boolean(node.collapsed),
        status: node.status || 'idle',
        tags: Array.isArray(node.tags) ? node.tags : [],
        forkParentId: node.forkParentId || null,
        meta: node.meta || {},
      };
      nodeMap.set(full.id, full);
      nodes.push(full);
      return full;
    };

    const addEdge = (source, target, type) => {
      if (!source || !target || source === target) return;
      if (!nodeMap.has(source) || !nodeMap.has(target)) return;
      const key =
        type === 'fork' || type === 'ref'
          ? `${type}:${source}->${target}`
          : source < target
            ? `${type}:${source}|${target}`
            : `${type}:${target}|${source}`;
      if (edgeSet.has(key)) return;
      edgeSet.add(key);
      const phys = EDGE_PHYSICS[type] || EDGE_PHYSICS.projectConv;
      edges.push({
        id: key,
        source,
        target,
        type,
        distFactor: phys.distFactor,
        baseStrength: phys.strength,
      });
    };

    const isCollapsed = (id) => Boolean(collapsedIds && collapsedIds.has(id));
    const visibleConvIdLowerToNodeId = new Map();

    const addConvNode = (c, { scope, projectId, spaceId, topicId, parentId }) => {
      const m = getConvMetric(c.cascadeId);
      const status = c.hasError || c.waitingForConfirmation
        ? 'error_or_waiting'
        : c.running
          ? 'running'
          : c.unread
            ? 'unread'
            : 'idle';
      const nodeId = `conv:${c.cascadeId}`;
      addNode({
        id: nodeId,
        kind: 'conv',
        entityId: c.cascadeId,
        scope,
        projectId: projectId || '',
        spaceId: spaceId || '',
        topicId: topicId || '',
        parentId: parentId || '',
        label: c.title || labels.untitled || 'Untitled',
        createdAt: getConvCreatedAt(c),
        turns: m.turns,
        tokens: m.totalTokens,
        showHalo: true,
        haloTokens: m.totalTokens,
        haloAggregated: false,
        aggregatedConvCount: 1,
        collapsible: false,
        collapsed: false,
        status,
        tags: m.tags,
        forkParentId: m.forkParentId,
        meta: { updatedAt: c.updatedAt || 0, pinned: Boolean(c.pinned) },
      });
      visibleConvIdLowerToNodeId.set(String(c.cascadeId).toLowerCase(), nodeId);
      return nodeId;
    };

    const attachCrossConvEdges = ({ includeFiles = true, includeRefs = true } = {}) => {
      if (visibleConvIdLowerToNodeId.size === 0) return;
      const visibleLowerSet = new Set(visibleConvIdLowerToNodeId.keys());

      for (const [, nodeId] of visibleConvIdLowerToNodeId.entries()) {
        const node = nodeMap.get(nodeId);
        if (!node) continue;
        const m = getConvMetric(node.entityId);
        if (m.forkParentId) {
          const parentNodeId = visibleConvIdLowerToNodeId.get(String(m.forkParentId).toLowerCase());
          if (parentNodeId) addEdge(parentNodeId, nodeId, 'fork');
        }
        if (includeRefs && m.refs.length > 0) {
          for (const refId of m.refs) {
            const targetNodeId = visibleConvIdLowerToNodeId.get(String(refId).toLowerCase());
            if (targetNodeId && targetNodeId !== nodeId) {
              addEdge(nodeId, targetNodeId, 'ref');
            }
          }
        }
        if (showTags && m.tags.length > 0) {
          for (const rawTag of m.tags) {
            const tagName = String(rawTag || '').trim();
            if (!tagName) continue;
            const tagId = `tag:${tagName.toLowerCase()}`;
            addNode({
              id: tagId,
              kind: 'tag',
              entityId: tagName,
              label: `#${tagName}`,
              createdAt: node.createdAt,
              showHalo: false,
              collapsible: false,
            });
            addEdge(nodeId, tagId, 'tag');
          }
        }
      }

      if (includeFiles) {
        const filteredFiles = filterSharedFilesForView(rawSharedFiles, visibleLowerSet, graphSettings);
        for (const f of filteredFiles) {
          let earliest = Infinity;
          for (const cidLower of f.conversations) {
            const cn = nodeMap.get(visibleConvIdLowerToNodeId.get(cidLower));
            if (cn && cn.createdAt > 0 && cn.createdAt < earliest) earliest = cn.createdAt;
          }
          const fNodeId = addNode({
            id: f.id,
            kind: 'file',
            entityId: f.path,
            label: f.basename,
            createdAt: Number.isFinite(earliest) ? earliest : 0,
            showHalo: false,
            collapsible: false,
            meta: { fullPath: f.path, ext: f.ext, sharedCount: f.conversations.length },
          })?.id;
          if (!fNodeId) continue;
          for (const cidLower of f.conversations) {
            const cNodeId = visibleConvIdLowerToNodeId.get(cidLower);
            if (cNodeId) addEdge(cNodeId, fNodeId, 'file');
          }
        }
      }
    };

    const viewKind = view?.kind || 'global';

    if (viewKind === 'global') {
      const projectsBySpace = new Map();
      const ungroupedProjects = [];
      for (const p of projects) {
        const sid = projectToSpace[p.id];
        if (sid && spaceById.has(sid)) {
          let arr = projectsBySpace.get(sid);
          if (!arr) {
            arr = [];
            projectsBySpace.set(sid, arr);
          }
          arr.push(p);
        } else {
          ungroupedProjects.push(p);
        }
      }

      const addProjectForGlobal = (p, parentSpaceNodeId, spaceId) => {
        const pNodeId = `project:${p.id}`;
        const pConvs = convsByProject.get(p.id) || [];
        const pTopics = (topicsByProject[p.id] || []).filter((t) => !t.hidden);
        const freeConvs = pConvs.filter((c) => !projConvToTopic[c.cascadeId]);
        const pCollapsed = isCollapsed(pNodeId);
        const hasChildren = pTopics.length > 0 || freeConvs.length > 0;

        addNode({
          id: pNodeId,
          kind: 'project',
          entityId: p.id,
          scope: 'projects',
          projectId: p.id,
          spaceId: spaceId || '',
          parentId: parentSpaceNodeId || '',
          label: p.name || p.id,
          createdAt: minCreatedAt(pConvs),
          collapsible: hasChildren,
          collapsed: pCollapsed,
          showHalo: !hasChildren || pCollapsed,
          haloTokens: sumConvsTokens(pConvs),
          haloAggregated: true,
          aggregatedConvCount: pConvs.length,
          childCount: pTopics.length + (freeConvs.length > 0 ? 1 : 0),
          topicCount: pTopics.length,
        });
        if (parentSpaceNodeId) addEdge(parentSpaceNodeId, pNodeId, 'spaceProject');

        const hullMembers = [pNodeId];
        if (!pCollapsed) {
          for (const t of pTopics) {
            const tConvs = pConvs.filter((c) => projConvToTopic[c.cascadeId] === t.id);
            const tNodeId = `topic:projects:${p.id}:${t.id}`;
            addNode({
              id: tNodeId,
              kind: 'topic',
              entityId: t.id,
              scope: 'projects',
              projectId: p.id,
              spaceId: spaceId || '',
              topicId: t.id,
              parentId: pNodeId,
              label: t.name || t.id,
              createdAt: minCreatedAt(tConvs),
              collapsible: false,
              showHalo: true,
              haloTokens: sumConvsTokens(tConvs),
              haloAggregated: true,
              aggregatedConvCount: tConvs.length,
              childCount: tConvs.length,
            });
            addEdge(pNodeId, tNodeId, 'projectTopic');
            hullMembers.push(tNodeId);
          }
          if (freeConvs.length > 0) {
            const fcNodeId = `freeCluster:${p.id}`;
            addNode({
              id: fcNodeId,
              kind: 'freeCluster',
              entityId: p.id,
              scope: 'projects',
              projectId: p.id,
              spaceId: spaceId || '',
              parentId: pNodeId,
              label: `${labels.freeCluster || 'Free Sparks'} (${freeConvs.length})`,
              createdAt: minCreatedAt(freeConvs),
              showHalo: true,
              haloTokens: sumConvsTokens(freeConvs),
              haloAggregated: true,
              aggregatedConvCount: freeConvs.length,
            });
            addEdge(pNodeId, fcNodeId, 'projectConv');
            hullMembers.push(fcNodeId);
          }
        }
        hullGroups.push({
          id: pNodeId,
          label: p.name || p.id,
          memberIds: hullMembers,
          colorIndex: hullGroups.length,
          alwaysVisible: true,
        });
      };

      for (const sp of spaces) {
        const spProjects = projectsBySpace.get(sp.id) || [];
        const spConvs = [];
        for (const p of spProjects) {
          for (const c of convsByProject.get(p.id) || []) spConvs.push(c);
        }
        const spNodeId = `space:${sp.id}`;
        const spCollapsed = isCollapsed(spNodeId);
        addNode({
          id: spNodeId,
          kind: 'space',
          entityId: sp.id,
          scope: 'projects',
          spaceId: sp.id,
          label: sp.name || sp.id,
          createdAt: minCreatedAt(spConvs),
          collapsible: spProjects.length > 0,
          collapsed: spCollapsed,
          showHalo: spProjects.length === 0 || spCollapsed,
          haloTokens: sumConvsTokens(spConvs),
          haloAggregated: true,
          aggregatedConvCount: spConvs.length,
          childCount: spProjects.length,
          projectCount: spProjects.length,
        });
        if (!spCollapsed) {
          for (const p of spProjects) {
            addProjectForGlobal(p, spNodeId, sp.id);
          }
        }
      }
      for (const p of ungroupedProjects) {
        addProjectForGlobal(p, '', '');
      }
    } else if (viewKind === 'substrate') {
      const subScope = view?.scope === 'conversations' ? 'conversations' : 'projects';
      if (subScope === 'projects') {
        for (const p of projects) {
          const pConvs = convsByProject.get(p.id) || [];
          const pNodeId = `project:${p.id}`;
          const pCollapsed = isCollapsed(pNodeId);
          const sid = projectToSpace[p.id] || '';
          addNode({
            id: pNodeId,
            kind: 'project',
            entityId: p.id,
            scope: 'projects',
            projectId: p.id,
            spaceId: sid,
            label: p.name || p.id,
            createdAt: minCreatedAt(pConvs),
            collapsible: pConvs.length > 0,
            collapsed: pCollapsed,
            showHalo: pConvs.length === 0 || pCollapsed,
            haloTokens: sumConvsTokens(pConvs),
            haloAggregated: true,
            aggregatedConvCount: pConvs.length,
            childCount: pConvs.length,
            topicCount: (topicsByProject[p.id] || []).filter((t) => !t.hidden).length,
          });
          const hullMembers = [pNodeId];
          if (!pCollapsed) {
            for (const c of pConvs) {
              const cNodeId = addConvNode(c, {
                scope: 'projects',
                projectId: p.id,
                spaceId: sid,
                topicId: projConvToTopic[c.cascadeId] || '',
                parentId: pNodeId,
              });
              addEdge(pNodeId, cNodeId, 'projectConv');
              hullMembers.push(cNodeId);
            }
          }
          if (hullMembers.length >= 2) {
            hullGroups.push({ id: pNodeId, label: p.name || p.id, memberIds: hullMembers, colorIndex: hullGroups.length });
          }
        }
      } else {
        for (const c of standaloneConvs) {
          addConvNode(c, {
            scope: 'conversations',
            projectId: '',
            spaceId: '',
            topicId: convConvToTopic[c.cascadeId] || '',
            parentId: '',
          });
        }
      }
      attachCrossConvEdges({ includeFiles: true, includeRefs: true });
    } else if (viewKind === 'domain') {
      const targetSpaceId = String(view?.spaceId || '');
      const isUngrouped = targetSpaceId === '__ungrouped__';
      const domainProjects = projects.filter((p) => {
        const sid = projectToSpace[p.id] || '';
        return isUngrouped ? !sid || !spaceById.has(sid) : sid === targetSpaceId;
      });

      for (const p of domainProjects) {
        const pConvs = convsByProject.get(p.id) || [];
        const pTopics = (topicsByProject[p.id] || []).filter((t) => !t.hidden);
        const pNodeId = `project:${p.id}`;
        const pCollapsed = isCollapsed(pNodeId);
        const hasChildren = pTopics.length > 0 || pConvs.length > 0;

        addNode({
          id: pNodeId,
          kind: 'project',
          entityId: p.id,
          scope: 'projects',
          projectId: p.id,
          spaceId: isUngrouped ? '' : targetSpaceId,
          label: p.name || p.id,
          createdAt: minCreatedAt(pConvs),
          collapsible: hasChildren,
          collapsed: pCollapsed,
          showHalo: !hasChildren || pCollapsed,
          haloTokens: sumConvsTokens(pConvs),
          haloAggregated: true,
          aggregatedConvCount: pConvs.length,
          childCount: pTopics.length + pConvs.filter((c) => !pTopics.some((t) => t.id === projConvToTopic[c.cascadeId])).length,
          topicCount: pTopics.length,
        });

        const hullMembers = [pNodeId];
        if (!pCollapsed) {
          const validTopicIds = new Set(pTopics.map((t) => t.id));
          for (const t of pTopics) {
            const tConvs = pConvs.filter((c) => projConvToTopic[c.cascadeId] === t.id);
            const tNodeId = `topic:projects:${p.id}:${t.id}`;
            const tCollapsed = isCollapsed(tNodeId);
            addNode({
              id: tNodeId,
              kind: 'topic',
              entityId: t.id,
              scope: 'projects',
              projectId: p.id,
              spaceId: isUngrouped ? '' : targetSpaceId,
              topicId: t.id,
              parentId: pNodeId,
              label: t.name || t.id,
              createdAt: minCreatedAt(tConvs),
              collapsible: tConvs.length > 0,
              collapsed: tCollapsed,
              showHalo: tConvs.length === 0 || tCollapsed,
              haloTokens: sumConvsTokens(tConvs),
              haloAggregated: true,
              aggregatedConvCount: tConvs.length,
              childCount: tConvs.length,
            });
            addEdge(pNodeId, tNodeId, 'projectTopic');
            hullMembers.push(tNodeId);
            if (!tCollapsed) {
              for (const c of tConvs) {
                const cNodeId = addConvNode(c, {
                  scope: 'projects',
                  projectId: p.id,
                  spaceId: isUngrouped ? '' : targetSpaceId,
                  topicId: t.id,
                  parentId: tNodeId,
                });
                addEdge(tNodeId, cNodeId, 'topicConv');
                hullMembers.push(cNodeId);
              }
            }
          }
          for (const c of pConvs) {
            const tid = projConvToTopic[c.cascadeId];
            if (!tid || !validTopicIds.has(tid)) {
              const cNodeId = addConvNode(c, {
                scope: 'projects',
                projectId: p.id,
                spaceId: isUngrouped ? '' : targetSpaceId,
                topicId: '',
                parentId: pNodeId,
              });
              addEdge(pNodeId, cNodeId, 'projectConv');
              hullMembers.push(cNodeId);
            }
          }
        }
        if (hullMembers.length >= 2) {
          hullGroups.push({ id: pNodeId, label: p.name || p.id, memberIds: hullMembers, colorIndex: hullGroups.length });
        }
      }
      attachCrossConvEdges({ includeFiles: true, includeRefs: true });
    } else if (viewKind === 'core') {
      const targetPid = String(view?.projectId || '');
      const isConvScope = targetPid === '__conversations__';
      const scope = isConvScope ? 'conversations' : 'projects';
      const sid = isConvScope ? '' : projectToSpace[targetPid] || '';
      const coreTopics = (isConvScope ? convTopics : topicsByProject[targetPid] || []).filter((t) => !t.hidden);
      const coreConvs = isConvScope ? standaloneConvs : convsByProject.get(targetPid) || [];
      const convToTopicMap = isConvScope ? convConvToTopic : projConvToTopic;
      const validTopicIds = new Set(coreTopics.map((t) => t.id));

      for (const t of coreTopics) {
        const tConvs = coreConvs.filter((c) => convToTopicMap[c.cascadeId] === t.id);
        const tNodeId = `topic:${scope}:${isConvScope ? '' : targetPid}:${t.id}`;
        const tCollapsed = isCollapsed(tNodeId);
        addNode({
          id: tNodeId,
          kind: 'topic',
          entityId: t.id,
          scope,
          projectId: isConvScope ? '' : targetPid,
          spaceId: sid,
          topicId: t.id,
          label: t.name || t.id,
          createdAt: minCreatedAt(tConvs),
          collapsible: tConvs.length > 0,
          collapsed: tCollapsed,
          showHalo: tConvs.length === 0 || tCollapsed,
          haloTokens: sumConvsTokens(tConvs),
          haloAggregated: true,
          aggregatedConvCount: tConvs.length,
          childCount: tConvs.length,
        });
        const hullMembers = [tNodeId];
        if (!tCollapsed) {
          for (const c of tConvs) {
            const cNodeId = addConvNode(c, {
              scope,
              projectId: isConvScope ? '' : targetPid,
              spaceId: sid,
              topicId: t.id,
              parentId: tNodeId,
            });
            addEdge(tNodeId, cNodeId, 'topicConv');
            hullMembers.push(cNodeId);
          }
        }
        if (hullMembers.length >= 2) {
          hullGroups.push({ id: tNodeId, label: t.name || t.id, memberIds: hullMembers, colorIndex: hullGroups.length });
        }
      }
      for (const c of coreConvs) {
        const tid = convToTopicMap[c.cascadeId];
        if (!tid || !validTopicIds.has(tid)) {
          addConvNode(c, {
            scope,
            projectId: isConvScope ? '' : targetPid,
            spaceId: sid,
            topicId: '',
            parentId: '',
          });
        }
      }
      attachCrossConvEdges({ includeFiles: true, includeRefs: true });
    }

    // 标记全图 Top 5 热点高消耗/高轮次会话，便于画布按需呈现极简指标微标
    const convCandidates = nodes
      .filter((n) => n.kind === 'conv' && ((n.haloTokens || 0) >= 80_000 || (n.turns || 0) >= 12))
      .sort((a, b) => (b.haloTokens || 0) + (b.turns || 0) * 15000 - ((a.haloTokens || 0) + (a.turns || 0) * 15000));
    const hotSet = new Set(convCandidates.slice(0, 5).map((n) => n.id));
    for (const n of nodes) {
      n.isHotNode = hotSet.has(n.id);
    }

    // 筛选 1：搜索框（仅保留标题命中搜索词的节点）
    let finalNodes = nodes;
    let finalEdges = edges;
    if (normSearch) {
      const keepIds = new Set();
      for (const n of finalNodes) {
        if (String(n.label || '').toLowerCase().includes(normSearch)) {
          keepIds.add(n.id);
        }
      }
      finalNodes = finalNodes.filter((n) => keepIds.has(n.id));
      finalEdges = finalEdges.filter((e) => keepIds.has(e.source) && keepIds.has(e.target));
    }

    // 筛选 2：孤立晶点开关（关闭时隐藏度为 0 的孤立节点）
    if (!showOrphans) {
      const connectedIds = new Set();
      for (const e of finalEdges) {
        connectedIds.add(e.source);
        connectedIds.add(e.target);
      }
      finalNodes = finalNodes.filter((n) => connectedIds.has(n.id));
      const keepSet = new Set(finalNodes.map((n) => n.id));
      finalEdges = finalEdges.filter((e) => keepSet.has(e.source) && keepSet.has(e.target));
    }

    const finalNodeMap = new Map(finalNodes.map((n) => [n.id, n]));
    const adjacency = new Map();
    for (const n of finalNodes) adjacency.set(n.id, new Set());
    for (const e of finalEdges) {
      adjacency.get(e.source)?.add(e.target);
      adjacency.get(e.target)?.add(e.source);
    }

    const finalHulls = hullGroups
      .map((g) => ({ ...g, memberIds: g.memberIds.filter((id) => finalNodeMap.has(id)) }))
      .filter((g) => g.memberIds.length > 0);

    const hasFacetFilter = Boolean(selectedFacets && selectedFacets.size > 0);
    for (const n of finalNodes) {
      n.facetMatched = !hasFacetFilter || (Array.isArray(n.tags) && n.tags.some((t) => selectedFacets.has(t)));
    }

    return {
      view,
      nodes: finalNodes,
      edges: finalEdges,
      nodeMap: finalNodeMap,
      adjacency,
      hullGroups: finalHulls,
      hasFacetFilter,
    };
  }

  // === Barnes-Hut 四叉树（O(N log N)）===
  class QuadNode {
    constructor(x0, y0, x1, y1) {
      this.x0 = x0;
      this.y0 = y0;
      this.x1 = x1;
      this.y1 = y1;
      this.mass = 0;
      this.cx = 0;
      this.cy = 0;
      this.body = null;
      this.children = null;
    }

    insert(body) {
      if (this.mass === 0 && !this.children) {
        this.body = body;
        this.mass = 1;
        this.cx = body.x;
        this.cy = body.y;
        return;
      }
      if (!this.children) {
        const old = this.body;
        this.body = null;
        this.subdivide();
        if (old) this.insertIntoChild(old, 0);
      }
      this.insertIntoChild(body, 0);
      const total = this.mass + 1;
      this.cx = (this.cx * this.mass + body.x) / total;
      this.cy = (this.cy * this.mass + body.y) / total;
      this.mass = total;
    }

    subdivide() {
      const mx = (this.x0 + this.x1) * 0.5;
      const my = (this.y0 + this.y1) * 0.5;
      this.children = [
        new QuadNode(this.x0, this.y0, mx, my),
        new QuadNode(mx, this.y0, this.x1, my),
        new QuadNode(this.x0, my, mx, this.y1),
        new QuadNode(mx, my, this.x1, this.y1),
      ];
    }

    insertIntoChild(body, depth) {
      if (depth > 14 || this.x1 - this.x0 < 1e-3) {
        const total = this.mass + 1;
        this.cx = (this.cx * this.mass + body.x) / total;
        this.cy = (this.cy * this.mass + body.y) / total;
        this.mass = total;
        return;
      }
      const mx = (this.x0 + this.x1) * 0.5;
      const my = (this.y0 + this.y1) * 0.5;
      const idx = (body.y >= my ? 2 : 0) + (body.x >= mx ? 1 : 0);
      const child = this.children[idx];
      if (child.mass === 0 && !child.children) {
        child.body = body;
        child.mass = 1;
        child.cx = body.x;
        child.cy = body.y;
      } else {
        if (!child.children) {
          const old = child.body;
          child.body = null;
          child.subdivide();
          if (old) child.insertIntoChild(old, depth + 1);
        }
        child.insertIntoChild(body, depth + 1);
        const total = child.mass + 1;
        child.cx = (child.cx * child.mass + body.x) / total;
        child.cy = (child.cy * child.mass + body.y) / total;
        child.mass = total;
      }
    }

    applyForce(body, strength, theta, alpha) {
      if (this.mass === 0) return;
      const dx = this.cx - body.x;
      const dy = this.cy - body.y;
      const distSq = dx * dx + dy * dy + 24;
      const width = this.x1 - this.x0;
      if (!this.children || (width * width) / distSq < theta * theta) {
        if (this.body === body) return;
        const dist = Math.sqrt(distSq);
        const force = (strength * this.mass * alpha) / distSq;
        body.vx += (dx / dist) * force;
        body.vy += (dy / dist) * force;
        return;
      }
      for (let i = 0; i < 4; i++) {
        this.children[i].applyForce(body, strength, theta, alpha);
      }
    }
  }

  function createForceSimulation({
    nodes = [],
    edges = [],
    hullGroups = [],
    prevPositions = null,
    isViewSwitch = false,
    forces = {},
    nodeScale = 1.0,
    velocityDecay = 0.36,
    theta = 0.85,
  } = {}) {
    const simNodes = [];
    const byId = new Map();
    let reusedCount = 0;

    let forceCfg = {
      centerForce: typeof forces.centerForce === 'number' ? forces.centerForce : 0.52,
      repelForce: typeof forces.repelForce === 'number' ? forces.repelForce : 10.0,
      linkForce: typeof forces.linkForce === 'number' ? forces.linkForce : 1.0,
      linkDistance: typeof forces.linkDistance === 'number' ? forces.linkDistance : 500,
    };
    let curNodeScale = Math.max(0.1, Number(nodeScale) || 1.0);

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // 为新节点计算径向扇区树预设坐标（Structured Radial Tree Init），file/tag 不混入主骨架而是置入关联会话质心
    const presetCoords = new Map();
    const rawById = new Map(nodes.map((n) => [n.id, n]));
    const childrenMap = new Map();
    const rootNodes = [];
    const auxiliaryNodes = [];
    for (const n of nodes) {
      if (n.kind === 'file' || n.kind === 'tag') {
        auxiliaryNodes.push(n);
        continue;
      }
      const pid = n.parentId && rawById.has(n.parentId) ? n.parentId : '';
      if (pid) {
        if (!childrenMap.has(pid)) childrenMap.set(pid, []);
        childrenMap.get(pid).push(n);
      } else {
        rootNodes.push(n);
      }
    }
    const subtreeSizeCache = new Map();
    const getSubtreeWeight = (id) => {
      if (subtreeSizeCache.has(id)) return subtreeSizeCache.get(id);
      const kids = childrenMap.get(id) || [];
      let w = 1;
      for (const k of kids) w += getSubtreeWeight(k.id);
      subtreeSizeCache.set(id, w);
      return w;
    };

    const assignRadial = (list, cx, cy, baseRadius, startAng, endAng, depth) => {
      if (!list || list.length === 0) return;
      const totalW = list.reduce((acc, n) => acc + getSubtreeWeight(n.id), 0) || 1;
      let cursor = startAng;
      for (const n of list) {
        const w = getSubtreeWeight(n.id);
        const span = ((endAng - startAng) * w) / totalW;
        const midAng = cursor + span * 0.5;
        const jitterR = (rand() - 0.5) * 8;
        const dist = list.length === 1 && depth === 0 ? 0 : baseRadius + jitterR;
        const nx = cx + Math.cos(midAng) * dist;
        const ny = cy + Math.sin(midAng) * dist;
        presetCoords.set(n.id, { x: nx, y: ny });
        const kids = childrenMap.get(n.id) || [];
        if (kids.length > 0) {
          const hasBranchKids = kids.some((k) => (childrenMap.get(k.id) || []).length > 0);
          if (!hasBranchKids) {
            // 叶子子节点默认围绕父节点做 360° 均匀圆形/黄金角圆盘分布，让父节点稳居中央（不锁死，拖拽可自由变形）
            const ringBase = Math.max(30, Math.min(62, 28 + Math.sqrt(kids.length) * 9));
            const phase = rand() * Math.PI * 2;
            const useMultiRing = kids.length > 10;
            for (let ki = 0; ki < kids.length; ki++) {
              const child = kids[ki];
              const ang = useMultiRing
                ? phase + ki * 2.399963229728653
                : phase + (Math.PI * 2 * ki) / kids.length;
              const rr = useMultiRing
                ? ringBase * (0.58 + 0.58 * Math.sqrt((ki + 0.5) / kids.length))
                : ringBase + (rand() - 0.5) * 5;
              presetCoords.set(child.id, {
                x: nx + Math.cos(ang) * rr,
                y: ny + Math.sin(ang) * rr,
              });
            }
          } else {
            // 多层非叶子子节点按紧凑协调的宽扇区展开，避免离父节点太远贴到其他家族
            const childStep = Math.max(56, Math.min(126, 68 + Math.sqrt(kids.length) * 16));
            const childSpan = depth === 0 && list.length === 1
              ? Math.PI * 2
              : Math.min(Math.PI * 1.65, Math.max(span * 1.25, 0.85));
            assignRadial(kids, nx, ny, childStep, midAng - childSpan * 0.5, midAng + childSpan * 0.5, depth + 1);
          }
        }
        cursor += span;
      }
    };

    const rootRadius = rootNodes.length <= 1 ? 0 : Math.min(320, 96 + Math.sqrt(rootNodes.length) * 56);
    assignRadial(rootNodes, 0, 0, rootRadius, 0, Math.PI * 2, 0);

    // 将 file / tag 辅助节点初始坐标直接置于其关联会话的质心附近，减少剧烈跨图弹飞
    if (auxiliaryNodes.length > 0) {
      const auxAdj = new Map();
      for (const e of edges) {
        if (!auxAdj.has(e.source)) auxAdj.set(e.source, []);
        if (!auxAdj.has(e.target)) auxAdj.set(e.target, []);
        auxAdj.get(e.source).push(e.target);
        auxAdj.get(e.target).push(e.source);
      }
      for (const n of auxiliaryNodes) {
        const nbs = auxAdj.get(n.id) || [];
        let sx = 0;
        let sy = 0;
        let cnt = 0;
        for (const nbId of nbs) {
          const p = (prevPositions && prevPositions.get(nbId)) || presetCoords.get(nbId);
          if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
            sx += p.x;
            sy += p.y;
            cnt += 1;
          }
        }
        if (cnt > 0) {
          const ang = rand() * Math.PI * 2;
          const dist = 10 + rand() * 18;
          presetCoords.set(n.id, { x: sx / cnt + Math.cos(ang) * dist, y: sy / cnt + Math.sin(ang) * dist });
        }
      }
    }

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const prev = prevPositions ? prevPositions.get(n.id) : null;
      let x = 0;
      let y = 0;
      let isNew = false;

      if (prev && Number.isFinite(prev.x) && Number.isFinite(prev.y)) {
        x = prev.x;
        y = prev.y;
        reusedCount += 1;
      } else {
        isNew = true;
        const parentPrev = n.parentId && prevPositions ? prevPositions.get(n.parentId) : null;
        if (parentPrev && Number.isFinite(parentPrev.x) && Number.isFinite(parentPrev.y)) {
          const ang = rand() * Math.PI * 2;
          const dist = 24 + rand() * 34;
          x = parentPrev.x + Math.cos(ang) * dist;
          y = parentPrev.y + Math.sin(ang) * dist;
        } else if (presetCoords.has(n.id)) {
          const pc = presetCoords.get(n.id);
          x = pc.x;
          y = pc.y;
        } else {
          const ang = i * 2.399963229728653;
          const r = 16 + Math.sqrt(i + 1) * 18;
          x = Math.cos(ang) * r + (rand() - 0.5) * 6;
          y = Math.sin(ang) * r + (rand() - 0.5) * 6;
        }
      }

      const sn = {
        ...n,
        x,
        y,
        vx: prev ? (Number(prev.vx) || 0) * 0.25 : 0,
        vy: prev ? (Number(prev.vy) || 0) * 0.25 : 0,
        fx: null,
        fy: null,
        opacity: isViewSwitch && isNew ? 0 : 1,
        targetOpacity: 1,
        growthAlpha: 1,
        born: true,
      };
      simNodes.push(sn);
      byId.set(sn.id, sn);
    }

    const simEdges = [];
    for (const e of edges) {
      const s = byId.get(e.source);
      const t = byId.get(e.target);
      if (s && t) {
        simEdges.push({
          ...e,
          sourceNode: s,
          targetNode: t,
        });
      }
    }

    // 预构建两级领地簇（用于领地互斥 + 异族子节点防穿插）：
    // 1) 直属父簇（防止不同 Topic / Project 的子节点互相穿插）
    // 2) 大领地簇（hullGroups，防止不同 L2 Project 大领地整体重叠）
    const parentGroupsMap = new Map();
    for (const sn of simNodes) {
      if (sn.kind === 'file' || sn.kind === 'tag') continue;
      if (sn.parentId && byId.has(sn.parentId)) {
        if (!parentGroupsMap.has(sn.parentId)) {
          const pNode = byId.get(sn.parentId);
          parentGroupsMap.set(sn.parentId, new Set(pNode ? [pNode] : []));
        }
        parentGroupsMap.get(sn.parentId).add(sn);
      }
    }
    const directClusters = [];
    for (const [ownerId, memberSet] of parentGroupsMap.entries()) {
      if (memberSet.size >= 2) {
        directClusters.push({
          id: ownerId,
          owner: byId.get(ownerId) || null,
          members: [...memberSet],
          memberIds: new Set([...memberSet].map((m) => m.id)),
        });
      }
    }

    const macroClusters = [];
    if (Array.isArray(hullGroups) && hullGroups.length >= 2) {
      for (const g of hullGroups) {
        const members = [];
        const memberIds = new Set();
        for (const mid of g.memberIds || []) {
          const sn = byId.get(mid);
          if (sn) {
            members.push(sn);
            memberIds.add(sn.id);
          }
        }
        if (members.length >= 2) {
          macroClusters.push({
            id: g.id,
            owner: byId.get(g.id) || null,
            members,
            memberIds,
          });
        }
      }
    }

    function applyTerritoryRepulsion(clusters, alphaVal, { gap = 28, pushStrength = 0.24, intrudeStrength = 0.34, cohesion = 0.04 } = {}) {
      if (clusters.length < 2) return;
      const stats = [];
      for (let i = 0; i < clusters.length; i++) {
        const cl = clusters[i];
        let cx = 0;
        let cy = 0;
        let activeCnt = 0;
        for (let j = 0; j < cl.members.length; j++) {
          const m = cl.members[j];
          if (m.born === false) continue;
          cx += m.x;
          cy += m.y;
          activeCnt += 1;
        }
        if (activeCnt === 0) continue;
        cx /= activeCnt;
        cy /= activeCnt;
        let maxR = 18 * curNodeScale;
        for (let j = 0; j < cl.members.length; j++) {
          const m = cl.members[j];
          if (m.born === false) continue;
          const d = Math.hypot(m.x - cx, m.y - cy) + m.radius * curNodeScale + 8;
          if (d > maxR) maxR = d;
        }
        stats.push({ cl, cx, cy, r: maxR, activeCnt });
      }

      const cLen = stats.length;
      if (cLen < 2) return;

      // A. 领地之间整体软体互斥（防不同领地重叠）
      for (let i = 0; i < cLen; i++) {
        const a = stats[i];
        for (let j = i + 1; j < cLen; j++) {
          const b = stats[j];
          // 跳过存在包含/父子关系的嵌套簇（例如 L2 与其下 L3）
          if (a.cl.memberIds.has(b.cl.id) || b.cl.memberIds.has(a.cl.id)) continue;
          let dx = b.cx - a.cx;
          let dy = b.cy - a.cy;
          let dist = Math.hypot(dx, dy);
          const minDist = a.r + b.r + gap;
          if (dist < minDist) {
            if (dist < 0.01) {
              dx = 1;
              dy = 0.2;
              dist = 1.02;
            }
            const overlap = Math.min(48, minDist - dist);
            const force = overlap * pushStrength * alphaVal;
            const nx = dx / dist;
            const ny = dy / dist;
            const pushAx = -nx * force;
            const pushAy = -ny * force;
            const pushBx = nx * force;
            const pushBy = ny * force;
            for (let k = 0; k < a.cl.members.length; k++) {
              const m = a.cl.members[k];
              if (m.born !== false && m.fx === null) {
                m.vx += pushAx;
                m.vy += pushAy;
              }
            }
            for (let k = 0; k < b.cl.members.length; k++) {
              const m = b.cl.members[k];
              if (m.born !== false && m.fx === null) {
                m.vx += pushBx;
                m.vy += pushBy;
              }
            }
          }
        }
      }

      // B. 异族节点防穿插结界 + 本簇轻度归队凝聚力
      for (let i = 0; i < cLen; i++) {
        const host = stats[i];
        const safeR = host.r + gap * 0.55;
        const safeR2 = safeR * safeR;
        for (let j = 0; j < cLen; j++) {
          if (i === j) continue;
          const other = stats[j];
          if (host.cl.memberIds.has(other.cl.id) || other.cl.memberIds.has(host.cl.id)) continue;
          // 快速包围盒剪枝：两簇中心距离远大于外接半径和时跳过逐节点检测
          const centerDist = Math.hypot(other.cx - host.cx, other.cy - host.cy);
          if (centerDist > safeR + other.r + 12) continue;

          for (let k = 0; k < other.cl.members.length; k++) {
            const m = other.cl.members[k];
            if (m.born === false || m.fx !== null || host.cl.memberIds.has(m.id)) continue;
            const dx = m.x - host.cx;
            const dy = m.y - host.cy;
            const d2 = dx * dx + dy * dy;
            if (d2 < safeR2) {
              const d = Math.sqrt(d2) || 0.01;
              const pen = Math.min(40, safeR - d);
              const f = pen * intrudeStrength * alphaVal;
              m.vx += (dx / d) * f;
              m.vy += (dy / d) * f;
            }
          }
        }

        // 本簇子节点向所属父节点/质心轻度凝聚，防止边缘子节点漂离领地
        if (cohesion > 0) {
          const anchorX = host.cl.owner && host.cl.owner.born !== false ? host.cl.owner.x : host.cx;
          const anchorY = host.cl.owner && host.cl.owner.born !== false ? host.cl.owner.y : host.cy;
          for (let k = 0; k < host.cl.members.length; k++) {
            const m = host.cl.members[k];
            if (m.born === false || m.fx !== null || m === host.cl.owner) continue;
            m.vx += (anchorX - m.x) * cohesion * alphaVal;
            m.vy += (anchorY - m.y) * cohesion * alphaVal;
          }
        }
      }
    }

    let alpha = isViewSwitch && reusedCount > 0 ? 0.28 : 1.0;
    let alphaTarget = 0;
    const alphaMin = 0.002;
    const alphaDecay = 0.022;

    function tick(steps = 1) {
      for (let step = 0; step < steps; step++) {
        for (let i = 0; i < simNodes.length; i++) {
          const n = simNodes[i];
          if (n.opacity < n.targetOpacity) {
            n.opacity = Math.min(n.targetOpacity, n.opacity + 0.08);
          }
        }

        if (alpha < alphaMin && alphaTarget === 0) {
          return false;
        }
        alpha += (alphaTarget - alpha) * alphaDecay;

        const count = simNodes.length;
        if (count === 0) return false;

        const activeNodes = [];
        for (let i = 0; i < count; i++) {
          const n = simNodes[i];
          if (n.born !== false) activeNodes.push(n);
        }
        const activeCount = activeNodes.length;
        if (activeCount === 0) return false;

        // 实时映射用户力度参数（收紧父子层级间距，让族内紧密、族间边界清晰）
        const chargeStrength = -forceCfg.repelForce * 56;
        const centerStrength = forceCfg.centerForce * 0.068;
        const baseLinkDist = Math.max(16, forceCfg.linkDistance * 0.34);
        const linkForceMult = forceCfg.linkForce;

        // 1. Barnes-Hut 电荷排斥力（仅作用于已出生节点）
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < activeCount; i++) {
          const n = activeNodes[i];
          if (n.x < minX) minX = n.x;
          if (n.y < minY) minY = n.y;
          if (n.x > maxX) maxX = n.x;
          if (n.y > maxY) maxY = n.y;
        }
        const span = Math.max(maxX - minX, maxY - minY, 160) + 60;
        const rootQuad = new QuadNode(minX - 30, minY - 30, minX - 30 + span, minY - 30 + span);
        for (let i = 0; i < activeCount; i++) {
          rootQuad.insert(activeNodes[i]);
        }
        for (let i = 0; i < activeCount; i++) {
          const n = activeNodes[i];
          const nodeCharge = n.kind === 'file' || n.kind === 'tag' ? chargeStrength * 0.5 : chargeStrength;
          rootQuad.applyForce(n, nodeCharge, theta, alpha);
        }

        // 2. 异构弹簧引力（仅作用于两端均已出生的连线）
        for (let i = 0; i < simEdges.length; i++) {
          const e = simEdges[i];
          const s = e.sourceNode;
          const t = e.targetNode;
          if (s.born === false || t.born === false) continue;
          let dx = t.x + t.vx - (s.x + s.vx);
          let dy = t.y + t.vy - (s.y + s.vy);
          let dist = Math.hypot(dx, dy);
          if (dist < 0.001) {
            dx = 0.01;
            dy = 0.01;
            dist = 0.014;
          }
          const idealDist = baseLinkDist * (e.distFactor || 0.9);
          const effStrength = (e.baseStrength || 0.25) * linkForceMult;
          const delta = ((dist - idealDist) / dist) * alpha * effStrength;
          const fx = dx * delta;
          const fy = dy * delta;
          const ws = s.radius >= t.radius ? 0.35 : 0.65;
          const wt = 1 - ws;
          if (s.fx === null) {
            s.vx += fx * ws;
            s.vy += fy * ws;
          }
          if (t.fx === null) {
            t.vx -= fx * wt;
            t.vy -= fy * wt;
          }
        }

        // 3. 向心引力
        for (let i = 0; i < activeCount; i++) {
          const n = activeNodes[i];
          if (n.fx === null) {
            n.vx -= n.x * centerStrength * alpha;
            n.vy -= n.y * centerStrength * alpha;
          }
        }

        // 3.5 轻量簇领地互斥 + 异族子节点防穿插势场（随向心力动态让步，绝不压制用户向心力设置）
        const territoryScale =
          Math.max(0.25, Math.min(1.6, forceCfg.repelForce / 10)) *
          Math.max(0.22, 1.15 - forceCfg.centerForce * 0.78);
        if (directClusters.length >= 2) {
          applyTerritoryRepulsion(directClusters, alpha, {
            gap: 14 * curNodeScale,
            pushStrength: 0.065 * territoryScale,
            intrudeStrength: 0.20 * territoryScale,
            cohesion: 0.036,
          });
        }
        // 仅当大领地与直属父簇不完全重合时施加轻度大领地互斥，拉大不同家族间距
        if (macroClusters.length >= 2 && macroClusters.length !== directClusters.length) {
          applyTerritoryRepulsion(macroClusters, alpha, {
            gap: 24 * curNodeScale,
            pushStrength: 0.06 * territoryScale,
            intrudeStrength: 0.14 * territoryScale,
            cohesion: 0.018,
          });
        }

        // 4. 圆形碰撞推开（加宽安全缓冲，既让同父子节点聚集又不互相挤压遮挡标题）
        const cellSize = Math.max(48, Math.round(58 * curNodeScale));
        const grid = new Map();
        for (let i = 0; i < activeCount; i++) {
          const n = activeNodes[i];
          const gx = Math.floor(n.x / cellSize);
          const gy = Math.floor(n.y / cellSize);
          const key = `${gx},${gy}`;
          let bucket = grid.get(key);
          if (!bucket) {
            bucket = [];
            grid.set(key, bucket);
          }
          bucket.push(n);
        }
        for (let i = 0; i < activeCount; i++) {
          const a = activeNodes[i];
          const gx = Math.floor(a.x / cellSize);
          const gy = Math.floor(a.y / cellSize);
          for (let ox = -1; ox <= 1; ox++) {
            for (let oy = -1; oy <= 1; oy++) {
              const bucket = grid.get(`${gx + ox},${gy + oy}`);
              if (!bucket) continue;
              for (let j = 0; j < bucket.length; j++) {
                const b = bucket[j];
                if (b === a || b.id < a.id) continue;
                const isAuxPair = a.kind === 'file' || a.kind === 'tag' || b.kind === 'file' || b.kind === 'tag';
                const sameParent = Boolean(a.parentId && a.parentId === b.parentId);
                const pad = isAuxPair ? 10 : sameParent ? 22 : 30;
                const minDist = (a.radius + b.radius) * curNodeScale + pad;
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const d2 = dx * dx + dy * dy;
                if (d2 < minDist * minDist) {
                  const d = Math.sqrt(d2) || 0.01;
                  const overlap = (minDist - d) * 0.55;
                  const nx = dx / d;
                  const ny = dy / d;
                  if (a.fx !== null && b.fx === null) {
                    b.x += nx * overlap * 1.8;
                    b.y += ny * overlap * 1.8;
                    b.vx += nx * overlap * 0.35;
                    b.vy += ny * overlap * 0.35;
                  } else if (b.fx !== null && a.fx === null) {
                    a.x -= nx * overlap * 1.8;
                    a.y -= ny * overlap * 1.8;
                    a.vx -= nx * overlap * 0.35;
                    a.vy -= ny * overlap * 0.35;
                  } else if (a.fx === null && b.fx === null) {
                    a.x -= nx * overlap;
                    a.y -= ny * overlap;
                    b.x += nx * overlap;
                    b.y += ny * overlap;
                  }
                }
              }
            }
          }
        }

        // 5. 阻尼积分
        const keep = 1 - velocityDecay;
        for (let i = 0; i < activeCount; i++) {
          const n = activeNodes[i];
          if (n.fx !== null) {
            n.x = n.fx;
            n.vx = 0;
          } else {
            n.vx *= keep;
            n.x += n.vx;
          }
          if (n.fy !== null) {
            n.y = n.fy;
            n.vy = 0;
          } else {
            n.vy *= keep;
            n.y += n.vy;
          }
        }
      }
      return true;
    }

    function updateForces(nextForces, nextNodeScale) {
      if (nextForces && typeof nextForces === 'object') {
        if (typeof nextForces.centerForce === 'number') forceCfg.centerForce = nextForces.centerForce;
        if (typeof nextForces.repelForce === 'number') forceCfg.repelForce = nextForces.repelForce;
        if (typeof nextForces.linkForce === 'number') forceCfg.linkForce = nextForces.linkForce;
        if (typeof nextForces.linkDistance === 'number') forceCfg.linkDistance = nextForces.linkDistance;
      }
      if (typeof nextNodeScale === 'number' && Number.isFinite(nextNodeScale)) {
        curNodeScale = Math.max(0.1, nextNodeScale);
      }
      alpha = Math.max(alpha, 0.38);
    }

    function snapshotPositions() {
      const map = new Map();
      for (const n of simNodes) {
        map.set(n.id, { x: n.x, y: n.y, vx: n.vx, vy: n.vy });
      }
      return map;
    }

    function getBounds() {
      if (simNodes.length === 0) return { minX: -120, minY: -120, maxX: 120, maxY: 120, cx: 0, cy: 0 };
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const n of simNodes) {
        const pad = n.radius * curNodeScale + 36;
        if (n.x - pad < minX) minX = n.x - pad;
        if (n.y - pad < minY) minY = n.y - pad;
        if (n.x + pad > maxX) maxX = n.x + pad;
        if (n.y + pad > maxY) maxY = n.y + pad;
      }
      return { minX, minY, maxX, maxY, cx: (minX + maxX) * 0.5, cy: (minY + maxY) * 0.5 };
    }

    return {
      nodes: simNodes,
      edges: simEdges,
      byId,
      tick,
      updateForces,
      reheat(nextAlpha = 0.35, target = 0) {
        alpha = Math.max(alpha, nextAlpha);
        alphaTarget = target;
      },
      setAlphaTarget(target) {
        alphaTarget = Math.max(0, Number(target) || 0);
      },
      isActive() {
        if (alpha >= alphaMin || alphaTarget > 0) return true;
        for (let i = 0; i < simNodes.length; i++) {
          if (simNodes[i].opacity < simNodes[i].targetOpacity) return true;
        }
        return false;
      },
      snapshotPositions,
      getBounds,
    };
  }

  const api = {
    NODE_RADIUS,
    EDGE_PHYSICS,
    ENERGY_PALETTE,
    ENERGY_PALETTES_BY_SHINE,
    getEnergyPalette,
    resolveEnergyLevel,
    computeHaloRadius,
    computeRoundedHull,
    filterSharedFilesForView,
    buildLatticeGraph,
    createForceSimulation,
  };

  G.__AGY_LATTICE_MODS__ = G.__AGY_LATTICE_MODS__ || {};
  G.__AGY_LATTICE_MODS__.graphEngine = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
