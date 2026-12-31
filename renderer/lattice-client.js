// AGY Lattice - Left Sidebar Full-Takeover Controller (Group by Projects)
(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  function createLatticeClient(opts = {}) {
    const win = opts.win || G.window || G;
    const doc = opts.doc || win?.document || G.document || null;
    const boot = opts.boot || win.__AGY_LATTICE_BOOTSTRAP__ || {};
    const mods = opts.mods || G.__AGY_LATTICE_MODS__ || {};

    const I18n = mods.i18n;
    const Engine = mods.engine;
    const Styles = mods.styles;
    const Host = mods.host;
    const Ui = mods.ui;
    const Dnd = mods.dnd;
    const GraphEngine = mods.graphEngine || null;
    const GraphCanvas = mods.graphCanvas || null;
    const GraphDrawer = mods.graphDrawer || null;

    if (!doc || !I18n || !Engine || !Styles || !Host || !Ui || !Dnd) {
      return null;
    }

    const BINDING_NAME = boot.bindingName || '__agyLatticeBridge';
    const STYLE_ID = 'agy-lattice-style';
    const ROOT_ID = boot.rootId || 'agy-lattice-root';
    const ACTIVE_ROOT_ID = 'agy-lattice-active-root';
    const OFFSCREEN_LAYER_ID = 'agy-lattice-offscreen-layer';
    const NEW_CONV_TOPIC_ID = 'agy-lattice-new-conv-topic';

    function toPersistedActivePoolEntries(pool) {
      if (!Array.isArray(pool)) return [];
      const out = [];
      const seen = new Set();
      for (const entry of pool) {
        if (!entry || typeof entry !== 'object') continue;
        const cid = typeof entry.cascadeId === 'string' ? entry.cascadeId.trim() : '';
        if (!cid || seen.has(cid)) continue;
        seen.add(cid);
        out.push({
          cascadeId: cid,
          enteredAt: Math.max(0, Math.floor(Number(entry.enteredAt) || 0)),
          settledAt: Math.max(0, Math.floor(Number(entry.settledAt) || 0)),
          isSettledRead: Boolean(entry.isSettledRead),
        });
      }
      return out;
    }

    function serializeActivePool(entries) {
      if (!Array.isArray(entries) || entries.length === 0) return '';
      return entries
        .map((e) => `${e.cascadeId}|${e.enteredAt}|${e.settledAt}|${e.isSettledRead ? 1 : 0}`)
        .join(';');
    }

    let destroyed = false;
    let settings = Engine.normalizeSettings(boot.initialPayload?.settings);
    let state = Engine.normalizeState(boot.initialPayload?.state);
    let sidecarHttpPort = Number(boot.initialPayload?.httpPort) || 0;
    let activePool = toPersistedActivePoolEntries(state.activePool);
    let lastPersistedActivePoolSig = serializeActivePool(activePool);
    let catalogReadyForActivePool = false;
    let activeExpandedMore = false;
    let prevActiveCascadeId = '';
    let prevFloatState = new Map();
    let lastSortingMode = settings.sorting?.mode || 'active';
    let tempExpandedIds = new Set();
    let pendingLocateCid = '';
    let pendingLocateTarget = null;
    let cancelPendingLocateWait = null;
    let pendingNewConvTopic = null;
    let editingKey = '';
    let renderRaf = 0;
    let scrollRestoreRaf = 0;
    let pendingScrollSnapshot = null;
    let navRenderTimer = 0;
    let reconcileTimer = 0;
    let themeTimer = 0;
    let pollTimer = 0;
    let renderDeferredWhileMenuOpen = false;
    let lastConvClick = { cid: '', zone: '', at: 0, x: 0, y: 0 };
    const DBLCLICK_WINDOW_MS = 380;
    const INLINE_FOCUS_GUARD_MS = 280;
    let lastThemeSig = '';
    let lastReconcileSig = '';
    let lastMainStructSig = '';
    let lastSearchQuery = '';
    let suppressNextSortAnim = false;
    let activeZoneInitialized = false;
    let activeZoneWasCollapsed = Boolean(settings.activeConversations?.collapsed);
    let pinnedSectionWasCollapsed = Boolean(state.sectionCollapsed?.pinned);
    let mainRefs = null;
    let activeRefs = null;
    let lastTakeoverActive = false;
    let lastSidebarEl = null;
    let sidebarMo = null;
    let observedSidebarEl = null;
    let offscreenState = null;
    let offscreenRaf = 0;
    let currentCatalog = { projects: [], conversations: [], allConvIds: [], archivedConvIds: [], fromHostCatalog: false };
    let currentViewModel = null;

    const cleanups = [];
    const menu = Ui.createMenuManager(win, doc, {
      onClose: () => {
        if (graphDrawer) graphDrawer.clearPinnedFocus?.();
        if (renderDeferredWhileMenuOpen && !editingKey && !destroyed) {
          renderDeferredWhileMenuOpen = false;
          scheduleRender(false);
        }
      },
    });
    const toast = Ui.createToastController(doc);
    const hoverCard = Ui.createHoverCardController(win, doc);

    const host = Host.createHostBridge({
      win,
      doc,
      hostStore: opts.hostStore || null,
      hostServices: opts.hostServices || null,
      hostRouter: opts.hostRouter || null,
      hostClient: opts.hostClient || null,
      onHostChange: () => scheduleRender(),
    });

    // IntersectionObserver 用于离屏暂停 Shine Border / 流光光点
    let io = null;
    if (typeof win.IntersectionObserver === 'function') {
      io = new win.IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) entry.target.removeAttribute('data-lattice-offscreen');
          else entry.target.setAttribute('data-lattice-offscreen', '1');
        }
      });
    }

    function sendBridge(type, payload) {
      const fn = opts.sendBridge || win[BINDING_NAME] || G[BINDING_NAME];
      if (typeof fn === 'function') {
        try {
          fn(JSON.stringify({ type, payload: payload || {}, ts: Date.now() }));
          return true;
        } catch {}
      }
      return false;
    }

    function tr(key, vars) {
      return I18n.t(key, vars || null, settings.locale || 'auto', host.detectHostLocale());
    }

    /**
     * 乐观本地应用并提交 Single-Writer Sidecar 原子写盘与跨窗口广播。
     */
    function dispatchPatch(patch, { skipRender = false } = {}) {
      const res = Engine.applyStatePatch(state, patch, Date.now());
      if (!res.error && res.changed) {
        state = res.state;
        if (!skipRender) scheduleRender(true);
      }
      sendBridge('patch', patch);
      return res;
    }

    function buildFloatStateSnapshot(vm) {
      const snap = new Map();
      if (!vm) return snap;
      const recordNode = (key, node) => {
        snap.set(key, {
          isActive: Boolean(node.isActive),
          status: node.status || 'idle',
          unreadAt: Number(node.unreadAt || 0),
          manualUnread: Boolean(node.manualUnread),
        });
      };
      const walkL3 = (scope, projectId, items) => {
        for (const it of items || []) {
          if (it.kind === 'topic') {
            recordNode(`topic:${scope}:${projectId}:${it.id}`, it);
            for (const c of it.conversations || []) {
              recordNode(`tconv:${scope}:${it.id}:${c.id}`, c);
            }
          } else if (it.kind === 'conv') {
            recordNode(`uconv:${scope}:${projectId}:${it.id}`, it);
          }
        }
      };
      for (const sp of vm.projectsSection?.spaces || []) {
        recordNode(`space:${sp.id}`, sp);
        for (const p of sp.projects || []) {
          recordNode(`project:${p.id}`, p);
          walkL3('projects', p.id, p.items);
        }
      }
      for (const p of vm.projectsSection?.ungroupedProjects || []) {
        recordNode(`project:${p.id}`, p);
        walkL3('projects', p.id, p.items);
      }
      walkL3('conversations', '', vm.conversationsSection?.items || []);
      return snap;
    }

    function handleSortingModeTransition(prevMode, nextMode) {
      lastSortingMode = nextMode;
      suppressNextSortAnim = true;
      if (prevMode !== 'free' && nextMode === 'free') {
        let baseVm = currentViewModel;
        const activeSearchQuery = host.readSearchQuery();
        // 若当前处于搜索态或尚未渲染过视图，基于当前完整目录以活跃模式即时计算全量视图再冻结，确保顺序零跳变
        if ((!baseVm || activeSearchQuery) && currentCatalog.fromHostCatalog) {
          baseVm = Engine.buildSidebarViewModel({
            state,
            settings: {
              ...settings,
              sorting: { ...settings.sorting, mode: 'active' },
            },
            projects: currentCatalog.projects,
            conversations: currentCatalog.conversations,
            searchQuery: '',
            tempExpandedIds,
            activeCascadeId: host.getActiveCascadeId(),
          });
        }
        if (baseVm && typeof Engine.extractManualOrderSnapshot === 'function') {
          const freezePatch = Engine.extractManualOrderSnapshot(baseVm);
          if (freezePatch) {
            dispatchPatch(freezePatch, { skipRender: true });
          }
          prevFloatState = buildFloatStateSnapshot(baseVm);
        } else {
          prevFloatState = new Map();
        }
      } else if (nextMode !== 'free') {
        prevFloatState = new Map();
      }
    }

    function shouldTriggerFreeFloat(prev, cur) {
      if (!cur || !cur.isActive) return false;
      if (!prev) return true;
      if (!prev.isActive && cur.isActive) return true;
      if (!prev.manualUnread && cur.manualUnread) return true;
      if ((cur.status === 'unread' || cur.status === 'error_or_waiting') && cur.status !== prev.status) {
        return true;
      }
      if (cur.status === 'unread' && cur.unreadAt > prev.unreadAt) {
        return true;
      }
      return false;
    }

    function reconcileFreeFloating(vm, searchQuery = '') {
      if (!vm || settings.sorting?.mode !== 'free' || searchQuery) return false;
      const curSnap = buildFloatStateSnapshot(vm);
      if (prevFloatState.size === 0) {
        prevFloatState = curSnap;
        return false;
      }
      const sortCfg = settings.sorting || {};
      const byPriorityDesc = (a, b) =>
        (b.statusPriority || 0) - (a.statusPriority || 0) ||
        Math.max(b.unreadAt || 0, b.updatedAt || 0) - Math.max(a.unreadAt || 0, a.updatedAt || 0);

      const spaceHits = [];
      const projectHits = [];
      const l3Hits = [];
      const topicConvHits = [];

      const checkL3 = (scope, projectId, items) => {
        for (const it of items || []) {
          if (it.kind === 'topic') {
            const tKey = `topic:${scope}:${projectId}:${it.id}`;
            if (sortCfg.floatTopics && !it.sticked && shouldTriggerFreeFloat(prevFloatState.get(tKey), curSnap.get(tKey))) {
              l3Hits.push({
                scope,
                projectId,
                key: `topic:${it.id}`,
                statusPriority: it.statusPriority,
                unreadAt: it.unreadAt,
                updatedAt: it.updatedAt,
              });
            }
            if (sortCfg.floatConvs) {
              for (const c of it.conversations || []) {
                const cKey = `tconv:${scope}:${it.id}:${c.id}`;
                if (!c.sticked && shouldTriggerFreeFloat(prevFloatState.get(cKey), curSnap.get(cKey))) {
                  topicConvHits.push({
                    scope,
                    topicId: it.id,
                    convId: c.id,
                    statusPriority: c.statusPriority,
                    unreadAt: c.unreadAt,
                    updatedAt: c.updatedAt,
                  });
                }
              }
            }
          } else if (it.kind === 'conv') {
            const uKey = `uconv:${scope}:${projectId}:${it.id}`;
            if (sortCfg.floatConvs && !it.sticked && shouldTriggerFreeFloat(prevFloatState.get(uKey), curSnap.get(uKey))) {
              l3Hits.push({
                scope,
                projectId,
                key: `conv:${it.id}`,
                statusPriority: it.statusPriority,
                unreadAt: it.unreadAt,
                updatedAt: it.updatedAt,
              });
            }
          }
        }
      };

      for (const sp of vm.projectsSection?.spaces || []) {
        const sKey = `space:${sp.id}`;
        if (sortCfg.floatSpaces && !sp.sticked && shouldTriggerFreeFloat(prevFloatState.get(sKey), curSnap.get(sKey))) {
          spaceHits.push(sp);
        }
        for (const p of sp.projects || []) {
          const pKey = `project:${p.id}`;
          if (sortCfg.floatProjects && !p.sticked && shouldTriggerFreeFloat(prevFloatState.get(pKey), curSnap.get(pKey))) {
            projectHits.push(p);
          }
          checkL3('projects', p.id, p.items);
        }
      }
      for (const p of vm.projectsSection?.ungroupedProjects || []) {
        const pKey = `project:${p.id}`;
        if (sortCfg.floatProjects && !p.sticked && shouldTriggerFreeFloat(prevFloatState.get(pKey), curSnap.get(pKey))) {
          projectHits.push(p);
        }
        checkL3('projects', p.id, p.items);
      }
      checkL3('conversations', '', vm.conversationsSection?.items || []);

      prevFloatState = curSnap;

      if (
        spaceHits.length === 0 &&
        projectHits.length === 0 &&
        l3Hits.length === 0 &&
        topicConvHits.length === 0
      ) {
        return false;
      }

      spaceHits.sort(byPriorityDesc);
      projectHits.sort(byPriorityDesc);
      l3Hits.sort(byPriorityDesc);
      topicConvHits.sort(byPriorityDesc);

      const res = dispatchPatch({
        type: 'floatManualItems',
        spaces: spaceHits.map((s) => s.id),
        projects: projectHits.map((p) => ({ projectId: p.id, spaceId: p.spaceId || '' })),
        l3: l3Hits.map(({ scope, projectId, key }) => ({ scope, projectId, key })),
        topicConvs: topicConvHits.map(({ scope, topicId, convId }) => ({ scope, topicId, convId })),
      });
      return Boolean(res && res.changed);
    }

    function updateSettings(patch, { allowWhileMenuOpen = false } = {}) {
      const prevMode = settings.sorting?.mode || 'active';
      settings = Engine.normalizeSettings({
        ...settings,
        ...patch,
        activeConversations: {
          ...settings.activeConversations,
          ...(patch?.activeConversations || {}),
        },
        sorting: {
          ...settings.sorting,
          ...(patch?.sorting || {}),
        },
      });
      const nextMode = settings.sorting?.mode || 'active';
      if (prevMode !== nextMode) {
        handleSortingModeTransition(prevMode, nextMode);
      }
      syncMotionPaused();
      if (allowWhileMenuOpen) {
        render({ allowWhileMenuOpen: true });
      } else {
        scheduleRender(true);
      }
      sendBridge('updateSettings', patch);
    }

    function syncMotionPaused() {
      const paused =
        Boolean(settings.powerSavingMode) &&
        Boolean(doc.hidden || (typeof doc.hasFocus === 'function' && !doc.hasFocus()));
      if (paused) doc.documentElement?.setAttribute('data-lattice-motion-paused', '1');
      else doc.documentElement?.removeAttribute('data-lattice-motion-paused');
    }

    function syncHostThemeToSidecar(force = false) {
      if (destroyed) return;
      const meta = host.collectHostThemeMeta();
      const sig = JSON.stringify(meta);
      if (!force && sig === lastThemeSig) return;
      lastThemeSig = sig;
      host.restoreCachedNativeMenuStyles?.();
      sendBridge('hostThemeSync', meta);
    }

    let lastCatalogSyncSig = '';
    function syncCatalogToSidecar(force = false) {
      if (destroyed || !currentCatalog) return;
      const projects = (currentCatalog.projects || []).map((p) => ({
        id: p.id,
        name: p.name || p.id,
        pinned: Boolean(p.pinned || p.isPinned),
      }));
      const conversations = (currentCatalog.conversations || []).map((c) => ({
        cascadeId: c.cascadeId,
        projectId: c.projectId || '',
        title: c.title || '',
        running: Boolean(c.running),
        hasError: Boolean(c.hasError),
        createdAt: Number(c.createdAt) || 0,
        updatedAt: Number(c.updatedAt) || 0,
        archived: Boolean(c.archived),
      }));
      const payload = { projects, conversations };
      const sig = JSON.stringify(payload);
      if (!force && sig === lastCatalogSyncSig) return;
      lastCatalogSyncSig = sig;
      sendBridge('hostCatalogSync', payload);
    }

    function syncNativeIcons(extraRoot = null, { rebuildOnChange = false } = {}) {
      if (destroyed || typeof host.collectNativeIcons !== 'function' || typeof Ui.setNativeIconRegistry !== 'function') {
        return false;
      }
      const res = host.collectNativeIcons(extraRoot);
      Ui.setNativeIconRegistry({ icons: res.icons, strokeWidth: res.strokeWidth });
      if (res.changed && rebuildOnChange && lastTakeoverActive && !menu.isOpen() && !editingKey) {
        lastMainStructSig = '';
        scheduleRender(false);
      }
      return Boolean(res.changed);
    }

    function ensureStyleSheet() {
      const head = doc.head || doc.documentElement;
      if (!head) return;
      if (!doc.getElementById(STYLE_ID)) {
        const s = Ui.markOwned(Ui.el(doc, 'style', null, Styles.LATTICE_CSS, { id: STYLE_ID }));
        head.appendChild(s);
      }
    }

    function applyThemeAttributes(node) {
      if (!node) return;
      const theme = settings.themePreset || 'native';
      const shinePalette = settings.activeConversations?.shinePalette || 'aurora';
      const spacingMode =
        settings.spacingMode === 'native' || settings.spacingMode === 'adaptive' || settings.spacingMode === 'compact'
          ? settings.spacingMode
          : settings.compactIndent
            ? 'compact'
            : 'adaptive';
      const compact = spacingMode === 'compact' ? '1' : '0';
      const guides = settings.showIndentGuides !== false ? '1' : '0';
      const disclosure = settings.showDisclosureIcons !== false ? '1' : '0';
      const counts = settings.showCounts !== false ? '1' : '0';
      const stickyLevel =
        settings.stickyLevel === 'space' || settings.stickyLevel === 'project' || settings.stickyLevel === 'topic'
          ? settings.stickyLevel
          : 'none';
      if (node.getAttribute('data-lattice-theme') !== theme) node.setAttribute('data-lattice-theme', theme);
      if (node.getAttribute('data-lattice-shine') !== shinePalette) node.setAttribute('data-lattice-shine', shinePalette);
      if (node.getAttribute('data-lattice-spacing') !== spacingMode) node.setAttribute('data-lattice-spacing', spacingMode);
      if (node.getAttribute('data-lattice-compact') !== compact) node.setAttribute('data-lattice-compact', compact);
      if (node.getAttribute('data-lattice-guides') !== guides) node.setAttribute('data-lattice-guides', guides);
      if (node.getAttribute('data-lattice-disclosure') !== disclosure) node.setAttribute('data-lattice-disclosure', disclosure);
      if (node.getAttribute('data-lattice-counts') !== counts) node.setAttribute('data-lattice-counts', counts);
      if (node.getAttribute('data-lattice-sticky') !== stickyLevel) node.setAttribute('data-lattice-sticky', stickyLevel);
    }

    function releaseTakeover(sidebarEl) {
      if (sidebarEl) sidebarEl.removeAttribute('data-lattice-takeover');
      if (lastSidebarEl && lastSidebarEl !== sidebarEl) lastSidebarEl.removeAttribute('data-lattice-takeover');
      if (io) io.disconnect();
      if (sidebarMo) {
        sidebarMo.disconnect();
        sidebarMo = null;
        observedSidebarEl = null;
      }
      doc.getElementById(ROOT_ID)?.remove();
      doc.getElementById(ACTIVE_ROOT_ID)?.remove();
      teardownOffscreenHints();
      removeNewConvTopicBadge();
      lastMainStructSig = '';
      activeZoneInitialized = false;
      activeZoneWasCollapsed = Boolean(settings.activeConversations?.collapsed);
      pinnedSectionWasCollapsed = Boolean(state.sectionCollapsed?.pinned);
      mainRefs = null;
      activeRefs = null;
      lastTakeoverActive = false;
    }

    function collectCollapsedContainerKeys() {
      const keys = [];
      for (const s of state.projectsScope.spaces) {
        if (s.collapsed) keys.push(`space:${s.id}`);
      }
      for (const p of currentCatalog.projects) {
        const pm = state.projectsScope.projectMeta[p.id];
        if (pm && pm.collapsed) keys.push(`project:${p.id}`);
      }
      for (const list of Object.values(state.projectsScope.topicsByProject)) {
        for (const t of list) {
          if (t.collapsed) keys.push(`topic:${t.id}`);
        }
      }
      for (const t of state.conversationsScope.topics) {
        if (t.collapsed) keys.push(`topic:${t.id}`);
      }
      return keys;
    }

    function reorderListItem(list, dragKey, targetKey, pos) {
      const arr = list.filter((x) => x !== dragKey);
      const idx = arr.indexOf(targetKey);
      if (idx < 0) {
        arr.push(dragKey);
        return arr;
      }
      arr.splice(pos === 'after' ? idx + 1 : idx, 0, dragKey);
      return arr;
    }

    /**
     * 自由模式 Stick / 普通区双向边界重排计算：
     * - 拖到任意 Stick 项 before，或非最后一个 Stick 项 after（两个 Stick 之间）-> 自动转为 Stick 并插入对应位置
     * - 拖到最后一个 Stick 项 after -> 普通项保持普通（插入普通区首位），Stick 项保持 Stick（排到 Stick 队尾）
     * - 拖到任意普通项 before/after -> 自动取消 Stick 并插入对应位置
     */
    function computeFreeSplitReorder(orderedList, dragKey, dragWasSticked, targetKey, pos, keyOf, isStickedFn) {
      const stickedKeys = [];
      const normalKeys = [];
      for (const it of orderedList) {
        const k = keyOf(it);
        if (isStickedFn(it)) stickedKeys.push(k);
        else normalKeys.push(k);
      }
      const targetIsSticked = stickedKeys.includes(targetKey);
      const isTargetLastSticked = targetIsSticked && stickedKeys[stickedKeys.length - 1] === targetKey;

      const nextSticked = stickedKeys.filter((k) => k !== dragKey);
      const nextNormal = normalKeys.filter((k) => k !== dragKey);

      if (targetIsSticked) {
        if (pos === 'before' || !isTargetLastSticked) {
          const idx = nextSticked.indexOf(targetKey);
          if (idx < 0) nextSticked.push(dragKey);
          else nextSticked.splice(pos === 'after' ? idx + 1 : idx, 0, dragKey);
        } else if (dragWasSticked) {
          nextSticked.push(dragKey);
        } else {
          nextNormal.unshift(dragKey);
        }
      } else {
        const idx = nextNormal.indexOf(targetKey);
        if (idx < 0) nextNormal.push(dragKey);
        else nextNormal.splice(pos === 'after' ? idx + 1 : idx, 0, dragKey);
      }

      return { stickedKeys: nextSticked, normalKeys: nextNormal };
    }

    function handleDropAction(dragMeta, evalRes) {
      suppressNextSortAnim = true;
      if (evalRes.action === 'reorderSpace') {
        const spacesList = currentViewModel?.projectsSection?.spaces || state.projectsScope.spaces;
        const { stickedKeys, normalKeys } = computeFreeSplitReorder(
          spacesList,
          dragMeta.id,
          Boolean(dragMeta.sticked),
          evalRes.targetId,
          evalRes.pos,
          (s) => s.id,
          (s) => Boolean(s.sticked)
        );
        dispatchPatch({ type: 'reorderSpaces', stickedIds: stickedKeys, normalIds: normalKeys });
        return;
      }

      if (evalRes.action === 'assignProjectToSpace') {
        dispatchPatch({
          type: 'assignProjectToSpace',
          projectId: dragMeta.id,
          spaceId: evalRes.spaceId,
          expandTarget: true,
        });
        if (evalRes.spaceId) {
          const sp = state.projectsScope.spaces.find((s) => s.id === evalRes.spaceId);
          if (sp) toast.show(tr('toast.movedTo', { name: sp.name }));
        } else {
          toast.show(tr('toast.removedFrom', { name: tr('placeholder.space') }));
        }
        return;
      }

      if (evalRes.action === 'reorderProjects') {
        const spaceId = evalRes.spaceId || '';
        const list =
          spaceId && currentViewModel
            ? (currentViewModel.projectsSection.spaces.find((s) => s.id === spaceId)?.projects || [])
            : currentViewModel?.projectsSection.ungroupedProjects || [];
        const { stickedKeys, normalKeys } = computeFreeSplitReorder(
          list,
          dragMeta.id,
          !evalRes.isMove && Boolean(dragMeta.sticked),
          evalRes.targetId,
          evalRes.pos,
          (p) => p.id,
          (p) => Boolean(p.sticked)
        );
        dispatchPatch({
          type: 'reorderProjects',
          spaceId,
          stickedIds: stickedKeys,
          normalIds: normalKeys,
          moveProjectId: evalRes.isMove ? dragMeta.id : '',
          expandTarget: true,
        });
        if (evalRes.isMove) {
          if (spaceId) {
            const sp = state.projectsScope.spaces.find((s) => s.id === spaceId);
            if (sp) toast.show(tr('toast.movedTo', { name: sp.name }));
          } else {
            toast.show(tr('toast.removedFrom', { name: tr('placeholder.space') }));
          }
        }
        return;
      }

      if (evalRes.action === 'assignConvToTopic') {
        dispatchPatch({
          type: 'assignConvToTopic',
          scope: evalRes.scope,
          projectId: evalRes.projectId,
          convId: dragMeta.id,
          topicId: evalRes.topicId,
          expandTarget: true,
        });
        const spaceId = evalRes.scope === 'projects' && evalRes.projectId
          ? state.projectsScope.projectToSpace[evalRes.projectId] || ''
          : '';
        dispatchPatch({
          type: 'expandPath',
          scope: evalRes.scope,
          spaceId,
          projectId: evalRes.projectId || '',
          topicId: evalRes.topicId || '',
          clearManualUnread: false,
        });
        if (evalRes.topicId) {
          const found = Engine.locateTopic(state, evalRes.topicId);
          if (found) toast.show(tr('toast.movedTo', { name: found.topic.name }));
        } else {
          toast.show(tr('toast.removedFrom', { name: tr('placeholder.topic') }));
        }
        return;
      }

      if (evalRes.action === 'reorderL3') {
        let items = [];
        if (evalRes.scope === 'conversations') {
          items = currentViewModel?.conversationsSection.items || [];
        } else {
          const proj = findProjectNodeInViewModel(evalRes.projectId);
          items = proj ? proj.items : [];
        }
        const keyOf = (it) => `${it.kind}:${it.id}`;
        const parseKey = (k) => {
          const idx = k.indexOf(':');
          return { kind: k.slice(0, idx), id: k.slice(idx + 1) };
        };
        const { stickedKeys, normalKeys } = computeFreeSplitReorder(
          items,
          `${dragMeta.kind}:${dragMeta.id}`,
          !evalRes.isMove && Boolean(dragMeta.sticked),
          `${evalRes.targetKind}:${evalRes.targetId}`,
          evalRes.pos,
          keyOf,
          (it) => Boolean(it.sticked)
        );
        dispatchPatch({
          type: 'reorderL3Items',
          scope: evalRes.scope,
          projectId: evalRes.projectId || '',
          stickedItems: stickedKeys.map(parseKey),
          normalItems: normalKeys.map(parseKey),
          moveConvId: evalRes.isMove && dragMeta.kind === 'conv' ? dragMeta.id : '',
        });
        if (evalRes.isMove && dragMeta.kind === 'conv') {
          toast.show(tr('toast.removedFrom', { name: tr('placeholder.topic') }));
        }
        return;
      }

      if (evalRes.action === 'reorderTopicConvs') {
        const topicNode = findTopicNodeInViewModel(evalRes.topicId);
        const list = topicNode?.conversations || [];
        const { stickedKeys, normalKeys } = computeFreeSplitReorder(
          list,
          dragMeta.id,
          !evalRes.isMove && Boolean(dragMeta.sticked),
          evalRes.targetId,
          evalRes.pos,
          (c) => c.id,
          (c) => Boolean(c.sticked)
        );
        dispatchPatch({
          type: 'reorderTopicConvs',
          scope: evalRes.scope,
          projectId: evalRes.projectId || '',
          topicId: evalRes.topicId,
          stickedIds: stickedKeys,
          normalIds: normalKeys,
          moveConvId: evalRes.isMove ? dragMeta.id : '',
          expandTarget: true,
        });
        if (evalRes.isMove) {
          const spaceId = evalRes.scope === 'projects' && evalRes.projectId
            ? state.projectsScope.projectToSpace[evalRes.projectId] || ''
            : '';
          dispatchPatch({
            type: 'expandPath',
            scope: evalRes.scope,
            spaceId,
            projectId: evalRes.projectId || '',
            topicId: evalRes.topicId || '',
            clearManualUnread: false,
          });
          const found = Engine.locateTopic(state, evalRes.topicId);
          if (found) toast.show(tr('toast.movedTo', { name: found.topic.name }));
        }
      }
    }

    const dnd = Dnd.createDndController({
      win,
      doc,
      getCollapsedContainerKeys: collectCollapsedContainerKeys,
      getSortingMode: () => settings.sorting?.mode || 'active',
      onTempExpandedChange: (nextSet) => {
        tempExpandedIds = nextSet;
        scheduleRender(true);
      },
      onDropAction: handleDropAction,
      onInvalidDrop: () => toast.show(tr('toast.invalidCrossScopeDrop')),
      getInvalidHintText: () => tr('toast.invalidCrossScopeDrop'),
    });

    function findProjectNodeInViewModel(projectId) {
      if (!currentViewModel || !projectId) return null;
      for (const s of currentViewModel.projectsSection.spaces) {
        const hit = s.projects.find((p) => p.id === projectId);
        if (hit) return hit;
      }
      return currentViewModel.projectsSection.ungroupedProjects.find((p) => p.id === projectId) || null;
    }

    function findTopicNodeInViewModel(topicId) {
      if (!currentViewModel || !topicId) return null;
      const inConvs = currentViewModel.conversationsSection.topics.find((t) => t.id === topicId);
      if (inConvs) return inConvs;
      for (const s of currentViewModel.projectsSection.spaces) {
        for (const p of s.projects) {
          const hit = p.topics.find((t) => t.id === topicId);
          if (hit) return hit;
        }
      }
      for (const p of currentViewModel.projectsSection.ungroupedProjects) {
        const hit = p.topics.find((t) => t.id === topicId);
        if (hit) return hit;
      }
      return null;
    }

    // === 业务交互动作 ===

    function promptCreateSpace(assignProjectId = '') {
      const defName = Engine.generateDefaultName(
        state.projectsScope.spaces.map((s) => s.name),
        tr('placeholder.space')
      );
      Ui.openNameModal(doc, {
        title: tr('dialog.newSpaceTitle'),
        initialValue: defName,
        placeholder: tr('dialog.namePlaceholder'),
        confirmLabel: tr('common.confirm'),
        cancelLabel: tr('common.cancel'),
        emptyError: tr('dialog.nameEmptyError'),
        onSubmit: (val) => {
          dispatchPatch({ type: 'createSpace', name: val, assignProjectId: assignProjectId || undefined });
          toast.show(tr('toast.spaceCreated', { name: val }));
        },
      });
    }

    function promptRenameSpace(spaceNode) {
      Ui.openNameModal(doc, {
        title: tr('dialog.renameSpaceTitle'),
        initialValue: spaceNode.name,
        placeholder: tr('dialog.namePlaceholder'),
        confirmLabel: tr('common.save'),
        cancelLabel: tr('common.cancel'),
        emptyError: tr('dialog.nameEmptyError'),
        onSubmit: (val) => {
          dispatchPatch({ type: 'renameSpace', spaceId: spaceNode.id, name: val });
        },
      });
    }

    function promptCreateTopic(scope, projectId = '', assignConvId = '') {
      const list =
        scope === 'conversations'
          ? state.conversationsScope.topics
          : state.projectsScope.topicsByProject[projectId] || [];
      const defName = Engine.generateDefaultName(
        list.map((t) => t.name),
        tr('placeholder.topic')
      );
      Ui.openNameModal(doc, {
        title: tr('dialog.newTopicTitle'),
        initialValue: defName,
        placeholder: tr('dialog.namePlaceholder'),
        confirmLabel: tr('common.confirm'),
        cancelLabel: tr('common.cancel'),
        emptyError: tr('dialog.nameEmptyError'),
        onSubmit: (val) => {
          dispatchPatch({
            type: 'createTopic',
            scope,
            projectId: scope === 'projects' ? projectId : '',
            name: val,
            assignConvId: assignConvId || undefined,
          });
          toast.show(tr('toast.topicCreated', { name: val }));
        },
      });
    }

    function promptRenameTopic(topicNode) {
      Ui.openNameModal(doc, {
        title: tr('dialog.renameTopicTitle'),
        initialValue: topicNode.name,
        placeholder: tr('dialog.namePlaceholder'),
        confirmLabel: tr('common.save'),
        cancelLabel: tr('common.cancel'),
        emptyError: tr('dialog.nameEmptyError'),
        onSubmit: (val) => {
          dispatchPatch({ type: 'renameTopic', topicId: topicNode.id, name: val });
        },
      });
    }

    function getAllConvsInSpace(spaceNode) {
      const projectIds = new Set(spaceNode.projects.map((p) => p.id));
      return currentCatalog.conversations.filter((c) => c.projectId && projectIds.has(c.projectId));
    }

    function getAllConvsInTopic(topicNode) {
      const bucket = topicNode.scope === 'conversations' ? state.conversationsScope : state.projectsScope;
      return currentCatalog.conversations.filter((c) => bucket.convToTopic[c.cascadeId] === topicNode.id);
    }

    function handleDeleteSpaceOnly(spaceNode) {
      Ui.openConfirmModal(doc, {
        title: tr('dialog.deleteSpaceTitle'),
        message: tr('dialog.deleteSpaceDesc', { name: spaceNode.name }),
        confirmLabel: tr('action.deleteSpace'),
        cancelLabel: tr('common.cancel'),
        danger: true,
        onConfirm: () => {
          dispatchPatch({ type: 'deleteSpace', spaceId: spaceNode.id, removeContainedProjects: false });
          toast.show(tr('toast.spaceDeleted', { name: spaceNode.name }));
        },
      });
    }

    function handleDeleteSpaceAll(spaceNode) {
      const convs = getAllConvsInSpace(spaceNode);
      const running = convs.filter((c) => c.running);
      if (running.length > 0) {
        Ui.openRunningBlockedModal(doc, {
          title: tr('dialog.runningBlockedTitle'),
          message: tr('dialog.runningBlockedDesc', { count: running.length }),
          runningTitles: running.map((c) => c.title || c.cascadeId),
          stopLabel: tr('dialog.stopAllRunningBtn'),
          closeLabel: tr('common.close'),
          onStopAll: async () => {
            await Promise.all(running.map((c) => host.stopConversation(c.cascadeId)));
            toast.show(tr('toast.stoppedRunning', { count: running.length }));
            scheduleRender(true);
          },
        });
        return;
      }

      Ui.openConfirmModal(doc, {
        title: tr('dialog.deleteAllSpaceTitle'),
        message: tr('dialog.deleteAllSpaceDesc', {
          name: spaceNode.name,
          projectCount: spaceNode.projects.length,
          convCount: convs.length,
        }),
        confirmLabel: tr('action.deleteAll'),
        cancelLabel: tr('common.cancel'),
        danger: true,
        requireMatchText: spaceNode.name,
        matchLabel: tr('dialog.deleteAllSpaceInputLabel', { name: spaceNode.name }),
        matchError: tr('dialog.deleteAllSpaceInputMismatch'),
        onConfirm: async () => {
          for (const c of convs) {
            await host.deleteConversation(c.cascadeId);
          }
          for (const p of spaceNode.projects) {
            // 仅从 Antigravity 移除记录，绝不删除本地磁盘文件
            await host.removeProjectRecord(p.id);
          }
          dispatchPatch({ type: 'deleteSpace', spaceId: spaceNode.id, removeContainedProjects: true });
          toast.show(tr('toast.spaceDeletedAll', { name: spaceNode.name }));
        },
      });
    }

    async function handleArchiveTopic(topicNode) {
      const convs = getAllConvsInTopic(topicNode);
      for (const c of convs) {
        await host.archiveConversation(c.cascadeId);
      }
      // 第 7 节确定项：归档完主题内全部会话后，空主题自动隐藏
      dispatchPatch({ type: 'setTopicHidden', topicId: topicNode.id, hidden: true });
      toast.show(tr('toast.topicArchived', { name: topicNode.name, count: convs.length }));
    }

    function removeNewConvTopicBadge() {
      const existing = doc.getElementById(NEW_CONV_TOPIC_ID);
      if (existing) {
        if (existing.getAttribute('data-menu-open') === '1') {
          menu.closeAll(true);
        }
        existing.remove();
      }
    }

    function clearPendingNewConvTopic() {
      pendingNewConvTopic = null;
      removeNewConvTopicBadge();
    }

    function openNewConvTopicMenu(btn) {
      if (!pendingNewConvTopic || !btn) return;
      const pending = pendingNewConvTopic;
      const pool =
        pending.scope === 'conversations'
          ? state.conversationsScope.topics
          : state.projectsScope.topicsByProject[pending.projectId] || [];
      const visibleTopics = pool.filter((t) => !t.hidden || t.id === pending.topicId);
      const items = visibleTopics.map((t) => ({
        icon: 'topic',
        label: t.name,
        checked: t.id === pending.topicId,
        onClick: () => {
          if (!pendingNewConvTopic) return;
          pendingNewConvTopic.topicId = t.id;
          pendingNewConvTopic.createdAt = Date.now();
          syncNewConvTopicBadge(host.getActiveCascadeId());
        },
      }));
      if (items.length > 0) items.push({ sep: true });
      items.push({
        icon: 'remove',
        label: tr('action.clearNewConvTopic'),
        onClick: () => {
          clearPendingNewConvTopic();
        },
      });
      menu.open(btn, items, btn, { mode: 'above' });
    }

    function isAnchorCompatibleWithPending(anchor, pending) {
      if (!anchor || !pending) return false;
      if (!anchor.projectTrigger) return true;
      const sel = String(anchor.selection || '').trim();
      if (pending.scope === 'projects') {
        if (sel && sel !== 'project') return false;
        const proj = currentCatalog.projects.find((p) => p.id === pending.projectId);
        const expectedName = proj ? String(proj.name || '').trim() : '';
        if (expectedName && anchor.label && anchor.label !== expectedName) return false;
        return true;
      }
      if (sel === 'project' || sel === 'magicWorkspace' || sel === 'pseudoProject') {
        return false;
      }
      return true;
    }

    function syncNewConvTopicBadge(activeCid) {
      if (destroyed || settings.enabled === false || activeCid || !pendingNewConvTopic) {
        removeNewConvTopicBadge();
        return;
      }
      const pending = pendingNewConvTopic;
      const located = Engine.locateTopic(state, pending.topicId);
      if (!located?.topic) {
        clearPendingNewConvTopic();
        return;
      }
      const anchor = host.findNewConvToolbarAnchor?.();
      if (!anchor || !anchor.container) {
        removeNewConvTopicBadge();
        return;
      }
      const compatible = isAnchorCompatibleWithPending(anchor, pending);
      if (!compatible) {
        if (pending.seenMatchedAnchor || Date.now() - pending.createdAt > 1200) {
          clearPendingNewConvTopic();
        } else {
          removeNewConvTopicBadge();
        }
        return;
      }
      pending.seenMatchedAnchor = true;

      const topicName = String(located.topic.name || '').trim();
      const ariaLabel = tr('composer.topicSelectorLabel', { name: topicName });
      const nativeBtn = anchor.projectTrigger || anchor.afterEl;
      const nativeCls = String(nativeBtn?.className || '').trim();
      const btnCls = nativeCls
        ? `${nativeCls} lt-composer-topic-btn`
        : 'agy-button agy-button-custom inline-flex items-center transition-colors select-none outline-none cursor-pointer justify-center bg-transparent text-muted-foreground hover:text-foreground hover:bg-secondary focus-visible:text-foreground focus-visible:bg-secondary py-1 text-base rounded-full gap-1 pl-2 pr-1.5 w-fit min-w-0 font-normal lt-composer-topic-btn';
      let btn = doc.getElementById(NEW_CONV_TOPIC_ID);
      if (!btn) {
        btn = Ui.markOwned(
          Ui.el(
            doc,
            'button',
            btnCls,
            null,
            {
              id: NEW_CONV_TOPIC_ID,
              type: 'button',
              'data-testid': 'lattice-topic-selector-trigger',
              'aria-haspopup': 'menu',
              'aria-label': ariaLabel,
              title: topicName,
            },
            [
              Ui.el(doc, 'span', 'lt-composer-topic-icon shrink-0', null, null, [Ui.makeIcon(doc, 'topic', 16)]),
              Ui.el(doc, 'span', 'lt-composer-topic-label truncate flex-1 min-w-0', topicName),
              Ui.el(doc, 'span', 'lt-composer-topic-caret shrink-0', null, null, [Ui.makeIcon(doc, 'chevronRight', 14)]),
            ]
          )
        );
        btn.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (btn.getAttribute('data-menu-open') === '1') {
            menu.closeAll();
            return;
          }
          openNewConvTopicMenu(btn);
        });
      } else {
        if (btn.className !== btnCls) {
          btn.className = btnCls;
        }
        const labelEl = btn.querySelector('.lt-composer-topic-label');
        if (labelEl && labelEl.textContent !== topicName) {
          labelEl.textContent = topicName;
        }
        if (btn.getAttribute('aria-label') !== ariaLabel) {
          btn.setAttribute('aria-label', ariaLabel);
        }
        if (btn.getAttribute('title') !== topicName) {
          btn.setAttribute('title', topicName);
        }
      }

      const refAfter = anchor.afterEl && anchor.afterEl.parentNode === anchor.container ? anchor.afterEl : null;
      const targetNext = refAfter ? refAfter.nextSibling : null;
      if (btn.parentNode !== anchor.container || (refAfter && btn.previousSibling !== refAfter)) {
        if (targetNext && targetNext !== btn) {
          anchor.container.insertBefore(btn, targetNext);
        } else if (!targetNext) {
          anchor.container.appendChild(btn);
        }
      }
    }

    function startNewConversationInTopic(topicNode) {
      if (!topicNode?.id) return;
      const scope = topicNode.scope === 'conversations' ? 'conversations' : 'projects';
      const projectId = scope === 'projects' ? topicNode.projectId || '' : '';
      const initialActiveCid = host.getActiveCascadeId();
      pendingNewConvTopic = {
        topicId: topicNode.id,
        scope,
        projectId,
        baselineConvIds: new Set(currentCatalog.allConvIds),
        initialActiveCid,
        seenDraftRoute: !initialActiveCid,
        seenMatchedAnchor: false,
        detectedNewCid: '',
        detectedAt: 0,
        createdAt: Date.now(),
      };
      host.navigateToNewConversation(projectId);
      if (navRenderTimer) clearTimeout(navRenderTimer);
      navRenderTimer = setTimeout(() => {
        navRenderTimer = 0;
        scheduleRender(false);
      }, 60);
    }

    function reconcilePendingNewConvTopic(activeCid) {
      if (!pendingNewConvTopic) return;
      const pending = pendingNewConvTopic;
      const now = Date.now();
      if (now - pending.createdAt > 30 * 60 * 1000 || !Engine.locateTopic(state, pending.topicId)) {
        pendingNewConvTopic = null;
        return;
      }
      if (!activeCid) {
        pending.seenDraftRoute = true;
        return;
      }
      if (pending.baselineConvIds.has(activeCid)) {
        if (pending.seenDraftRoute || activeCid !== pending.initialActiveCid) {
          pendingNewConvTopic = null;
        }
        return;
      }

      const conv = currentCatalog.conversations.find((c) => c.cascadeId === activeCid);
      if (!conv) return;

      const convProjectId = conv.projectId || '';
      const matched =
        pending.scope === 'projects'
          ? convProjectId === pending.projectId
          : !convProjectId;

      if (!matched) {
        if (pending.scope === 'projects' && !convProjectId) {
          if (pending.detectedNewCid !== activeCid) {
            pending.detectedNewCid = activeCid;
            pending.detectedAt = now;
            return;
          }
          if (now - pending.detectedAt < 2500) return;
        }
        pendingNewConvTopic = null;
        return;
      }

      pendingNewConvTopic = null;
      dispatchPatch(
        {
          type: 'assignConvToTopic',
          scope: pending.scope,
          projectId: pending.projectId,
          convId: activeCid,
          topicId: pending.topicId,
          expandTarget: true,
        },
        { skipRender: true }
      );
      if (pending.scope === 'projects' && pending.projectId) {
        const spaceId = state.projectsScope.projectToSpace[pending.projectId] || '';
        dispatchPatch(
          {
            type: 'expandPath',
            scope: pending.scope,
            spaceId,
            projectId: pending.projectId,
            topicId: pending.topicId,
            clearManualUnread: false,
          },
          { skipRender: true }
        );
      }
    }

    function handleDeleteTopicOnly(topicNode) {
      dispatchPatch({ type: 'deleteTopic', topicId: topicNode.id, removeContainedConvs: false });
      toast.show(tr('toast.topicDeleted', { name: topicNode.name }));
    }

    function handleDeleteTopicAll(topicNode) {
      const convs = getAllConvsInTopic(topicNode);
      const running = convs.filter((c) => c.running);
      if (running.length > 0) {
        Ui.openRunningBlockedModal(doc, {
          title: tr('dialog.runningBlockedTitle'),
          message: tr('dialog.runningBlockedDesc', { count: running.length }),
          runningTitles: running.map((c) => c.title || c.cascadeId),
          stopLabel: tr('dialog.stopAllRunningBtn'),
          closeLabel: tr('common.close'),
          onStopAll: async () => {
            await Promise.all(running.map((c) => host.stopConversation(c.cascadeId)));
            toast.show(tr('toast.stoppedRunning', { count: running.length }));
            scheduleRender(true);
          },
        });
        return;
      }

      Ui.openConfirmModal(doc, {
        title: tr('dialog.deleteAllTopicTitle'),
        message: tr('dialog.deleteAllTopicDesc', { name: topicNode.name, convCount: convs.length }),
        confirmLabel: tr('action.deleteAll'),
        cancelLabel: tr('common.cancel'),
        danger: true,
        onConfirm: async () => {
          for (const c of convs) {
            await host.deleteConversation(c.cascadeId);
          }
          dispatchPatch({ type: 'deleteTopic', topicId: topicNode.id, removeContainedConvs: true });
          toast.show(tr('toast.topicDeletedAll', { name: topicNode.name }));
        },
      });
    }

    function isNodeConnected(node) {
      if (!node) return false;
      if (typeof node.isConnected === 'boolean') return node.isConnected;
      let cur = node;
      while (cur) {
        if (cur === doc.body || cur === doc.documentElement || cur === doc) return true;
        cur = cur.parentNode;
      }
      return false;
    }

    function resolveLiveConvRow(cid, rowEl, fromActiveZone = false) {
      if (rowEl && isNodeConnected(rowEl)) return rowEl;
      if (!cid) return null;
      const escaped = String(cid).replace(/"/g, '\\"');
      const sel = `.lt-row-conv[data-lt-id="${escaped}"]`;
      const primaryRoot = doc.getElementById?.(fromActiveZone ? ACTIVE_ROOT_ID : ROOT_ID);
      const fallbackRoot = doc.getElementById?.(fromActiveZone ? ROOT_ID : ACTIVE_ROOT_ID);
      return primaryRoot?.querySelector?.(sel) || fallbackRoot?.querySelector?.(sel) || doc.querySelector?.(sel) || null;
    }

    function startInlineRenameConv(conv, rowEl, { fromActiveZone = false } = {}) {
      if (navRenderTimer) {
        clearTimeout(navRenderTimer);
        navRenderTimer = 0;
      }
      const targetRow = resolveLiveConvRow(conv?.cascadeId, rowEl, fromActiveZone);
      if (!targetRow || targetRow.getAttribute('data-editing') === '1' || editingKey === conv?.cascadeId) return;
      targetRow.setAttribute('data-editing', '1');
      editingKey = conv.cascadeId;
      const inp = Ui.el(doc, 'input', 'lt-inline-input no-focus-ring', null, { type: 'text', maxlength: '200' });
      inp.value = conv.title || '';
      const editChildren = [];
      if (conv.sticked && !fromActiveZone && !conv.pinned) {
        editChildren.push(
          Ui.el(doc, 'span', 'lt-stick-icon', null, { title: tr('action.stick') }, [Ui.makeIcon(doc, 'stickFilled', 13)])
        );
      }
      if (conv.pinned && !fromActiveZone) {
        editChildren.push(Ui.el(doc, 'span', 'lt-icon', null, null, [Ui.makeIcon(doc, 'pin', 13)]));
      }
      editChildren.push(inp);
      const box = Ui.el(doc, 'div', 'lt-inline-edit', null, null, editChildren);
      targetRow.appendChild(box);
      let finished = false;
      let userInteractedOutside = false;
      let focusRetryTimer = 0;
      const focusGuardUntil = Date.now() + INLINE_FOCUS_GUARD_MS;

      const focusAndSelect = () => {
        if (finished) return;
        try {
          inp.focus?.();
          inp.select?.();
        } catch {}
      };

      const onOutsidePointerDown = (e) => {
        if (finished) return;
        const t = e?.target;
        if (!t || !box.contains?.(t)) {
          userInteractedOutside = true;
        }
      };
      doc.addEventListener?.('pointerdown', onOutsidePointerDown, true);

      const finish = (commit) => {
        if (finished) return;
        finished = true;
        if (focusRetryTimer) {
          clearTimeout(focusRetryTimer);
          focusRetryTimer = 0;
        }
        doc.removeEventListener?.('pointerdown', onOutsidePointerDown, true);
        box.remove();
        targetRow.removeAttribute('data-editing');
        editingKey = '';
        const nextTitle = String(inp.value || '').trim();
        if (commit && nextTitle && nextTitle !== conv.title) {
          const renamePromise = host.renameConversation(conv.cascadeId, nextTitle);
          scheduleRender(true);
          renamePromise.then(() => scheduleRender(true));
        } else {
          scheduleRender(true);
        }
      };
      inp.addEventListener('pointerdown', (e) => e.stopPropagation());
      inp.addEventListener('click', (e) => e.stopPropagation());
      inp.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Tab') {
          userInteractedOutside = true;
        } else if (e.key === 'Enter') {
          e.preventDefault();
          finish(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finish(false);
        }
      });
      inp.addEventListener('blur', () => {
        if (finished) return;
        if (!userInteractedOutside && Date.now() < focusGuardUntil) {
          if (focusRetryTimer) clearTimeout(focusRetryTimer);
          focusRetryTimer = setTimeout(() => {
            focusRetryTimer = 0;
            if (!finished && !userInteractedOutside) focusAndSelect();
          }, 0);
          return;
        }
        finish(true);
      });
      // 同步立即聚焦并全选，保留用户手势上下文；下一 tick 再兜底一次防止菜单关闭/路由切焦抢走焦点
      focusAndSelect();
      focusRetryTimer = setTimeout(() => {
        focusRetryTimer = 0;
        if (!finished && !userInteractedOutside && doc.activeElement !== inp) {
          focusAndSelect();
        }
      }, 0);
    }

    function clearParentManualUnreadOnChildClick({ spaceId = '', projectId = '', topicId = '' }) {
      // 双轨未读规则：已展开状态下点击容器内任意子项时清除容器手动未读
      if (topicId) {
        const found = Engine.locateTopic(state, topicId);
        if (found && !found.topic.collapsed && found.topic.manualUnread) {
          dispatchPatch({ type: 'setManualUnread', targetType: 'topic', id: topicId, unread: false });
        }
      }
      if (projectId) {
        const pm = state.projectsScope.projectMeta[projectId];
        if (pm && !pm.collapsed && pm.manualUnread) {
          dispatchPatch({ type: 'setManualUnread', targetType: 'project', id: projectId, unread: false });
        }
      }
      if (spaceId) {
        const sp = state.projectsScope.spaces.find((s) => s.id === spaceId);
        if (sp && !sp.collapsed && sp.manualUnread) {
          dispatchPatch({ type: 'setManualUnread', targetType: 'space', id: spaceId, unread: false });
        }
      }
    }

    function openConversationAndLocate(conv, { fromActiveZone = false, spaceId = '', projectId = '', topicId = '' } = {}) {
      if (!conv?.cascadeId) return;
      clearPendingNewConvTopic();
      host.navigateToConversation(conv.cascadeId);
      if (fromActiveZone) {
        // 活跃对话区点击：同步打开对话并自动展开下方所属层级定位（行为与手动展开一致）
        const scope = conv.projectId ? 'projects' : 'conversations';
        const resolvedSpaceId = conv.projectId ? state.projectsScope.projectToSpace[conv.projectId] || '' : '';
        const bucket = scope === 'conversations' ? state.conversationsScope : state.projectsScope;
        const resolvedTopicId = bucket.convToTopic[conv.cascadeId] || '';
        pendingLocateCid = conv.cascadeId;
        dispatchPatch({
          type: 'expandPath',
          scope,
          spaceId: resolvedSpaceId,
          projectId: conv.projectId || '',
          topicId: resolvedTopicId,
          clearManualUnread: true,
        });
      } else {
        clearParentManualUnreadOnChildClick({ spaceId, projectId, topicId });
      }
      if (navRenderTimer) clearTimeout(navRenderTimer);
      navRenderTimer = setTimeout(() => {
        navRenderTimer = 0;
        scheduleRender(true);
      }, 40);
    }

    // === 各类弹出菜单构造（严格按 DESIGN.md 菜单顺位、分割线与术语） ===

    function openSpaceMenu(spaceNode, anchor, rowEl) {
      menu.open(
        anchor,
        [
          { icon: 'edit', label: tr('action.rename'), onClick: () => promptRenameSpace(spaceNode) },
          {
            icon: 'stick',
            label: spaceNode.sticked ? tr('action.unstick') : tr('action.stick'),
            onClick: () => dispatchPatch({ type: 'toggleStick', targetType: 'space', id: spaceNode.id }),
          },
          {
            icon: 'graph',
            label: tr('action.viewGraph'),
            onClick: () => openGraph({ kind: 'domain', spaceId: spaceNode.id }),
          },
          { sep: true },
          {
            icon: 'trash',
            label: tr('action.delete'),
            danger: true,
            submenu: [
              { label: tr('action.deleteSpace'), onClick: () => handleDeleteSpaceOnly(spaceNode) },
              {
                label: tr('action.deleteAll'),
                danger: true,
                onClick: () => handleDeleteSpaceAll(spaceNode),
              },
            ],
          },
        ],
        rowEl
      );
    }

    function openProjectMenu(projNode, anchor, rowEl) {
      const cbs = host.getNativeProjectCallbacks(projNode.id);
      const spaceSubItems =
        state.projectsScope.spaces.length === 0
          ? [{ empty: tr('action.noSpaces') }]
          : state.projectsScope.spaces.map((sp) => ({
              label: sp.name,
              checked: projNode.spaceId === sp.id,
              onClick: () => {
                dispatchPatch({
                  type: 'assignProjectToSpace',
                  projectId: projNode.id,
                  spaceId: sp.id,
                  expandTarget: true,
                });
                toast.show(tr('toast.movedTo', { name: sp.name }));
              },
            }));
      spaceSubItems.push(
        { sep: true },
        { icon: 'plus', label: tr('action.newSpace'), onClick: () => promptCreateSpace(projNode.id) }
      );

      const projPinned = Boolean(projNode.pinned || host.isProjectPinned?.(projNode.id));
      const items = [
        {
          icon: projPinned ? 'unpin' : 'pin',
          label: projPinned ? tr('action.unpinProject') : tr('action.pinProject'),
          onClick: () =>
            Promise.resolve(host.togglePinProject?.(projNode.id, !projPinned)).then((r) => {
              if (r && r.ok === false) toast.show(tr('toast.actionFailed'));
              scheduleRender(true);
            }),
        },
        {
          icon: 'stick',
          label: projNode.sticked ? tr('action.unstick') : tr('action.stick'),
          onClick: () => dispatchPatch({ type: 'toggleStick', targetType: 'project', id: projNode.id }),
        },
        {
          icon: 'graph',
          label: tr('action.viewGraph'),
          onClick: () => openGraph({ kind: 'core', projectId: projNode.id }),
        },
        {
          icon: 'copy',
          label: tr('action.copyProjectName'),
          onClick: () => {
            if (cbs?.onCopyClick) cbs.onCopyClick();
            else if (host.copyText(projNode.name)) toast.show(tr('toast.copied'));
          },
        },
      ];
      if (cbs?.onSettingsClick) {
        items.push({ icon: 'settings', label: tr('action.projectSettings'), onClick: () => cbs.onSettingsClick() });
      }
      if (cbs?.onRevealClick) {
        items.push({ icon: 'external', label: tr('action.revealInExplorer'), onClick: () => cbs.onRevealClick() });
      }

      // 空间移入/移出：包在两条分割线之间，排在「删除」上方；不可用时自动隐藏「移出」
      items.push({ sep: true }, { icon: 'move', label: tr('action.moveToSpace'), submenu: spaceSubItems });
      if (projNode.spaceId) {
        items.push({
          icon: 'remove',
          label: tr('action.removeFromSpace'),
          onClick: () => {
            dispatchPatch({ type: 'assignProjectToSpace', projectId: projNode.id, spaceId: null });
            toast.show(tr('toast.removedFrom', { name: tr('placeholder.space') }));
          },
        });
      }
      items.push(
        { sep: true },
        {
          icon: 'trash',
          label: tr('action.deleteProject'),
          danger: true,
          onClick: () => {
            Ui.openConfirmModal(doc, {
              title: tr('dialog.deleteProjectTitle'),
              message: tr('dialog.deleteProjectDesc', { name: projNode.name }),
              confirmLabel: tr('action.deleteProject'),
              cancelLabel: tr('common.cancel'),
              danger: true,
              onConfirm: async () => {
                await host.removeProjectRecord(projNode.id);
                scheduleRender(true);
              },
            });
          },
        }
      );

      menu.open(anchor, items, rowEl);
    }

    function openTopicMenu(topicNode, anchor, rowEl) {
      menu.open(
        anchor,
        [
          { icon: 'edit', label: tr('action.rename'), onClick: () => promptRenameTopic(topicNode) },
          {
            icon: 'stick',
            label: topicNode.sticked ? tr('action.unstick') : tr('action.stick'),
            onClick: () => dispatchPatch({ type: 'toggleStick', targetType: 'topic', id: topicNode.id }),
          },
          {
            icon: topicNode.manualUnread ? 'read' : 'unread',
            label: topicNode.manualUnread ? tr('action.topicMarkRead') : tr('action.topicMarkUnread'),
            onClick: () =>
              dispatchPatch({
                type: 'setManualUnread',
                targetType: 'topic',
                id: topicNode.id,
                unread: !topicNode.manualUnread,
              }),
          },
          { sep: true },
          { icon: 'archive', label: tr('action.archive'), onClick: () => handleArchiveTopic(topicNode) },
          {
            icon: 'trash',
            label: tr('action.delete'),
            danger: true,
            submenu: [
              { label: tr('action.deleteTopic'), onClick: () => handleDeleteTopicOnly(topicNode) },
              {
                label: tr('action.deleteAll'),
                danger: true,
                onClick: () => handleDeleteTopicAll(topicNode),
              },
            ],
          },
        ],
        rowEl
      );
    }

    function resolveConvAffiliation(conv, { scope = '', projectId = '', topicId = '' } = {}) {
      const resolvedProjectId = String(projectId || conv?.projectId || '').trim();
      const resolvedScope = scope || (resolvedProjectId ? 'projects' : 'conversations');
      const proj = resolvedProjectId ? currentCatalog.projects.find((p) => p.id === resolvedProjectId) : null;
      const projectName = proj ? String(proj.name || '').trim() : '';
      const bucket = resolvedScope === 'conversations' ? state.conversationsScope : state.projectsScope;
      const resolvedTopicId = String(topicId || (conv?.cascadeId ? bucket?.convToTopic?.[conv.cascadeId] : '') || '').trim();
      const topicPool =
        resolvedScope === 'conversations'
          ? state.conversationsScope.topics
          : state.projectsScope.topicsByProject[resolvedProjectId] || [];
      const topicObj = resolvedTopicId ? topicPool.find((t) => t.id === resolvedTopicId && !t.hidden) : null;
      const topicName = topicObj ? String(topicObj.name || '').trim() : '';
      return {
        scope: resolvedScope,
        projectId: resolvedProjectId,
        projectName,
        topicId: topicObj ? topicObj.id : resolvedTopicId,
        topicName,
      };
    }

    function buildConvHoverPayload(ctx) {
      if (!ctx || !ctx.conv) return null;
      const { conv } = ctx;
      const aff = resolveConvAffiliation(conv, ctx);
      const resolvedLocale = I18n.normalizeLocale(settings.locale || 'auto', host.detectHostLocale());
      const formattedTime = conv.updatedAt
        ? Ui.formatHoverDateTime(conv.updatedAt, resolvedLocale, tr('common.now'))
        : '';
      return {
        title: conv.title || tr('common.untitled'),
        projectName: aff.projectName,
        topicName: aff.topicName,
        updatedText: formattedTime ? tr('hover.updatedAt', { time: formattedTime }) : '',
      };
    }

    function openSidebarCustomizeMenu(anchorEl) {
      const items = [
        {
          icon: 'settings',
          label: tr('menu.latticeSidebarSettings'),
          onClick: () => {
            host.openLatticeSettings?.({ httpPort: sidecarHttpPort, settingsUrl: boot.settingsUrl || '' });
          },
        },
        { sep: true },
        {
          type: 'switch',
          label: tr('menu.showArchived'),
          getChecked: () => Boolean(settings.showArchived || settings.onlyArchived),
          onToggle: (next) => {
            updateSettings(
              next ? { showArchived: true } : { showArchived: false, onlyArchived: false },
              { allowWhileMenuOpen: true }
            );
          },
        },
        {
          type: 'switch',
          label: tr('menu.onlyArchived'),
          getChecked: () => Boolean(settings.onlyArchived),
          onToggle: (next) => {
            updateSettings(
              next ? { showArchived: true, onlyArchived: true } : { onlyArchived: false },
              { allowWhileMenuOpen: true }
            );
          },
        },
      ];
      menu.open(anchorEl, items, null, { mode: 'below' });
    }

    function openConvMenu(conv, anchor, rowEl, { scope = 'projects', projectId = '', topicId = '', fromActiveZone = false, fromGraph = false } = {}) {
      hoverCard.hide();
      const aff = resolveConvAffiliation(conv, { scope, projectId, topicId });
      const resolvedScope = aff.scope;
      const resolvedProjectId = aff.projectId;
      const resolvedTopicId = aff.topicId;

      const sameScopeTopics =
        resolvedScope === 'conversations'
          ? state.conversationsScope.topics.filter((t) => !t.hidden)
          : (state.projectsScope.topicsByProject[resolvedProjectId] || []).filter((t) => !t.hidden);

      const topicSubItems =
        sameScopeTopics.length === 0
          ? [{ empty: tr('action.noTopics') }]
          : sameScopeTopics.map((tp) => ({
              label: tp.name,
              checked: resolvedTopicId === tp.id,
              onClick: () => {
                dispatchPatch({
                  type: 'assignConvToTopic',
                  scope: resolvedScope,
                  projectId: resolvedProjectId,
                  convId: conv.cascadeId,
                  topicId: tp.id,
                  expandTarget: true,
                });
                toast.show(tr('toast.movedTo', { name: tp.name }));
              },
            }));
      topicSubItems.push(
        { sep: true },
        {
          icon: 'plus',
          label: tr('action.newTopic'),
          onClick: () => promptCreateTopic(resolvedScope, resolvedProjectId, conv.cascadeId),
        }
      );

      const pinConvShortcut = host.getCommandShortcut?.(['pinConversation', 'togglePinConversation', 'pinConvo'], 'Alt+Shift+P') || 'Alt+Shift+P';
      const splitRightShortcut = host.getCommandShortcut?.(['splitConvoHorizontal', 'splitConversationRight'], 'Ctrl+D') || 'Ctrl+D';
      const splitDownShortcut = host.getCommandShortcut?.(['splitConvoVertical', 'splitConversationDown'], 'Ctrl+Shift+D') || 'Ctrl+Shift+D';
      const archiveShortcut = host.getCommandShortcut?.(['archiveConversation', 'archiveConvo'], 'Ctrl+Alt+A') || 'Ctrl+Alt+A';

      const pinSubItems = [
        {
          label: conv.pinned ? tr('action.unpinThisConversation') : tr('action.pinThisConversation'),
          shortcut: pinConvShortcut,
          onClick: () => host.togglePinConversation(conv.cascadeId, !conv.pinned).then(() => scheduleRender(true)),
        },
      ];
      if (resolvedProjectId) {
        const projPinned = Boolean(host.isProjectPinned?.(resolvedProjectId));
        pinSubItems.push({
          label: projPinned ? tr('action.unpinEntireProject') : tr('action.pinEntireProject'),
          onClick: () =>
            Promise.resolve(host.togglePinProject?.(resolvedProjectId, !projPinned)).then((r) => {
              if (r && r.ok === false) toast.show(tr('toast.actionFailed'));
              scheduleRender(true);
            }),
        });
      }

      const copySubItems = [
        {
          label: tr('action.copyConvName'),
          onClick: () => {
            if (host.copyText(conv.title || '')) toast.show(tr('toast.copied'));
          },
        },
        {
          label: tr('action.copyConvId'),
          onClick: () => {
            if (host.copyText(conv.cascadeId)) toast.show(tr('toast.copied'));
          },
        },
      ];
      if (aff.topicName) {
        copySubItems.push({
          label: tr('action.copyTopicName'),
          onClick: () => {
            if (host.copyText(aff.topicName)) toast.show(tr('toast.copied'));
          },
        });
      }
      if (aff.projectName) {
        copySubItems.push({
          label: tr('action.copyProjectNameItem'),
          onClick: () => {
            if (host.copyText(aff.projectName)) toast.show(tr('toast.copied'));
          },
        });
      }

      const items = [
        {
          icon: 'edit',
          label: tr('action.rename'),
          onClick: () => {
            if (fromGraph) {
              Ui.openNameModal(doc, {
                title: tr('dialog.renameConvTitle'),
                initialValue: conv.title || '',
                placeholder: tr('dialog.namePlaceholder'),
                confirmLabel: tr('common.save'),
                cancelLabel: tr('common.cancel'),
                emptyError: tr('dialog.nameEmptyError'),
                onSubmit: (val) => {
                  host.renameConversation(conv.cascadeId, val).then(() => scheduleRender(true));
                },
              });
            } else {
              startInlineRenameConv(conv, rowEl, { fromActiveZone });
            }
          },
        },
        {
          icon: conv.pinned ? 'unpin' : 'pin',
          label: tr('action.pin'),
          submenu: pinSubItems,
        },
      ];
      if (!conv.pinned) {
        items.push({
          icon: 'stick',
          label: conv.sticked ? tr('action.unstick') : tr('action.stick'),
          onClick: () =>
            dispatchPatch({
              type: 'toggleStick',
              targetType: 'conv',
              scope: resolvedScope,
              projectId: resolvedProjectId,
              id: conv.cascadeId,
            }),
        });
      }
      items.push(
        {
          icon: conv.unread ? 'read' : 'unread',
          label: conv.unread ? tr('action.convMarkRead') : tr('action.convMarkUnread'),
          onClick: () => {
            const p = host.setConversationUnread(conv.cascadeId, !conv.unread);
            scheduleRender(true);
            p.then(() => scheduleRender(true));
          },
        },
        { sep: true },
        {
          icon: 'copy',
          label: tr('action.copy'),
          submenu: copySubItems,
        },
        {
          icon: 'fork',
          label: tr('action.fork'),
          submenu: [
            {
              label: tr('action.forkInCurrentFolder'),
              onClick: () =>
                Promise.resolve(host.forkConversation?.(conv.cascadeId, 'currentFolder')).then((r) => {
                  if (r && r.ok === false) toast.show(tr('toast.actionFailed'));
                  else scheduleRender(true);
                }),
            },
          ],
        },
        {
          icon: 'split',
          label: tr('action.split'),
          submenu: [
            { label: tr('action.splitRight'), shortcut: splitRightShortcut, onClick: () => host.splitConversation(conv.cascadeId, 'right') },
            { label: tr('action.splitDown'), shortcut: splitDownShortcut, onClick: () => host.splitConversation(conv.cascadeId, 'down') },
            {
              label: tr('action.replaceWithNew'),
              onClick: () =>
                Promise.resolve(host.replaceConversationWithNew?.(conv.cascadeId, resolvedProjectId)).then((r) => {
                  if (r && r.ok === false) toast.show(tr('toast.actionFailed'));
                  else scheduleRender(true);
                }),
            },
          ],
        }
      );
      if (conv.running) {
        items.push({
          icon: 'stop',
          label: tr('action.stopRunning'),
          onClick: async () => {
            const r = await host.stopConversation(conv.cascadeId);
            if (r && r.ok === false) toast.show(tr('toast.actionFailed'));
            scheduleRender(true);
          },
        });
      }

      // 主题移入/移出：包在两条分割线之间，排在「归档 / 删除」上方；不可用时隐藏「移出」
      if (!conv.pinned) {
        items.push({ sep: true }, { icon: 'move', label: tr('action.moveToTopic'), submenu: topicSubItems });
        if (resolvedTopicId) {
          items.push({
            icon: 'remove',
            label: tr('action.removeFromTopic'),
            onClick: () => {
              dispatchPatch({
                type: 'assignConvToTopic',
                scope: resolvedScope,
                projectId: resolvedProjectId,
                convId: conv.cascadeId,
                topicId: null,
              });
              toast.show(tr('toast.removedFrom', { name: tr('placeholder.topic') }));
            },
          });
        }
      }

      items.push(
        { sep: true },
        conv.archived
          ? {
              icon: 'unarchive',
              label: tr('action.unarchive'),
              onClick: async () => {
                const r = await host.unarchiveConversation(conv.cascadeId);
                if (r.ok) {
                  toast.show(tr('toast.unarchivedConv', { name: conv.title || tr('common.untitled') }));
                  scheduleRender(true);
                }
              },
            }
          : {
              icon: 'archive',
              label: tr('action.archive'),
              shortcut: archiveShortcut,
              onClick: async () => {
                const r = await host.archiveConversation(conv.cascadeId);
                if (r.ok) {
                  toast.show(tr('toast.archivedConv', { name: conv.title || tr('common.untitled') }), {
                    actionLabel: tr('common.undo'),
                    onAction: () => host.unarchiveConversation(conv.cascadeId).then(() => scheduleRender(true)),
                  });
                  scheduleRender(true);
                }
              },
            },
        {
          icon: 'trash',
          label: tr('action.deleteConversation'),
          onClick: () => {
            Ui.openConfirmModal(doc, {
              title: tr('dialog.deleteConvTitle'),
              message: tr('dialog.deleteConvDesc', { name: conv.title || tr('common.untitled') }),
              confirmLabel: tr('action.deleteConversation'),
              cancelLabel: tr('common.cancel'),
              danger: true,
              onConfirm: () => host.deleteConversation(conv.cascadeId).then(() => scheduleRender(true)),
            });
          },
        }
      );

      menu.open(anchor, items, rowEl);
    }

    // === 动效装饰辅助（原地差量同步，避免重复挂载重置动画相位） ===

    function setAttrIfChanged(el, name, val) {
      if (val === null || val === undefined) {
        if (el.getAttribute(name) !== null) el.removeAttribute(name);
        return;
      }
      const next = String(val);
      if (el.getAttribute(name) !== next) el.setAttribute(name, next);
    }

    function setTextIfChanged(el, text) {
      const next = String(text ?? '');
      if (el.textContent !== next) el.textContent = next;
    }

    function syncChildOrder(parent, desiredChildren) {
      const desiredSet = new Set(desiredChildren);
      const current = Array.from(parent.children || []);
      for (const ch of current) {
        if (!desiredSet.has(ch)) ch.remove();
      }
      const canMoveBefore = typeof parent.moveBefore === 'function';
      for (let i = 0; i < desiredChildren.length; i++) {
        const target = desiredChildren[i];
        const curAtIndex = parent.children?.[i];
        if (curAtIndex === target) continue;
        if (canMoveBefore && target.parentNode === parent) {
          parent.moveBefore(target, curAtIndex || null);
        } else if (curAtIndex) {
          parent.insertBefore(target, curAtIndex);
        } else {
          parent.appendChild(target);
        }
      }
    }

    // === 自动排序上浮移动动效（FLIP：活跃置顶 / Stick / Pin） ===

    const SORT_ANIM_CLASSES = ['lt-sort-float-up', 'lt-sort-shift', 'lt-sort-float-enter'];

    function canPlaySortAnimation() {
      if (destroyed || suppressNextSortAnim || doc.hidden) return false;
      if (doc.documentElement?.getAttribute?.('data-lattice-motion-paused') === '1') return false;
      try {
        if (win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return false;
      } catch {}
      return true;
    }

    function clearSortAnimState(el) {
      if (!el) return;
      if (el.__ltSortAnimTimer) {
        clearTimeout(el.__ltSortAnimTimer);
        el.__ltSortAnimTimer = 0;
      }
      if (el.__ltSortAnimEndHandler) {
        el.removeEventListener?.('animationend', el.__ltSortAnimEndHandler);
        el.__ltSortAnimEndHandler = null;
      }
      if (el.classList) {
        for (const cls of SORT_ANIM_CLASSES) el.classList.remove(cls);
      }
      if (el.style) {
        el.style.removeProperty?.('--lt-float-dy');
        el.style.removeProperty?.('--lt-float-dur');
        el.style.removeProperty?.('--lt-float-tilt');
        if (typeof el.style.removeProperty !== 'function') {
          delete el.style['--lt-float-dy'];
          delete el.style['--lt-float-dur'];
          delete el.style['--lt-float-tilt'];
        }
      }
    }

    function triggerSortAnim(el, cls, dyPx, durationMs, tiltDeg = 0) {
      if (!el || !el.classList) return;
      clearSortAnimState(el);
      if (el.style) {
        const dyVal = `${Math.round(dyPx * 10) / 10}px`;
        const durVal = `${Math.round(durationMs)}ms`;
        const tiltVal = `${Math.round(tiltDeg * 100) / 100}deg`;
        if (typeof el.style.setProperty === 'function') {
          el.style.setProperty('--lt-float-dy', dyVal);
          el.style.setProperty('--lt-float-dur', durVal);
          el.style.setProperty('--lt-float-tilt', tiltVal);
        } else {
          el.style['--lt-float-dy'] = dyVal;
          el.style['--lt-float-dur'] = durVal;
          el.style['--lt-float-tilt'] = tiltVal;
        }
      }
      // 触发重排以支持连续快速排序时重新播放同一关键帧动画
      void el.offsetWidth;
      el.classList.add(cls);
      const cleanup = (ev) => {
        if (ev && ev.target && ev.target !== el) return;
        clearSortAnimState(el);
      };
      el.__ltSortAnimEndHandler = cleanup;
      el.addEventListener?.('animationend', cleanup);
      const timer = setTimeout(() => {
        clearSortAnimState(el);
      }, durationMs + 60);
      timer?.unref?.();
      el.__ltSortAnimTimer = timer;
    }

    function readElementRect(el) {
      if (!el || typeof el.getBoundingClientRect !== 'function') return null;
      const rect = el.getBoundingClientRect();
      if (!rect || typeof rect.top !== 'number') return null;
      if (typeof rect.height === 'number' && rect.height <= 0) return null;
      return rect;
    }

    function captureActiveSortSnapshot(bodyEl) {
      const map = new Map();
      if (!bodyEl || bodyEl.getAttribute?.('hidden') !== null) return map;
      const children = Array.from(bodyEl.children || []);
      let idx = 0;
      for (const ch of children) {
        if (!ch || ch.getAttribute?.('data-lt-kind') !== 'conv' || ch.getAttribute?.('data-lt-exiting') === '1') continue;
        const cid = ch.getAttribute('data-lt-id');
        if (!cid) continue;
        const rect = readElementRect(ch);
        if (rect) {
          map.set(`active:${cid}`, { el: ch, parentKey: 'active', index: idx, top: rect.top });
        }
        idx += 1;
      }
      return map;
    }

    function captureMainSortSnapshot(rootEl) {
      const map = new Map();
      if (!rootEl) return map;
      const walkList = (containerEl, parentKey) => {
        if (!containerEl || containerEl.getAttribute?.('hidden') !== null) return;
        const children = Array.from(containerEl.children || []);
        let idx = 0;
        for (const ch of children) {
          if (!ch) continue;
          const nodeKey = ch.getAttribute?.('data-lt-node-key');
          if (nodeKey) {
            const rect = readElementRect(ch);
            if (rect) {
              map.set(nodeKey, { el: ch, parentKey, index: idx, top: rect.top });
            }
            idx += 1;
            const nested = Array.from(ch.children || []).find((sub) =>
              String(sub.className || '').split(/\s+/).includes('lt-children')
            );
            if (nested) walkList(nested, `children:${nodeKey}`);
            continue;
          }
          if (ch.getAttribute?.('data-lt-kind') === 'conv') {
            const cid = ch.getAttribute('data-lt-id');
            if (cid) {
              const rect = readElementRect(ch);
              if (rect) {
                map.set(`conv:${cid}`, { el: ch, parentKey, index: idx, top: rect.top });
              }
              idx += 1;
            }
          }
        }
      };

      for (const sec of Array.from(rootEl.children || [])) {
        const secName = sec?.getAttribute?.('data-lt-section');
        if (!secName) continue;
        const body = Array.from(sec.children || []).find((sub) =>
          String(sub.className || '').split(/\s+/).includes('lt-section-body')
        );
        if (body) walkList(body, `section:${secName}`);
      }
      return map;
    }

    function clearSortSnapshotAnimStates(snapshotMap) {
      if (!snapshotMap) return;
      for (const item of snapshotMap.values()) {
        if (item?.el?.__ltSortAnimTimer) {
          clearSortAnimState(item.el);
        }
      }
    }

    function applySortFloatAnimations(prevMap, nextMap, { enterParentKeys = null, allowEnter = false } = {}) {
      if (!nextMap || nextMap.size === 0) return;
      if ((!prevMap || prevMap.size === 0) && !allowEnter) return;
      if (!canPlaySortAnimation()) return;

      for (const [key, next] of nextMap.entries()) {
        const prev = prevMap?.get(key);
        if (prev) {
          const rawDy = prev.top - next.top;
          if (prev.parentKey === next.parentKey) {
            if (prev.index === next.index) continue;
            if (Math.abs(rawDy) < 2) continue;
            if (next.index < prev.index && rawDy > 0) {
              const dy = Math.min(rawDy, 260);
              const dur = Math.max(420, Math.min(600, 380 + dy * 0.68));
              const tilt = Math.min(4.4, Math.max(2.6, 2.3 + dy * 0.012));
              triggerSortAnim(next.el, 'lt-sort-float-up', dy, dur, tilt);
            } else if (next.index > prev.index && rawDy < 0) {
              const dy = Math.max(rawDy, -220);
              const dur = Math.max(380, Math.min(540, 340 + Math.abs(dy) * 0.58));
              const tilt = -Math.min(3.0, Math.max(1.8, 1.6 + Math.abs(dy) * 0.008));
              triggerSortAnim(next.el, 'lt-sort-shift', dy, dur, tilt);
            }
          } else if (next.parentKey === 'section:pinned' && rawDy > 4) {
            const dy = Math.min(rawDy, 260);
            const dur = Math.max(460, Math.min(640, 420 + dy * 0.72));
            const tilt = Math.min(4.6, Math.max(2.8, 2.5 + dy * 0.012));
            triggerSortAnim(next.el, 'lt-sort-float-up', dy, dur, tilt);
          } else if (prev.parentKey === 'section:pinned' && rawDy < -4) {
            const dy = Math.max(rawDy, -200);
            triggerSortAnim(next.el, 'lt-sort-shift', dy, 430, -2.2);
          }
        } else if (allowEnter && enterParentKeys && enterParentKeys.has(next.parentKey)) {
          triggerSortAnim(next.el, 'lt-sort-float-enter', 26, 480, 2.8);
        }
      }
    }

    const SHINE_RED_RAMP_MS = 5 * 60 * 1000;

    function computeRunningHeat(runningSince) {
      const startedAt = Number(runningSince) || 0;
      if (startedAt <= 0) return 0;
      const elapsed = Math.max(0, Date.now() - startedAt);
      return Math.max(0, Math.min(1, elapsed / SHINE_RED_RAMP_MS));
    }

    function syncRowIndicator(rowEl, metaEl, indicator, seedKey = '') {
      const nextStatus = indicator && indicator.status && indicator.status !== 'idle' ? indicator.status : 'idle';
      const nextHasRunning = Boolean(
        nextStatus === 'running' || (nextStatus === 'unread' && indicator?.hasRunning)
      );
      const nextSubtype =
        nextStatus === 'error_or_waiting'
          ? 'alert'
          : nextStatus === 'unread' && nextHasRunning
            ? 'unread_running'
            : '';
      const resolvedSeed =
        String(seedKey || rowEl?.getAttribute?.('data-lt-id') || rowEl?.getAttribute?.('data-lt-section') || 'row');
      const nextHeat = nextHasRunning ? computeRunningHeat(indicator?.runningSince) : 0;
      const nextRingTone = nextStatus === 'error_or_waiting' ? 'alert' : 'running';
      const needsRing = nextHasRunning || nextStatus === 'error_or_waiting';
      const nextDetailStatus =
        nextStatus === 'error_or_waiting'
          ? indicator?.subtype === 'error'
            ? 'error'
            : 'waiting'
          : nextStatus !== 'idle'
            ? nextStatus
            : '';
      const prev = rowEl.__ltIndicator || { status: 'idle', subtype: '', ringEl: null, dotEl: null };
      if (prev.status === nextStatus && prev.subtype === nextSubtype) {
        setAttrIfChanged(rowEl, 'data-lt-indicator-status', nextDetailStatus || null);
        if (needsRing && prev.ringEl) {
          Ui.updateShineRing?.(prev.ringEl, { seedKey: resolvedSeed, heat: nextHeat, tone: nextRingTone });
        }
        return;
      }

      const clearExitingRing = () => {
        if (rowEl.__ltExitRingTimer) {
          clearTimeout(rowEl.__ltExitRingTimer);
          rowEl.__ltExitRingTimer = 0;
        }
        if (rowEl.__ltExitRingEl) {
          rowEl.__ltExitRingEl.remove();
          rowEl.__ltExitRingEl = null;
        }
      };

      const wasRunning =
        (prev.status === 'running' || prev.subtype === 'unread_running') && Boolean(prev.ringEl);
      const hadDot = Boolean(prev.dotEl);
      let reusedRingEl = null;
      if (prev.ringEl) {
        if (needsRing) {
          // running <-> unread+running <-> error_or_waiting 之间原地复用流光节点，保持旋转连续性
          reusedRingEl = prev.ringEl;
          Ui.updateShineRing?.(reusedRingEl, { seedKey: resolvedSeed, heat: nextHeat, tone: nextRingTone });
        } else {
          // 切出流光态：播放向右收束退场动画，汇聚为右侧提醒光点
          clearExitingRing();
          const exitingRing = prev.ringEl;
          exitingRing.classList?.add('is-exiting');
          rowEl.__ltExitRingEl = exitingRing;
          const t = setTimeout(() => {
            if (rowEl.__ltExitRingEl === exitingRing) {
              rowEl.__ltExitRingEl = null;
              rowEl.__ltExitRingTimer = 0;
            }
            exitingRing.remove();
          }, 480);
          t?.unref?.();
          rowEl.__ltExitRingTimer = t;
        }
        prev.ringEl = null;
      }
      if (needsRing) {
        clearExitingRing();
      }
      if (prev.dotEl) {
        prev.dotEl.remove();
        prev.dotEl = null;
      }
      rowEl.classList?.remove('lt-indicator-error', 'lt-indicator-waiting');

      const next = { status: nextStatus, subtype: nextSubtype, ringEl: null, dotEl: null };
      if (nextStatus === 'running') {
        next.ringEl = reusedRingEl || Ui.buildShineRing(doc, { seedKey: resolvedSeed, heat: nextHeat, tone: 'running' });
        if (!reusedRingEl) {
          if (rowEl?.getAttribute?.('data-selected') === '1') {
            next.ringEl.classList?.add('is-entering');
            const ringRef = next.ringEl;
            const et = setTimeout(() => ringRef.classList?.remove('is-entering'), 460);
            et?.unref?.();
          }
          rowEl.appendChild(next.ringEl);
        }
        if (io) io.observe(rowEl);
      } else if (nextStatus === 'unread') {
        if (nextHasRunning) {
          next.ringEl = reusedRingEl || Ui.buildShineRing(doc, { seedKey: resolvedSeed, heat: nextHeat, tone: 'running' });
          if (!reusedRingEl) {
            rowEl.appendChild(next.ringEl);
          }
        }
        next.dotEl = Ui.buildGlowDot(doc, 'unread');
        if (wasRunning && !hadDot) {
          next.dotEl.classList?.add('is-converging');
          const dotRef = next.dotEl;
          const dt = setTimeout(() => dotRef.classList?.remove('is-converging'), 520);
          dt?.unref?.();
        }
        metaEl.appendChild(next.dotEl);
        if (io) io.observe(rowEl);
      } else if (nextStatus === 'error_or_waiting') {
        next.ringEl = reusedRingEl || Ui.buildShineRing(doc, { seedKey: resolvedSeed, heat: 0, tone: 'alert' });
        if (!reusedRingEl) {
          if (rowEl?.getAttribute?.('data-selected') === '1') {
            next.ringEl.classList?.add('is-entering');
            const ringRef = next.ringEl;
            const et = setTimeout(() => ringRef.classList?.remove('is-entering'), 460);
            et?.unref?.();
          }
          rowEl.appendChild(next.ringEl);
        }
        next.dotEl = Ui.buildGlowDot(doc, 'alert');
        if (wasRunning) {
          next.dotEl.classList?.add('is-converging');
          const dotRef = next.dotEl;
          const dt = setTimeout(() => dotRef.classList?.remove('is-converging'), 520);
          dt?.unref?.();
        }
        metaEl.appendChild(next.dotEl);
        if (io) io.observe(rowEl);
      } else {
        if (io) io.unobserve?.(rowEl);
        rowEl.removeAttribute('data-lattice-offscreen');
      }
      setAttrIfChanged(rowEl, 'data-lt-has-dot', next.dotEl ? '1' : null);
      setAttrIfChanged(rowEl, 'data-lt-indicator-status', nextDetailStatus || null);
      rowEl.__ltIndicator = next;
    }

    function makeConvRowKey({ scope, projectId = '', topicId = '', fromActiveZone = false, pinnedSection = false }, cid) {
      if (fromActiveZone) return `active:${cid}`;
      if (pinnedSection) return `pinned:${cid}`;
      return `conv:${scope}:${projectId}:${topicId}:${cid}`;
    }

    // === 节点 DOM 构建与原地 Patch ===

    function patchConvRow(row, conv, { scope, projectId = '', spaceId = '', topicId = '', fromActiveZone = false, activeCid = '' }) {
      const isSelected = Boolean(activeCid && conv.cascadeId === activeCid);
      const showUnreadDot = conv.status === 'unread';
      const timeStr = !conv.running && !showUnreadDot ? Ui.formatRelativeTime(conv.updatedAt, tr('common.now')) : '';
      const titleText = conv.title || tr('common.untitled');
      const parts = row.__ltParts;

      row.__ltCtx = { conv, scope, projectId, spaceId, topicId, fromActiveZone };

      setAttrIfChanged(row, 'data-lt-scope', scope);
      setAttrIfChanged(row, 'data-lt-project-id', projectId);
      setAttrIfChanged(row, 'data-lt-topic-id', topicId);
      setAttrIfChanged(row, 'data-lt-sticked', conv.sticked ? '1' : '0');
      setAttrIfChanged(row, 'data-lt-pinned', conv.pinned ? '1' : '0');
      setAttrIfChanged(row, 'data-lt-label', titleText);
      setAttrIfChanged(row, 'data-selected', isSelected ? '1' : '0');
      setAttrIfChanged(row, 'data-unread', conv.unread ? '1' : '0');

      const draggable = !fromActiveZone && !conv.pinned;
      setAttrIfChanged(row, 'data-lt-draggable', draggable ? '1' : null);
      setAttrIfChanged(row, 'data-lt-drop-target', draggable ? '1' : null);

      const needStick = Boolean(conv.sticked && !fromActiveZone && !conv.pinned);
      if (needStick && !parts.stickEl) {
        parts.stickEl = Ui.el(doc, 'span', 'lt-stick-icon', null, { title: tr('action.stick') }, [Ui.makeIcon(doc, 'stickFilled', 13)]);
        parts.btn.insertBefore(parts.stickEl, parts.pinEl || parts.titleEl);
      } else if (!needStick && parts.stickEl) {
        parts.stickEl.remove();
        parts.stickEl = null;
      }

      const needPin = Boolean(conv.pinned && !fromActiveZone);
      if (needPin && !parts.pinEl) {
        parts.pinEl = Ui.el(doc, 'span', 'lt-icon', null, null, [Ui.makeIcon(doc, 'pin', 13)]);
        parts.btn.insertBefore(parts.pinEl, parts.titleEl);
      } else if (!needPin && parts.pinEl) {
        parts.pinEl.remove();
        parts.pinEl = null;
      }

      setTextIfChanged(parts.titleEl, titleText);
      setAttrIfChanged(parts.titleEl, 'title', null);

      if (timeStr) {
        if (!parts.metaTextEl) {
          parts.metaTextEl = Ui.el(doc, 'span', null, timeStr);
          const firstChild = parts.metaEl.children?.[0] || null;
          if (firstChild) parts.metaEl.insertBefore(parts.metaTextEl, firstChild);
          else parts.metaEl.appendChild(parts.metaTextEl);
        } else {
          setTextIfChanged(parts.metaTextEl, timeStr);
        }
      } else if (parts.metaTextEl) {
        parts.metaTextEl.remove();
        parts.metaTextEl = null;
      }

      setAttrIfChanged(row, 'data-archived', conv.archived ? '1' : null);

      if (fromActiveZone && parts.activeRemoveBtn) {
        const isActiveConv = Engine.resolveConversationStatus(conv).priority > 0;
        const removeLabel = tr('action.removeFromActive');
        setAttrIfChanged(parts.activeRemoveBtn, 'aria-label', removeLabel);
        setAttrIfChanged(parts.activeRemoveBtn, 'title', removeLabel);
        setAttrIfChanged(parts.activeRemoveBtn, 'hidden', isActiveConv ? '' : null);
        setAttrIfChanged(row, 'data-no-actions', isActiveConv ? '1' : null);
      } else if (!fromActiveZone && parts.primaryActionBtn) {
        const wantMode = conv.running ? 'stop' : conv.archived ? 'unarchive' : 'archive';
        const btnLabel =
          wantMode === 'stop'
            ? tr('action.stopRunning')
            : wantMode === 'unarchive'
              ? tr('action.unarchive')
              : tr('action.archive');
        setAttrIfChanged(parts.primaryActionBtn, 'aria-label', btnLabel);
        setAttrIfChanged(parts.primaryActionBtn, 'title', btnLabel);
        setAttrIfChanged(parts.primaryActionBtn, 'data-lt-action', wantMode);
        if (parts.primaryActionMode !== wantMode) {
          parts.primaryActionMode = wantMode;
          if (wantMode === 'stop') {
            parts.primaryActionBtn.classList?.add('lt-stop-btn');
            parts.primaryActionBtn.replaceChildren(Ui.buildStopFlowIcon(doc, 16));
          } else if (wantMode === 'unarchive') {
            parts.primaryActionBtn.classList?.remove('lt-stop-btn');
            parts.primaryActionBtn.replaceChildren(Ui.makeIcon(doc, 'unarchive', 16));
          } else {
            parts.primaryActionBtn.classList?.remove('lt-stop-btn');
            parts.primaryActionBtn.replaceChildren(Ui.makeIcon(doc, 'archive', 16));
          }
        }
      }

      syncRowIndicator(
        row,
        parts.metaEl,
        {
          status: conv.status,
          subtype: conv.statusSubtype || conv.subtype || '',
          runningSince: conv.runningSince || 0,
        },
        conv.cascadeId
      );
      return row;
    }

    function buildConvRow(conv, ctx) {
      const { scope, projectId = '', spaceId = '', topicId = '', fromActiveZone = false, activeCid = '' } = ctx;
      const metaEl = Ui.el(doc, 'span', 'lt-row-meta');
      const titleEl = Ui.el(doc, 'span', 'lt-row-title', conv.title || tr('common.untitled'));
      const btn = Ui.el(doc, 'button', 'lt-row-btn', null, null, [titleEl, metaEl]);

      const row = Ui.el(doc, 'div', 'lt-row lt-row-conv', null, {
        'data-lt-kind': 'conv',
        'data-lt-id': conv.cascadeId,
      }, [btn]);

      row.__ltParts = {
        btn,
        titleEl,
        metaEl,
        metaTextEl: null,
        stickEl: null,
        pinEl: null,
        activeRemoveBtn: null,
        primaryActionBtn: null,
        primaryActionMode: fromActiveZone ? 'activeRemove' : 'archive',
      };
      row.__ltCtx = { conv, scope, projectId, spaceId, topicId, fromActiveZone };

      const primaryActionBtn = fromActiveZone
        ? Ui.makeIconBtn(doc, 'activeRemove', 16, tr('action.removeFromActive'), () => {
            const cur = row.__ltCtx?.conv || conv;
            removeFromActiveZone(cur.cascadeId);
          })
        : Ui.makeIconBtn(doc, 'archive', 16, tr('action.archive'), async () => {
            const cur = row.__ltCtx?.conv || conv;
            if (cur.running) {
              const r = await host.stopConversation(cur.cascadeId);
              if (r && r.ok === false) toast.show(tr('toast.actionFailed'));
              scheduleRender(true);
              return;
            }
            if (cur.archived) {
              const r = await host.unarchiveConversation(cur.cascadeId);
              if (r.ok) {
                toast.show(tr('toast.unarchivedConv', { name: cur.title || tr('common.untitled') }));
                scheduleRender(true);
              }
              return;
            }
            const r = await host.archiveConversation(cur.cascadeId);
            if (r.ok) {
              toast.show(tr('toast.archivedConv', { name: cur.title || tr('common.untitled') }), {
                actionLabel: tr('common.undo'),
                onAction: () => host.unarchiveConversation(cur.cascadeId).then(() => scheduleRender(true)),
              });
              scheduleRender(true);
            }
          });
      if (fromActiveZone) {
        row.__ltParts.activeRemoveBtn = primaryActionBtn;
      } else {
        row.__ltParts.primaryActionBtn = primaryActionBtn;
      }

      const actionButtons = [primaryActionBtn];
      if (!fromActiveZone) {
        actionButtons.push(
          Ui.makeIconBtn(doc, 'moreHoriz', 16, tr('action.more'), (b) => {
            const cur = row.__ltCtx;
            openConvMenu(cur.conv, b, row, {
              scope: cur.scope,
              projectId: cur.projectId,
              topicId: cur.topicId,
              fromActiveZone: cur.fromActiveZone,
            });
          })
        );
      }
      const actions = Ui.el(doc, 'div', 'lt-row-actions', null, null, actionButtons);
      row.appendChild(actions);

      btn.addEventListener('click', (e) => {
        if (dnd.shouldSuppressClick()) return;
        e.preventDefault();
        e.stopPropagation();
        const cur = row.__ltCtx;
        const clickZoneKey = `${cur.fromActiveZone ? 'active' : cur.scope}:${cur.projectId}:${cur.topicId}`;
        const now = Date.now();
        const cx = Number(e?.clientX) || 0;
        const cy = Number(e?.clientY) || 0;
        const isDblClick =
          !cur.fromActiveZone &&
          ((Number(e?.detail) || 0) >= 2 ||
            (lastConvClick.cid === cur.conv.cascadeId &&
              lastConvClick.zone === clickZoneKey &&
              now - lastConvClick.at <= DBLCLICK_WINDOW_MS &&
              Math.hypot(cx - lastConvClick.x, cy - lastConvClick.y) <= 12));
        if (isDblClick) {
          lastConvClick = { cid: '', zone: '', at: 0, x: 0, y: 0 };
          startInlineRenameConv(cur.conv, row, { fromActiveZone: cur.fromActiveZone });
          return;
        }
        lastConvClick = { cid: cur.conv.cascadeId, zone: clickZoneKey, at: now, x: cx, y: cy };
        openConversationAndLocate(cur.conv, {
          fromActiveZone: cur.fromActiveZone,
          spaceId: cur.spaceId,
          projectId: cur.projectId,
          topicId: cur.topicId,
        });
      });
      if (!fromActiveZone) {
        btn.addEventListener('dblclick', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const cur = row.__ltCtx;
          lastConvClick = { cid: '', zone: '', at: 0, x: 0, y: 0 };
          startInlineRenameConv(cur.conv, row, { fromActiveZone: cur.fromActiveZone });
        });
      }
      row.addEventListener('pointerenter', () => {
        if (destroyed || menu.isOpen() || row.getAttribute('data-editing') === '1') return;
        hoverCard.scheduleShow(row, () => {
          if (destroyed || menu.isOpen() || row.getAttribute('data-editing') === '1') return null;
          return buildConvHoverPayload(row.__ltCtx);
        });
      });
      row.addEventListener('pointerleave', () => {
        if (hoverCard.getCurrentAnchor() === row || !hoverCard.isOpen()) {
          hoverCard.scheduleHide(80);
        }
      });
      row.addEventListener('pointerdown', () => {
        hoverCard.hide();
      });
      row.addEventListener('contextmenu', (e) => {
        if (row.getAttribute('data-editing') === '1') return;
        hoverCard.hide();
        e.preventDefault();
        e.stopPropagation();
        const cur = row.__ltCtx;
        openConvMenu(cur.conv, e, row, {
          scope: cur.scope,
          projectId: cur.projectId,
          topicId: cur.topicId,
          fromActiveZone: cur.fromActiveZone,
        });
      });

      return patchConvRow(row, conv, { scope, projectId, spaceId, topicId, fromActiveZone, activeCid });
    }

    function getOrBuildConvRow(conv, ctx, prevConvRows, nextConvRows) {
      const key = makeConvRowKey(ctx, conv.cascadeId);
      const existing = prevConvRows?.get(key);
      const row = existing ? patchConvRow(existing, conv, ctx) : buildConvRow(conv, ctx);
      if (nextConvRows) nextConvRows.set(key, row);
      return row;
    }

    function patchTopicRow(ref, topicNode, spaceId) {
      ref.ctx.topicNode = topicNode;
      ref.ctx.spaceId = spaceId;
      setAttrIfChanged(ref.row, 'data-lt-sticked', topicNode.sticked ? '1' : '0');
      setAttrIfChanged(ref.row, 'data-lt-label', topicNode.name);
      setAttrIfChanged(ref.row, 'data-lt-draggable', settings.sorting?.mode === 'free' ? '1' : '0');
      setAttrIfChanged(ref.row, 'data-unread', topicNode.displayIndicator?.status === 'unread' ? '1' : '0');
      setTextIfChanged(ref.titleEl, topicNode.name);
      setAttrIfChanged(ref.titleEl, 'title', topicNode.name);
      setTextIfChanged(ref.countEl, String(topicNode.totalConvCount));
      if (topicNode.sticked && !ref.stickEl) {
        ref.stickEl = Ui.el(doc, 'span', 'lt-stick-icon', null, { title: tr('action.stick') }, [Ui.makeIcon(doc, 'stickFilled', 13)]);
        ref.btn.insertBefore(ref.stickEl, ref.titleGroupEl);
      } else if (!topicNode.sticked && ref.stickEl) {
        ref.stickEl.remove();
        ref.stickEl = null;
      }
      syncRowIndicator(ref.row, ref.metaEl, topicNode.displayIndicator);
    }

    function buildTopicBranch(topicNode, { spaceId = '', activeCid = '', prevConvRows = null, refs = null }) {
      const expanded = !topicNode.effectiveCollapsed;
      const countEl = Ui.el(doc, 'span', 'lt-row-count', String(topicNode.totalConvCount));
      const metaEl = Ui.el(doc, 'span', 'lt-row-meta');
      const stickEl = topicNode.sticked
        ? Ui.el(doc, 'span', 'lt-stick-icon', null, { title: tr('action.stick') }, [Ui.makeIcon(doc, 'stickFilled', 13)])
        : null;
      const titleEl = Ui.el(doc, 'span', 'lt-row-title', topicNode.name, { title: topicNode.name });
      const chevInlineEl = Ui.el(doc, 'span', 'lt-chev lt-chev-inline', null, { 'data-expanded': expanded ? '1' : '0' }, [
        Ui.makeIcon(doc, 'chevronRight', 12),
      ]);
      const titleGroupEl = Ui.el(doc, 'span', 'lt-title-group', null, null, [titleEl, countEl, chevInlineEl]);
      const btn = Ui.el(doc, 'button', 'lt-row-btn', null, { 'aria-expanded': expanded ? 'true' : 'false' }, [
        Ui.el(doc, 'span', 'lt-chev lt-chev-left', null, { 'data-expanded': expanded ? '1' : '0' }, [Ui.makeIcon(doc, 'chevronRight', 12)]),
        stickEl,
        titleGroupEl,
        metaEl,
      ]);

      const row = Ui.el(
        doc,
        'div',
        'lt-row lt-row-topic',
        null,
        {
          'data-lt-kind': 'topic',
          'data-lt-id': topicNode.id,
          'data-lt-scope': topicNode.scope,
          'data-lt-project-id': topicNode.projectId || '',
          'data-lt-sticked': topicNode.sticked ? '1' : '0',
          'data-lt-label': topicNode.name,
          'data-lt-container-key': `topic:${topicNode.id}`,
          'data-lt-draggable': settings.sorting?.mode === 'free' ? '1' : '0',
          'data-lt-drop-target': '1',
          'data-unread': topicNode.displayIndicator?.status === 'unread' ? '1' : '0',
        },
        [btn]
      );
      syncRowIndicator(row, metaEl, topicNode.displayIndicator);

      const ctx = { topicNode, spaceId };
      if (refs) {
        refs.topics.set(topicNode.id, { row, btn, titleEl, titleGroupEl, countEl, metaEl, stickEl, ctx });
      }

      const actions = Ui.el(doc, 'div', 'lt-row-actions', null, null, [
        Ui.makeIconBtn(doc, 'moreHoriz', 16, tr('action.more'), (b) => openTopicMenu(ctx.topicNode, b, row)),
        Ui.makeIconBtn(doc, 'plus', 16, tr('action.newConversation'), () => startNewConversationInTopic(ctx.topicNode)),
      ]);
      row.appendChild(actions);

      btn.addEventListener('click', (e) => {
        if (dnd.shouldSuppressClick()) return;
        e.preventDefault();
        e.stopPropagation();
        clearParentManualUnreadOnChildClick({ spaceId: ctx.spaceId, projectId: ctx.topicNode.projectId });
        dispatchPatch({
          type: 'setCollapsed',
          targetType: 'topic',
          id: ctx.topicNode.id,
          collapsed: !ctx.topicNode.collapsed,
          clearManualUnreadOnExpand: true,
        });
      });
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openTopicMenu(ctx.topicNode, e, row);
      });

      const body = Ui.el(doc, 'div', 'lt-children', null, { hidden: expanded ? null : '' });
      if (expanded) {
        if (topicNode.conversations.length === 0) {
          body.appendChild(Ui.el(doc, 'div', 'lt-empty', tr('empty.topic')));
        } else {
          for (const conv of topicNode.conversations) {
            body.appendChild(
              getOrBuildConvRow(
                conv,
                {
                  scope: topicNode.scope,
                  projectId: topicNode.projectId || '',
                  spaceId,
                  topicId: topicNode.id,
                  activeCid,
                },
                prevConvRows,
                refs?.convs
              )
            );
          }
        }
      }

      return Ui.el(doc, 'div', 'lt-node', null, { 'data-lt-node-key': `topic:${topicNode.id}` }, [row, body]);
    }

    function patchProjectRow(ref, projNode, spaceId) {
      ref.ctx.projNode = projNode;
      ref.ctx.spaceId = spaceId;
      setAttrIfChanged(ref.row, 'data-lt-space-id', spaceId);
      setAttrIfChanged(ref.row, 'data-lt-sticked', projNode.sticked ? '1' : '0');
      setAttrIfChanged(ref.row, 'data-lt-label', projNode.name);
      setAttrIfChanged(ref.row, 'data-archived', projNode.archived ? '1' : null);
      setAttrIfChanged(ref.row, 'data-unread', projNode.displayIndicator?.status === 'unread' ? '1' : '0');
      setTextIfChanged(ref.titleEl, projNode.name);
      setAttrIfChanged(ref.titleEl, 'title', projNode.name);
      setTextIfChanged(ref.countEl, String(projNode.items.length));
      if (projNode.sticked && !ref.stickEl) {
        ref.stickEl = Ui.el(doc, 'span', 'lt-stick-icon', null, { title: tr('action.stick') }, [Ui.makeIcon(doc, 'stickFilled', 13)]);
        ref.btn.insertBefore(ref.stickEl, ref.iconEl);
      } else if (!projNode.sticked && ref.stickEl) {
        ref.stickEl.remove();
        ref.stickEl = null;
      }
      syncRowIndicator(ref.row, ref.metaEl, projNode.displayIndicator);
    }

    function buildProjectBranch(projNode, { spaceId = '', activeCid = '', prevConvRows = null, refs = null }) {
      const expanded = !projNode.effectiveCollapsed;
      const countEl = Ui.el(doc, 'span', 'lt-row-count', String(projNode.items.length));
      const metaEl = Ui.el(doc, 'span', 'lt-row-meta');
      const stickEl = projNode.sticked
        ? Ui.el(doc, 'span', 'lt-stick-icon', null, { title: tr('action.stick') }, [Ui.makeIcon(doc, 'stickFilled', 13)])
        : null;
      const iconEl = Ui.el(doc, 'span', 'lt-icon', null, null, [Ui.makeIcon(doc, expanded ? 'folderOpen' : 'folder', 16)]);
      const titleEl = Ui.el(doc, 'span', 'lt-row-title', projNode.name, { title: projNode.name });
      const titleGroupEl = Ui.el(doc, 'span', 'lt-title-group', null, null, [titleEl, countEl]);
      const btn = Ui.el(doc, 'button', 'lt-row-btn', null, { 'aria-expanded': expanded ? 'true' : 'false' }, [
        Ui.el(doc, 'span', 'lt-chev lt-chev-left', null, { 'data-expanded': expanded ? '1' : '0' }, [Ui.makeIcon(doc, 'chevronRight', 12)]),
        stickEl,
        iconEl,
        titleGroupEl,
        metaEl,
      ]);

      const row = Ui.el(
        doc,
        'div',
        'lt-row lt-row-project',
        null,
        {
          'data-lt-kind': 'project',
          'data-lt-id': projNode.id,
          'data-lt-scope': 'projects',
          'data-lt-space-id': spaceId,
          'data-lt-project-id': projNode.id,
          'data-lt-sticked': projNode.sticked ? '1' : '0',
          'data-lt-label': projNode.name,
          'data-lt-container-key': `project:${projNode.id}`,
          'data-lt-draggable': '1',
          'data-lt-drop-target': '1',
          'data-archived': projNode.archived ? '1' : null,
          'data-unread': projNode.displayIndicator?.status === 'unread' ? '1' : '0',
        },
        [btn]
      );
      syncRowIndicator(row, metaEl, projNode.displayIndicator);

      const ctx = { projNode, spaceId };
      if (refs) {
        refs.projects.set(projNode.id, { row, btn, titleEl, titleGroupEl, countEl, iconEl, metaEl, stickEl, ctx });
      }

      const projGraphBtn = Ui.makeIconBtn(doc, 'graph', 16, tr('action.viewGraph'), () =>
        openGraph({ kind: 'core', projectId: ctx.projNode.id })
      );
      projGraphBtn.setAttribute('data-graph-trigger', '1');
      const actions = Ui.el(doc, 'div', 'lt-row-actions', null, null, [
        Ui.makeIconBtn(doc, 'moreHoriz', 16, tr('action.more'), (b) => openProjectMenu(ctx.projNode, b, row)),
        projGraphBtn,
        Ui.makeIconBtn(doc, 'topicAdd', 16, tr('action.newTopic'), () => promptCreateTopic('projects', ctx.projNode.id)),
        Ui.makeIconBtn(doc, 'plus', 16, tr('action.newConversation'), () => {
          clearPendingNewConvTopic();
          host.navigateToNewConversation(ctx.projNode.id);
        }),
      ]);
      row.appendChild(actions);

      btn.addEventListener('click', (e) => {
        if (dnd.shouldSuppressClick()) return;
        e.preventDefault();
        e.stopPropagation();
        clearParentManualUnreadOnChildClick({ spaceId: ctx.spaceId });
        dispatchPatch({
          type: 'setCollapsed',
          targetType: 'project',
          id: ctx.projNode.id,
          collapsed: !ctx.projNode.collapsed,
          clearManualUnreadOnExpand: true,
        });
      });
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openProjectMenu(ctx.projNode, e, row);
      });

      const body = Ui.el(doc, 'div', 'lt-children', null, { hidden: expanded ? null : '' });
      if (expanded) {
        if (projNode.items.length === 0) {
          body.appendChild(Ui.el(doc, 'div', 'lt-empty', tr('empty.project')));
        } else {
          for (const item of projNode.items) {
            if (item.kind === 'topic') {
              body.appendChild(buildTopicBranch(item, { spaceId, activeCid, prevConvRows, refs }));
            } else {
              body.appendChild(
                getOrBuildConvRow(
                  item,
                  {
                    scope: 'projects',
                    projectId: projNode.id,
                    spaceId,
                    topicId: '',
                    activeCid,
                  },
                  prevConvRows,
                  refs?.convs
                )
              );
            }
          }
        }
      }

      return Ui.el(doc, 'div', 'lt-node', null, { 'data-lt-node-key': `project:${projNode.id}` }, [row, body]);
    }

    function patchSpaceRow(ref, spaceNode) {
      ref.ctx.spaceNode = spaceNode;
      setAttrIfChanged(ref.row, 'data-lt-sticked', spaceNode.sticked ? '1' : '0');
      setAttrIfChanged(ref.row, 'data-lt-label', spaceNode.name);
      setAttrIfChanged(ref.row, 'data-lt-draggable', settings.sorting?.mode === 'free' ? '1' : '0');
      setAttrIfChanged(ref.row, 'data-unread', spaceNode.displayIndicator?.status === 'unread' ? '1' : '0');
      setTextIfChanged(ref.titleEl, spaceNode.name);
      setAttrIfChanged(ref.titleEl, 'title', spaceNode.name);
      setTextIfChanged(ref.countEl, String(spaceNode.totalProjectCount));
      if (spaceNode.sticked && !ref.stickEl) {
        ref.stickEl = Ui.el(doc, 'span', 'lt-stick-icon', null, { title: tr('action.stick') }, [Ui.makeIcon(doc, 'stickFilled', 13)]);
        ref.btn.insertBefore(ref.stickEl, ref.iconEl);
      } else if (!spaceNode.sticked && ref.stickEl) {
        ref.stickEl.remove();
        ref.stickEl = null;
      }
      syncRowIndicator(ref.row, ref.metaEl, spaceNode.displayIndicator);
    }

    function buildSpaceBranch(spaceNode, { activeCid = '', prevConvRows = null, refs = null }) {
      const expanded = !spaceNode.effectiveCollapsed;
      const countEl = Ui.el(doc, 'span', 'lt-row-count', String(spaceNode.totalProjectCount));
      const metaEl = Ui.el(doc, 'span', 'lt-row-meta');
      const stickEl = spaceNode.sticked
        ? Ui.el(doc, 'span', 'lt-stick-icon', null, { title: tr('action.stick') }, [Ui.makeIcon(doc, 'stickFilled', 13)])
        : null;
      const iconEl = Ui.el(doc, 'span', 'lt-icon', null, null, [Ui.makeIcon(doc, 'space', 16)]);
      const titleEl = Ui.el(doc, 'span', 'lt-row-title', spaceNode.name, { title: spaceNode.name });
      const chevInlineEl = Ui.el(doc, 'span', 'lt-chev lt-chev-inline', null, { 'data-expanded': expanded ? '1' : '0' }, [
        Ui.makeIcon(doc, 'chevronRight', 12),
      ]);
      const titleGroupEl = Ui.el(doc, 'span', 'lt-title-group', null, null, [titleEl, countEl, chevInlineEl]);
      const btn = Ui.el(doc, 'button', 'lt-row-btn', null, { 'aria-expanded': expanded ? 'true' : 'false' }, [
        Ui.el(doc, 'span', 'lt-chev lt-chev-left', null, { 'data-expanded': expanded ? '1' : '0' }, [Ui.makeIcon(doc, 'chevronRight', 12)]),
        stickEl,
        iconEl,
        titleGroupEl,
        metaEl,
      ]);

      const row = Ui.el(
        doc,
        'div',
        'lt-row lt-row-space',
        null,
        {
          'data-lt-kind': 'space',
          'data-lt-id': spaceNode.id,
          'data-lt-scope': 'projects',
          'data-lt-space-id': spaceNode.id,
          'data-lt-sticked': spaceNode.sticked ? '1' : '0',
          'data-lt-label': spaceNode.name,
          'data-lt-container-key': `space:${spaceNode.id}`,
          'data-lt-draggable': settings.sorting?.mode === 'free' ? '1' : '0',
          'data-lt-drop-target': '1',
          'data-unread': spaceNode.displayIndicator?.status === 'unread' ? '1' : '0',
        },
        [btn]
      );
      syncRowIndicator(row, metaEl, spaceNode.displayIndicator);

      const ctx = { spaceNode };
      if (refs) {
        refs.spaces.set(spaceNode.id, { row, btn, titleEl, countEl, iconEl, metaEl, stickEl, ctx });
      }

      const spaceGraphBtn = Ui.makeIconBtn(doc, 'graph', 16, tr('action.viewGraph'), () =>
        openGraph({ kind: 'domain', spaceId: ctx.spaceNode.id })
      );
      spaceGraphBtn.setAttribute('data-graph-trigger', '1');
      const actions = Ui.el(doc, 'div', 'lt-row-actions', null, null, [
        Ui.makeIconBtn(doc, 'moreHoriz', 16, tr('action.more'), (b) => openSpaceMenu(ctx.spaceNode, b, row)),
        spaceGraphBtn,
        Ui.makeIconBtn(doc, 'addProject', 16, tr('action.newProject'), (b) => host.triggerNativeAddProject(b)),
      ]);
      row.appendChild(actions);

      btn.addEventListener('click', (e) => {
        if (dnd.shouldSuppressClick()) return;
        e.preventDefault();
        e.stopPropagation();
        dispatchPatch({
          type: 'setCollapsed',
          targetType: 'space',
          id: ctx.spaceNode.id,
          collapsed: !ctx.spaceNode.collapsed,
          clearManualUnreadOnExpand: true,
        });
      });
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openSpaceMenu(ctx.spaceNode, e, row);
      });

      const body = Ui.el(doc, 'div', 'lt-children', null, { hidden: expanded ? null : '' });
      if (expanded) {
        if (spaceNode.projects.length === 0) {
          body.appendChild(Ui.el(doc, 'div', 'lt-empty', tr('empty.space')));
        } else {
          for (const proj of spaceNode.projects) {
            body.appendChild(buildProjectBranch(proj, { spaceId: spaceNode.id, activeCid, prevConvRows, refs }));
          }
        }
      }

      return Ui.el(doc, 'div', 'lt-node', null, { 'data-lt-node-key': `space:${spaceNode.id}` }, [row, body]);
    }

    function isConversationActiveInCatalog(cascadeId) {
      const conv = (currentCatalog.conversations || []).find((c) => c && c.cascadeId === cascadeId);
      if (!conv) return false;
      return Engine.resolveConversationStatus(conv).priority > 0;
    }

    function removeFromActiveZone(cascadeId) {
      const cid = typeof cascadeId === 'string' ? cascadeId.trim() : '';
      if (!cid || isConversationActiveInCatalog(cid)) return;
      const nextPool = activePool.filter((e) => e.cascadeId !== cid);
      if (nextPool.length === activePool.length) return;
      activePool = nextPool;
      const persistedEntries = toPersistedActivePoolEntries(activePool);
      lastPersistedActivePoolSig = serializeActivePool(persistedEntries);
      dispatchPatch({ type: 'syncActivePool', entries: persistedEntries }, { skipRender: true });
      scheduleRender(true);
    }

    function clearAllActiveZone() {
      if (settings.activeConversations?.mode === 'strict_remove') return;
      if (activePool.length === 0) return;
      const nextPool = activePool.filter((entry) => isConversationActiveInCatalog(entry.cascadeId));
      if (nextPool.length === activePool.length) return;
      activePool = nextPool;
      activeExpandedMore = false;
      const persistedEntries = toPersistedActivePoolEntries(activePool);
      lastPersistedActivePoolSig = serializeActivePool(persistedEntries);
      dispatchPatch({ type: 'syncActivePool', entries: persistedEntries }, { skipRender: true });
      scheduleRender(true);
    }

    function ensureActiveEmptyEl(refs, { reveal = false } = {}) {
      const text = tr('empty.active');
      if (!refs.emptyEl) {
        const span = Ui.el(doc, 'span', 'lt-empty-dia-text', text);
        refs.emptyEl = Ui.el(doc, 'div', 'lt-empty', null, null, [span]);
        refs.emptyTextEl = span;
      } else {
        setTextIfChanged(refs.emptyTextEl || refs.emptyEl, text);
      }
      if (reveal && refs.emptyTextEl && canPlaySortAnimation()) {
        if (refs.emptyRevealTimer) {
          clearTimeout(refs.emptyRevealTimer);
          refs.emptyRevealTimer = 0;
        }
        refs.emptyTextEl.classList?.remove('is-revealing');
        void refs.emptyTextEl.offsetWidth;
        refs.emptyTextEl.classList?.add('is-revealing');
        const spanRef = refs.emptyTextEl;
        const t = setTimeout(() => {
          if (refs.emptyRevealTimer === t) refs.emptyRevealTimer = 0;
          spanRef.classList?.remove('is-revealing');
        }, 960);
        t?.unref?.();
        refs.emptyRevealTimer = t;
      }
      return refs.emptyEl;
    }

    function clearActiveExitingItems(refs) {
      if (!refs) return;
      if (refs.emptyRevealTimer) {
        clearTimeout(refs.emptyRevealTimer);
        refs.emptyRevealTimer = 0;
      }
      if (!Array.isArray(refs.exitingItems)) return;
      for (const ex of refs.exitingItems) {
        if (ex.timer) clearTimeout(ex.timer);
        ex.el?.remove?.();
      }
      refs.exitingItems = [];
    }

    function cloneActiveRowForExit(row, cid, exitCls = 'lt-sort-float-exit') {
      let ghost = null;
      if (row && typeof row.cloneNode === 'function') {
        ghost = row.cloneNode(true);
      } else {
        const label = row?.getAttribute?.('data-lt-label') || row?.querySelector?.('.lt-row-title')?.textContent || '';
        const titleEl = Ui.el(doc, 'span', 'lt-row-title', label);
        const btn = Ui.el(doc, 'div', 'lt-row-btn', null, null, [titleEl]);
        ghost = Ui.el(doc, 'div', 'lt-row', null, null, [btn]);
      }
      if (!ghost) return null;
      ghost.removeAttribute?.('id');
      ghost.removeAttribute?.('data-lt-kind');
      ghost.removeAttribute?.('data-lt-draggable');
      ghost.removeAttribute?.('data-lt-drop-target');
      ghost.removeAttribute?.('data-locate-flash');
      ghost.setAttribute?.('data-lt-exiting', '1');
      ghost.setAttribute?.('data-lt-exit-id', cid);
      ghost.setAttribute?.('aria-hidden', 'true');
      const clsTokens = String(ghost.className || '')
        .split(/\s+/)
        .filter((c) => c && c !== 'lt-row-conv' && !SORT_ANIM_CLASSES.includes(c));
      if (!clsTokens.includes('lt-row')) clsTokens.unshift('lt-row');
      clsTokens.push('lt-row-conv-exit', exitCls);
      ghost.className = clsTokens.join(' ');
      return ghost;
    }

    function ensureActiveZoneMounted(sidebarEl) {
      const existing = doc.getElementById(ACTIVE_ROOT_ID);
      if (activeRefs && activeRefs.rootEl === existing && existing && isNodeConnected(existing)) {
        return activeRefs;
      }
      if (existing) existing.remove();

      const chevEl = Ui.el(doc, 'span', 'lt-chev lt-chev-inline', null, { 'data-expanded': '1' }, [Ui.makeIcon(doc, 'chevronRight', 13)]);
      const titleEl = Ui.el(doc, 'span', 'lt-row-title', tr('section.activeConversations'));
      const titleGroupEl = Ui.el(doc, 'span', 'lt-title-group', null, null, [titleEl, chevEl]);
      const toggleBtn = Ui.el(doc, 'button', 'lt-section-toggle', null, { 'aria-expanded': 'true' }, [
        Ui.el(doc, 'span', 'lt-icon', null, null, [Ui.makeIcon(doc, 'activity', 18)]),
        titleGroupEl,
      ]);
      const metaEl = Ui.el(doc, 'span', 'lt-row-meta');
      const clearBtn = Ui.makeIconBtn(
        doc,
        'activeClearAll',
        16,
        tr('action.clearActive'),
        () => clearAllActiveZone(),
        'lt-active-clear-btn'
      );
      const head = Ui.el(doc, 'div', 'lt-section-head', null, null, [toggleBtn, metaEl, clearBtn]);
      const body = Ui.el(doc, 'div', 'lt-section-body');
      const rootEl = Ui.markOwned(Ui.el(doc, 'section', 'lt-active-root', null, { id: ACTIVE_ROOT_ID }, [head, body]));

      toggleBtn.addEventListener('click', () => {
        updateSettings({ activeConversations: { collapsed: !Boolean(settings.activeConversations.collapsed) } });
      });

      const navEl = doc.querySelector(Host.NAV_SEL);
      if (navEl && navEl.parentNode) {
        navEl.insertAdjacentElement('afterend', rootEl);
      } else {
        sidebarEl.insertBefore(rootEl, sidebarEl.firstChild);
      }

      activeRefs = {
        rootEl,
        head,
        toggleBtn,
        chevEl,
        titleEl,
        titleGroupEl,
        countEl: null,
        metaEl,
        clearBtn,
        body,
        emptyEl: null,
        emptyTextEl: null,
        emptyRevealTimer: 0,
        moreBtn: null,
        convRows: new Map(),
        exitingItems: [],
        lastOrderSig: '',
      };
      return activeRefs;
    }

    function syncActiveZone(activeResult, activeCid, sidebarEl) {
      if (!settings.activeConversations.enabled) {
        clearActiveExitingItems(activeRefs);
        if (activeRefs?.rootEl) activeRefs.rootEl.remove();
        else doc.getElementById(ACTIVE_ROOT_ID)?.remove();
        activeRefs = null;
        return;
      }

      const refs = ensureActiveZoneMounted(sidebarEl);
      applyThemeAttributes(refs.rootEl);

      const collapsed = Boolean(settings.activeConversations.collapsed);
      const count = activeResult.allItems.length;

      setAttrIfChanged(refs.toggleBtn, 'aria-expanded', collapsed ? 'false' : 'true');
      setAttrIfChanged(refs.chevEl, 'data-expanded', collapsed ? '0' : '1');
      setTextIfChanged(refs.titleEl, tr('section.activeConversations'));
      if (refs.clearBtn) {
        const clearLabel = tr('action.clearActive');
        const removableCount = Math.max(0, count - (Number(activeResult.activeCount) || 0));
        const showClearBtn = settings.activeConversations?.mode !== 'strict_remove' && removableCount > 0;
        setAttrIfChanged(refs.clearBtn, 'aria-label', clearLabel);
        setAttrIfChanged(refs.clearBtn, 'title', clearLabel);
        setAttrIfChanged(refs.clearBtn, 'hidden', showClearBtn ? null : '');
      }

      if (count > 0) {
        if (!refs.countEl) {
          refs.countEl = Ui.el(doc, 'span', 'lt-section-count', String(count));
          refs.titleGroupEl.insertBefore(refs.countEl, refs.chevEl);
        } else {
          setTextIfChanged(refs.countEl, String(count));
        }
      } else if (refs.countEl) {
        refs.countEl.remove();
        refs.countEl = null;
      }

      syncRowIndicator(refs.head, refs.metaEl, collapsed ? activeResult.topIndicator : null);
      setAttrIfChanged(refs.body, 'hidden', collapsed ? '' : null);

      if (collapsed) {
        clearActiveExitingItems(refs);
        activeZoneWasCollapsed = true;
        activeZoneInitialized = true;
        return;
      }
      const justExpanded = activeZoneWasCollapsed;
      activeZoneWasCollapsed = false;

      const nextOrderSig = activeResult.visibleItems.map((it) => it.cascadeId).join('|');
      const orderChanged = nextOrderSig !== (refs.lastOrderSig || '');
      const prevWasNonEmpty = Boolean(refs.lastOrderSig);

      // 仅在成员或顺序真正发生变化时清理并重算动效，避免 10ms 后 syncActivePool 广播回流误杀刚启动的入场动效
      const prevActiveRects = orderChanged ? captureActiveSortSnapshot(refs.body) : null;
      if (orderChanged && prevActiveRects) {
        clearSortSnapshotAnimStates(prevActiveRects);
      }

      const desiredChildren = [];
      const nextConvRows = new Map();

      if (activeResult.visibleItems.length > 0) {
        for (const item of activeResult.visibleItems) {
          const ctx = {
            scope: item.projectId ? 'projects' : 'conversations',
            projectId: item.projectId || '',
            fromActiveZone: true,
            activeCid,
          };
          const prevRow = refs.convRows.get(item.cascadeId);
          const row = prevRow ? patchConvRow(prevRow, item, ctx) : buildConvRow(item, ctx);
          nextConvRows.set(item.cascadeId, row);
          desiredChildren.push(row);
        }

        if (activeResult.hiddenCount > 0 || activeExpandedMore) {
          const label = activeExpandedMore
            ? tr('common.showLess')
            : tr('common.moreCount', { count: activeResult.hiddenCount });
          if (!refs.moreBtn) {
            refs.moreBtn = Ui.el(doc, 'button', 'lt-more-btn', label);
            refs.moreBtn.addEventListener('click', () => {
              activeExpandedMore = !activeExpandedMore;
              scheduleRender(true);
            });
          } else {
            setTextIfChanged(refs.moreBtn, label);
          }
          desiredChildren.push(refs.moreBtn);
        }
      }

      // 若某条正在退场的会话重新进入活跃区，立即清除其退场替身
      if (Array.isArray(refs.exitingItems) && refs.exitingItems.length > 0) {
        refs.exitingItems = refs.exitingItems.filter((ex) => {
          if (nextConvRows.has(ex.cid)) {
            if (ex.timer) clearTimeout(ex.timer);
            ex.el?.remove?.();
            return false;
          }
          return true;
        });
      }

      // 收集本帧移出活跃会话区的行，生成与活跃上浮同源的物理下倾退场动效；多项移出时从下到上依次播放
      const newlyExiting = [];
      if (activeZoneInitialized && !justExpanded && canPlaySortAnimation()) {
        const oldChildren = Array.from(refs.body.children || []);
        let visualIdx = 0;
        for (const ch of oldChildren) {
          if (!ch || ch.getAttribute?.('data-lt-kind') !== 'conv' || ch.getAttribute?.('data-lt-exiting') === '1') {
            continue;
          }
          const cid = ch.getAttribute('data-lt-id');
          if (cid && !nextConvRows.has(cid)) {
            const rect = readElementRect(ch);
            newlyExiting.push({
              cid,
              row: ch,
              insertIndex: visualIdx,
              height: rect?.height > 0 ? Math.round(rect.height) : 28,
            });
          }
          visualIdx += 1;
        }
      }

      if (newlyExiting.length > 0) {
        const total = newlyExiting.length;
        const isBatch = total > 1;
        const stepMs = isBatch ? Math.min(42, Math.floor(180 / (total - 1))) : 0;
        const exitDurMs = isBatch ? 280 : 380;
        const exitCls = isBatch ? 'lt-sort-float-exit-batch' : 'lt-sort-float-exit';
        for (let i = 0; i < total; i++) {
          const item = newlyExiting[i];
          const reverseIdx = total - 1 - i; // 从最底部 (0ms) 到最顶部依次播放
          const delayMs = reverseIdx * stepMs;
          const ghost = cloneActiveRowForExit(item.row, item.cid, exitCls);
          if (!ghost) continue;
          if (ghost.style) {
            const setVar = (k, v) => {
              if (typeof ghost.style.setProperty === 'function') ghost.style.setProperty(k, v);
              else ghost.style[k] = v;
            };
            setVar('--lt-exit-delay', `${delayMs}ms`);
            setVar('--lt-exit-dur', `${exitDurMs}ms`);
            setVar('--lt-exit-h', `${item.height}px`);
            if (!isBatch) setVar('--lt-float-tilt', '1.8deg');
          }
          const exRecord = { cid: item.cid, el: ghost, insertIndex: item.insertIndex, timer: 0 };
          const timer = setTimeout(() => {
            exRecord.timer = 0;
            ghost.remove?.();
            if (activeRefs && Array.isArray(activeRefs.exitingItems)) {
              activeRefs.exitingItems = activeRefs.exitingItems.filter((x) => x !== exRecord);
              if (
                !destroyed &&
                activeRefs.convRows.size === 0 &&
                activeRefs.exitingItems.length === 0 &&
                !settings.activeConversations.collapsed
              ) {
                const emptyNode = ensureActiveEmptyEl(activeRefs, { reveal: true });
                syncChildOrder(activeRefs.body, [emptyNode]);
              }
            }
          }, delayMs + exitDurMs + 40);
          timer?.unref?.();
          exRecord.timer = timer;
          refs.exitingItems.push(exRecord);
        }
      }

      // 将仍在播放退场动效的替身按原位嵌入渲染列表，退场完全结束前保持最小高度不插队
      const mergedChildren = [...desiredChildren];
      if (Array.isArray(refs.exitingItems) && refs.exitingItems.length > 0) {
        const sortedExiting = [...refs.exitingItems].sort((a, b) => a.insertIndex - b.insertIndex);
        for (const ex of sortedExiting) {
          const targetIdx = Math.max(0, Math.min(mergedChildren.length, ex.insertIndex));
          mergedChildren.splice(targetIdx, 0, ex.el);
        }
      } else if (activeResult.visibleItems.length === 0) {
        const emptyNode = ensureActiveEmptyEl(refs, { reveal: orderChanged && prevWasNonEmpty && activeZoneInitialized });
        mergedChildren.push(emptyNode);
      }

      for (const [cid, row] of refs.convRows.entries()) {
        if (!nextConvRows.has(cid) && io) io.unobserve?.(row);
      }
      refs.convRows = nextConvRows;
      syncChildOrder(refs.body, mergedChildren);

      if (orderChanged) {
        const nextActiveRects = captureActiveSortSnapshot(refs.body);
        applySortFloatAnimations(prevActiveRects, nextActiveRects, {
          enterParentKeys: new Set(['active']),
          allowEnter: activeZoneInitialized && !justExpanded,
        });
        refs.lastOrderSig = nextOrderSig;
      }
      activeZoneInitialized = true;
    }

    function patchSectionHeader(ref, { title, count = null, collapsed, indicator }) {
      setAttrIfChanged(ref.toggleBtn, 'aria-expanded', collapsed ? 'false' : 'true');
      setAttrIfChanged(ref.chevEl, 'data-expanded', collapsed ? '0' : '1');
      setTextIfChanged(ref.titleEl, title);
      if (count !== null) {
        if (!ref.countEl) {
          ref.countEl = Ui.el(doc, 'span', 'lt-section-count', String(count));
          ref.titleGroupEl.insertBefore(ref.countEl, ref.chevEl);
        } else {
          setTextIfChanged(ref.countEl, String(count));
        }
      } else if (ref.countEl) {
        ref.countEl.remove();
        ref.countEl = null;
      }
      syncRowIndicator(ref.head, ref.metaEl, collapsed ? indicator : null);
    }

    function buildSectionHeader({ id, title, count = null, collapsed, indicator, actions = [], dropAttrs = null, refs = null }) {
      const metaEl = Ui.el(doc, 'span', 'lt-row-meta');
      const titleEl = Ui.el(doc, 'span', 'lt-row-title', title);
      const chevEl = Ui.el(doc, 'span', 'lt-chev lt-chev-inline', null, { 'data-expanded': collapsed ? '0' : '1' }, [
        Ui.makeIcon(doc, 'chevronRight', 12),
      ]);
      const countEl = count !== null ? Ui.el(doc, 'span', 'lt-section-count', String(count)) : null;
      const titleGroupEl = Ui.el(doc, 'span', 'lt-title-group', null, null, [titleEl, countEl, chevEl]);
      const toggleBtn = Ui.el(doc, 'button', 'lt-section-toggle', null, { 'aria-expanded': collapsed ? 'false' : 'true' }, [
        titleGroupEl,
      ]);
      toggleBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dispatchPatch({ type: 'setCollapsed', targetType: 'section', id, collapsed: !collapsed });
      });

      const head = Ui.el(
        doc,
        'div',
        'lt-section-head',
        null,
        dropAttrs || null,
        [toggleBtn, metaEl, actions.length ? Ui.el(doc, 'div', 'lt-section-actions', null, null, actions) : null]
      );
      syncRowIndicator(head, metaEl, collapsed ? indicator : null);
      if (refs) {
        refs.sections.set(id, { head, toggleBtn, titleEl, titleGroupEl, chevEl, countEl, metaEl });
      }
      return head;
    }

    function computeMainStructSig(vm, searchQuery) {
      const parts = [];
      parts.push(`L:${settings.locale || 'auto'}:${host.detectHostLocale()}`);
      const pinnedProjects = Array.isArray(vm.pinned.projects) ? vm.pinned.projects : [];
      if (vm.pinned.items.length > 0 || pinnedProjects.length > 0) {
        parts.push(`pin:${vm.pinned.collapsed ? 1 : 0}`);
        if (!vm.pinned.collapsed) {
          for (const c of vm.pinned.items) parts.push(`pc:${c.cascadeId}`);
          for (const pr of pinnedProjects) {
            parts.push(`ppr:${pr.id}:${pr.effectiveCollapsed ? 1 : 0}`);
            if (!pr.effectiveCollapsed) {
              if (pr.items.length === 0) parts.push('pr:empty');
              for (const item of pr.items) {
                if (item.kind === 'topic') {
                  parts.push(`tp:${item.id}:${item.effectiveCollapsed ? 1 : 0}`);
                  if (!item.effectiveCollapsed) {
                    if (item.conversations.length === 0) parts.push('tp:empty');
                    for (const c of item.conversations) parts.push(`tc:${c.cascadeId}`);
                  }
                } else {
                  parts.push(`c:${item.cascadeId}`);
                }
              }
            }
          }
        }
      }
      parts.push(`proj:${vm.projectsSection.collapsed ? 1 : 0}`);
      if (!vm.projectsSection.collapsed) {
        for (const sp of vm.projectsSection.spaces) {
          parts.push(`sp:${sp.id}:${sp.effectiveCollapsed ? 1 : 0}`);
          if (!sp.effectiveCollapsed) {
            if (sp.projects.length === 0) parts.push('sp:empty');
            for (const pr of sp.projects) {
              parts.push(`pr:${pr.id}:${pr.effectiveCollapsed ? 1 : 0}`);
              if (!pr.effectiveCollapsed) {
                if (pr.items.length === 0) parts.push('pr:empty');
                for (const item of pr.items) {
                  if (item.kind === 'topic') {
                    parts.push(`tp:${item.id}:${item.effectiveCollapsed ? 1 : 0}`);
                    if (!item.effectiveCollapsed) {
                      if (item.conversations.length === 0) parts.push('tp:empty');
                      for (const c of item.conversations) parts.push(`tc:${c.cascadeId}`);
                    }
                  } else {
                    parts.push(`c:${item.cascadeId}`);
                  }
                }
              }
            }
          }
        }
        for (const pr of vm.projectsSection.ungroupedProjects) {
          parts.push(`upr:${pr.id}:${pr.effectiveCollapsed ? 1 : 0}`);
          if (!pr.effectiveCollapsed) {
            if (pr.items.length === 0) parts.push('pr:empty');
            for (const item of pr.items) {
              if (item.kind === 'topic') {
                parts.push(`tp:${item.id}:${item.effectiveCollapsed ? 1 : 0}`);
                if (!item.effectiveCollapsed) {
                  if (item.conversations.length === 0) parts.push('tp:empty');
                  for (const c of item.conversations) parts.push(`tc:${c.cascadeId}`);
                }
              } else {
                parts.push(`c:${item.cascadeId}`);
              }
            }
          }
        }
        if (searchQuery && vm.projectsSection.spaces.length === 0 && vm.projectsSection.ungroupedProjects.length === 0) {
          parts.push('proj:searchEmpty');
        }
      }
      parts.push(`conv:${vm.conversationsSection.collapsed ? 1 : 0}`);
      if (!vm.conversationsSection.collapsed) {
        if (vm.conversationsSection.items.length === 0) {
          parts.push(searchQuery ? 'conv:searchEmpty' : 'conv:empty');
        } else {
          for (const it of vm.conversationsSection.items) {
            if (it.kind === 'topic') {
              parts.push(`ctp:${it.id}:${it.effectiveCollapsed ? 1 : 0}`);
              if (!it.effectiveCollapsed) {
                if (it.conversations.length === 0) parts.push('tp:empty');
                for (const c of it.conversations) parts.push(`ctc:${c.cascadeId}`);
              }
            } else {
              parts.push(`cc:${it.cascadeId}`);
            }
          }
        }
      }
      return parts.join('|');
    }

    function patchMainTreeInPlace(vm, activeCid) {
      if (!mainRefs) return false;
      const pinnedProjects = Array.isArray(vm.pinned.projects) ? vm.pinned.projects : [];
      const pinnedCount = vm.pinned.items.length + pinnedProjects.length;
      const unpinnedProjectCount = currentCatalog.projects.filter((p) => !p.pinned).length;

      const patchProj = (pr, spaceId) => {
        const pRef = mainRefs.projects.get(pr.id);
        if (!pRef) return false;
        patchProjectRow(pRef, pr, spaceId);
        if (!pr.effectiveCollapsed) {
          for (const item of pr.items) {
            if (item.kind === 'topic') {
              const tRef = mainRefs.topics.get(item.id);
              if (!tRef) return false;
              patchTopicRow(tRef, item, spaceId);
              if (!item.effectiveCollapsed) {
                for (const c of item.conversations) {
                  const ctx = { scope: item.scope, projectId: item.projectId || '', spaceId, topicId: item.id, activeCid };
                  const row = mainRefs.convs.get(makeConvRowKey(ctx, c.cascadeId));
                  if (!row) return false;
                  patchConvRow(row, c, ctx);
                }
              }
            } else {
              const ctx = { scope: 'projects', projectId: pr.id, spaceId, topicId: '', activeCid };
              const row = mainRefs.convs.get(makeConvRowKey(ctx, item.cascadeId));
              if (!row) return false;
              patchConvRow(row, item, ctx);
            }
          }
        }
        return true;
      };

      if (pinnedCount > 0) {
        const sec = mainRefs.sections.get('pinned');
        if (!sec) return false;
        patchSectionHeader(sec, {
          title: tr('section.pinned'),
          count: pinnedCount,
          collapsed: vm.pinned.collapsed,
          indicator: null,
        });
        if (!vm.pinned.collapsed) {
          for (const c of vm.pinned.items) {
            const ctx = {
              scope: c.projectId ? 'projects' : 'conversations',
              projectId: c.projectId || '',
              pinnedSection: true,
              activeCid,
            };
            const row = mainRefs.convs.get(makeConvRowKey(ctx, c.cascadeId));
            if (!row) return false;
            patchConvRow(row, c, ctx);
          }
          for (const pr of pinnedProjects) {
            if (!patchProj(pr, '')) return false;
          }
        }
      }

      const projSec = mainRefs.sections.get('projects');
      if (!projSec) return false;
      patchSectionHeader(projSec, {
        title: tr('section.projects'),
        count: unpinnedProjectCount,
        collapsed: vm.projectsSection.collapsed,
        indicator: vm.projectsSection.displayIndicator,
      });

      if (!vm.projectsSection.collapsed) {
        for (const sp of vm.projectsSection.spaces) {
          const sRef = mainRefs.spaces.get(sp.id);
          if (!sRef) return false;
          patchSpaceRow(sRef, sp);
          if (!sp.effectiveCollapsed) {
            for (const pr of sp.projects) {
              if (!patchProj(pr, sp.id)) return false;
            }
          }
        }
        for (const pr of vm.projectsSection.ungroupedProjects) {
          if (!patchProj(pr, '')) return false;
        }
      }

      const convSec = mainRefs.sections.get('conversations');
      if (!convSec) return false;
      patchSectionHeader(convSec, {
        title: tr('section.conversations'),
        count: null,
        collapsed: vm.conversationsSection.collapsed,
        indicator: vm.conversationsSection.displayIndicator,
      });
      if (!vm.conversationsSection.collapsed) {
        for (const it of vm.conversationsSection.items) {
          if (it.kind === 'topic') {
            const tRef = mainRefs.topics.get(it.id);
            if (!tRef) return false;
            patchTopicRow(tRef, it, '');
            if (!it.effectiveCollapsed) {
              for (const c of it.conversations) {
                const ctx = { scope: it.scope, projectId: it.projectId || '', spaceId: '', topicId: it.id, activeCid };
                const row = mainRefs.convs.get(makeConvRowKey(ctx, c.cascadeId));
                if (!row) return false;
                patchConvRow(row, c, ctx);
              }
            }
          } else {
            const ctx = { scope: 'conversations', projectId: '', topicId: '', activeCid };
            const row = mainRefs.convs.get(makeConvRowKey(ctx, it.cascadeId));
            if (!row) return false;
            patchConvRow(row, it, ctx);
          }
        }
      }
      return true;
    }

    function touchActiveTopicsIfNeeded(vm) {
      const checkTopic = (t) => {
        if (t.hasActiveChild && t.updatedAt > t.lastActiveAt) {
          dispatchPatch({ type: 'touchTopicActive', topicId: t.id, activeAt: t.updatedAt });
        }
      };
      for (const s of vm.projectsSection.spaces) {
        for (const p of s.projects) p.topics.forEach(checkTopic);
      }
      for (const p of vm.projectsSection.ungroupedProjects) p.topics.forEach(checkTopic);
      vm.conversationsSection.topics.forEach(checkTopic);
    }

    function scheduleCatalogReconcile() {
      if (!currentCatalog.fromHostCatalog) return;
      if (currentCatalog.projects.length === 0 && currentCatalog.allConvIds.length === 0) return;
      const sig = `${currentCatalog.projects.map((p) => p.id).sort().join(',')}|${currentCatalog.allConvIds.length}|${currentCatalog.conversations.length}`;
      if (sig === lastReconcileSig) return;
      lastReconcileSig = sig;
      if (reconcileTimer) clearTimeout(reconcileTimer);
      reconcileTimer = setTimeout(() => {
        reconcileTimer = 0;
        if (destroyed) return;
        dispatchPatch({
          type: 'reconcileCatalog',
          fromHostCatalog: currentCatalog.fromHostCatalog,
          projectIds: currentCatalog.projects.map((p) => p.id),
          visibleConvIds: currentCatalog.conversations.map((c) => c.cascadeId),
          allConvIds: currentCatalog.allConvIds,
          archivedConvIds: currentCatalog.archivedConvIds,
        });
      }, 650);
    }

    function cancelPendingScrollRestore() {
      if (scrollRestoreRaf) {
        win.cancelAnimationFrame?.(scrollRestoreRaf);
        scrollRestoreRaf = 0;
      }
      pendingScrollSnapshot = null;
    }

    function captureScrollSnapshot(rootEl, sidebarEl) {
      const snapshot = [];
      const seen = new Set();
      const pendingByEl = new Map();
      if (pendingScrollSnapshot) {
        for (const item of pendingScrollSnapshot) {
          pendingByEl.set(item.el, item);
        }
      }
      const recordEl = (el) => {
        if (!el || seen.has(el)) return;
        seen.add(el);
        let st = typeof el.scrollTop === 'number' ? el.scrollTop : 0;
        let sl = typeof el.scrollLeft === 'number' ? el.scrollLeft : 0;
        const prev = pendingByEl.get(el);
        if (prev) {
          if (st === 0 && prev.scrollTop > 0) st = prev.scrollTop;
          if (sl === 0 && prev.scrollLeft > 0) sl = prev.scrollLeft;
        }
        if (st > 0 || sl > 0) {
          snapshot.push({ el, scrollTop: st, scrollLeft: sl });
        }
      };
      const collectAncestors = (startNode) => {
        let cur = startNode;
        while (cur && !seen.has(cur)) {
          recordEl(cur);
          cur =
            cur.parentElement ||
            (cur.parentNode && cur.parentNode.nodeType === 1 ? cur.parentNode : cur.parentNode?.host || null);
        }
      };
      collectAncestors(rootEl);
      collectAncestors(sidebarEl);
      recordEl(doc.scrollingElement);
      return snapshot;
    }

    function findVerticalScrollContainer(el) {
      const nextParent = (n) => n?.parentElement || (n?.parentNode && n.parentNode !== doc ? n.parentNode : null);
      let cur = nextParent(el);
      const getCS = typeof win?.getComputedStyle === 'function' ? (n) => win.getComputedStyle(n) : null;
      while (cur && cur !== doc.body && cur !== doc.documentElement) {
        const overflowY = getCS ? String(getCS(cur)?.overflowY || '') : '';
        const scrollableStyle = overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
        const canScroll = typeof cur.scrollHeight === 'number' && typeof cur.clientHeight === 'number' && cur.scrollHeight > cur.clientHeight + 1;
        if (scrollableStyle && canScroll) return cur;
        cur = nextParent(cur);
      }
      // 兜底：若宿主未返回 computedStyle，检查带有真实溢出高度的祖先容器
      cur = nextParent(el);
      while (cur && cur !== doc.body && cur !== doc.documentElement) {
        if (typeof cur.scrollHeight === 'number' && typeof cur.clientHeight === 'number' && cur.scrollHeight > cur.clientHeight + 1) {
          return cur;
        }
        cur = nextParent(cur);
      }
      return null;
    }

    function getStickyLevelRank() {
      const lv = settings.stickyLevel;
      if (lv === 'topic') return 3;
      if (lv === 'project') return 2;
      if (lv === 'space') return 1;
      return 0;
    }

    function scrollRowIntoSafeView(targetRow) {
      if (!targetRow) return;
      const container = findVerticalScrollContainer(targetRow);
      if (
        container &&
        typeof container.getBoundingClientRect === 'function' &&
        typeof targetRow.getBoundingClientRect === 'function'
      ) {
        const cRect = container.getBoundingClientRect();
        const rRect = targetRow.getBoundingClientRect();
        if (cRect && rRect && cRect.height > 0 && rRect.height > 0) {
          const sectionHead = targetRow.closest?.('.lt-section')?.querySelector?.('.lt-section-head');
          const headRect =
            sectionHead && typeof sectionHead.getBoundingClientRect === 'function'
              ? sectionHead.getBoundingClientRect()
              : null;
          let stickyStackHeight = headRect && headRect.height > 0 ? Math.ceil(headRect.height) : 28;
          const stickyRank = getStickyLevelRank();
          if (stickyRank > 0) {
            const levelRankByKind = { space: 1, project: 2, topic: 3 };
            let cur = targetRow.parentElement || targetRow.parentNode;
            while (cur && cur !== container && cur !== doc.body) {
              const cls = String(cur.className || '');
              if (cls.split(/\s+/).includes('lt-node')) {
                const directRow = Array.from(cur.children || []).find((ch) =>
                  String(ch?.className || '').split(/\s+/).includes('lt-row')
                );
                if (directRow && directRow !== targetRow) {
                  const kind = directRow.getAttribute?.('data-lt-kind') || '';
                  const kRank = levelRankByKind[kind] || 0;
                  if (kRank > 0 && kRank <= stickyRank) {
                    const dRect =
                      typeof directRow.getBoundingClientRect === 'function'
                        ? directRow.getBoundingClientRect()
                        : null;
                    stickyStackHeight += dRect && dRect.height > 0 ? Math.ceil(dRect.height) : 28;
                  }
                }
              }
              cur = cur.parentElement || cur.parentNode;
            }
          }
          const desiredTop = Math.max(24, stickyStackHeight + 6);
          const desiredBottom = 48; // 避开侧栏下边界约 1.5 行的淡化遮挡区
          const availExtra = Math.max(0, cRect.height - rRect.height);
          const totalDesired = desiredTop + desiredBottom;
          const scale = totalDesired > availExtra && totalDesired > 0 ? availExtra / totalDesired : 1;
          const safeTop = Math.floor(desiredTop * scale);
          const safeBottom = Math.floor(desiredBottom * scale);

          const minTop = cRect.top + safeTop;
          const maxBottom = cRect.bottom - safeBottom;

          // 已完整位于安全可视区域内：不移动列表滚动位置
          if (rRect.top >= minTop && rRect.bottom <= maxBottom) {
            return { scrolled: false, container, targetTop: container.scrollTop || 0 };
          }

          let delta = 0;
          if (rRect.top < minTop) {
            delta = rRect.top - minTop;
          } else if (rRect.bottom > maxBottom) {
            delta = rRect.bottom - maxBottom;
          }
          if (delta !== 0) {
            const maxScrollTop = Math.max(0, (container.scrollHeight || 0) - (container.clientHeight || 0));
            const nextTop = Math.max(0, Math.min(maxScrollTop, (container.scrollTop || 0) + delta));
            if (Math.abs(nextTop - (container.scrollTop || 0)) >= 1) {
              if (typeof container.scrollTo === 'function') {
                container.scrollTo({ top: nextTop, behavior: 'smooth' });
              } else {
                container.scrollTop = nextTop;
              }
              return { scrolled: true, container, targetTop: nextTop };
            }
          }
          return { scrolled: false, container, targetTop: container.scrollTop || 0 };
        }
      }
      targetRow.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      return { scrolled: false, container: null, targetTop: 0 };
    }

    function triggerLocateSweep(rowEl) {
      if (!rowEl) return;
      if (rowEl.__ltLocateTimer) {
        clearTimeout(rowEl.__ltLocateTimer);
        rowEl.__ltLocateTimer = 0;
      }
      const oldSweep = rowEl.querySelector?.('.lt-locate-sweep');
      if (oldSweep) oldSweep.remove();
      rowEl.setAttribute('data-locate-flash', '1');
      const sweep = doc.createElement('span');
      sweep.className = 'lt-locate-sweep';
      sweep.setAttribute('aria-hidden', 'true');
      rowEl.appendChild(sweep);
      const t = setTimeout(() => {
        if (rowEl.__ltLocateTimer === t) rowEl.__ltLocateTimer = 0;
        sweep.remove();
        rowEl.removeAttribute('data-locate-flash');
      }, 880);
      t?.unref?.();
      rowEl.__ltLocateTimer = t;
    }

    function runAfterScrollSettled(scrollInfo, callback) {
      if (typeof cancelPendingLocateWait === 'function') {
        cancelPendingLocateWait();
        cancelPendingLocateWait = null;
      }
      if (!scrollInfo || !scrollInfo.scrolled || !scrollInfo.container) {
        callback();
        return;
      }
      const container = scrollInfo.container;
      const targetTop = Number(scrollInfo.targetTop) || 0;
      let done = false;
      let idleTimer = 0;
      let maxTimer = 0;

      const cleanup = () => {
        if (idleTimer) {
          clearTimeout(idleTimer);
          idleTimer = 0;
        }
        if (maxTimer) {
          clearTimeout(maxTimer);
          maxTimer = 0;
        }
        container.removeEventListener?.('scrollend', finish);
        container.removeEventListener?.('scroll', onScroll);
        if (cancelPendingLocateWait === cancel) cancelPendingLocateWait = null;
      };

      const cancel = () => {
        if (done) return;
        done = true;
        cleanup();
      };

      const finish = () => {
        if (done) return;
        done = true;
        cleanup();
        callback();
      };

      const onScroll = () => {
        if (done) return;
        if (idleTimer) clearTimeout(idleTimer);
        const reached = Math.abs((container.scrollTop || 0) - targetTop) <= 1.5;
        idleTimer = setTimeout(finish, reached ? 40 : 140);
        idleTimer?.unref?.();
      };

      cancelPendingLocateWait = cancel;
      container.addEventListener?.('scrollend', finish);
      container.addEventListener?.('scroll', onScroll, { passive: true });
      maxTimer = setTimeout(finish, 560);
      maxTimer?.unref?.();
    }

    // === 列表外活跃会话提示（方案一：边缘极光溢光 + 悬浮玻璃方向胶囊） ===
    // 优先级：错误(4) > 待确认(3) > 未读(2) > 工作中(1)
    const OFFSCREEN_STATUS_RANK = { error: 4, waiting: 3, unread: 2, running: 1 };

    function ensureOffscreenLayer() {
      if (offscreenState && isNodeConnected(offscreenState.layerEl)) {
        return offscreenState;
      }
      doc.getElementById(OFFSCREEN_LAYER_ID)?.remove();
      const buildEdge = (dir) => {
        const isTop = dir === 'top';
        const arrowEl = Ui.el(doc, 'span', 'lt-offscreen-arrow', null, { 'aria-hidden': 'true' }, [
          Ui.makeIcon(doc, 'chevronRight', 13),
        ]);
        const ringRotorEl = Ui.el(doc, 'span', 'lt-offscreen-ring-rotor', null, { 'aria-hidden': 'true' });
        const ringShellEl = Ui.el(doc, 'span', 'lt-offscreen-ring-shell', null, { 'aria-hidden': 'true' }, [
          ringRotorEl,
        ]);
        const ringGlowEl = Ui.el(doc, 'span', 'lt-offscreen-ring-glow', null, { 'aria-hidden': 'true' });
        const ringEl = Ui.el(doc, 'span', 'lt-offscreen-ring', null, { 'aria-hidden': 'true' }, [
          ringGlowEl,
          ringShellEl,
        ]);
        const dotEl = Ui.el(doc, 'span', 'lt-offscreen-dot', null, { 'aria-hidden': 'true' });
        const indicatorEl = Ui.el(
          doc,
          'span',
          'lt-offscreen-indicator',
          null,
          { 'aria-hidden': 'true', 'data-kind': 'dot' },
          [ringEl, dotEl]
        );
        const textEl = Ui.el(doc, 'span', 'lt-offscreen-text', '');
        const pillEl = Ui.el(
          doc,
          'button',
          'lt-offscreen-pill',
          null,
          {
            type: 'button',
            'aria-label': tr(isTop ? 'offscreen.jumpUp' : 'offscreen.jumpDown'),
          },
          [arrowEl, indicatorEl, textEl]
        );
        const edgeEl = Ui.el(
          doc,
          'div',
          `lt-offscreen-edge ${isTop ? 'is-top' : 'is-bottom'}`,
          null,
          { 'data-visible': '0', 'data-tone': 'unread' },
          [pillEl]
        );
        const edgeRef = {
          dir,
          edgeEl,
          pillEl,
          indicatorEl,
          ringEl,
          dotEl,
          textEl,
          targetRow: null,
          prevCount: 0,
          prevRank: 0,
          prevTone: '',
          prevKind: '',
          pulseTimer: 0,
        };
        pillEl.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const target = edgeRef.targetRow;
          if (!isNodeConnected(target)) {
            updateOffscreenHintsNow();
            return;
          }
          const scrollInfo = scrollRowIntoSafeView(target);
          runAfterScrollSettled(scrollInfo, () => {
            if (destroyed) return;
            if (isNodeConnected(target)) triggerLocateSweep(target);
            scheduleOffscreenHintUpdate();
          });
        });
        return edgeRef;
      };

      const topEdge = buildEdge('top');
      const bottomEdge = buildEdge('bottom');
      const layerEl = Ui.markOwned(
        Ui.el(doc, 'div', 'lt-offscreen-layer', null, { id: OFFSCREEN_LAYER_ID, hidden: 'hidden' }, [
          topEdge.edgeEl,
          bottomEdge.edgeEl,
        ])
      );
      (doc.body || doc.documentElement)?.appendChild?.(layerEl);

      const onScrollOrResize = () => scheduleOffscreenHintUpdate();
      const stateObj = {
        layerEl,
        topEdge,
        bottomEdge,
        scrollEl: null,
        rootEl: null,
        ro: null,
        visIo: null,
        ancestorMo: null,
        ancestorEls: [],
        onTransitionStart: null,
        onTransitionEnd: null,
        trackRaf: 0,
        trackUntil: 0,
        onScrollOrResize,
      };
      win.addEventListener?.('resize', onScrollOrResize, { passive: true });
      offscreenState = stateObj;
      return stateObj;
    }

    function stopOffscreenTransitionTrack(st) {
      if (!st) return;
      st.trackUntil = 0;
      if (st.trackRaf && typeof win.cancelAnimationFrame === 'function') {
        win.cancelAnimationFrame(st.trackRaf);
        st.trackRaf = 0;
      }
    }

    function startOffscreenTransitionTrack(st, durationMs = 420) {
      if (!st || destroyed) return;
      const now = Date.now();
      st.trackUntil = Math.max(st.trackUntil || 0, now + durationMs);
      if (typeof win.requestAnimationFrame !== 'function') {
        updateOffscreenHintsNow();
        return;
      }
      if (st.trackRaf) return;
      const step = () => {
        st.trackRaf = 0;
        if (destroyed || !offscreenState) return;
        updateOffscreenHintsNow();
        if (Date.now() < st.trackUntil) {
          st.trackRaf = win.requestAnimationFrame(step);
        }
      };
      st.trackRaf = win.requestAnimationFrame(step);
    }

    function detachOffscreenObservers(st) {
      if (!st) return;
      stopOffscreenTransitionTrack(st);
      if (offscreenRaf && typeof win.cancelAnimationFrame === 'function') {
        win.cancelAnimationFrame(offscreenRaf);
        offscreenRaf = 0;
      }
      if (st.scrollEl) {
        st.scrollEl.removeEventListener?.('scroll', st.onScrollOrResize);
        st.scrollEl = null;
      }
      if (st.ro) {
        try {
          st.ro.disconnect();
        } catch {}
        st.ro = null;
      }
      if (st.visIo) {
        try {
          st.visIo.disconnect();
        } catch {}
        st.visIo = null;
      }
      if (st.ancestorMo) {
        try {
          st.ancestorMo.disconnect();
        } catch {}
        st.ancestorMo = null;
      }
      if (Array.isArray(st.ancestorEls) && st.ancestorEls.length) {
        for (const anc of st.ancestorEls) {
          if (st.onTransitionStart) anc.removeEventListener?.('transitionstart', st.onTransitionStart);
          if (st.onTransitionEnd) anc.removeEventListener?.('transitionend', st.onTransitionEnd);
        }
        st.ancestorEls = [];
      }
      st.onTransitionStart = null;
      st.onTransitionEnd = null;
      st.rootEl = null;
    }

    function teardownOffscreenHints() {
      const st = offscreenState;
      if (!st) {
        doc.getElementById(OFFSCREEN_LAYER_ID)?.remove();
        return;
      }
      detachOffscreenObservers(st);
      win.removeEventListener?.('resize', st.onScrollOrResize);
      for (const edge of [st.topEdge, st.bottomEdge]) {
        if (edge?.pulseTimer) {
          clearTimeout(edge.pulseTimer);
          edge.pulseTimer = 0;
        }
        if (edge) edge.targetRow = null;
      }
      st.layerEl?.remove?.();
      offscreenState = null;
    }

    function hideOffscreenHints() {
      const st = offscreenState;
      if (!st) return;
      st.layerEl.hidden = true;
      setAttrIfChanged(st.topEdge.edgeEl, 'data-visible', '0');
      setAttrIfChanged(st.bottomEdge.edgeEl, 'data-visible', '0');
      st.topEdge.targetRow = null;
      st.bottomEdge.targetRow = null;
      st.topEdge.prevCount = 0;
      st.topEdge.prevRank = 0;
      st.topEdge.prevTone = '';
      st.topEdge.prevKind = '';
      st.bottomEdge.prevCount = 0;
      st.bottomEdge.prevRank = 0;
      st.bottomEdge.prevTone = '';
      st.bottomEdge.prevKind = '';
    }

    function bindOffscreenObservers(st, scrollEl, rootEl) {
      if (st.scrollEl === scrollEl && st.rootEl === rootEl) return;
      detachOffscreenObservers(st);
      st.scrollEl = scrollEl;
      st.rootEl = rootEl;
      if (scrollEl) {
        scrollEl.addEventListener?.('scroll', st.onScrollOrResize, { passive: true });
      }

      // 收集侧栏直系祖先（直到 body），用于零延迟感知侧栏折叠/展开/滑出
      const ancestors = [];
      let cur = scrollEl;
      while (cur && cur !== doc.body && cur !== doc.documentElement && ancestors.length < 12) {
        ancestors.push(cur);
        cur = cur.parentElement || (cur.parentNode && cur.parentNode !== doc ? cur.parentNode : null);
      }
      st.ancestorEls = ancestors;

      if (typeof win.ResizeObserver === 'function' && (scrollEl || rootEl)) {
        try {
          const ro = new win.ResizeObserver(() => updateOffscreenHintsNow());
          if (scrollEl) ro.observe(scrollEl);
          if (rootEl && rootEl !== scrollEl) ro.observe(rootEl);
          for (const anc of ancestors) {
            if (anc !== scrollEl && anc !== rootEl) ro.observe(anc);
          }
          st.ro = ro;
        } catch {}
      }

      // 视口级 IntersectionObserver：侧栏滑出视口、display:none 或卸载时同帧立即响应
      if (typeof win.IntersectionObserver === 'function' && scrollEl) {
        try {
          const visIo = new win.IntersectionObserver(
            () => updateOffscreenHintsNow(),
            { threshold: [0, 0.05, 0.5, 1] }
          );
          visIo.observe(scrollEl);
          st.visIo = visIo;
        } catch {}
      }

      // 直系祖先非 subtree MutationObserver + transition 监听：侧栏收起/展开动画期间逐帧同步
      const onTransitionStart = () => {
        updateOffscreenHintsNow();
        startOffscreenTransitionTrack(st, 420);
      };
      const onTransitionEnd = () => {
        updateOffscreenHintsNow();
      };
      st.onTransitionStart = onTransitionStart;
      st.onTransitionEnd = onTransitionEnd;
      for (const anc of ancestors) {
        anc.addEventListener?.('transitionstart', onTransitionStart, { passive: true });
        anc.addEventListener?.('transitionend', onTransitionEnd, { passive: true });
      }
      if (typeof win.MutationObserver === 'function' && ancestors.length) {
        try {
          const ancestorMo = new win.MutationObserver(() => {
            updateOffscreenHintsNow();
            startOffscreenTransitionTrack(st, 320);
          });
          for (const anc of ancestors) {
            ancestorMo.observe(anc, {
              attributes: true,
              attributeFilter: ['style', 'class', 'hidden', 'data-state', 'aria-hidden'],
            });
          }
          st.ancestorMo = ancestorMo;
        } catch {}
      }
    }

    function triggerOffscreenEdgePulse(edgeRef, { morph = '' } = {}) {
      if (!edgeRef) return;
      if (edgeRef.pulseTimer) {
        clearTimeout(edgeRef.pulseTimer);
        edgeRef.pulseTimer = 0;
      }
      edgeRef.pillEl.classList?.remove('is-pulse');
      edgeRef.dotEl.classList?.remove('is-converging', 'is-appearing');
      edgeRef.ringEl?.classList?.remove('is-morph-in');
      void edgeRef.pillEl.offsetWidth;
      edgeRef.pillEl.classList?.add('is-pulse');
      if (morph === 'to-dot') {
        edgeRef.dotEl.classList?.add('is-appearing');
      } else if (morph === 'to-ring') {
        edgeRef.ringEl?.classList?.add('is-morph-in');
      } else if (edgeRef.indicatorEl?.getAttribute('data-kind') === 'dot') {
        edgeRef.dotEl.classList?.add('is-converging');
      }
      const t = setTimeout(() => {
        if (edgeRef.pulseTimer === t) edgeRef.pulseTimer = 0;
        edgeRef.pillEl.classList?.remove('is-pulse');
        edgeRef.dotEl.classList?.remove('is-converging', 'is-appearing');
        edgeRef.ringEl?.classList?.remove('is-morph-in');
      }, 700);
      t?.unref?.();
      edgeRef.pulseTimer = t;
    }

    function applyOffscreenEdgeState(edgeRef, bucket) {
      if (!bucket || bucket.total === 0) {
        setAttrIfChanged(edgeRef.edgeEl, 'data-visible', '0');
        edgeRef.targetRow = null;
        edgeRef.prevCount = 0;
        edgeRef.prevRank = 0;
        edgeRef.prevTone = '';
        edgeRef.prevKind = '';
        return;
      }
      let tone = 'running';
      let displayCount = bucket.runningCount;
      let labelKey = 'offscreen.running';
      let indicatorKind = 'ring';
      if (bucket.errorCount > 0) {
        tone = 'alert';
        displayCount = bucket.errorCount;
        labelKey = 'offscreen.error';
        indicatorKind = 'dot';
      } else if (bucket.waitingCount > 0) {
        tone = 'alert';
        displayCount = bucket.waitingCount;
        labelKey = 'offscreen.waiting';
        indicatorKind = 'ring';
      } else if (bucket.unreadCount > 0) {
        tone = 'unread';
        displayCount = bucket.unreadCount;
        labelKey = 'offscreen.unread';
        indicatorKind = 'dot';
      }
      const wasVisible = edgeRef.edgeEl.getAttribute('data-visible') === '1';
      const morph =
        wasVisible && edgeRef.prevKind && edgeRef.prevKind !== indicatorKind
          ? indicatorKind === 'dot'
            ? 'to-dot'
            : 'to-ring'
          : '';
      const escalated = wasVisible && (bucket.total > edgeRef.prevCount || bucket.maxRank > edgeRef.prevRank);

      edgeRef.targetRow = bucket.bestRow;
      setAttrIfChanged(edgeRef.edgeEl, 'data-tone', tone);
      setAttrIfChanged(edgeRef.indicatorEl, 'data-kind', indicatorKind);
      setAttrIfChanged(
        edgeRef.pillEl,
        'aria-label',
        tr(edgeRef.dir === 'top' ? 'offscreen.jumpUp' : 'offscreen.jumpDown')
      );
      setAttrIfChanged(
        edgeRef.pillEl,
        'title',
        tr(edgeRef.dir === 'top' ? 'offscreen.jumpUp' : 'offscreen.jumpDown')
      );
      setTextIfChanged(edgeRef.textEl, tr(labelKey, { count: displayCount }));
      setAttrIfChanged(edgeRef.edgeEl, 'data-visible', '1');

      if (morph) {
        triggerOffscreenEdgePulse(edgeRef, { morph });
      } else if (escalated) {
        triggerOffscreenEdgePulse(edgeRef, { morph: '' });
      }
      edgeRef.prevCount = bucket.total;
      edgeRef.prevRank = bucket.maxRank;
      edgeRef.prevTone = tone;
      edgeRef.prevKind = indicatorKind;
    }

    function updateOffscreenHintsNow() {
      if (destroyed) return;
      if (settings.enabled === false || settings.activeConversations?.offscreenHint === false || !lastTakeoverActive) {
        hideOffscreenHints();
        return;
      }
      const rootEl = doc.getElementById(ROOT_ID);
      if (!isNodeConnected(rootEl)) {
        hideOffscreenHints();
        return;
      }
      const scrollEl = findVerticalScrollContainer(rootEl);
      if (!scrollEl || !isNodeConnected(scrollEl) || typeof scrollEl.getBoundingClientRect !== 'function') {
        hideOffscreenHints();
        return;
      }
      const cRect = scrollEl.getBoundingClientRect();
      const vw = Number(win.innerWidth) || 0;
      const vh = Number(win.innerHeight) || 0;
      const visLeft = Math.max(0, cRect ? cRect.left : 0);
      const visRight = vw > 0 ? Math.min(vw, cRect ? cRect.right : 0) : cRect ? cRect.right : 0;
      const visTop = Math.max(0, cRect ? cRect.top : 0);
      const visBottom = vh > 0 ? Math.min(vh, cRect ? cRect.bottom : 0) : cRect ? cRect.bottom : 0;
      const visibleWidth = visRight - visLeft;
      const visibleHeight = visBottom - visTop;
      if (!cRect || cRect.width < 80 || cRect.height < 48 || visibleWidth < 80 || visibleHeight < 48) {
        hideOffscreenHints();
        return;
      }
      if (typeof win.getComputedStyle === 'function') {
        let cur = scrollEl;
        let depth = 0;
        while (cur && cur !== doc.body && cur !== doc.documentElement && depth < 12) {
          const cs = win.getComputedStyle(cur);
          if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0')) {
            hideOffscreenHints();
            return;
          }
          cur = cur.parentElement || (cur.parentNode && cur.parentNode !== doc ? cur.parentNode : null);
          depth += 1;
        }
      }

      const st = ensureOffscreenLayer();
      bindOffscreenObservers(st, scrollEl, rootEl);
      applyThemeAttributes(st.layerEl);

      const style = st.layerEl.style;
      const leftPx = `${Math.round(cRect.left)}px`;
      const topPx = `${Math.round(cRect.top)}px`;
      const widthPx = `${Math.round(cRect.width)}px`;
      const heightPx = `${Math.round(cRect.height)}px`;
      if (style.left !== leftPx) style.left = leftPx;
      if (style.top !== topPx) style.top = topPx;
      if (style.width !== widthPx) style.width = widthPx;
      if (style.height !== heightPx) style.height = heightPx;

      const stickyRank = getStickyLevelRank();
      const stickyLayers = [rootEl.querySelectorAll?.('.lt-section-head') || []];
      const isExpandedStickyRow = (row) =>
        row?.querySelector?.('.lt-row-btn')?.getAttribute?.('aria-expanded') === 'true';
      if (stickyRank >= 1) {
        stickyLayers.push([...(rootEl.querySelectorAll?.('.lt-row-space') || [])].filter(isExpandedStickyRow));
      }
      if (stickyRank >= 2) {
        stickyLayers.push([...(rootEl.querySelectorAll?.('.lt-row-project') || [])].filter(isExpandedStickyRow));
      }
      if (stickyRank >= 3) {
        stickyLayers.push([...(rootEl.querySelectorAll?.('.lt-row-topic') || [])].filter(isExpandedStickyRow));
      }

      let stickyBottom = cRect.top;
      const pinnedStickyEls = new Set();
      for (const candidates of stickyLayers) {
        let layerBottom = stickyBottom;
        for (const el of candidates) {
          if (!el || typeof el.getBoundingClientRect !== 'function') continue;
          const hRect = el.getBoundingClientRect();
          if (!hRect || hRect.height <= 0 || hRect.width <= 0) continue;
          if (hRect.top <= stickyBottom + 2 && hRect.bottom > stickyBottom) {
            pinnedStickyEls.add(el);
            layerBottom = Math.max(layerBottom, Math.ceil(hRect.bottom));
          }
        }
        stickyBottom = layerBottom;
      }
      const stickyTopInset = Math.max(0, stickyBottom - cRect.top);
      const topEdgeOffsetPx = `${stickyTopInset}px`;
      if (st.topEdge?.edgeEl?.style && st.topEdge.edgeEl.style.top !== topEdgeOffsetPx) {
        st.topEdge.edgeEl.style.top = topEdgeOffsetPx;
      }
      const topCutoff = stickyBottom;

      const makeBucket = () => ({
        total: 0,
        errorCount: 0,
        waitingCount: 0,
        unreadCount: 0,
        runningCount: 0,
        maxRank: 0,
        bestRow: null,
        bestRank: 0,
        bestDist: Infinity,
      });
      const above = makeBucket();
      const below = makeBucket();

      const activeEls = rootEl.querySelectorAll?.('[data-lt-indicator-status]') || [];
      for (const el of activeEls) {
        if (!el || typeof el.getBoundingClientRect !== 'function') continue;
        if (pinnedStickyEls.has(el)) continue;
        const status = el.getAttribute('data-lt-indicator-status');
        const rank = OFFSCREEN_STATUS_RANK[status] || 0;
        if (!rank) continue;
        const rRect = el.getBoundingClientRect();
        if (!rRect || rRect.height <= 0 || rRect.width <= 0) continue;

        let bucket = null;
        let dist = Infinity;
        if (rRect.bottom <= topCutoff + 4) {
          bucket = above;
          dist = topCutoff - rRect.bottom;
        } else if (rRect.top >= cRect.bottom - 4) {
          bucket = below;
          dist = rRect.top - cRect.bottom;
        }
        if (!bucket) continue;

        bucket.total += 1;
        if (status === 'error') bucket.errorCount += 1;
        else if (status === 'waiting') bucket.waitingCount += 1;
        else if (status === 'unread') bucket.unreadCount += 1;
        else if (status === 'running') bucket.runningCount += 1;

        if (rank > bucket.maxRank) bucket.maxRank = rank;
        if (rank > bucket.bestRank || (rank === bucket.bestRank && dist < bucket.bestDist)) {
          bucket.bestRank = rank;
          bucket.bestDist = dist;
          bucket.bestRow = el;
        }
      }

      const hasAny = above.total > 0 || below.total > 0;
      st.layerEl.hidden = !hasAny;
      applyOffscreenEdgeState(st.topEdge, above);
      applyOffscreenEdgeState(st.bottomEdge, below);
    }

    function scheduleOffscreenHintUpdate() {
      if (destroyed) return;
      if (settings.enabled === false || settings.activeConversations?.offscreenHint === false || !lastTakeoverActive) {
        if (offscreenRaf && typeof win.cancelAnimationFrame === 'function') {
          win.cancelAnimationFrame(offscreenRaf);
          offscreenRaf = 0;
        }
        hideOffscreenHints();
        return;
      }
      if (typeof win.requestAnimationFrame !== 'function') {
        updateOffscreenHintsNow();
        return;
      }
      if (offscreenRaf) return;
      offscreenRaf = win.requestAnimationFrame(() => {
        offscreenRaf = 0;
        updateOffscreenHintsNow();
      });
    }

    function restoreScrollSnapshot(snapshot, { skipRaf = false } = {}) {
      cancelPendingScrollRestore();
      if (!snapshot || snapshot.length === 0) return;
      for (const item of snapshot) {
        if (item.el.scrollTop !== item.scrollTop) {
          item.el.scrollTop = item.scrollTop;
        }
        if (item.el.scrollLeft !== item.scrollLeft) {
          item.el.scrollLeft = item.scrollLeft;
        }
      }
      if (skipRaf || typeof win.requestAnimationFrame !== 'function') return;
      pendingScrollSnapshot = snapshot;
      scrollRestoreRaf = win.requestAnimationFrame(() => {
        scrollRestoreRaf = 0;
        const activeSnapshot = pendingScrollSnapshot;
        pendingScrollSnapshot = null;
        if (destroyed || !activeSnapshot) return;
        for (const item of activeSnapshot) {
          if (item.scrollTop > 0 && item.el.scrollTop === 0) {
            item.el.scrollTop = item.scrollTop;
          }
          if (item.scrollLeft > 0 && item.el.scrollLeft === 0) {
            item.el.scrollLeft = item.scrollLeft;
          }
        }
      });
    }

    function render({ allowWhileMenuOpen = false } = {}) {
      if (destroyed || editingKey) return;
      if (menu.isOpen() && !allowWhileMenuOpen) {
        renderDeferredWhileMenuOpen = true;
        return;
      }
      renderDeferredWhileMenuOpen = false;
      ensureStyleSheet();

      const sidebarEl = doc.querySelector(Host.SIDEBAR_SEL);
      if (!sidebarEl) {
        releaseTakeover(null);
        return;
      }
      ensureNativeSidebarObserver(sidebarEl);

      if (settings.enabled === false) {
        if (lastTakeoverActive) releaseTakeover(sidebarEl);
        return;
      }

      // 1. 精准作用域校验：非 Group by Projects 模式立即退让恢复原生列表
      const inProjectsView = host.isGroupByProjectsMode();
      if (!inProjectsView) {
        if (lastTakeoverActive) releaseTakeover(sidebarEl);
        return;
      }

      host.captureAllNativeProjectCallbacks();
      syncNativeIcons(null, { rebuildOnChange: false });
      const includeArchived = Boolean(settings.showArchived || settings.onlyArchived);
      const onlyArchived = Boolean(settings.onlyArchived);
      const { projects, fromHostCatalog } = host.readProjects({ includeArchived });
      const convRead = host.readConversations(projects, tr('common.untitled'), { includeArchived, onlyArchived });
      currentCatalog = {
        projects,
        conversations: convRead.visibleConversations,
        allConvIds: convRead.allConvIds,
        archivedConvIds: convRead.archivedConvIds,
        fromHostCatalog,
      };
      scheduleCatalogReconcile();

      const activeCid = host.getActiveCascadeId();
      reconcilePendingNewConvTopic(activeCid);
      syncNewConvTopicBadge(activeCid);
      const searchQuery = host.readSearchQuery();
      const searchChanged = searchQuery !== lastSearchQuery;
      lastSearchQuery = searchQuery;
      if (searchChanged) suppressNextSortAnim = true;

      // 2. 更新活跃对话区状态机（冷启动会话摘要未就绪时不覆写持久化记录，变更时原子同步落盘）
      const activePoolSource = Array.isArray(convRead.activePoolConversations)
        ? convRead.activePoolConversations
        : currentCatalog.conversations.filter((c) => !c.archived);
      if (activePoolSource.length > 0 || currentCatalog.conversations.length > 0 || currentCatalog.allConvIds.length > 0) {
        catalogReadyForActivePool = true;
      }
      let activeResult;
      if (!catalogReadyForActivePool && activePoolSource.length === 0) {
        activeResult = {
          pool: activePool,
          allItems: [],
          visibleItems: [],
          hiddenCount: 0,
          activeCount: 0,
          topIndicator: { status: 'idle', priority: 0, subtype: '' },
        };
      } else {
        activeResult = Engine.reconcileActivePool({
          prevPool: activePool,
          conversations: activePoolSource,
          activeCascadeId: activeCid,
          prevActiveCascadeId,
          settings,
          expandedMore: activeExpandedMore,
          nowMs: Date.now(),
        });
        activePool = activeResult.pool;
        const persistedEntries = toPersistedActivePoolEntries(activePool);
        const nextPoolSig = serializeActivePool(persistedEntries);
        if (nextPoolSig !== lastPersistedActivePoolSig) {
          lastPersistedActivePoolSig = nextPoolSig;
          dispatchPatch({ type: 'syncActivePool', entries: persistedEntries }, { skipRender: true });
        }
      }
      prevActiveCascadeId = activeCid;

      // 3. 构建 L0-L4 视图模型（自由模式下同时运行方案 A 活跃上浮检测）
      let vm = Engine.buildSidebarViewModel({
        state,
        settings,
        projects: currentCatalog.projects,
        conversations: currentCatalog.conversations,
        searchQuery,
        tempExpandedIds,
        activeCascadeId: activeCid,
      });
      if (reconcileFreeFloating(vm, searchQuery)) {
        vm = Engine.buildSidebarViewModel({
          state,
          settings,
          projects: currentCatalog.projects,
          conversations: currentCatalog.conversations,
          searchQuery,
          tempExpandedIds,
          activeCascadeId: activeCid,
        });
        prevFloatState = buildFloatStateSnapshot(vm);
      }
      currentViewModel = vm;
      touchActiveTopicsIfNeeded(vm);

      // 4. 接管侧边栏并原地同步 Active Conversations（复用已有行节点避免右侧图标区闪烁）
      sidebarEl.setAttribute('data-lattice-takeover', '1');
      lastSidebarEl = sidebarEl;
      lastTakeoverActive = true;

      syncActiveZone(activeResult, activeCid, sidebarEl);

      // 5. 渲染 L0-L4 项目区（结构未变时原地 Patch 零重建；结构变更时复用已有会话行节点）
      const pinnedCollapsed = Boolean(vm.pinned.collapsed);
      const pinnedJustExpanded = pinnedSectionWasCollapsed && !pinnedCollapsed;
      pinnedSectionWasCollapsed = pinnedCollapsed;
      let rootEl = doc.getElementById(ROOT_ID);
      const rootAttached = Boolean(rootEl && rootEl.parentNode === sidebarEl);
      const mainStructSig = computeMainStructSig(vm, searchQuery);

      if (rootAttached && mainRefs && mainStructSig === lastMainStructSig && patchMainTreeInPlace(vm, activeCid)) {
        applyThemeAttributes(rootEl);
      } else {
        // 必须在任何 getOrBuildConvRow 复用移动已有 DOM 节点之前捕获滚动快照、旧位置快照并锁定高度，
        // 否则旧 rootEl 会在循环期间因节点被拔出而高度塌陷，导致 scrollTop 被提前归零或 FLIP 坐标失真。
        const prevMainRects = rootAttached ? captureMainSortSnapshot(rootEl) : new Map();
        clearSortSnapshotAnimStates(prevMainRects);
        const scrollSnapshot = captureScrollSnapshot(rootAttached ? rootEl : null, sidebarEl);
        const prevMinHeight = rootAttached && rootEl.style ? rootEl.style.minHeight : '';
        const lockedHeight = rootAttached ? (rootEl.offsetHeight || rootEl.getBoundingClientRect?.().height || 0) : 0;
        if (rootAttached && rootEl.style && lockedHeight > 0) {
          rootEl.style.minHeight = `${Math.ceil(lockedHeight)}px`;
        }

        const prevConvRows = mainRefs?.convs || null;
        const nextRefs = {
          sections: new Map(),
          spaces: new Map(),
          projects: new Map(),
          topics: new Map(),
          convs: new Map(),
        };
        const sections = [];

        try {
          // L0: Pinned（仅存在原生置顶会话时显示）
          const pinnedProjects = Array.isArray(vm.pinned.projects) ? vm.pinned.projects : [];
          const pinnedCount = vm.pinned.items.length + pinnedProjects.length;
          if (pinnedCount > 0) {
            const pinnedBody = Ui.el(doc, 'div', 'lt-section-body', null, { hidden: vm.pinned.collapsed ? '' : null });
            if (!vm.pinned.collapsed) {
              for (const c of vm.pinned.items) {
                pinnedBody.appendChild(
                  getOrBuildConvRow(
                    c,
                    {
                      scope: c.projectId ? 'projects' : 'conversations',
                      projectId: c.projectId || '',
                      pinnedSection: true,
                      activeCid,
                    },
                    prevConvRows,
                    nextRefs.convs
                  )
                );
              }
              for (const pr of pinnedProjects) {
                pinnedBody.appendChild(buildProjectBranch(pr, { spaceId: '', activeCid, prevConvRows, refs: nextRefs }));
              }
            }
            sections.push(
              Ui.el(doc, 'section', 'lt-section', null, { 'data-lt-section': 'pinned' }, [
                buildSectionHeader({
                  id: 'pinned',
                  title: tr('section.pinned'),
                  count: pinnedCount,
                  collapsed: vm.pinned.collapsed,
                  refs: nextRefs,
                }),
                pinnedBody,
              ])
            );
          }

          // L0: Projects
          const unpinnedProjectCount = currentCatalog.projects.filter((p) => !p.pinned).length;
          const projectsBody = Ui.el(doc, 'div', 'lt-section-body', null, { hidden: vm.projectsSection.collapsed ? '' : null });
          if (!vm.projectsSection.collapsed) {
            for (const sp of vm.projectsSection.spaces) {
              projectsBody.appendChild(buildSpaceBranch(sp, { activeCid, prevConvRows, refs: nextRefs }));
            }
            for (const pr of vm.projectsSection.ungroupedProjects) {
              projectsBody.appendChild(buildProjectBranch(pr, { spaceId: '', activeCid, prevConvRows, refs: nextRefs }));
            }
            if (searchQuery && vm.projectsSection.spaces.length === 0 && vm.projectsSection.ungroupedProjects.length === 0) {
              projectsBody.appendChild(Ui.el(doc, 'div', 'lt-empty', tr('common.searchNoResults')));
            }
          }
          sections.push(
            Ui.el(doc, 'section', 'lt-section', null, { 'data-lt-section': 'projects' }, [
              buildSectionHeader({
                id: 'projects',
                title: tr('section.projects'),
                count: unpinnedProjectCount,
                collapsed: vm.projectsSection.collapsed,
                indicator: vm.projectsSection.displayIndicator,
                dropAttrs: {
                  'data-lt-kind': 'projects_root',
                  'data-lt-scope': 'projects',
                  'data-lt-drop-target': '1',
                },
                actions: [
                  Ui.makeIconBtn(doc, 'spaceAdd', 16, tr('action.newSpace'), () => promptCreateSpace()),
                  Ui.makeIconBtn(doc, 'addProject', 16, tr('action.newProject'), (b) => host.triggerNativeAddProject(b)),
                  Ui.makeIconBtn(doc, 'sidebarCustomize', 16, tr('action.sidebarSettings'), (b) => openSidebarCustomizeMenu(b)),
                ],
                refs: nextRefs,
              }),
              projectsBody,
            ])
          );

          // L0: Conversations（等价自带 L2 容器）
          const convsBody = Ui.el(doc, 'div', 'lt-section-body', null, { hidden: vm.conversationsSection.collapsed ? '' : null });
          if (!vm.conversationsSection.collapsed) {
            if (vm.conversationsSection.items.length === 0) {
              convsBody.appendChild(Ui.el(doc, 'div', 'lt-empty', searchQuery ? tr('common.searchNoResults') : tr('empty.conversations')));
            } else {
              for (const it of vm.conversationsSection.items) {
                if (it.kind === 'topic') {
                  convsBody.appendChild(buildTopicBranch(it, { spaceId: '', activeCid, prevConvRows, refs: nextRefs }));
                } else {
                  convsBody.appendChild(
                    getOrBuildConvRow(
                      it,
                      {
                        scope: 'conversations',
                        projectId: '',
                        topicId: '',
                        activeCid,
                      },
                      prevConvRows,
                      nextRefs.convs
                    )
                  );
                }
              }
            }
          }
          sections.push(
            Ui.el(doc, 'section', 'lt-section', null, { 'data-lt-section': 'conversations' }, [
              buildSectionHeader({
                id: 'conversations',
                title: tr('section.conversations'),
                collapsed: vm.conversationsSection.collapsed,
                indicator: vm.conversationsSection.displayIndicator,
                dropAttrs: {
                  'data-lt-kind': 'conversations_root',
                  'data-lt-scope': 'conversations',
                  'data-lt-drop-target': '1',
                },
                actions: [
                  Ui.makeIconBtn(doc, 'topicAdd', 16, tr('action.newTopic'), () => promptCreateTopic('conversations')),
                  Ui.makeIconBtn(doc, 'plus', 16, tr('action.newConversation'), () => {
                    clearPendingNewConvTopic();
                    host.navigateToNewConversation('');
                  }),
                ],
                refs: nextRefs,
              }),
              convsBody,
            ])
          );

          if (prevConvRows && io) {
            for (const [k, row] of prevConvRows.entries()) {
              if (!nextRefs.convs.has(k)) io.unobserve?.(row);
            }
          }

          if (!rootAttached) {
            rootEl?.remove();
            rootEl = Ui.markOwned(Ui.el(doc, 'div', 'lt-root', null, { id: ROOT_ID }));
            sidebarEl.appendChild(rootEl);
          }
          applyThemeAttributes(rootEl);
          rootEl.replaceChildren(...sections);
          mainRefs = nextRefs;
          lastMainStructSig = mainStructSig;
        } finally {
          if (rootAttached && rootEl?.style && lockedHeight > 0) {
            rootEl.style.minHeight = prevMinHeight;
          }
        }
        restoreScrollSnapshot(scrollSnapshot, { skipRaf: Boolean(pendingLocateCid || pendingLocateTarget) });
        const nextMainRects = captureMainSortSnapshot(rootEl);
        applySortFloatAnimations(prevMainRects, nextMainRects, {
          enterParentKeys: new Set(['section:pinned']),
          allowEnter: rootAttached && !pinnedJustExpanded,
        });
      }
      suppressNextSortAnim = false;

      // 6. 活跃对话点击 / 图谱定位：滚动与一次性工作流光环绕一圈
      if (pendingLocateCid && !pendingLocateTarget) {
        pendingLocateTarget = { type: 'conv', id: pendingLocateCid, shineOnce: false };
        pendingLocateCid = '';
      }
      if (pendingLocateTarget) {
        const target = pendingLocateTarget;
        pendingLocateTarget = null;
        const safeId = String(target.id || '').replace(/"/g, '\\"');
        const clsMap = {
          space: '.lt-row-space',
          project: '.lt-row-project',
          topic: '.lt-row-topic',
          conv: '.lt-row-conv',
        };
        const sel = `${clsMap[target.type] || '.lt-row-conv'}[data-lt-id="${safeId}"]`;
        const targetRow = rootEl.querySelector(sel);
        if (targetRow) {
          const scrollInfo = scrollRowIntoSafeView(targetRow);
          runAfterScrollSettled(scrollInfo, () => {
            if (destroyed) return;
            const liveRoot = doc.getElementById(ROOT_ID) || rootEl;
            const liveRow = liveRoot?.querySelector?.(sel) || targetRow;
            if (!liveRow) return;
            if (target.shineOnce) {
              const oldRing = liveRow.querySelector?.('.lt-locate-shine-ring');
              if (oldRing) oldRing.remove();
              const ring = doc.createElement('span');
              ring.className = 'lt-locate-shine-ring';
              ring.setAttribute('aria-hidden', 'true');
              const rotor = doc.createElement('span');
              rotor.className = 'lt-shine-ring-rotor';
              ring.appendChild(rotor);
              liveRow.appendChild(ring);
              const rt = setTimeout(() => ring.remove(), 1520);
              rt?.unref?.();
            } else {
              triggerLocateSweep(liveRow);
            }
          });
        }
      }

      syncCatalogToSidecar(false);
      syncGraphActiveRows();
      scheduleOffscreenHintUpdate();
      if (graphDrawer && graphDrawer.isOpen()) {
        graphDrawer.setData({ state, catalog: currentCatalog, settings });
      }
    }

    function ensureNativeSidebarObserver(sidebarEl) {
      if (destroyed || typeof win.MutationObserver !== 'function' || !sidebarEl) return;
      if (observedSidebarEl === sidebarEl && sidebarMo) return;
      if (sidebarMo) {
        try {
          sidebarMo.disconnect();
        } catch {}
        sidebarMo = null;
      }
      observedSidebarEl = sidebarEl;
      sidebarMo = new win.MutationObserver((mutations) => {
        if (destroyed) return;
        for (const m of mutations) {
          const target = m.target;
          if (!target) continue;
          if (target.closest?.('[data-lattice-owned="1"]')) continue;
          if (m.type === 'attributes') {
            if (target === sidebarEl) continue;
            scheduleRender(false);
            return;
          }
          if (m.type === 'childList') {
            const changed = [...(m.addedNodes || []), ...(m.removedNodes || [])];
            const hasNativeMutation =
              changed.length === 0 ||
              changed.some((n) => n.nodeType !== 1 || n.getAttribute?.('data-lattice-owned') !== '1');
            if (hasNativeMutation) {
              scheduleRender(false);
              return;
            }
          }
        }
      });
      sidebarMo.observe(sidebarEl, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-unread', 'data-selected', 'data-status', 'class'],
      });
    }

    function scheduleRender(immediate = false) {
      if (destroyed) return;
      if (immediate) {
        if (renderRaf) {
          win.cancelAnimationFrame?.(renderRaf);
          renderRaf = 0;
        }
        render();
        return;
      }
      if (renderRaf) return;
      const raf = win.requestAnimationFrame || ((fn) => setTimeout(fn, 16));
      renderRaf = raf(() => {
        renderRaf = 0;
        if (!destroyed) render();
      });
    }

    function applySync(payload) {
      if (destroyed || !payload || typeof payload !== 'object') return false;
      if (Number(payload.httpPort) > 0) sidecarHttpPort = Number(payload.httpPort);
      const prevMode = lastSortingMode;
      if (payload.state) {
        const incoming = Engine.normalizeState(payload.state);
        if (incoming.revision >= state.revision || incoming.revision === 0) {
          state = incoming;
          const incomingEntries = toPersistedActivePoolEntries(state.activePool);
          const incomingPoolSig = serializeActivePool(incomingEntries);
          if (incomingPoolSig !== lastPersistedActivePoolSig) {
            activePool = incomingEntries;
            lastPersistedActivePoolSig = incomingPoolSig;
          }
        }
      }
      if (payload.settings) {
        settings = Engine.normalizeSettings(payload.settings);
        const nextMode = settings.sorting?.mode || 'active';
        if (prevMode !== nextMode) {
          handleSortingModeTransition(prevMode, nextMode);
        }
        syncMotionPaused();
      }
      scheduleRender(true);
      if (graphDrawer && graphDrawer.isOpen()) {
        graphDrawer.setData({ state, catalog: currentCatalog, settings });
      }
      return true;
    }

    // === 晶格关系图谱抽屉控制器与左侧栏联动 ===
    function locateNodeInLeftSidebar(node) {
      if (!node) return;
      const scope = node.scope === 'conversations' ? 'conversations' : 'projects';
      if (node.kind === 'conv') {
        host.navigateToConversation(node.entityId);
      }
      if (!lastTakeoverActive) {
        toast.show(tr('graph.toast.locatedFallback'));
        return;
      }
      const spaceId =
        node.kind === 'space'
          ? node.entityId
          : node.spaceId || (node.projectId ? state.projectsScope.projectToSpace[node.projectId] || '' : '');
      const projectId = node.kind === 'project' ? node.entityId : node.projectId || '';
      const topicId = node.kind === 'topic' ? node.entityId : node.topicId || '';
      pendingLocateTarget = { type: node.kind, id: node.entityId, shineOnce: true };
      dispatchPatch({
        type: 'expandPath',
        scope,
        spaceId: scope === 'projects' ? spaceId : '',
        projectId: scope === 'projects' ? projectId : '',
        topicId,
        clearManualUnread: false,
      });
      scheduleRender(true);
    }

    function openGraphNodeMenu(node, pos) {
      if (!node || !pos) return;
      const anchor = {
        getBoundingClientRect: () => ({
          left: pos.clientX,
          top: pos.clientY,
          right: pos.clientX,
          bottom: pos.clientY,
          width: 0,
          height: 0,
        }),
      };
      if (node.kind === 'space') {
        const sp =
          currentViewModel?.projectsSection?.spaces?.find((s) => s.id === node.entityId) ||
          state.projectsScope.spaces.find((s) => s.id === node.entityId);
        if (sp) openSpaceMenu(sp, anchor, null);
      } else if (node.kind === 'project') {
        const allProjs = [
          ...(currentViewModel?.projectsSection?.ungroupedProjects || []),
          ...(currentViewModel?.projectsSection?.spaces || []).flatMap((s) => s.projects || []),
        ];
        const proj =
          allProjs.find((p) => p.id === node.entityId) ||
          currentCatalog.projects.find((p) => p.id === node.entityId);
        if (proj) openProjectMenu(proj, anchor, null);
      } else if (node.kind === 'topic') {
        const scope = node.scope === 'conversations' ? 'conversations' : 'projects';
        const pool =
          scope === 'conversations'
            ? state.conversationsScope.topics
            : state.projectsScope.topicsByProject[node.projectId] || [];
        const tp = pool.find((t) => t.id === node.entityId);
        if (tp) {
          openTopicMenu({ ...tp, scope, projectId: node.projectId || '' }, anchor, null);
        }
      } else if (node.kind === 'conv') {
        const conv = currentCatalog.conversations.find((c) => c.cascadeId === node.entityId);
        if (conv) {
          const scope = node.scope === 'conversations' ? 'conversations' : 'projects';
          const bucket = scope === 'conversations' ? state.conversationsScope : state.projectsScope;
          const meta = bucket.convMeta?.[conv.cascadeId] || {};
          openConvMenu(
            { ...conv, sticked: Boolean(meta.sticked) },
            anchor,
            null,
            {
              scope,
              projectId: node.projectId || '',
              topicId: node.topicId || '',
              fromGraph: true,
            }
          );
        }
      }
    }

    function syncGraphActiveRows() {
      const rootEl = doc.getElementById(ROOT_ID);
      if (!rootEl) return;
      for (const el of rootEl.querySelectorAll('[data-graph-active="1"]')) {
        el.removeAttribute('data-graph-active');
      }
      if (!graphDrawer || !graphDrawer.isOpen()) return;
      const view = graphDrawer.getView?.();
      if (!view || typeof view !== 'object') return;
      const esc = (s) => (win?.CSS?.escape ? win.CSS.escape(String(s)) : String(s).replace(/["\\]/g, '\\$&'));
      let targetRow = null;
      if (view.kind === 'domain' && view.spaceId && view.spaceId !== '__ungrouped__') {
        targetRow = rootEl.querySelector(`.lt-row-space[data-lt-id="${esc(view.spaceId)}"]`);
      } else if (view.kind === 'core' && view.projectId && view.projectId !== '__conversations__') {
        targetRow = rootEl.querySelector(`.lt-row-project[data-lt-id="${esc(view.projectId)}"]`);
      }
      if (targetRow) {
        targetRow.setAttribute('data-graph-active', '1');
      }
    }

    const graphDrawer =
      GraphEngine && GraphCanvas && GraphDrawer
        ? GraphDrawer.createGraphDrawer({
            win,
            doc,
            Ui,
            graphEngine: GraphEngine,
            graphCanvas: GraphCanvas,
            tr,
            isDarkMode: () => host.collectHostThemeMeta?.().themeMode !== 'light',
            isPowerSavingPaused: () => Boolean(settings.powerSavingMode && (doc.hidden || !doc.hasFocus?.())),
            onRequestMetrics: () => {
              const conversationIds = currentCatalog.conversations.map((c) => c.cascadeId);
              sendBridge('requestGraphMetrics', { conversationIds });
            },
            onUpdateGraphSettings: (graphPatch) => {
              updateSettings({ graph: graphPatch });
            },
            onOpenConv: (node) => locateNodeInLeftSidebar(node),
            onLocateNode: (node) => locateNodeInLeftSidebar(node),
            onOpenNodeMenu: (node, pos) => openGraphNodeMenu(node, pos),
            onDismissMenus: () => menu.closeAll(),
            onViewStateChange: () => syncGraphActiveRows(),
          })
        : null;

    function openGraph(view = { kind: 'global' }) {
      if (!graphDrawer) return false;
      const targetView = view && typeof view === 'object' ? view : { kind: 'global' };
      graphDrawer.setData({ state, catalog: currentCatalog, settings });
      const openedNow = graphDrawer.toggle(targetView);
      if (openedNow) {
        sendBridge('graphViewSync', { view: targetView });
      }
      return openedNow;
    }

    function applyGraphMetrics(payload) {
      if (destroyed || !graphDrawer || !payload || typeof payload !== 'object') return false;
      graphDrawer.setData({ metrics: payload, isMetricsOnly: true });
      return true;
    }

    function applyGraphAction(action) {
      if (destroyed || !action || typeof action !== 'object') return false;
      if (action.type === 'openConv' || action.type === 'locateNode') {
        if (action.node && typeof action.node === 'object') {
          locateNodeInLeftSidebar(action.node);
          return true;
        }
      }
      return false;
    }

    function isConversationContentTarget(target) {
      if (!target || target === win) return false;
      if (target === doc || target === doc.documentElement || target === doc.body) return true;
      if (typeof target.closest !== 'function') return false;
      if (target.closest('[data-lattice-owned="1"]')) return false;
      if (target.closest(Host.SIDEBAR_SEL) || target.closest(Host.NAV_SEL)) return false;
      if (
        target.closest(
          'aside, nav, [role="menu"], [role="menubar"], [role="dialog"], [role="alertdialog"], [data-testid="context-menu-popup"], [data-testid="context-menu-submenu-popup"], .agy-overlay'
        )
      ) {
        return false;
      }
      return true;
    }

    function maybeMarkActiveConvReadOnInteraction(target) {
      if (destroyed || !isConversationContentTarget(target)) return;
      const activeCid = host.getActiveCascadeId();
      if (!activeCid) return;
      const activeConv = currentCatalog.conversations.find((c) => c && c.cascadeId === activeCid);
      if (!activeConv || !activeConv.unread) return;
      Promise.resolve(host.markConversationReadByInteraction?.(activeCid)).then(() => {
        if (!destroyed) scheduleRender(false);
      });
      scheduleRender(false);
    }

    // 全局交互与宿主变化监听
    const onDocPointerDown = (e) => {
      cancelPendingScrollRestore();
      hoverCard.hide();
      if (menu.isOpen() && !menu.containsNode(e.target)) {
        menu.closeAll();
      }
      maybeMarkActiveConvReadOnInteraction(e.target);
    };
    const onDocWheel = (e) => {
      cancelPendingScrollRestore();
      maybeMarkActiveConvReadOnInteraction(e?.target);
    };
    const onDocScroll = (e) => {
      hoverCard.hide();
      maybeMarkActiveConvReadOnInteraction(e?.target);
    };
    const onDocFocusIn = (e) => {
      maybeMarkActiveConvReadOnInteraction(e?.target);
    };
    const onDocInput = (e) => {
      const t = e.target;
      if (t && t.tagName === 'INPUT' && !t.closest?.('[data-lattice-owned="1"]')) {
        scheduleRender(false);
      }
      maybeMarkActiveConvReadOnInteraction(t);
    };
    const onPopState = () => scheduleRender(false);
    const onFocusBlur = () => {
      hoverCard.hide();
      syncMotionPaused();
      syncHostThemeToSidecar(false);
    };

    doc.addEventListener('pointerdown', onDocPointerDown, true);
    doc.addEventListener('wheel', onDocWheel, { capture: true, passive: true });
    doc.addEventListener('scroll', onDocScroll, true);
    doc.addEventListener('focusin', onDocFocusIn, true);
    doc.addEventListener('input', onDocInput, true);
    win.addEventListener('popstate', onPopState);
    win.addEventListener('focus', onFocusBlur);
    win.addEventListener('blur', onFocusBlur);
    doc.addEventListener('visibilitychange', onFocusBlur);
    cleanups.push(
      () => doc.removeEventListener('pointerdown', onDocPointerDown, true),
      () => doc.removeEventListener('wheel', onDocWheel, true),
      () => doc.removeEventListener('scroll', onDocScroll, true),
      () => doc.removeEventListener('focusin', onDocFocusIn, true),
      () => doc.removeEventListener('input', onDocInput, true),
      () => win.removeEventListener('popstate', onPopState),
      () => win.removeEventListener('focus', onFocusBlur),
      () => win.removeEventListener('blur', onFocusBlur),
      () => doc.removeEventListener('visibilitychange', onFocusBlur)
    );

    if (typeof win.MutationObserver === 'function' && doc.body) {
      const mo = new win.MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.target && m.target.closest?.('[data-lattice-owned="1"]')) continue;
          if (m.type === 'attributes' && m.target === doc.documentElement) {
            syncHostThemeToSidecar(false);
            continue;
          }
          if (m.type === 'childList') {
            for (const n of m.addedNodes || []) {
              if (n.nodeType === 1 && n.getAttribute?.('data-lattice-owned') !== '1') {
                const cls = String(n.getAttribute?.('class') || (typeof n.className === 'string' ? n.className : '') || '');
                const tid = n.getAttribute?.('data-testid') || '';
                const role = n.getAttribute?.('role') || '';
                if (
                  tid === 'context-menu-popup' ||
                  tid === 'context-menu-submenu-popup' ||
                  role === 'menu' ||
                  cls.includes('agy-overlay') ||
                  n.querySelector?.('[data-testid="context-menu-popup"]') ||
                  n.querySelector?.('[role="menu"]')
                ) {
                  const raf = win.requestAnimationFrame || ((fn) => setTimeout(fn, 16));
                  raf(() => {
                    if (destroyed) return;
                    host.sampleNativeMenuStyles?.(n);
                    syncNativeIcons(n, { rebuildOnChange: true });
                  });
                }
                if (
                  n.matches?.(Host.SIDEBAR_SEL) ||
                  n.querySelector?.(Host.SIDEBAR_SEL) ||
                  n.matches?.('[data-testid="section-header"]') ||
                  (pendingNewConvTopic &&
                    (n.matches?.(Host.PROJECT_SELECTOR_TRIGGER_SEL) ||
                      n.querySelector?.(Host.PROJECT_SELECTOR_TRIGGER_SEL) ||
                      n.matches?.(Host.LOCATION_SELECTOR_TRIGGER_SEL) ||
                      n.querySelector?.(Host.LOCATION_SELECTOR_TRIGGER_SEL)))
                ) {
                  scheduleRender(false);
                  return;
                }
              }
            }
          }
        }
      });
      mo.observe(doc.body, { childList: true, subtree: true });
      mo.observe(doc.documentElement, { attributes: true, attributeFilter: ['class', 'data-ag-cs-theme', 'data-ag-cs-lang', 'lang'] });
      cleanups.push(() => mo.disconnect());
    }

    syncMotionPaused();
    host.restoreCachedNativeMenuStyles?.();
    host.sampleNativeMenuStyles?.();
    scheduleRender(true);
    syncHostThemeToSidecar(true);

    pollTimer = setInterval(() => {
      if (!destroyed && !doc.hidden && !dnd.isDragging()) {
        scheduleRender(false);
      }
    }, 3000);
    pollTimer?.unref?.();

    themeTimer = setInterval(() => {
      if (!destroyed && !doc.hidden) syncHostThemeToSidecar(false);
    }, 6000);
    themeTimer?.unref?.();

    function teardown() {
      if (destroyed) return;
      destroyed = true;
      if (renderRaf) win.cancelAnimationFrame?.(renderRaf);
      cancelPendingScrollRestore();
      clearActiveExitingItems(activeRefs);
      if (typeof cancelPendingLocateWait === 'function') {
        cancelPendingLocateWait();
        cancelPendingLocateWait = null;
      }
      if (navRenderTimer) clearTimeout(navRenderTimer);
      if (reconcileTimer) clearTimeout(reconcileTimer);
      if (pollTimer) clearInterval(pollTimer);
      if (themeTimer) clearInterval(themeTimer);
      if (io) io.disconnect();
      if (sidebarMo) {
        sidebarMo.disconnect();
        sidebarMo = null;
        observedSidebarEl = null;
      }
      menu.closeAll();
      hoverCard.hide();
      toast.dismiss();
      if (graphDrawer) graphDrawer.destroy();
      dnd.destroy();
      host.dispose();
      while (cleanups.length) {
        try {
          cleanups.pop()();
        } catch {}
      }
      releaseTakeover(doc.querySelector(Host.SIDEBAR_SEL));
      teardownOffscreenHints();
      host.clearNativeMenuStyleVars?.();
      Ui.setNativeIconRegistry?.(null);
      doc.getElementById(STYLE_ID)?.remove();
      doc.documentElement?.removeAttribute('data-lattice-motion-paused');
    }

    return {
      applySync,
      applyGraphMetrics,
      applyGraphAction,
      openGraph,
      render,
      scheduleRender,
      dispatchPatch,
      updateSettings,
      teardown,
      getDebugState: () => ({
        settings,
        state,
        activePool,
        takeoverActive: lastTakeoverActive,
        viewModel: currentViewModel,
        pendingNewConvTopic,
      }),
    };
  }

  // 自动幂等挂载（浏览器注入上下文中执行）
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const boot = window.__AGY_LATTICE_BOOTSTRAP__ || {};
    const globalKey = boot.globalKey || '__AGY_LATTICE__';
    if (window[globalKey] && typeof window[globalKey].teardown === 'function') {
      try {
        window[globalKey].teardown();
      } catch {}
    }
    const inst = createLatticeClient({ win: window, doc: document, boot });
    if (inst) {
      window[globalKey] = inst;
    }
  }

  G.__AGY_LATTICE_MODS__ = G.__AGY_LATTICE_MODS__ || {};
  G.__AGY_LATTICE_MODS__.client = { createLatticeClient };
  if (typeof module === 'object' && module.exports) {
    module.exports = { createLatticeClient };
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
