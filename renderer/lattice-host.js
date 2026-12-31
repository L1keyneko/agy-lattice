// AGY Lattice - Host Bridge (React Fiber / Redux Store / projectManagementService / View Mode / Theme Tokens)
(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const SIDEBAR_SEL = '[data-testid="conversation-list-sidebar"]';
  const NAV_SEL = '[data-testid="sidebar-navigation-items"]';
  const PROJECT_SELECTOR_TRIGGER_SEL = '[data-testid="project-selector-trigger"]';
  const LOCATION_SELECTOR_TRIGGER_SEL = '[data-testid="location-selector-trigger"]';
  const CHANGE_THROTTLE_MS = 140;
  const NATIVE_MENU_SAMPLE_STORAGE_KEY = 'agy-lattice:native-menu-sample.v1';
  const ALLOWED_SVG_SHAPE_TAGS = new Set(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse']);
  const ALLOWED_SVG_SHAPE_ATTRS = new Set([
    'd',
    'cx',
    'cy',
    'r',
    'rx',
    'ry',
    'x',
    'y',
    'x1',
    'y1',
    'x2',
    'y2',
    'width',
    'height',
    'points',
    'fill',
    'stroke',
    'stroke-width',
    'stroke-linecap',
    'stroke-linejoin',
    'opacity',
    'fill-rule',
    'clip-rule',
  ]);
  const LUCIDE_ICON_CLASS_MAP = {
    'lucide-folder': 'folder',
    'lucide-folder-open': 'folderOpen',
    'lucide-folders': 'space',
    'lucide-folder-plus': 'spaceAdd',
    'lucide-list-plus': 'topicAdd',
    'lucide-message-square': 'chat',
    'lucide-chevron-right': 'chevronRight',
    'lucide-plus': 'plus',
    'lucide-ellipsis': 'moreHoriz',
    'lucide-more-horizontal': 'moreHoriz',
    'lucide-ellipsis-vertical': 'moreHoriz',
    'lucide-more-vertical': 'moreHoriz',
    'lucide-archive': 'archive',
    'lucide-trash-2': 'trash',
    'lucide-trash': 'trash',
    'lucide-pencil': 'edit',
    'lucide-square-pen': 'edit',
    'lucide-bookmark': 'stick',
    'lucide-pin': 'pin',
    'lucide-pin-off': 'unpin',
    'lucide-mail-unread': 'unread',
    'lucide-circle-dot': 'unread',
    'lucide-folder-input': 'move',
    'lucide-folder-output': 'remove',
    'lucide-copy': 'copy',
    'lucide-settings': 'settings',
    'lucide-external-link': 'external',
    'lucide-columns-2': 'split',
    'lucide-rows-2': 'splitDown',
    'lucide-git-fork': 'fork',
    'lucide-split': 'fork',
    'lucide-square': 'stop',
    'lucide-check': 'check',
    'lucide-triangle-alert': 'alert',
  };
  const NATIVE_MENU_CSS_VAR_KEYS = [
    '--lt-native-menu-min-w',
    '--lt-native-menu-pad',
    '--lt-native-menu-radius',
    '--lt-native-menu-bg',
    '--lt-native-menu-border',
    '--lt-native-menu-border-color',
    '--lt-native-menu-shadow',
    '--lt-native-menu-blur',
    '--lt-native-menu-gap',
    '--lt-native-menu-font-size',
    '--lt-native-item-min-h',
    '--lt-native-item-pad',
    '--lt-native-item-radius',
    '--lt-native-item-font-size',
    '--lt-native-item-line-height',
    '--lt-native-item-font-weight',
    '--lt-native-item-gap',
    '--lt-native-item-color',
    '--lt-native-sep-h',
    '--lt-native-sep-margin',
    '--lt-native-sep-bg',
    '--lt-native-sep-bg-img',
  ];
  const VIRTUAL_NON_PROJECT_IDS = new Set([
    'outside-of-project',
    'standalone',
    'unassigned',
    '__general__',
  ]);
  const UNREAD_BOOL_KEYS = ['isUnread', 'hasUnread', 'unread', 'hasUnreadResponse', 'showUnreadDot'];

  function readBooleanFlag(obj, keys) {
    if (!obj || typeof obj !== 'object') return null;
    for (const k of keys) {
      if (typeof obj[k] === 'boolean') return obj[k];
    }
    return null;
  }

  const safe = (fn) => {
    try {
      return fn();
    } catch {
      return undefined;
    }
  };
  const isFn = (v) => typeof v === 'function';
  const isObj = (v) => Boolean(v && typeof v === 'object');
  const isStr = (v) => typeof v === 'string';
  const isArr = Array.isArray;
  const qs = (n, s) => n?.querySelector?.(s) || null;
  const qsa = (n, s) => (n?.querySelectorAll ? Array.from(n.querySelectorAll(s)) : []);
  const ga = (n, k) => n?.getAttribute?.(k);
  const cssEsc = (s) =>
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(s)
      : String(s).replace(/["\\]/g, '\\$&');

  function findFiber(node, prefix = '__reactFiber$') {
    if (!node) return null;
    const fk = Object.keys(node).find(
      (k) => k.startsWith(prefix) || (prefix === '__reactContainer$' && k.startsWith('__reactFiber$'))
    );
    return fk ? node[fk] : null;
  }

  function normalizeUriKey(raw) {
    if (!isStr(raw)) return '';
    let s = raw.trim();
    if (!s) return '';
    if (/^file:\/\//i.test(s)) {
      s = s.replace(/^file:\/\//i, '');
      try {
        s = decodeURIComponent(s);
      } catch {}
      if (/^\/[a-zA-Z]:/.test(s)) s = s.slice(1);
    }
    if (s.startsWith('\\\\?\\')) s = s.slice(4);
    const wsl = s.match(/^\/mnt\/([a-zA-Z])(?:\/(.*))?$/);
    if (wsl) {
      const rest = String(wsl[2] || '').replace(/\/+/g, '/').replace(/^\/+|\/+$/g, '');
      return rest ? `${wsl[1].toLowerCase()}:/${rest.toLowerCase()}` : `${wsl[1].toLowerCase()}:/`;
    }
    s = s.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/g, '');
    if (/^[a-zA-Z]:$/.test(s)) return `${s.toLowerCase()}/`;
    if (/^[a-zA-Z]:\//.test(s)) return s.toLowerCase();
    return s || '/';
  }

  function parseTsMs(raw) {
    if (raw == null || raw === '') return 0;
    if (typeof raw === 'bigint' || typeof raw === 'number') {
      const n = Number(raw);
      return !Number.isFinite(n) || n <= 0 ? 0 : n < 1e11 ? Math.floor(n * 1000) : Math.floor(n);
    }
    if (isStr(raw)) {
      const s = raw.trim();
      if (!s) return 0;
      if (/^\d+(?:\.\d+)?$/.test(s)) return parseTsMs(Number(s));
      const p = Date.parse(s);
      return Number.isFinite(p) && p > 0 ? p : 0;
    }
    if (isObj(raw)) {
      const sec = Number(raw.seconds ?? raw.sec);
      if (Number.isFinite(sec) && sec > 0) {
        const nanos = Number(raw.nanos || 0);
        return Math.floor(sec * 1000 + (Number.isFinite(nanos) ? nanos / 1e6 : 0));
      }
    }
    return 0;
  }

  function isNotSubOrSystemConversation(s) {
    if (!isObj(s)) return false;
    const ann = s.annotations;
    if (s.killed || ann?.hidden || s.forkParentConversationId) return false;
    const meta = s.trajectoryMetadata || {};
    if (meta.parentConversationId || meta.isBattleModeFork || meta.sourceMetadata?.hideFromConversationList) {
      return false;
    }
    const tt = s.trajectoryType;
    return tt !== 'SIDE_QUESTION' && tt !== 'COMMIT_MESSAGE_GENERATION' && tt !== 2 && tt !== 3;
  }

  function isVisibleConversation(s) {
    if (!isNotSubOrSystemConversation(s)) return false;
    return !s.archived && !s.annotations?.archived;
  }

  function isRunningConversation(s) {
    if (!isObj(s)) return false;
    const st = String(s.status ?? '').toUpperCase();
    return (
      s.status === 2 ||
      st === 'RUNNING' ||
      st === 'CASCADE_RUN_STATUS_RUNNING' ||
      st === 'CASCADE_RUN_STATUS_BUSY' ||
      Boolean(s.notFullyIdle || s.hasRunningSubagents || s.hasActiveChildren)
    );
  }

  function isWaitingOrErrorConversation(s) {
    if (!isObj(s)) return { waiting: false, error: false };
    const st = String(s.status ?? '').toUpperCase();
    const term = String(s.latestExecutorTerminationReason ?? '').toUpperCase();
    const hasError =
      st.includes('ERROR') ||
      st.includes('FAILED') ||
      term.includes('ERROR') ||
      term.includes('FAILED') ||
      Boolean(s.hasError || s.lastError);
    const waitingSteps = Array.isArray(s.waitingSteps) ? s.waitingSteps : [];
    const canceled = term === 'EXECUTOR_TERMINATION_REASON_USER_CANCELED';
    const waiting =
      !canceled &&
      (waitingSteps.length > 0 ||
        st.includes('WAITING') ||
        Boolean(s.waitingForUser || s.needsApproval || s.hasPendingApproval));
    return { waiting, error: hasError };
  }

  function readSummariesMap(st) {
    return st?.trajectorySummaries?.summaries || st?.conversation?.summaries || null;
  }

  function isSidecarHostProject(entry, proj) {
    return Boolean(
      isObj(proj?.sidecar) ||
        isObj(entry?.sidecar) ||
        proj?.sidecarId ||
        entry?.sidecarId ||
        proj?.isSidecar ||
        entry?.isSidecar ||
        isObj(proj?.mcpServer) ||
        isObj(entry?.mcpServer)
    );
  }

  function isOutsideOfProjectEntry(entry, proj, id) {
    const idLower = String(id || '').trim().toLowerCase();
    if (VIRTUAL_NON_PROJECT_IDS.has(idLower)) return true;
    if (Boolean(proj?.isOutsideOfProject || entry?.isOutsideOfProject || proj?.isStandalone || entry?.isStandalone)) {
      return true;
    }
    const rawName = String(proj?.name || proj?.label || '').trim().toLowerCase();
    const resources = isArr(proj?.projectResources?.resources) ? proj.projectResources.resources : [];
    const hasValidFolder = resources.some((res) => {
      const v = res?.type?.value;
      const uri = isStr(v) ? v : v?.folderUri || v?.uri || v?.path || res?.folderUri || res?.gitFolder?.folderUri || '';
      return Boolean(isStr(uri) && uri.trim());
    });
    return rawName === 'outside of project' && !hasValidFolder;
  }

  function isArchivedHostProject(entry, proj) {
    return Boolean(proj?.archived || entry?.archived);
  }

  function isExcludedHostProject(entry, proj, id, { includeArchived = false } = {}) {
    const idLower = String(id || '').trim().toLowerCase();
    if (!idLower) return true;
    if (isOutsideOfProjectEntry(entry, proj, idLower)) return true;
    // 排除所有插件 Sidecar / MCP / 系统内部虚拟项目
    if (isSidecarHostProject(entry, proj) || Boolean(proj?.isInternal || entry?.isInternal || proj?.isSystem || entry?.isSystem)) {
      return true;
    }
    // 排除宿主隐藏的工作区；已归档工作区按 includeArchived 开关决定是否显示
    if (Boolean(proj?.hidden || entry?.hidden || proj?.isHidden || entry?.isHidden)) {
      return true;
    }
    if (!includeArchived && isArchivedHostProject(entry, proj)) {
      return true;
    }
    return false;
  }

  function isThirdPartyInjectedSvg(svgEl) {
    const rawCls = String(ga(svgEl, 'class') || (typeof svgEl.className === 'string' ? svgEl.className : '') || '');
    return /\b(?:ag-anim-icon|ag-prism-|gn-ico|ag-spark-orbit-svg)\b/.test(rawCls);
  }

  function serializeNativeSvg(svgEl) {
    if (!svgEl || String(svgEl.tagName || '').toLowerCase() !== 'svg') return null;
    if (isThirdPartyInjectedSvg(svgEl)) return null;
    const rawChildren = Array.from(svgEl.children || []);
    if (rawChildren.length === 0) return null;
    const shapes = [];
    for (const ch of rawChildren) {
      const tag = String(ch?.tagName || '').toLowerCase();
      if (!ALLOWED_SVG_SHAPE_TAGS.has(tag)) continue;
      const attrs = {};
      if (ch.attributes && typeof ch.attributes.length === 'number') {
        for (let i = 0; i < ch.attributes.length; i++) {
          const a = ch.attributes[i];
          if (a && ALLOWED_SVG_SHAPE_ATTRS.has(a.name)) attrs[a.name] = String(a.value);
        }
      } else if (ch.attrs instanceof Map) {
        for (const [k, v] of ch.attrs.entries()) {
          if (ALLOWED_SVG_SHAPE_ATTRS.has(k)) attrs[k] = String(v);
        }
      }
      if (Object.keys(attrs).length > 0) shapes.push({ tag, attrs });
    }
    if (shapes.length === 0) return null;
    const rawCls = String(ga(svgEl, 'class') || (typeof svgEl.className === 'string' ? svgEl.className : '') || '');
    const safeClasses = rawCls
      .split(/\s+/)
      .filter((c) => c === 'lucide' || /^lucide-[a-z0-9-]+$/i.test(c));
    const viewBox = String(ga(svgEl, 'viewBox') || '0 -960 960 960');
    const rawFill = ga(svgEl, 'fill');
    const rawStroke = ga(svgEl, 'stroke');
    const hasChildFill = shapes.some((s) => s.attrs && s.attrs.fill && s.attrs.fill !== 'none');
    const fill =
      rawFill !== null && rawFill !== undefined && rawFill !== ''
        ? String(rawFill)
        : hasChildFill
          ? 'none'
          : rawStroke && rawStroke !== 'none'
            ? 'none'
            : 'currentColor';
    const stroke = rawStroke !== null && rawStroke !== undefined && rawStroke !== 'none' ? String(rawStroke) : '';
    return {
      viewBox,
      fill,
      stroke,
      strokeWidth: stroke ? String(ga(svgEl, 'stroke-width') || '') : '',
      strokeLinecap: stroke ? String(ga(svgEl, 'stroke-linecap') || 'round') : '',
      strokeLinejoin: stroke ? String(ga(svgEl, 'stroke-linejoin') || 'round') : '',
      className: safeClasses.join(' '),
      shapes,
    };
  }

  function inferIconNameFromSvg(svgEl) {
    const rawCls = String(ga(svgEl, 'class') || (typeof svgEl.className === 'string' ? svgEl.className : '') || '');
    for (const tok of rawCls.split(/\s+/)) {
      if (tok && LUCIDE_ICON_CLASS_MAP[tok]) return LUCIDE_ICON_CLASS_MAP[tok];
    }
    return '';
  }

  function extractProjectCallbacksFromRow(rowEl) {
    let f = findFiber(qs(rowEl, 'button[aria-haspopup="menu"]'));
    let result = null;
    for (let d = 0; d < 24 && f; d++, f = f.return) {
      const mp = f.memoizedProps;
      if (!mp || typeof mp !== 'object') continue;
      if (
        !result &&
        ('onSettingsClick' in mp ||
          'onRevealClick' in mp ||
          'onDeleteClick' in mp ||
          'onCopyClick' in mp ||
          'onPinClick' in mp)
      ) {
        result = {
          onPinClick: isFn(mp.onPinClick) ? mp.onPinClick : null,
          onTogglePin: isFn(mp.onTogglePin) ? mp.onTogglePin : null,
          isPinned: typeof mp.isPinned === 'boolean' ? mp.isPinned : undefined,
          onCopyClick: isFn(mp.onCopyClick) ? mp.onCopyClick : null,
          onSettingsClick: isFn(mp.onSettingsClick) ? mp.onSettingsClick : null,
          onRevealClick: isFn(mp.onRevealClick) ? mp.onRevealClick : null,
          onDeleteClick: isFn(mp.onDeleteClick) ? mp.onDeleteClick : null,
        };
      }
      if ('onTogglePin' in mp && isFn(mp.onTogglePin)) {
        if (!result) {
          result = {
            onPinClick: null,
            onTogglePin: mp.onTogglePin,
            isPinned: typeof mp.isPinned === 'boolean' ? mp.isPinned : undefined,
            onCopyClick: null,
            onSettingsClick: null,
            onRevealClick: null,
            onDeleteClick: null,
          };
        } else {
          if (!result.onTogglePin) result.onTogglePin = mp.onTogglePin;
          if (typeof result.isPinned !== 'boolean' && typeof mp.isPinned === 'boolean') {
            result.isPinned = mp.isPinned;
          }
        }
        break;
      }
    }
    return result;
  }

  function createHostBridge({
    win,
    doc,
    hostStore = null,
    hostServices = null,
    hostRouter = null,
    hostClient = null,
    onHostChange = null,
  } = {}) {
    let store = hostStore;
    let services = hostServices;
    let router = hostRouter;
    let client = hostClient;
    let storeUnsub = null;
    let pmsUnsub = null;
    let disposed = false;
    let changeTimer = 0;
    let changePending = false;
    let lastNotifyAt = 0;
    const nativeCallbacksByProject = new Map();
    let nativeTogglePinProject = null;
    const localPinnedProjectOverride = new Map();
    const PIN_OVERRIDE_TTL_MS = 3000;
    const lastOutsideProjectIds = new Set();
    const lastSidecarProjectIds = new Set();
    const optimisticTitles = new Map();
    const prevRunningByCid = new Map();
    const runningSinceByCid = new Map();
    const localCompletedUnreadByCid = new Map();
    const localReadAtByCid = new Map();
    const localUnreadOverrideByCid = new Map();
    let lastObservedActiveCid = '';
    let hasObservedActiveCid = false;
    let optimisticTitleSeq = 0;
    const OPTIMISTIC_TITLE_TTL_MS = 15000;
    const UNREAD_OVERRIDE_TTL_MS = 15000;
    const nativeIconRegistry = { icons: Object.create(null), strokeWidth: '' };
    let lastMenuSampleTheme = '';
    let lastMenuSampleSig = '';

    function emitHostChangeThrottled() {
      if (disposed || !isFn(onHostChange)) return;
      const now = Date.now();
      const elapsed = lastNotifyAt > 0 ? now - lastNotifyAt : CHANGE_THROTTLE_MS;
      if (elapsed >= CHANGE_THROTTLE_MS && !changeTimer) {
        lastNotifyAt = now;
        onHostChange();
        return;
      }
      changePending = true;
      if (!changeTimer) {
        const waitMs = Math.max(16, CHANGE_THROTTLE_MS - Math.max(0, elapsed));
        changeTimer = setTimeout(() => {
          changeTimer = 0;
          if (disposed || !changePending) return;
          changePending = false;
          lastNotifyAt = Date.now();
          onHostChange();
        }, waitMs);
        changeTimer?.unref?.();
      }
    }

    function bindSubscriptions() {
      if (disposed) return;
      if (store && !storeUnsub && isFn(store.subscribe)) {
        storeUnsub = store.subscribe(() => emitHostChangeThrottled());
      }
      const pms = services?.core?.projectManagementService;
      if (pms && !pmsUnsub && isFn(pms.onDidAnyProjectChange)) {
        const disp = safe(() => pms.onDidAnyProjectChange(() => emitHostChangeThrottled()));
        if (isFn(disp?.dispose)) pmsUnsub = () => safe(() => disp.dispose());
        else if (isFn(disp)) pmsUnsub = disp;
      }
    }

    function probe() {
      if (store && services && router && client) {
        bindSubscriptions();
        return true;
      }
      const rootEl = doc?.getElementById?.('root') || doc?.body?.firstElementChild;
      const rawFiber = findFiber(rootEl, '__reactContainer$');
      const start = rawFiber?.current || rawFiber?.stateNode?.current || rawFiber;
      if (!start) {
        bindSubscriptions();
        return Boolean(store && services);
      }
      const seen = new Set();
      const q = [start];
      for (let i = 0; i < q.length && i < 9500; i++) {
        const f = q[i];
        if (!isObj(f) || seen.has(f)) continue;
        seen.add(f);
        const mp = f.memoizedProps;
        const v = mp?.value;
        if (!store && v?.store?.getState) store = v.store;
        if (!services && v?.core?.projectManagementService) services = v;
        if (!router && v?.navigate && v?.state?.location) router = v;
        if (!router && mp?.router?.navigate) router = mp.router;
        if (!client && isFn(v?.updateConversationAnnotations) && isFn(v?.deleteCascadeTrajectory)) client = v;
        if (store && services && router && client) break;
        if (f.child) q.push(f.child);
        if (f.sibling) q.push(f.sibling);
      }
      bindSubscriptions();
      return Boolean(store && services);
    }

    function readNativeSidebarFiberItems() {
      let f = findFiber(qs(doc, SIDEBAR_SEL));
      for (let d = 0; d < 12 && f; d++, f = f.return) {
        const items = f.memoizedProps?.items;
        if (isArr(items) && ('onToggleCollapseSection' in f.memoizedProps || 'scrollMargin' in f.memoizedProps)) {
          return items;
        }
      }
      return null;
    }

    /**
     * 精准作用域判定：仅在左侧栏处于 "Group by Projects" 视图模式时返回 true。
     * 切换至其余排序/分组模式（如 Recent / By Time）时返回 false，自动退让并完整恢复原生列表。
     */
    function isGroupByProjectsMode() {
      probe();
      const listEl = qs(doc, SIDEBAR_SEL);
      if (!listEl) return false;

      // 1. 检查宿主 Redux Store 中可能存在的明确分组模式字段
      const st = safe(() => store?.getState?.());
      if (isObj(st)) {
        const candValues = [
          st.sidebar?.groupBy,
          st.sidebar?.sortMode,
          st.sidebar?.viewMode,
          st.ui?.sidebarGroupBy,
          st.ui?.conversationListGroupBy,
          st.preferences?.sidebarGroupBy,
          st.conversationList?.groupBy,
          st.conversationList?.mode,
        ].filter((v) => isStr(v) && v.trim());

        for (const raw of candValues) {
          const val = raw.toLowerCase();
          if (val.includes('project') || val.includes('workspace')) return true;
          if (
            val.includes('time') ||
            val.includes('recent') ||
            val.includes('date') ||
            val.includes('flat') ||
            val.includes('chronological') ||
            val.includes('recency') ||
            val === 'none'
          ) {
            return false;
          }
        }
      }

      // 2. 检查原生虚拟列表 Fiber items（原生节点虽被 CSS 隐藏但 React 仍实时同步）
      const fiberItems = readNativeSidebarFiberItems();
      if (isArr(fiberItems) && fiberItems.length > 0) {
        const hasProjectHeaderItem = fiberItems.some(
          (it) =>
            it &&
            ((it.type === 'header' && isStr(it.id) && it.id.startsWith('header-')) ||
              it.title === 'Projects' ||
              it.sectionType === 'projects')
        );
        if (hasProjectHeaderItem) return true;
        const hasTimeBucket = fiberItems.some(
          (it) =>
            it &&
            isStr(it.title || it.label || '') &&
            /^(?:today|yesterday|previous\s+7\s+days|previous\s+30\s+days|older|recent|今天|昨天|最近)/i.test(
              String(it.title || it.label || '').trim()
            )
        );
        if (hasTimeBucket) return false;
      }

      // 3. 检查隐藏保留的原生 DOM 锚点（[data-testid="section-header"][data-title="Projects"] 等）
      const nativeChildren = Array.from(listEl.children || []).filter((n) => ga(n, 'data-lattice-owned') !== '1');
      for (const ch of nativeChildren) {
        if (
          qs(ch, '[data-testid="section-header"][data-title="Projects"]') ||
          qs(ch, '[data-testid="sidebar-add-project-button"]') ||
          qs(ch, '[data-testid="project-header"]')
        ) {
          return true;
        }
      }
      const anySectionHeaders = nativeChildren.flatMap((ch) => qsa(ch, '[data-testid="section-header"]'));
      if (anySectionHeaders.length > 0) {
        const hasProjects = anySectionHeaders.some((h) => /projects|项目/i.test(String(ga(h, 'data-title') || h.textContent || '')));
        return hasProjects;
      }

      // 4. 若工作区列表非空且无明确非项目视图标志，默认视为 Group by Projects
      const provider = services?.core?.projectManagementService?.projectsStateProvider;
      const projList = safe(() => provider?.getState?.());
      return isArr(projList);
    }

    function readNativeProjectOrder() {
      const order = new Map();
      const items = readNativeSidebarFiberItems();
      if (isArr(items)) {
        let idx = 0;
        for (const it of items) {
          if (it?.type === 'header' && isStr(it.id) && it.id.startsWith('header-')) {
            order.set(it.id.slice(7), idx++);
          }
        }
      }
      return order;
    }

    function readFreshNativePinHandlers(projectId) {
      const listEl = qs(doc, SIDEBAR_SEL);
      if (!listEl) return { freshTogglePin: null, exactPinClick: null, exactIsPinned: undefined };
      let freshTogglePin = null;
      let exactPinClick = null;
      let exactIsPinned = undefined;

      const headers = qsa(listEl, '[data-testid="project-header"]').filter(
        (h) => !h.closest?.('[data-lattice-owned="1"]')
      );
      for (const h of headers) {
        const container = h.closest?.('[data-sidebar-section-drop-id]') || h;
        const btn = qs(h, 'button[aria-haspopup="menu"]') || qs(container, 'button[aria-haspopup="menu"]');
        let f = findFiber(btn || h);
        let rowPid = ga(container, 'data-sidebar-section-drop-id') || '';
        if (rowPid === 'main-section-header' || rowPid === 'standalone') rowPid = '';
        let rowPinClick = null;
        let rowTogglePin = null;
        let rowIsPinned = undefined;
        for (let d = 0; d < 24 && f; d++, f = f.return) {
          const mp = f.memoizedProps;
          if (!mp || typeof mp !== 'object') continue;
          if (!rowPid && isStr(mp.projectId) && mp.projectId) rowPid = mp.projectId;
          if (!rowPinClick && isFn(mp.onPinClick)) {
            rowPinClick = mp.onPinClick;
            if (typeof mp.isPinned === 'boolean') rowIsPinned = mp.isPinned;
          }
          if (!rowTogglePin && isFn(mp.onTogglePin)) {
            rowTogglePin = mp.onTogglePin;
            if (typeof rowIsPinned !== 'boolean' && typeof mp.isPinned === 'boolean') {
              rowIsPinned = mp.isPinned;
            }
            break;
          }
        }
        if (rowTogglePin && !freshTogglePin) freshTogglePin = rowTogglePin;
        if (projectId && rowPid === projectId) {
          if (rowTogglePin) freshTogglePin = rowTogglePin;
          if (rowPinClick) exactPinClick = rowPinClick;
          if (typeof rowIsPinned === 'boolean') exactIsPinned = rowIsPinned;
        }
      }
      return { freshTogglePin, exactPinClick, exactIsPinned };
    }

    function readNativePinnedProjectIds() {
      const pinnedSet = new Set();
      // 1. 优先从原生侧栏虚拟列表全量 items 读取（覆盖未渲染到 DOM 视口的项目）
      const items = readNativeSidebarFiberItems();
      if (isArr(items)) {
        let inPinnedSection = false;
        for (const it of items) {
          if (!isObj(it)) continue;
          if (it.type === 'section-header') {
            inPinnedSection = it.id === 'section-pinned';
            continue;
          }
          if (it.type === 'header') {
            const rawId = isStr(it.projectId) && it.projectId
              ? it.projectId.trim()
              : isStr(it.id)
                ? it.id.replace(/^(?:pinned-)?header-/, '').replace(/^pinned-/, '').trim()
                : '';
            if (rawId && (inPinnedSection || it.isPinned === true || it.pinned === true)) {
              pinnedSet.add(rawId);
            }
          }
        }
      }
      // 2. 补充从当前原生 DOM 项目行 Fiber 读取 isPinned（扫描全部 project-header，兼容 Pinned 区）
      const listEl = qs(doc, SIDEBAR_SEL);
      if (listEl) {
        const headers = qsa(listEl, '[data-testid="project-header"]').filter(
          (h) => !h.closest?.('[data-lattice-owned="1"]')
        );
        for (const h of headers) {
          const r = h.closest?.('[data-sidebar-section-drop-id]') || h;
          const btn = qs(h, 'button[aria-haspopup="menu"]') || qs(r, 'button[aria-haspopup="menu"]');
          let f = findFiber(btn || h);
          let pid = ga(r, 'data-sidebar-section-drop-id') || '';
          if (pid === 'main-section-header' || pid === 'standalone') pid = '';
          let isPinnedFlag = false;
          for (let d = 0; d < 24 && f; d++, f = f.return) {
            const mp = f.memoizedProps;
            if (!mp || typeof mp !== 'object') continue;
            if (!pid && isStr(mp.projectId) && mp.projectId) pid = mp.projectId;
            if (mp.isPinned === true) isPinnedFlag = true;
            if (isFn(mp.onTogglePin)) {
              nativeTogglePinProject = mp.onTogglePin;
              break;
            }
          }
          if (pid && isPinnedFlag) pinnedSet.add(pid);
        }
      }
      // 3. 补充从 projectManagementService 状态源读取（兼容测试与宿主字段扩展）
      const provider = services?.core?.projectManagementService?.projectsStateProvider;
      const list = safe(() => provider?.getState?.());
      if (isArr(list)) {
        for (const entry of list) {
          const proj = isObj(entry?.project) ? entry.project : entry;
          const pid = String(proj?.id || '').trim();
          if (pid && Boolean(proj?.pinned || proj?.isPinned || entry?.pinned || entry?.isPinned)) {
            pinnedSet.add(pid);
          }
        }
      }
      // 4. 合并短时乐观覆盖，待原生状态收敛或超时后自动清理
      const now = Date.now();
      for (const [pid, ov] of localPinnedProjectOverride.entries()) {
        if (pinnedSet.has(pid) === ov.pinned || now - ov.at > PIN_OVERRIDE_TTL_MS) {
          localPinnedProjectOverride.delete(pid);
        } else if (ov.pinned) {
          pinnedSet.add(pid);
        } else {
          pinnedSet.delete(pid);
        }
      }
      return pinnedSet;
    }

    function readProjects({ includeArchived = false } = {}) {
      probe();
      const result = [];
      const seen = new Set();
      lastOutsideProjectIds.clear();
      lastSidecarProjectIds.clear();
      const pinnedIds = readNativePinnedProjectIds();
      const provider = services?.core?.projectManagementService?.projectsStateProvider;
      const fromHostCatalog = isFn(provider?.getState);
      const list = safe(() => provider?.getState?.()) || [];
      if (isArr(list)) {
        for (const entry of list) {
          if (!isObj(entry)) continue;
          const proj = isObj(entry.project) ? entry.project : entry;
          const id = isStr(proj.id) && proj.id.trim() ? proj.id.trim() : '';
          if (!id) continue;
          if (isOutsideOfProjectEntry(entry, proj, id)) {
            lastOutsideProjectIds.add(id.toLowerCase());
            continue;
          }
          if (isSidecarHostProject(entry, proj)) {
            lastSidecarProjectIds.add(id.toLowerCase());
            continue;
          }
          if (isExcludedHostProject(entry, proj, id, { includeArchived }) || seen.has(id)) continue;
          seen.add(id);
          const pathKeys = [];
          const addKey = (rawUri) => {
            const k = rawUri ? normalizeUriKey(rawUri) : '';
            if (k && !pathKeys.includes(k)) pathKeys.push(k);
          };
          addKey(proj.path || proj.rootPath || proj.uri?.fsPath || '');
          const resources = proj?.projectResources?.resources;
          if (isArr(resources)) {
            for (const res of resources) {
              const v = res?.type?.value;
              addKey(
                isStr(v)
                  ? v
                  : v?.folderUri ||
                      v?.uri ||
                      v?.path ||
                      res?.folderUri ||
                      res?.gitFolder?.folderUri ||
                      res?.google3Folder?.folderUri ||
                      ''
              );
            }
          }
          result.push({
            id,
            name: String(proj.name || proj.label || id).trim(),
            pathKeys,
            pinned: pinnedIds.has(id),
            archived: isArchivedHostProject(entry, proj),
            raw: proj,
          });
        }
      }
      const nativeOrder = readNativeProjectOrder();
      if (nativeOrder.size > 0) {
        result.sort(
          (a, b) => (nativeOrder.get(a.id) ?? 1e9) - (nativeOrder.get(b.id) ?? 1e9) || a.name.localeCompare(b.name)
        );
      }
      return { projects: result, fromHostCatalog };
    }

    function resolveConversationTitle(cid, hostTitle) {
      const opt = optimisticTitles.get(cid);
      if (!opt) return hostTitle;
      if (Date.now() >= opt.expiresAt) {
        optimisticTitles.delete(cid);
        return hostTitle;
      }
      if (hostTitle === opt.title) {
        optimisticTitles.delete(cid);
        return hostTitle;
      }
      if (hostTitle && hostTitle !== opt.prevTitle) {
        optimisticTitles.delete(cid);
        return hostTitle;
      }
      return opt.title;
    }

    function readNativeUnreadMap() {
      const unreadMap = new Map();
      const items = readNativeSidebarFiberItems();
      if (isArr(items)) {
        for (const it of items) {
          if (!isObj(it) || it.type === 'header' || (isStr(it.id) && it.id.startsWith('header-'))) continue;
          const cid = String(
            it.cascadeId ||
              it.conversationId ||
              it.trajectoryId ||
              it.conversation?.cascadeId ||
              it.conversation?.id ||
              it.summary?.cascadeId ||
              (it.type === 'conversation' ? it.id : '') ||
              ''
          ).trim();
          if (!cid) continue;
          const flag =
            readBooleanFlag(it, UNREAD_BOOL_KEYS) ??
            readBooleanFlag(it.conversation, UNREAD_BOOL_KEYS) ??
            readBooleanFlag(it.summary, UNREAD_BOOL_KEYS) ??
            readBooleanFlag(it.data, UNREAD_BOOL_KEYS);
          if (flag !== null) unreadMap.set(cid, flag);
        }
      }

      const sidebarEl = qs(doc, SIDEBAR_SEL);
      const nativeRows = sidebarEl
        ? qsa(sidebarEl, '[data-testid="conversation-row-sidebar"]').filter(
            (el) => !el.closest?.('[data-lattice-owned="1"]') && Boolean(ga(el, 'data-cascade-id'))
          )
        : [];
      for (const row of nativeRows) {
        const cid = String(ga(row, 'data-cascade-id') || '').trim();
        if (!cid || unreadMap.has(cid)) continue;
        let f = findFiber(row);
        let flag = null;
        for (let d = 0; d < 8 && f && flag === null; d++, f = f.return) {
          const mp = f.memoizedProps;
          flag =
            readBooleanFlag(mp, UNREAD_BOOL_KEYS) ??
            readBooleanFlag(mp?.conversation, UNREAD_BOOL_KEYS) ??
            readBooleanFlag(mp?.item, UNREAD_BOOL_KEYS);
        }
        if (flag === null) {
          const rawAttr = ga(row, 'data-unread');
          if (rawAttr === 'true' || rawAttr === '1') flag = true;
          else if (rawAttr === 'false' || rawAttr === '0') flag = false;
        }
        if (flag !== null) unreadMap.set(cid, flag);
      }

      return unreadMap;
    }

    function readConversations(projects, untitledLabel, { includeArchived = false, onlyArchived = false } = {}) {
      probe();
      const projectIdByLower = new Map();
      const pathToProjectId = new Map();
      for (const p of projects) {
        projectIdByLower.set(String(p.id).toLowerCase(), p.id);
        for (const k of p.pathKeys || []) {
          if (!pathToProjectId.has(k)) pathToProjectId.set(k, p.id);
        }
      }

      const st = safe(() => store?.getState?.());
      const summaries = readSummariesMap(st) || {};
      const activeCid = getActiveCascadeId();
      const switchedToActiveCid =
        hasObservedActiveCid && activeCid && activeCid !== lastObservedActiveCid ? activeCid : '';
      lastObservedActiveCid = activeCid;
      hasObservedActiveCid = true;
      const nativeUnreadMap = readNativeUnreadMap();
      const visibleConversations = [];
      const activePoolConversations = [];
      const allConvIds = [];
      const archivedConvIds = [];
      const seenCids = new Set();

      for (const [cid, s] of Object.entries(summaries)) {
        if (!cid || !isNotSubOrSystemConversation(s)) continue;
        allConvIds.push(cid);
        const archived = !isVisibleConversation(s);
        if (archived) {
          archivedConvIds.push(cid);
          if (!includeArchived && !onlyArchived) continue;
        }
        const tm = s.trajectoryMetadata;
        const ann = s.annotations;
        let matchedPid = '';
        const rawDirectPid = String(s.projectId || s.workspaceId || tm?.projectId || tm?.workspaceId || '').trim();
        const directPidLower = rawDirectPid.toLowerCase();

        // 归属 Sidecar / MCP 内部虚拟项目的会话不混入用户侧栏
        if (rawDirectPid && lastSidecarProjectIds.has(directPidLower)) {
          continue;
        }

        if (rawDirectPid && (VIRTUAL_NON_PROJECT_IDS.has(directPidLower) || lastOutsideProjectIds.has(directPidLower))) {
          // 宿主明确归属 Outside of Project / standalone -> 归入 L0 Conversations，不匹配任何工作区
          matchedPid = '';
        } else if (rawDirectPid && projectIdByLower.has(directPidLower)) {
          matchedPid = projectIdByLower.get(directPidLower);
        } else if (!rawDirectPid) {
          const workspaces = isArr(s.workspaces) ? s.workspaces : isArr(tm?.workspaces) ? tm.workspaces : [];
          for (const ws of workspaces) {
            const uris = isStr(ws)
              ? [ws]
              : [ws?.workspaceFolderAbsoluteUri, ws?.gitRootAbsoluteUri, ws?.uri, ws?.path].filter(Boolean);
            for (const rawUri of uris) {
              const pid = pathToProjectId.get(normalizeUriKey(rawUri));
              if (pid) {
                matchedPid = pid;
                break;
              }
            }
            if (matchedPid) break;
          }
        }

        seenCids.add(cid);
        const updatedAt = parseTsMs(s.lastModifiedTime) || parseTsMs(s.updatedAt) || parseTsMs(s.createdTime) || 0;
        const createdAt = parseTsMs(s.createdTime) || parseTsMs(s.createdAt) || updatedAt;
        const responseAt = Math.max(
          parseTsMs(s.lastAgentResponseTime),
          parseTsMs(s.lastResponseTime),
          parseTsMs(s.latestStepTime),
          updatedAt
        );
        const hostLastViewAt = parseTsMs(ann?.lastUserViewTime) || parseTsMs(s.lastUserViewTime) || 0;
        const running = isRunningConversation(s);
        const { waiting, error } = isWaitingOrErrorConversation(s);
        const markedUnread = Boolean(ann?.markedAsUnread);
        const isActive = Boolean(activeCid && cid === activeCid);

        const wasRunning = prevRunningByCid.get(cid) === true;
        prevRunningByCid.set(cid, running);

        let runningSince = 0;
        if (running) {
          localCompletedUnreadByCid.delete(cid);
          if (!runningSinceByCid.has(cid)) {
            const hostStart =
              parseTsMs(s.currentRunStartTime) ||
              parseTsMs(s.runStartTime) ||
              parseTsMs(s.lastRunStartTime) ||
              0;
            runningSinceByCid.set(cid, hostStart > 0 && hostStart <= Date.now() ? hostStart : Date.now());
          }
          runningSince = runningSinceByCid.get(cid) || 0;
        } else {
          runningSinceByCid.delete(cid);
          if (wasRunning) {
            // 无论是否为当前打开的会话，刚从 running -> idle 完成时都先进入未读，待用户交互或切走再切回后才已读
            localCompletedUnreadByCid.set(cid, Math.max(responseAt, Date.now()));
          }
        }

        const nativeUnread = nativeUnreadMap.has(cid) ? nativeUnreadMap.get(cid) : null;

        if (!running && cid === switchedToActiveCid) {
          // 切到其他会话后再切入/切回本会话 -> 标记为已读（含手动标记的未读）
          const nowMs = Date.now();
          const hadManualOrHostUnread =
            markedUnread || localUnreadOverrideByCid.get(cid)?.unread === true || nativeUnread === true;
          localCompletedUnreadByCid.delete(cid);
          localReadAtByCid.set(cid, Math.max(localReadAtByCid.get(cid) || 0, responseAt, nowMs));
          if (hadManualOrHostUnread) {
            void setConversationUnread(cid, false);
          }
        }

        const explicitHostUnread = readBooleanFlag(s, UNREAD_BOOL_KEYS);
        const effectiveLastViewAt = Math.max(hostLastViewAt, localReadAtByCid.get(cid) || 0);
        const timestampUnread = Boolean(effectiveLastViewAt > 0 && responseAt > effectiveLastViewAt + 1000);
        const completedUnread = localCompletedUnreadByCid.has(cid);

        let override = localUnreadOverrideByCid.get(cid) || null;
        if (override) {
          const hasNewResponse = responseAt > (override.baselineResponseAt || 0) + 1000;
          const expired = Date.now() - override.at > UNREAD_OVERRIDE_TTL_MS;
          const hostConverged = override.unread
            ? markedUnread
            : !markedUnread && nativeUnread !== true;
          if (running || hasNewResponse || expired || hostConverged) {
            localUnreadOverrideByCid.delete(cid);
            override = null;
          }
        }

        let unread = false;
        if (override) {
          unread = override.unread;
        } else if (markedUnread) {
          unread = true;
        } else if (running) {
          unread = false;
        } else if (completedUnread) {
          unread = true;
        } else if (nativeUnread !== null) {
          unread = nativeUnread;
        } else if (isActive) {
          unread = false;
        } else if (explicitHostUnread !== null) {
          unread = explicitHostUnread;
        } else {
          unread = timestampUnread;
        }

        const unreadAt = unread
          ? Math.max(responseAt, localCompletedUnreadByCid.get(cid) || 0, updatedAt)
          : 0;

        const hostTitle = String(ann?.title || s.summary || s.title || '').trim();
        const effectiveTitle = resolveConversationTitle(cid, hostTitle) || untitledLabel || 'Untitled';

        const convRecord = {
          cascadeId: cid,
          projectId: matchedPid,
          title: effectiveTitle,
          createdAt,
          updatedAt,
          unreadAt,
          pinned: Boolean(ann?.pinned),
          archived,
          unread: archived ? false : unread,
          running,
          runningSince,
          waitingForConfirmation: waiting,
          hasError: error,
          conversationGroupId: String(ann?.conversationGroupId || ''),
        };

        if (!archived) {
          activePoolConversations.push(convRecord);
        }
        if (onlyArchived ? archived : !archived || includeArchived) {
          visibleConversations.push(convRecord);
        }
      }

      for (const oldCid of prevRunningByCid.keys()) {
        if (!seenCids.has(oldCid)) prevRunningByCid.delete(oldCid);
      }
      for (const oldCid of runningSinceByCid.keys()) {
        if (!seenCids.has(oldCid)) runningSinceByCid.delete(oldCid);
      }
      for (const oldCid of localCompletedUnreadByCid.keys()) {
        if (!seenCids.has(oldCid)) localCompletedUnreadByCid.delete(oldCid);
      }
      for (const oldCid of localReadAtByCid.keys()) {
        if (!seenCids.has(oldCid)) localReadAtByCid.delete(oldCid);
      }
      for (const oldCid of localUnreadOverrideByCid.keys()) {
        if (!seenCids.has(oldCid)) localUnreadOverrideByCid.delete(oldCid);
      }

      return {
        visibleConversations,
        activePoolConversations,
        allConvIds,
        archivedConvIds,
      };
    }

    function getActiveCascadeId() {
      const m = String(win?.location?.pathname || '').match(/\/c\/([^/?#]+)/);
      if (m && m[1]) return safe(() => decodeURIComponent(m[1])) || m[1];
      return String(
        ga(qs(doc, '[data-testid="conversation-row-sidebar"][data-selected="true"]'), 'data-cascade-id') || ''
      ).trim();
    }

    function findNewConvToolbarAnchor() {
      const projectTriggers = qsa(doc, PROJECT_SELECTOR_TRIGGER_SEL).filter(
        (el) => !el.closest?.('[data-lattice-owned="1"]')
      );
      const projectTrigger = projectTriggers[0] || null;
      const projectContainer = projectTrigger ? projectTrigger.parentElement || projectTrigger.parentNode : null;
      if (projectTrigger && projectContainer) {
        return {
          container: projectContainer,
          projectTrigger,
          afterEl: projectTrigger,
          selection: String(ga(projectTrigger, 'data-project-selection') || '').trim(),
          label: String(projectTrigger.textContent || '').trim(),
        };
      }
      const locTriggers = qsa(doc, LOCATION_SELECTOR_TRIGGER_SEL).filter(
        (el) => !el.closest?.('[data-lattice-owned="1"]')
      );
      const locTrigger = locTriggers[0] || null;
      const locContainer = locTrigger ? locTrigger.parentElement || locTrigger.parentNode : null;
      if (locTrigger && locContainer) {
        return {
          container: locContainer,
          projectTrigger: null,
          afterEl: locTrigger,
          selection: '',
          label: '',
        };
      }
      return null;
    }

    function navigateViaHost(routerArgs, fallbackHref) {
      probe();
      if (isFn(router?.navigate)) {
        for (const arg of routerArgs) {
          if (safe(() => router.navigate(arg)) !== undefined) return true;
        }
      }
      const existing = qs(doc, `a[href="${cssEsc(fallbackHref)}"]`);
      if (existing) {
        existing.click();
        return true;
      }
      if (win?.history?.pushState) {
        win.history.pushState({}, '', fallbackHref);
        if (isFn(win.PopStateEvent)) win.dispatchEvent(new win.PopStateEvent('popstate'));
        return true;
      }
      return false;
    }

    function captureAllNativeProjectCallbacks() {
      const list = qs(doc, SIDEBAR_SEL);
      if (!list) return;
      for (const r of qsa(list, '[data-sidebar-section-drop-id]')) {
        if (r.closest?.('[data-lattice-owned="1"]')) continue;
        const pid = ga(r, 'data-sidebar-section-drop-id');
        if (!pid || pid === 'main-section-header' || pid === 'standalone' || !qs(r, '[data-testid="project-header"]')) {
          continue;
        }
        const cbs = extractProjectCallbacksFromRow(r);
        if (cbs) {
          nativeCallbacksByProject.set(pid, cbs);
          if (isFn(cbs.onTogglePin)) nativeTogglePinProject = cbs.onTogglePin;
        }
      }
    }

    function getNativeProjectCallbacks(projectId) {
      const row = qs(doc, `${SIDEBAR_SEL} [data-sidebar-section-drop-id="${cssEsc(projectId)}"]`);
      if (row && !row.closest?.('[data-lattice-owned="1"]')) {
        const cbs = extractProjectCallbacksFromRow(row);
        if (cbs) {
          nativeCallbacksByProject.set(projectId, cbs);
          if (isFn(cbs.onTogglePin)) nativeTogglePinProject = cbs.onTogglePin;
          return cbs;
        }
      }
      return nativeCallbacksByProject.get(projectId) || null;
    }

    let restoreAddProjectRectProxy = null;

    function restoreNativeAddProjectAnchor() {
      if (typeof restoreAddProjectRectProxy === 'function') {
        const fn = restoreAddProjectRectProxy;
        restoreAddProjectRectProxy = null;
        safe(fn);
      }
    }

    function proxyNativeAnchorRect(nativeEl, anchorEl) {
      restoreNativeAddProjectAnchor();
      if (!nativeEl || !anchorEl || typeof anchorEl.getBoundingClientRect !== 'function') return null;
      let lastRect = safe(() => anchorEl.getBoundingClientRect());
      if (!lastRect || (lastRect.width === 0 && lastRect.height === 0)) return null;

      const readRect = () => {
        if (anchorEl.isConnected && typeof anchorEl.getBoundingClientRect === 'function') {
          const cur = safe(() => anchorEl.getBoundingClientRect());
          if (cur && (cur.width > 0 || cur.height > 0)) {
            lastRect = cur;
            return cur;
          }
        }
        return lastRect;
      };

      const ownRectDesc = Object.getOwnPropertyDescriptor(nativeEl, 'getBoundingClientRect');
      const ownRectsDesc = Object.getOwnPropertyDescriptor(nativeEl, 'getClientRects');

      try {
        Object.defineProperty(nativeEl, 'getBoundingClientRect', {
          configurable: true,
          writable: true,
          value: readRect,
        });
        Object.defineProperty(nativeEl, 'getClientRects', {
          configurable: true,
          writable: true,
          value: () => {
            const r = readRect();
            return r ? [r] : [];
          },
        });
      } catch {
        return lastRect;
      }

      let checkTimer = 0;
      const cleanup = () => {
        if (checkTimer) {
          clearTimeout(checkTimer);
          checkTimer = 0;
        }
        doc.removeEventListener('pointerdown', onDismiss, true);
        doc.removeEventListener('keydown', onKeyDismiss, true);
        if (ownRectDesc) Object.defineProperty(nativeEl, 'getBoundingClientRect', ownRectDesc);
        else delete nativeEl.getBoundingClientRect;
        if (ownRectsDesc) Object.defineProperty(nativeEl, 'getClientRects', ownRectsDesc);
        else delete nativeEl.getClientRects;
      };

      const scheduleCleanupCheck = () => {
        if (checkTimer) clearTimeout(checkTimer);
        checkTimer = setTimeout(() => {
          checkTimer = 0;
          const hasOpenNativeMenu = qsa(doc, '[data-testid="context-menu-popup"], [role="menu"]').some((n) =>
            isNativeMenuElement(n)
          );
          if (!hasOpenNativeMenu && restoreAddProjectRectProxy === cleanup) {
            restoreNativeAddProjectAnchor();
          }
        }, 200);
      };

      const onDismiss = (e) => {
        if (anchorEl.contains?.(e.target)) return;
        scheduleCleanupCheck();
      };
      const onKeyDismiss = (e) => {
        if (e.key === 'Escape') scheduleCleanupCheck();
      };

      doc.addEventListener('pointerdown', onDismiss, true);
      doc.addEventListener('keydown', onKeyDismiss, true);
      restoreAddProjectRectProxy = cleanup;
      return lastRect;
    }

    /**
     * 直接触发原生新增工作区（复用 Projects 本身的新增工作区逻辑，并将弹出锚点代理到触发按键旁边）。
     */
    function triggerNativeAddProject(anchorEl = null) {
      probe();
      const addBtns = qsa(doc, '[data-testid="sidebar-add-project-button"]').filter(
        (b) => !b.closest?.('[data-lattice-owned="1"]')
      );
      if (addBtns.length > 0) {
        const btn = addBtns[0];
        const anchorRect = proxyNativeAnchorRect(btn, anchorEl);
        const f = findFiber(btn);
        if (isFn(f?.memoizedProps?.onClick)) {
          safe(() =>
            f.memoizedProps.onClick({
              preventDefault() {},
              stopPropagation() {},
              currentTarget: btn,
              target: btn,
              clientX: anchorRect ? Math.round(anchorRect.left + anchorRect.width / 2) : 0,
              clientY: anchorRect ? Math.round(anchorRect.bottom) : 0,
            })
          );
          return true;
        }
        safe(() => btn.click());
        return true;
      }
      const cs = services?.core?.commandsService;
      if (isFn(cs?.executeCommand)) {
        for (const cmd of ['addProject', 'projects.add', 'openProjectFolder']) {
          if (safe(() => cs.executeCommand(cmd)) !== undefined) return true;
        }
      }
      return false;
    }

    /**
     * 唤起 Antigravity 原生右侧面板（Aux Pane）中的 AGY Lattice 侧栏设置视图。
     * 通过宿主 Redux store 派发 sidePanelV2/setContent + sidePanel/setSidePanelOpen 实现零闪烁秒开。
     */
    function openLatticeSettings({ httpPort = 0, settingsUrl = '' } = {}) {
      probe();
      const SIDECAR_ID = 'agy-lattice/lattice';
      const VIEW_PATH = '/settings.html';
      const TAB_ID = `sidecar__${SIDECAR_ID}__${VIEW_PATH}`;
      const st = safe(() => store?.getState?.());

      const extractSidecarUrl = (tabObj) => {
        const sv = tabObj?.content?.sidecarView || tabObj?.tab?.content?.sidecarView;
        if (!sv || sv.sidecarId !== SIDECAR_ID || !isStr(sv.url) || !sv.url.trim()) return '';
        const rawUrl = sv.url.trim();
        if (sv.path === VIEW_PATH || rawUrl.includes('/settings.html')) return rawUrl;
        return rawUrl.replace(/\/[^/?#]+(?=\?|$)/, VIEW_PATH);
      };

      const resolveActivePanelCascadeId = () => {
        const active = getActiveCascadeId();
        if (active) return active;
        const fromConv = st?.conversation?.activeCascadeId || st?.conversation?.cascadeId || '';
        if (isStr(fromConv) && fromConv.trim()) return fromConv.trim();
        const drafts = st?.sidePanelV2?.draftCascadeIds || st?.sidePanel?.draftCascadeIds;
        if (isObj(drafts)) {
          for (const val of Object.values(drafts)) {
            if (isStr(val) && val.trim()) return val.trim();
          }
        }
        const panes = st?.sidePanelV2?.conversationPanes || st?.sidePanel?.conversationPanes;
        if (isObj(panes)) {
          for (const key of Object.keys(panes)) {
            if (isStr(key) && key.trim()) return key.trim();
          }
        }
        return '';
      };

      const resolveSidecarSettingsUrl = (targetCascadeId) => {
        const panes = st?.sidePanelV2?.conversationPanes;
        const candidates = [];
        const collectPane = (pane, priority) => {
          if (!isObj(pane)) return;
          for (const t of isArr(pane.tabs) ? pane.tabs : []) {
            const u = extractSidecarUrl(t);
            if (u) candidates.push({ url: u, priority });
          }
          for (const ct of isArr(pane.closedTabs) ? pane.closedTabs : []) {
            const u = extractSidecarUrl(ct);
            if (u) candidates.push({ url: u, priority: priority + 1 });
          }
        };
        if (isObj(panes)) {
          if (targetCascadeId && panes[targetCascadeId]) {
            collectPane(panes[targetCascadeId], 0);
          }
          for (const [cid, pane] of Object.entries(panes)) {
            if (cid === targetCascadeId) continue;
            collectPane(pane, 10);
          }
        }
        if (httpPort > 0) {
          const portTag = `-${httpPort}/`;
          const exactPort = candidates.find((c) => c.url.includes(portTag));
          if (exactPort) return exactPort.url;
          if (isStr(settingsUrl) && settingsUrl.trim()) return settingsUrl.trim();
          return `http://127.0.0.1:${httpPort}${VIEW_PATH}`;
        }
        candidates.sort((a, b) => a.priority - b.priority);
        if (candidates.length > 0) return candidates[0].url;
        if (isStr(settingsUrl) && settingsUrl.trim()) return settingsUrl.trim();
        return '';
      };

      // 1. 首选：通过宿主 Redux store 精准派发原生 sidePanelV2/setContent + sidePanel/setSidePanelOpen
      const cascadeId = resolveActivePanelCascadeId();
      const targetUrl = resolveSidecarSettingsUrl(cascadeId);
      if (isFn(store?.dispatch) && cascadeId && targetUrl) {
        const panelScope = { kind: 'cascadeId', cascadeId };
        safe(() =>
          store.dispatch({
            type: 'sidePanelV2/setContent',
            payload: {
              panelScope,
              content: {
                type: 'sidecarView',
                sidecarView: {
                  sidecarId: SIDECAR_ID,
                  path: VIEW_PATH,
                  url: targetUrl,
                  title: 'Lattice Sidebar',
                },
              },
              tabId: TAB_ID,
            },
          })
        );
        safe(() =>
          store.dispatch({
            type: 'sidePanel/setSidePanelOpen',
            payload: {
              panelScope,
              isOpen: true,
            },
          })
        );
        return true;
      }

      // 2. 兜底：若插件子菜单项恰好已挂载在 DOM 中，直接点击
      const submenuItem = qsa(doc, `[data-testid="plugins-submenu-item"][data-sidecar-id="${SIDECAR_ID}"]`).find(
        (el) => !el.closest?.('[data-lattice-owned="1"]')
      );
      if (submenuItem) {
        safe(() => submenuItem.click());
        return true;
      }

      // 3. 兜底：独立浏览器窗口打开本地设置页
      if (targetUrl && targetUrl.startsWith('http') && isFn(win?.open)) {
        safe(() => win.open(targetUrl, '_blank', 'noopener,noreferrer'));
        return true;
      }
      return false;
    }

    /**
     * 从 Antigravity 移除工作区记录（绝不删除本地磁盘文件）。
     */
    async function removeProjectRecord(projectId) {
      if (!projectId) return { ok: false };
      probe();
      const pms = services?.core?.projectManagementService;
      if (isFn(pms?.deleteProject)) {
        try {
          await pms.deleteProject(projectId);
          return { ok: true };
        } catch {}
      }
      if (isFn(pms?.removeProject)) {
        try {
          await pms.removeProject(projectId);
          return { ok: true };
        } catch {}
      }
      const cbs = getNativeProjectCallbacks(projectId);
      if (isFn(cbs?.onDeleteClick)) {
        safe(() => cbs.onDeleteClick());
        return { ok: true, viaNativeDialog: true };
      }
      return { ok: false };
    }

    async function runClient(fn) {
      try {
        await fn();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err };
      }
    }

    function updateAnnotations(cid, ann) {
      probe();
      if (!cid || !isFn(client?.updateConversationAnnotations)) return Promise.resolve({ ok: false });
      return runClient(() => client.updateConversationAnnotations(cid, ann, true));
    }

    function waitNavigationSettled(navResult, timeoutMs = 150) {
      if (!navResult || typeof navResult.then !== 'function') {
        return new Promise((resolve) => {
          const t = setTimeout(resolve, 0);
          t?.unref?.();
        });
      }
      return new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(finish, timeoutMs);
        timer?.unref?.();
        Promise.resolve(navResult).then(finish, finish);
      });
    }

    function navHomeIfActive(cid) {
      if (getActiveCascadeId() === cid) {
        navigateViaHost([{ to: '/' }], '/');
      }
    }

    async function navHomeIfActiveAsync(cid) {
      if (getActiveCascadeId() !== cid) return false;
      probe();
      let navResult;
      let navigated = false;
      if (isFn(router?.navigate)) {
        const res = safe(() => router.navigate({ to: '/' }));
        if (res !== undefined) {
          navResult = res;
          navigated = true;
        }
      }
      if (!navigated) {
        navigated = navigateViaHost([{ to: '/' }], '/');
      }
      if (navigated) {
        await waitNavigationSettled(navResult);
      }
      return navigated;
    }

    async function archiveConversation(cid) {
      const r = await updateAnnotations(cid, { archived: true });
      if (r.ok) navHomeIfActive(cid);
      return r;
    }

    const unarchiveConversation = (cid) => updateAnnotations(cid, { archived: false });
    const togglePinConversation = (cid, next) => updateAnnotations(cid, { pinned: Boolean(next) });
    function readSummaryResponseAt(cid) {
      const st = safe(() => store?.getState?.());
      const s = readSummariesMap(st)?.[cid];
      if (!isObj(s)) return 0;
      const updatedAt = parseTsMs(s.lastModifiedTime) || parseTsMs(s.updatedAt) || parseTsMs(s.createdTime) || 0;
      return Math.max(
        parseTsMs(s.lastAgentResponseTime),
        parseTsMs(s.lastResponseTime),
        parseTsMs(s.latestStepTime),
        updatedAt
      );
    }

    function buildHostTimestampLike(cid, nowMs) {
      const st = safe(() => store?.getState?.());
      const s = readSummariesMap(st)?.[cid];
      const sample = s?.annotations?.lastUserViewTime ?? s?.lastUserViewTime;
      if (isObj(sample) && ('seconds' in sample || 'sec' in sample)) {
        const secs = Math.floor(nowMs / 1000);
        const nanos = (nowMs % 1000) * 1e6;
        if ('sec' in sample && !('seconds' in sample)) {
          return { sec: typeof sample.sec === 'bigint' ? BigInt(secs) : secs, nanos };
        }
        return { seconds: typeof sample.seconds === 'bigint' ? BigInt(secs) : secs, nanos };
      }
      return new Date(nowMs).toISOString();
    }

    const setConversationUnread = async (cid, unread) => {
      if (!cid) return { ok: false };
      const nextUnread = Boolean(unread);
      const now = Date.now();
      const baselineResponseAt = readSummaryResponseAt(cid);
      if (nextUnread) {
        localReadAtByCid.delete(cid);
        localUnreadOverrideByCid.set(cid, { unread: true, at: now, baselineResponseAt });
        return updateAnnotations(cid, { markedAsUnread: true });
      }
      localCompletedUnreadByCid.delete(cid);
      localReadAtByCid.set(cid, Math.max(now, baselineResponseAt));
      localUnreadOverrideByCid.set(cid, { unread: false, at: now, baselineResponseAt });
      const withViewTime = await updateAnnotations(cid, {
        markedAsUnread: false,
        lastUserViewTime: buildHostTimestampLike(cid, now),
      });
      if (withViewTime.ok) return withViewTime;
      return updateAnnotations(cid, { markedAsUnread: false });
    };

    const markConversationReadByInteraction = (cid) => {
      if (!cid) return Promise.resolve({ ok: false });
      const now = Date.now();
      const baselineResponseAt = readSummaryResponseAt(cid);
      const st = safe(() => store?.getState?.());
      const s = readSummariesMap(st)?.[cid];
      const hostMarkedUnread = Boolean(s?.annotations?.markedAsUnread);
      const hadOverrideUnread = localUnreadOverrideByCid.get(cid)?.unread === true;
      localCompletedUnreadByCid.delete(cid);
      localReadAtByCid.set(cid, Math.max(localReadAtByCid.get(cid) || 0, now, baselineResponseAt));
      if (hostMarkedUnread || hadOverrideUnread) {
        return setConversationUnread(cid, false);
      }
      return Promise.resolve({ ok: true, localOnly: true });
    };

    function isProjectPinned(projectId) {
      if (!projectId) return false;
      probe();
      return readNativePinnedProjectIds().has(projectId);
    }

    async function togglePinProject(projectId, next) {
      if (!projectId) return { ok: false };
      probe();
      captureAllNativeProjectCallbacks();
      const cur = isProjectPinned(projectId);
      const want = typeof next === 'boolean' ? next : !cur;
      if (want === cur) return { ok: true };

      const commitOptimistic = () => {
        localPinnedProjectOverride.set(projectId, { pinned: want, at: Date.now() });
        emitHostChangeThrottled();
        const t = setTimeout(() => {
          if (!disposed) emitHostChangeThrottled();
        }, 120);
        t?.unref?.();
      };

      // 1. 优先从活着的原生 DOM Fiber 实时读取最新 onTogglePin(projectId)（严禁复用跨渲染的过期 React 闭包！）
      const fresh = readFreshNativePinHandlers(projectId);
      if (isFn(fresh.freshTogglePin)) {
        nativeTogglePinProject = fresh.freshTogglePin;
        safe(() => fresh.freshTogglePin(projectId));
        commitOptimistic();
        return { ok: true };
      }
      // 2. 次选当前项目行实时读取的 onPinClick()
      if (isFn(fresh.exactPinClick)) {
        if (typeof fresh.exactIsPinned !== 'boolean' || Boolean(fresh.exactIsPinned) !== want) {
          safe(() => fresh.exactPinClick());
        }
        commitOptimistic();
        return { ok: true };
      }
      // 3. 回退到 projectManagementService / commandsService
      const pms = services?.core?.projectManagementService;
      if (pms) {
        if (want && isFn(pms.pinProject)) {
          const r = await runClient(() => pms.pinProject(projectId));
          if (r.ok) {
            commitOptimistic();
            return r;
          }
        }
        if (!want && isFn(pms.unpinProject)) {
          const r = await runClient(() => pms.unpinProject(projectId));
          if (r.ok) {
            commitOptimistic();
            return r;
          }
        }
        if (isFn(pms.setProjectPinned)) {
          const r = await runClient(() => pms.setProjectPinned(projectId, want));
          if (r.ok) {
            commitOptimistic();
            return r;
          }
        }
        if (isFn(pms.togglePinProject)) {
          const r = await runClient(() => pms.togglePinProject(projectId));
          if (r.ok) {
            commitOptimistic();
            return r;
          }
        }
      }
      const cs = services?.core?.commandsService;
      if (isFn(cs?.executeCommand)) {
        const cmds = want
          ? ['pinProject', 'togglePinProject', 'projects.pin']
          : ['unpinProject', 'togglePinProject', 'projects.unpin'];
        for (const cmd of cmds) {
          if (isFn(cs.hasCommand) && !safe(() => cs.hasCommand(cmd))) continue;
          if (safe(() => cs.executeCommand(cmd, projectId)) !== undefined) {
            commitOptimistic();
            return { ok: true };
          }
        }
      }
      return { ok: false };
    }

    function extractConversationCallbacksFromRow(cid) {
      if (!cid) return null;
      const rows = qsa(doc, `[data-testid="conversation-row-sidebar"][data-cascade-id="${cssEsc(cid)}"]`).filter(
        (el) => !el.closest?.('[data-lattice-owned="1"]')
      );
      for (const row of rows) {
        let f = findFiber(qs(row, 'button[aria-haspopup="menu"]') || row);
        for (let d = 0; d < 24 && f; d++, f = f.return) {
          const mp = f.memoizedProps;
          if (
            mp &&
            ('onForkClick' in mp ||
              'onForkInCurrentFolder' in mp ||
              'onForkConversation' in mp ||
              'onFork' in mp)
          ) {
            return {
              onForkInCurrentFolder: isFn(mp.onForkInCurrentFolder) ? mp.onForkInCurrentFolder : null,
              onForkConversation: isFn(mp.onForkConversation) ? mp.onForkConversation : null,
              onForkClick: isFn(mp.onForkClick) ? mp.onForkClick : null,
              onFork: isFn(mp.onFork) ? mp.onFork : null,
            };
          }
        }
      }
      return null;
    }

    async function forkConversation(cid, mode = 'currentFolder') {
      if (!cid) return { ok: false };
      probe();
      const cbs = extractConversationCallbacksFromRow(cid);
      if (cbs) {
        const fn =
          (mode === 'currentFolder' && cbs.onForkInCurrentFolder) ||
          cbs.onForkConversation ||
          cbs.onForkClick ||
          cbs.onFork;
        if (isFn(fn)) {
          const r = await runClient(() => fn(cid, mode));
          if (r.ok) return r;
        }
      }
      if (client) {
        for (const name of ['forkConversation', 'forkCascadeTrajectory', 'forkCascade']) {
          if (isFn(client[name])) {
            const r = await runClient(() => client[name](cid, { mode }));
            if (r.ok) return r;
          }
        }
      }
      const cs = services?.core?.commandsService;
      if (isFn(cs?.executeCommand)) {
        const cmds =
          mode === 'currentFolder'
            ? ['forkConvoInCurrentFolder', 'forkConversationInCurrentFolder', 'forkConvo', 'forkConversation']
            : ['forkConvo', 'forkConversation'];
        const hasCheck = isFn(cs.hasCommand);
        const getCheck = !hasCheck && isFn(cs.getCommand);
        for (const cmd of cmds) {
          if (hasCheck && !safe(() => cs.hasCommand(cmd))) continue;
          if (getCheck && !safe(() => cs.getCommand(cmd))) continue;
          if (safe(() => cs.executeCommand(cmd, cid)) !== undefined) return { ok: true };
        }
      }
      return { ok: false };
    }

    function renameConversation(cid, raw) {
      const title = String(raw || '').trim().slice(0, 200);
      if (!cid || !title) return Promise.resolve({ ok: false });
      probe();
      const st = safe(() => store?.getState?.());
      const s = readSummariesMap(st)?.[cid];
      const hostTitle = String(s?.annotations?.title || s?.summary || s?.title || '').trim();
      const token = ++optimisticTitleSeq;
      optimisticTitles.set(cid, {
        title,
        prevTitle: hostTitle,
        token,
        expiresAt: Date.now() + OPTIMISTIC_TITLE_TTL_MS,
      });
      return updateAnnotations(cid, { title }).then((res) => {
        if (!res?.ok) {
          const cur = optimisticTitles.get(cid);
          if (cur && cur.token === token) {
            optimisticTitles.delete(cid);
          }
        }
        return res;
      });
    }

    const NATIVE_STOP_PROP_RE =
      /^(?:on)?(?:Stop|Cancel|Abort|Interrupt|Terminate)(?:Conv|Conversation|Cascade|Invocation|Run|Running|Agent|Execution|Task)?(?:Click)?$/i;
    const NATIVE_STOP_MENU_ITEM_RE = /\b(?:stop|cancel|abort|interrupt|terminate)\b|停止|中止/i;

    function findStopActionInMenuArray(arr) {
      if (!isArr(arr)) return null;
      for (const entry of arr) {
        if (!isObj(entry)) continue;
        const tag = `${entry.id || ''} ${entry.key || ''} ${entry.label || ''} ${entry.title || ''}`;
        if (NATIVE_STOP_MENU_ITEM_RE.test(tag)) {
          const fn =
            (isFn(entry.onClick) && entry.onClick) ||
            (isFn(entry.onSelect) && entry.onSelect) ||
            (isFn(entry.action) && entry.action) ||
            null;
          if (fn) return { fn, name: String(entry.id || entry.label || 'menuItem'), passCid: fn.length >= 1 };
        }
        if (isArr(entry.submenu) || isArr(entry.children) || isArr(entry.items)) {
          const nested = findStopActionInMenuArray(entry.submenu || entry.children || entry.items);
          if (nested) return nested;
        }
      }
      return null;
    }

    function readFreshNativeStopHandlers(targetCid) {
      const listEl = qs(doc, SIDEBAR_SEL);
      let exactRowHandler = null;
      let sharedHandler = null;

      const scanFiberChain = (startFiber, isTargetRow) => {
        let f = startFiber;
        for (let d = 0; d < 28 && f; d++, f = f.return) {
          const mp = f.memoizedProps;
          if (!mp || typeof mp !== 'object') continue;
          const keys = Object.keys(mp);
          for (const k of keys) {
            if (isTargetRow && !exactRowHandler && (k === 'items' || k === 'menuItems' || k === 'actions' || k === 'contextMenuItems')) {
              const found = findStopActionInMenuArray(mp[k]);
              if (found) exactRowHandler = found;
            }
            if (!NATIVE_STOP_PROP_RE.test(k)) continue;
            const fn = mp[k];
            if (!isFn(fn)) continue;
            const isClickZeroArg = /Click$/i.test(k) && fn.length === 0;
            if (isTargetRow && !exactRowHandler) {
              exactRowHandler = { fn, name: k, passCid: !isClickZeroArg };
            }
            if (!isClickZeroArg && !sharedHandler) {
              sharedHandler = { fn, name: k, passCid: true };
            }
          }
          if (exactRowHandler && sharedHandler) break;
        }
      };

      if (listEl) {
        const nativeRows = qsa(listEl, '[data-testid="conversation-row-sidebar"]').filter(
          (el) => !el.closest?.('[data-lattice-owned="1"]')
        );
        for (const row of nativeRows) {
          const rowCid = String(ga(row, 'data-cascade-id') || '').trim();
          const isTarget = Boolean(targetCid && rowCid === targetCid);
          const trigger = qs(row, 'button[aria-haspopup="menu"]') || row;
          scanFiberChain(findFiber(trigger) || findFiber(row), isTarget);
          if (exactRowHandler) break;
        }
        if (!sharedHandler) {
          scanFiberChain(findFiber(listEl), false);
        }
      }
      return { exactRowHandler, sharedHandler };
    }

    function inferStopArgCandidates(fn, cid) {
      const src = safe(() => Function.prototype.toString.call(fn)) || '';
      if (/\.\s*cascadeId\b|\{\s*cascadeId\b/.test(src)) {
        return [{ cascadeId: cid }, cid, { conversationId: cid }];
      }
      if (/\.\s*conversationId\b|\{\s*conversationId\b/.test(src)) {
        return [{ conversationId: cid }, cid, { cascadeId: cid }];
      }
      // 与同对象上的 deleteCascadeTrajectory(cid) / updateConversationAnnotations(cid, ...) 保持一致，优先传字符串 cid
      return [cid, { cascadeId: cid }, { conversationId: cid }];
    }

    function collectStopMethodNames(target) {
      const preferred = [
        'cancelCascadeInvocation',
        'cancelCascadeSteps',
        'forceStopCascadeTree',
        'cancelCascade',
        'stopCascade',
        'abortCascade',
        'cancelConversation',
        'stopConversation',
      ];
      const names = [];
      const seen = new Set();
      const add = (k) => {
        if (!k || seen.has(k)) return;
        if (isFn(target[k])) {
          seen.add(k);
          names.push(k);
        }
      };
      for (const k of preferred) add(k);
      let proto = target;
      for (let depth = 0; depth < 4 && isObj(proto) && proto !== Object.prototype; depth++) {
        for (const k of safe(() => Object.getOwnPropertyNames(proto)) || []) {
          if (/^(?:cancel|stop|abort|interrupt).*(?:cascade|invocation|step|tree|conv)/i.test(k)) {
            add(k);
          }
        }
        proto = safe(() => Object.getPrototypeOf(proto));
      }
      return names;
    }

    async function stopConversation(cid) {
      if (!cid) return { ok: false };
      probe();

      // 1. 复用原生侧栏菜单的停止回调
      const { exactRowHandler, sharedHandler } = readFreshNativeStopHandlers(cid);
      if (exactRowHandler) {
        const r = await runClient(() => (exactRowHandler.passCid ? exactRowHandler.fn(cid) : exactRowHandler.fn()));
        if (r.ok) return { ...r, viaNativeMenuCallback: exactRowHandler.name };
      }
      if (sharedHandler) {
        const r = await runClient(() => sharedHandler.fn(cid));
        if (r.ok) return { ...r, viaNativeMenuCallback: sharedHandler.name };
      }

      // 2. 与原生菜单底层同源：调用宿主 client 取消方法
      if (isObj(client)) {
        const methodNames = collectStopMethodNames(client);
        for (const name of methodNames) {
          const fn = client[name];
          for (const arg of inferStopArgCandidates(fn, cid)) {
            const r = await runClient(() => fn.call(client, arg));
            if (r.ok) return { ...r, viaClientMethod: name };
          }
        }
      }

      // 3. 若宿主通过 commandsService 注册了中止命令，作为最终回退
      const cs = services?.core?.commandsService;
      if (isFn(cs?.executeCommand)) {
        const cmds = ['cancelCascade', 'cancelCascadeInvocation', 'stopConversation', 'stopConvo', 'cancelConversation'];
        const hasCheck = isFn(cs.hasCommand);
        const getCheck = !hasCheck && isFn(cs.getCommand);
        for (const cmd of cmds) {
          if (hasCheck && !safe(() => cs.hasCommand(cmd))) continue;
          if (getCheck && !safe(() => cs.getCommand(cmd))) continue;
          const r = await runClient(() => cs.executeCommand(cmd, cid));
          if (r.ok) return { ...r, viaCommand: cmd };
        }
      }

      safe(() => {
        win?.console?.warn?.('[agy-lattice] stopConversation failed', {
          cid,
          hasClient: Boolean(client),
          clientStopMethods: isObj(client) ? collectStopMethodNames(client) : [],
        });
      });
      return { ok: false };
    }

    async function deleteConversation(cid) {
      probe();
      if (!cid || !isFn(client?.deleteCascadeTrajectory)) return { ok: false };
      // 若待删会话正处于当前视图，先切离 /c/<cid> 并等待路由切换完成再删数据，
      // 避免宿主当前视图在轨迹数据被删瞬间触发「对话不可用 / 无法加载对话，因为未找到其数据」提示。
      await navHomeIfActiveAsync(cid);
      const r = await runClient(() => client.deleteCascadeTrajectory(cid));
      if (r.ok) {
        optimisticTitles.delete(cid);
        prevRunningByCid.delete(cid);
        runningSinceByCid.delete(cid);
        localCompletedUnreadByCid.delete(cid);
        localReadAtByCid.delete(cid);
        localUnreadOverrideByCid.delete(cid);
        navHomeIfActive(cid);
      }
      return r;
    }

    function splitConversation(cid, mode) {
      if (!cid) return { ok: false };
      probe();
      const cs = services?.core?.commandsService;
      if (isFn(cs?.executeCommand)) {
        const cmd = mode === 'down' ? 'splitConvoVertical' : 'splitConvoHorizontal';
        if (safe(() => cs.executeCommand(cmd, cid)) !== undefined) return { ok: true };
      }
      return { ok: false };
    }

    async function replaceConversationWithNew(cid, projectId = '') {
      if (!cid) return { ok: false };
      probe();
      const rows = qsa(doc, `[data-testid="conversation-row-sidebar"][data-cascade-id="${cssEsc(cid)}"]`).filter(
        (el) => !el.closest?.('[data-lattice-owned="1"]')
      );
      for (const row of rows) {
        let f = findFiber(qs(row, 'button[aria-haspopup="menu"]') || row);
        for (let d = 0; d < 24 && f; d++, f = f.return) {
          const mp = f.memoizedProps;
          if (mp && ('onReplaceWithNew' in mp || 'onReplaceWithNewClick' in mp)) {
            const fn = isFn(mp.onReplaceWithNew) ? mp.onReplaceWithNew : mp.onReplaceWithNewClick;
            if (isFn(fn)) {
              const r = await runClient(() => fn(cid));
              if (r.ok) return r;
            }
          }
        }
      }
      const cs = services?.core?.commandsService;
      if (isFn(cs?.executeCommand)) {
        const cmds = ['replaceConvoWithNew', 'replaceConversationWithNew', 'splitConvoReplaceWithNew', 'replaceWithNew'];
        const hasCheck = isFn(cs.hasCommand);
        const getCheck = !hasCheck && isFn(cs.getCommand);
        for (const cmd of cmds) {
          if (hasCheck && !safe(() => cs.hasCommand(cmd))) continue;
          if (getCheck && !safe(() => cs.getCommand(cmd))) continue;
          if (safe(() => cs.executeCommand(cmd, cid)) !== undefined) return { ok: true };
        }
      }
      if (projectId) {
        navigateViaHost([{ to: '/', search: { project: projectId } }], `/?project=${encodeURIComponent(projectId)}`);
      } else {
        navigateViaHost([{ to: '/' }], '/');
      }
      return { ok: true, fallback: true };
    }

    function formatShortcutLabel(raw) {
      if (!raw) return '';
      if (isObj(raw)) {
        if (isFn(raw.getLabel)) return formatShortcutLabel(safe(() => raw.getLabel()));
        if (isStr(raw.label)) return formatShortcutLabel(raw.label);
        if (isStr(raw.key)) return formatShortcutLabel(raw.key);
        if (isStr(raw.shortcut)) return formatShortcutLabel(raw.shortcut);
        return '';
      }
      const s = String(raw).trim();
      if (!s) return '';
      const parts = s.split('+').map((p) => {
        const t = p.trim();
        const low = t.toLowerCase();
        if (low === 'ctrl' || low === 'control') return 'Ctrl';
        if (low === 'shift') return 'Shift';
        if (low === 'alt' || low === 'option') return 'Alt';
        if (low === 'meta' || low === 'cmd' || low === 'command') return 'Cmd';
        if (t.length === 1) return t.toUpperCase();
        return t;
      });
      return parts.filter(Boolean).join('+');
    }

    function getCommandShortcut(commandIds, fallback = '') {
      probe();
      const ids = isArr(commandIds) ? commandIds : [commandIds];
      const kb =
        services?.core?.keybindingService ||
        services?.keybindingService ||
        services?.core?.shortcutsService ||
        services?.shortcutsService ||
        null;
      const cs = services?.core?.commandsService || null;
      const st = safe(() => store?.getState?.());
      const storeMaps = [
        st?.keybindings,
        st?.shortcuts,
        st?.preferences?.keybindings,
        st?.preferences?.shortcuts,
        st?.settings?.keybindings,
        st?.settings?.shortcuts,
      ].filter((m) => isObj(m));

      for (const id of ids) {
        if (!id) continue;
        if (kb) {
          for (const fnName of ['lookupKeybinding', 'getKeybinding', 'getShortcut', 'getLabelForCommand']) {
            if (isFn(kb[fnName])) {
              const found = formatShortcutLabel(safe(() => kb[fnName](id)));
              if (found) return found;
            }
          }
        }
        if (cs && isFn(cs.getCommand)) {
          const meta = safe(() => cs.getCommand(id));
          const found = formatShortcutLabel(meta?.shortcut || meta?.keybinding || meta?.accelerator);
          if (found) return found;
        }
        for (const map of storeMaps) {
          if (Object.prototype.hasOwnProperty.call(map, id)) {
            const found = formatShortcutLabel(map[id]);
            if (found) return found;
          }
        }
      }
      return fallback;
    }

    function copyText(text) {
      const s = String(text || '');
      if (!s) return false;
      probe();
      const cb = services?.editor?.clipboardService;
      if (isFn(cb?.writeText)) {
        safe(() => cb.writeText(s));
        return true;
      }
      if (win?.navigator?.clipboard?.writeText) {
        win.navigator.clipboard.writeText(s).catch(() => {});
        return true;
      }
      return false;
    }

    function readSearchQuery() {
      const sidebarSplit = qs(doc, '[data-testid="sidebar-split"]') || qs(doc, SIDEBAR_SEL)?.closest?.('aside, nav, div');
      const scope = sidebarSplit || doc;
      const inputs = qsa(
        scope,
        'input[type="search"], [data-testid*="search" i] input, input[placeholder*="Search" i], input[placeholder*="搜索"]'
      ).filter((el) => !el.closest?.('[data-lattice-owned="1"]'));
      for (const inp of inputs) {
        if (isStr(inp.value) && inp.value.trim()) {
          return inp.value.trim();
        }
      }
      const st = safe(() => store?.getState?.());
      const storeQuery =
        st?.sidebar?.searchQuery || st?.conversationList?.searchQuery || st?.ui?.sidebarSearchQuery || '';
      return isStr(storeQuery) ? storeQuery.trim() : '';
    }

    function detectHostLocale() {
      const htmlEl = doc?.documentElement;
      const cand =
        ga(htmlEl, 'data-ag-cs-lang') ||
        ga(htmlEl, 'lang') ||
        win?.navigator?.language ||
        'en';
      return String(cand || 'en');
    }

    function collectHostThemeMeta() {
      const htmlEl = doc?.documentElement;
      const bodyEl = doc?.body;
      let themeMode = '';
      const agTheme = ga(htmlEl, 'data-ag-cs-theme');
      if (agTheme === 'light' || agTheme === 'dark') {
        themeMode = agTheme;
      } else {
        const cls = `${htmlEl?.className || ''} ${bodyEl?.className || ''}`.toLowerCase();
        if (/\b(theme-light|light-theme|vs-light|\blight\b)\b/.test(cls) && !/\bdark\b/.test(cls)) themeMode = 'light';
        else if (/\b(theme-dark|dark-theme|vs-dark|\bdark\b)\b/.test(cls)) themeMode = 'dark';
        else if (isFn(win?.matchMedia)) {
          themeMode = win.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
        }
      }

      const tokenNames = [
        '--background',
        '--sidebar',
        '--sidebar-muted',
        '--sidebar-secondary',
        '--card',
        '--popover',
        '--popover-foreground',
        '--secondary',
        '--secondary-foreground',
        '--accent',
        '--accent-foreground',
        '--border',
        '--foreground',
        '--muted-foreground',
        '--primary',
        '--primary-foreground',
        '--destructive',
        '--font-sans',
      ];
      const cssTokens = {};
      if (htmlEl && isFn(win?.getComputedStyle)) {
        const csHtml = safe(() => win.getComputedStyle(htmlEl));
        const csBody = bodyEl ? safe(() => win.getComputedStyle(bodyEl)) : null;
        for (const name of tokenNames) {
          const v = String(csBody?.getPropertyValue?.(name) || csHtml?.getPropertyValue?.(name) || '').trim();
          if (v) cssTokens[name] = v;
        }
      }

      return {
        themeMode: themeMode || 'dark',
        locale: detectHostLocale(),
        cssTokens,
      };
    }

    function applyNativeMenuStyleVars(varsMap) {
      const style = doc?.documentElement?.style;
      if (!style || !isFn(style.setProperty) || !isObj(varsMap)) return false;
      for (const k of NATIVE_MENU_CSS_VAR_KEYS) {
        const val = varsMap[k];
        if (isStr(val) && val.trim()) {
          safe(() => style.setProperty(k, val.trim()));
        } else if (isFn(style.removeProperty)) {
          safe(() => style.removeProperty(k));
        }
      }
      return true;
    }

    function clearNativeMenuStyleVars() {
      const style = doc?.documentElement?.style;
      if (!style || !isFn(style.removeProperty)) return;
      for (const k of NATIVE_MENU_CSS_VAR_KEYS) {
        safe(() => style.removeProperty(k));
      }
    }

    function restoreCachedNativeMenuStyles() {
      const themeMode = collectHostThemeMeta().themeMode;
      const raw = safe(() => win?.localStorage?.getItem?.(NATIVE_MENU_SAMPLE_STORAGE_KEY));
      if (!isStr(raw) || !raw.trim()) return false;
      const parsed = safe(() => JSON.parse(raw));
      if (!isObj(parsed) || parsed.themeMode !== themeMode || !isObj(parsed.vars)) {
        if (lastMenuSampleTheme && lastMenuSampleTheme !== themeMode) {
          clearNativeMenuStyleVars();
          lastMenuSampleSig = '';
        }
        lastMenuSampleTheme = themeMode;
        return false;
      }
      lastMenuSampleTheme = themeMode;
      lastMenuSampleSig = JSON.stringify(parsed.vars);
      return applyNativeMenuStyleVars(parsed.vars);
    }

    function collectIconsFromSubtree(rootEl) {
      if (!rootEl) return false;
      let changed = false;
      const register = (name, svgEl, overwrite = false) => {
        if (!name || !svgEl) return;
        if (!overwrite && nativeIconRegistry.icons[name]) return;
        const tpl = serializeNativeSvg(svgEl);
        if (!tpl) return;
        if (!nativeIconRegistry.strokeWidth && tpl.strokeWidth && /^\d+(?:\.\d+)?$/.test(tpl.strokeWidth)) {
          nativeIconRegistry.strokeWidth = tpl.strokeWidth;
        }
        const prev = nativeIconRegistry.icons[name];
        const nextSig = JSON.stringify(tpl);
        if (!prev || prev.__sig !== nextSig) {
          tpl.__sig = nextSig;
          nativeIconRegistry.icons[name] = tpl;
          changed = true;
        }
      };

      const svgs = qsa(rootEl, 'svg');
      for (const svg of svgs) {
        if (svg.closest?.('[data-lattice-owned="1"]')) continue;
        const inferred = inferIconNameFromSvg(svg);
        if (inferred) {
          register(inferred, svg, false);
        }
      }

      // 语义位置精准采集（Antigravity 原生 Material Symbols SVG 不带 lucide-* 类名，通过 data-testid / 语义锚点精准克隆）
      const matchSelf = (el, sel) => {
        if (!el || el.nodeType !== 1) return false;
        if (isFn(el.matches)) return safe(() => el.matches(sel)) || false;
        const m = /^\[data-testid="([^"]+)"\]$/.exec(sel);
        if (m) return ga(el, 'data-testid') === m[1];
        return false;
      };
      const findFirst = (sel) => (matchSelf(rootEl, sel) ? rootEl : qs(rootEl, sel));
      const findAll = (sel) => {
        const list = qsa(rootEl, sel);
        if (matchSelf(rootEl, sel)) list.unshift(rootEl);
        return list;
      };
      const pickNativeSvg = (container) => {
        if (!container || container.closest?.('[data-lattice-owned="1"]')) return null;
        const list = qsa(container, 'svg');
        return list.find((s) => !isThirdPartyInjectedSvg(s)) || null;
      };

      const addProjBtn = findFirst('[data-testid="sidebar-add-project-button"]');
      if (addProjBtn) {
        register('addProject', pickNativeSvg(addProjBtn), true);
      }

      const customizeBtn =
        findFirst('[data-testid="sidebar-customize-button"]') ||
        findFirst('[data-testid="customize-sidebar-button"]') ||
        findAll('button').find((b) => {
          const lbl = `${ga(b, 'aria-label') || ''} ${ga(b, 'title') || ''}`.toLowerCase();
          return lbl.includes('customize sidebar') || lbl.includes('自定义边栏') || lbl.includes('自定义侧边栏');
        });
      if (customizeBtn) {
        register('sidebarCustomize', pickNativeSvg(customizeBtn), true);
      }

      const newConvBtn =
        findFirst('[data-testid="new-conversation-button"]') ||
        findFirst('a[aria-label="New Conversation in Project"]');
      if (newConvBtn) {
        register('plus', pickNativeSvg(newConvBtn), true);
      }

      const archiveBtn = findFirst('[data-testid="conversation-archive-button"]');
      if (archiveBtn) {
        register('archive', pickNativeSvg(archiveBtn), true);
      }

      const kebabBtn = findFirst('[data-testid="conversation-kebab"]');
      if (kebabBtn) {
        register('moreHoriz', pickNativeSvg(kebabBtn), true);
      }

      const settingsBtn = findFirst('[data-testid="settings-button"]');
      if (settingsBtn) {
        register('settings', pickNativeSvg(settingsBtn), true);
      }

      for (const projHeader of findAll('[data-testid="project-header"]')) {
        if (projHeader.closest?.('[data-lattice-owned="1"]')) continue;
        const menuTrigger = qs(projHeader, 'button[aria-haspopup="menu"]');
        if (menuTrigger) register('moreHoriz', pickNativeSvg(menuTrigger), true);
        const expanded =
          ga(projHeader, 'aria-expanded') === 'true' ||
          ga(qs(projHeader, 'button[aria-expanded]'), 'aria-expanded') === 'true';
        const iconSlot = qs(projHeader, '[data-testid="project-header-icon"]');
        if (iconSlot) {
          register(expanded ? 'folderOpen' : 'folder', pickNativeSvg(iconSlot), true);
        } else {
          const headerSvgs = qsa(projHeader, 'svg').filter(
            (s) => !s.closest?.('button[aria-haspopup="menu"]') && !isThirdPartyInjectedSvg(s)
          );
          for (const s of headerSvgs) {
            const inf = inferIconNameFromSvg(s);
            if (inf === 'chevronRight' || inf === 'plus' || inf === 'moreHoriz') continue;
            if (!inf) {
              register(expanded ? 'folderOpen' : 'folder', s, false);
              break;
            }
          }
        }
      }

      for (const convRow of findAll('[data-testid="conversation-row-sidebar"]')) {
        if (convRow.closest?.('[data-lattice-owned="1"]')) continue;
        const menuTrigger = qs(convRow, 'button[aria-haspopup="menu"]');
        if (menuTrigger) register('moreHoriz', pickNativeSvg(menuTrigger), true);
      }

      return changed;
    }

    function collectNativeIcons(extraRoot = null) {
      let changed = false;
      const sidebarEl = qs(doc, SIDEBAR_SEL);
      if (sidebarEl) {
        const nativeChildren = Array.from(sidebarEl.children || []).filter((n) => ga(n, 'data-lattice-owned') !== '1');
        for (const ch of nativeChildren) {
          if (collectIconsFromSubtree(ch)) changed = true;
        }
      }
      if (extraRoot && !extraRoot.closest?.('[data-lattice-owned="1"]')) {
        if (collectIconsFromSubtree(extraRoot)) changed = true;
      }
      return {
        changed,
        icons: nativeIconRegistry.icons,
        strokeWidth: nativeIconRegistry.strokeWidth,
      };
    }

    function isNativeMenuElement(node) {
      if (!node || node.nodeType !== 1) return false;
      if (ga(node, 'data-lattice-owned') === '1' || node.closest?.('[data-lattice-owned="1"]')) return false;
      if (ga(node, 'data-hover-card-popup') !== null) return false;
      const tid = ga(node, 'data-testid') || '';
      if (tid === 'context-menu-popup' || tid === 'context-menu-submenu-popup') return true;
      const role = ga(node, 'role') || '';
      const cls = String(ga(node, 'class') || (typeof node.className === 'string' ? node.className : '') || '');
      if (role === 'menu' && (cls.includes('agy-overlay') || cls.includes('surface-glass') || cls.includes('bg-card'))) {
        return true;
      }
      return cls.includes('agy-overlay') && Boolean(qs(node, '[role="menuitem"]') || qs(node, '.agy-overlay-item'));
    }

    function sampleNativeMenuStyles(candidateNode = null) {
      if (!isFn(win?.getComputedStyle)) return null;
      const themeMode = collectHostThemeMeta().themeMode;
      if (lastMenuSampleTheme && lastMenuSampleTheme !== themeMode) {
        clearNativeMenuStyleVars();
        lastMenuSampleTheme = themeMode;
        lastMenuSampleSig = '';
      }

      const candidates = [];
      if (candidateNode) {
        if (isNativeMenuElement(candidateNode)) candidates.push(candidateNode);
        for (const sub of qsa(candidateNode, '[role="menu"]')) {
          if (isNativeMenuElement(sub)) candidates.push(sub);
        }
        for (const sub of qsa(candidateNode, '.agy-overlay')) {
          if (isNativeMenuElement(sub)) candidates.push(sub);
        }
      } else {
        for (const sub of qsa(doc, '[data-testid="context-menu-popup"]')) {
          if (isNativeMenuElement(sub)) candidates.push(sub);
        }
        for (const sub of qsa(doc, '[role="menu"]')) {
          if (isNativeMenuElement(sub)) candidates.push(sub);
        }
      }

      let menuEl = null;
      for (const cand of candidates) {
        const rect = safe(() => cand.getBoundingClientRect?.());
        if (!rect || (rect.width > 0 && rect.height > 0)) {
          menuEl = cand;
          break;
        }
      }
      if (!menuEl) return null;

      collectNativeIcons(menuEl);

      const csMenu = safe(() => win.getComputedStyle(menuEl));
      if (!csMenu) return null;
      const vars = {};
      const pick = (key, raw, rejectRe = null) => {
        const v = String(raw || '').trim();
        if (!v) return;
        if (rejectRe && rejectRe.test(v)) return;
        vars[key] = v;
      };

      pick('--lt-native-menu-min-w', csMenu.minWidth, /^(?:0px|auto|none)$/i);
      pick('--lt-native-menu-pad', csMenu.padding);
      pick('--lt-native-menu-radius', csMenu.borderRadius, /^0px$/i);
      pick('--lt-native-menu-bg', csMenu.backgroundColor, /^(?:transparent|rgba\(0,\s*0,\s*0,\s*0\))$/i);
      pick('--lt-native-menu-border', csMenu.border, /^0px\s+none/i);
      pick('--lt-native-menu-border-color', csMenu.borderTopColor || csMenu.borderColor, /^(?:transparent|rgba\(0,\s*0,\s*0,\s*0\))$/i);
      pick('--lt-native-menu-shadow', csMenu.boxShadow, /^none$/i);
      pick('--lt-native-menu-blur', csMenu.backdropFilter, /^none$/i);
      pick('--lt-native-menu-gap', csMenu.gap, /^normal$/i);
      pick('--lt-native-menu-font-size', csMenu.fontSize);

      const itemEl = qs(menuEl, '.agy-overlay-item') || qs(menuEl, '[role="menuitem"]');
      if (itemEl) {
        const csItem = safe(() => win.getComputedStyle(itemEl));
        if (csItem) {
          pick('--lt-native-item-min-h', csItem.minHeight && csItem.minHeight !== '0px' ? csItem.minHeight : csItem.height, /^(?:0px|auto)$/i);
          pick('--lt-native-item-pad', csItem.padding);
          pick('--lt-native-item-radius', csItem.borderRadius);
          pick('--lt-native-item-font-size', csItem.fontSize);
          pick('--lt-native-item-line-height', csItem.lineHeight, /^normal$/i);
          pick('--lt-native-item-font-weight', csItem.fontWeight);
          pick('--lt-native-item-gap', csItem.gap, /^normal$/i);
          pick('--lt-native-item-color', csItem.color);
        }
      }

      const sepEl = qs(menuEl, '[role="separator"]');
      if (sepEl) {
        const csSep = safe(() => win.getComputedStyle(sepEl));
        if (csSep) {
          pick('--lt-native-sep-h', csSep.height, /^0px$/i);
          pick('--lt-native-sep-margin', csSep.margin);
          pick('--lt-native-sep-bg', csSep.backgroundColor);
          pick('--lt-native-sep-bg-img', csSep.backgroundImage);
        }
      }

      if (Object.keys(vars).length === 0) return null;
      const sig = JSON.stringify(vars);
      lastMenuSampleTheme = themeMode;
      if (sig !== lastMenuSampleSig) {
        lastMenuSampleSig = sig;
        applyNativeMenuStyleVars(vars);
        safe(() => win?.localStorage?.setItem?.(NATIVE_MENU_SAMPLE_STORAGE_KEY, JSON.stringify({ themeMode, vars, sampledAt: Date.now() })));
      }
      return { themeMode, vars };
    }

    function dispose() {
      disposed = true;
      if (changeTimer) {
        clearTimeout(changeTimer);
        changeTimer = 0;
      }
      if (storeUnsub) {
        safe(storeUnsub);
        storeUnsub = null;
      }
      if (pmsUnsub) {
        safe(pmsUnsub);
        pmsUnsub = null;
      }
      restoreNativeAddProjectAnchor();
      nativeCallbacksByProject.clear();
      nativeTogglePinProject = null;
      localPinnedProjectOverride.clear();
      optimisticTitles.clear();
    }

    return {
      SIDEBAR_SEL,
      NAV_SEL,
      PROJECT_SELECTOR_TRIGGER_SEL,
      LOCATION_SELECTOR_TRIGGER_SEL,
      probe,
      isGroupByProjectsMode,
      readProjects,
      readConversations,
      getActiveCascadeId,
      findNewConvToolbarAnchor,
      navigateToConversation: (cid) => {
        if (!cid) return;
        const href = `/c/${encodeURIComponent(cid)}`;
        navigateViaHost([{ to: '/c/$cascadeId', params: { cascadeId: cid } }, { to: href }], href);
      },
      navigateToNewConversation: (projectId = '') => {
        if (projectId) {
          navigateViaHost([{ to: '/', search: { project: projectId } }], `/?project=${encodeURIComponent(projectId)}`);
        } else {
          navigateViaHost([{ to: '/' }], '/');
        }
      },
      triggerNativeAddProject,
      openLatticeSettings,
      captureAllNativeProjectCallbacks,
      getNativeProjectCallbacks,
      removeProjectRecord,
      archiveConversation,
      unarchiveConversation,
      togglePinConversation,
      isProjectPinned,
      togglePinProject,
      setConversationUnread,
      markConversationReadByInteraction,
      renameConversation,
      stopConversation,
      deleteConversation,
      forkConversation,
      splitConversation,
      replaceConversationWithNew,
      getCommandShortcut,
      copyText,
      readSearchQuery,
      detectHostLocale,
      collectHostThemeMeta,
      collectNativeIcons,
      sampleNativeMenuStyles,
      restoreCachedNativeMenuStyles,
      clearNativeMenuStyleVars,
      dispose,
    };
  }

  G.__AGY_LATTICE_MODS__ = G.__AGY_LATTICE_MODS__ || {};
  G.__AGY_LATTICE_MODS__.host = {
    SIDEBAR_SEL,
    NAV_SEL,
    PROJECT_SELECTOR_TRIGGER_SEL,
    LOCATION_SELECTOR_TRIGGER_SEL,
    normalizeUriKey,
    parseTsMs,
    isOutsideOfProjectEntry,
    isExcludedHostProject,
    isVisibleConversation,
    isRunningConversation,
    isWaitingOrErrorConversation,
    createHostBridge,
  };
  if (typeof module === 'object' && module.exports) {
    module.exports = G.__AGY_LATTICE_MODS__.host;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
