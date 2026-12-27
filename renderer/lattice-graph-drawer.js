// AGY Lattice - Full-Canvas Floating Dock Graph Drawer (Obsidian-style Views Sidebar & Settings Panel)
(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const DRAWER_ID = 'agy-lattice-graph-drawer';
  const MIN_WIDTH = 340;

  const DEFAULT_FILTERS = Object.freeze({ showTags: false, showSharedFiles: false, showOrphans: true });
  const DEFAULT_APPEARANCE = Object.freeze({
    showArrows: false,
    showHulls: false,
    showHotMetrics: false,
    textOpacity: 1.0,
    nodeScale: 1.0,
    edgeWidthScale: 1.0,
  });
  const DEFAULT_FORCES = Object.freeze({ centerForce: 0.52, repelForce: 10.0, linkForce: 1.0, linkDistance: 500 });

  function formatCompactTokens(num) {
    const n = Math.max(0, Number(num) || 0);
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
    return String(Math.round(n));
  }

  function createGraphDrawer({
    win,
    doc,
    Ui,
    graphEngine,
    graphCanvas,
    embedded = false,
    tr = (k) => k,
    isDarkMode = () => true,
    isPowerSavingPaused = () => false,
    onRequestMetrics = () => {},
    onUpdateGraphSettings = () => {},
    onOpenConv = () => {},
    onLocateNode = () => {},
    onOpenNodeMenu = () => {},
    onDismissMenus = () => {},
    onViewStateChange = () => {},
  } = {}) {
    if (!doc || !Ui || !graphEngine || !graphCanvas) return null;

    let destroyed = false;
    let opened = false;
    // 默认展开时与左侧边栏右边缘对齐（覆盖会话界面），切换按钮在铺满会话区与紧凑宽之间切换
    let expanded = true;
    let navOpen = false;
    let settingsOpen = false;
    let moreOpen = false;
    let drawerWidth = 520;
    let currentView = { kind: 'global' };
    let searchQuery = '';
    let closeTimer = null;

    let currentState = {};
    let currentCatalog = { projects: [], conversations: [] };
    let currentSettings = {};
    let currentMetrics = { conversations: {}, sharedFiles: [], indexing: false };

    const collapsedIds = new Set();
    let selectedFacets = new Set();
    let lockedEnergyLevel = null;
    let lastDataSig = '';
    let pendingRebuildAfterGrowth = false;

    // 3 个可折叠下拉栏展开状态（筛选 / 外观 / 力度）
    const sectionOpen = { filter: true, appearance: true, forces: false };
    // 左侧视角栏 3 个分组展开状态（基底 / 晶域 / 晶核）
    const navSectionOpen = { substrate: true, domain: true, core: true };

    let drawerEl = null;
    let canvasWrapEl = null;
    let canvasEl = null;
    let titleTextEl = null;
    let navPanelEl = null;
    let navListEl = null;
    let navToggleBtn = null;
    let moreMenuEl = null;
    let settingsPanelEl = null;
    let settingsBtnEl = null;
    let growthBtnEl = null;
    let statusTextEl = null;
    let legendDots = [];
    let emptyEl = null;
    let tooltipEl = null;
    let renderer = null;
    let resizeObserver = null;
    let resizeDrag = null;

    function getGraphCfg() {
      const g = currentSettings?.graph || {};
      return {
        filters: { ...DEFAULT_FILTERS, ...(g.filters || {}) },
        appearance: { ...DEFAULT_APPEARANCE, ...(g.appearance || {}) },
        forces: { ...DEFAULT_FORCES, ...(g.forces || {}) },
        sharedFiles: g.sharedFiles || {},
      };
    }

    function detectSidebarRight() {
      if (embedded) return 0;
      try {
        const sb = doc.querySelector('[data-testid="conversation-list-sidebar"]');
        if (sb) {
          const rect = sb.getBoundingClientRect();
          if (rect.width > 40 && rect.right > 40) {
            return Math.round(rect.right);
          }
        }
        const nav = doc.querySelector('[data-testid="sidebar-navigation-items"]');
        if (nav) {
          const rect = nav.getBoundingClientRect();
          if (rect.width > 40 && rect.right > 40) {
            return Math.round(rect.right);
          }
        }
      } catch {}
      return 0;
    }

    function detectHeaderTopOffset() {
      if (embedded) return 0;
      try {
        const sidebarRight = detectSidebarRight();
        const winW = win?.innerWidth || 1280;
        const mainW = Math.max(200, winW - sidebarRight);
        let topBarBottom = 0;

        // 1. 先检查最顶层（紧贴窗口 top <= 4）的语义标题栏，逐层紧贴累加避免误匹配正文容器
        const candidates = doc.querySelectorAll(
          '[data-testid="conversation-header"], [data-testid="chat-header"], main header, header, [role="banner"], [data-testid="title-bar"], [data-testid="app-header"]'
        );
        const headerRects = [];
        for (const el of candidates) {
          if (!el || el.closest?.('[data-lattice-owned="1"]')) continue;
          const rect = el.getBoundingClientRect();
          if (rect.height < 22 || rect.height > 76) continue;
          if (rect.top < -2 || rect.bottom <= 22 || rect.bottom > 112) continue;
          if (sidebarRight > 40 && rect.right <= sidebarRight + 12) continue;
          headerRects.push(rect);
        }
        headerRects.sort((a, b) => a.top - b.top);
        for (const r of headerRects) {
          if (topBarBottom === 0) {
            if (r.top <= 4) topBarBottom = r.bottom;
          } else if (r.top <= topBarBottom + 2 && r.bottom > topBarBottom) {
            topBarBottom = r.bottom;
          }
        }

        // 2. 若未命中显式语义标签，从窗口最顶端（y=6, y=18）采样会话区紧贴顶部的横栏
        if (topBarBottom === 0 && typeof doc.elementsFromPoint === 'function') {
          const sampleX = Math.min(winW - 48, Math.max(sidebarRight + 48, sidebarRight + Math.floor(mainW * 0.35)));
          const topStack = [
            ...(doc.elementsFromPoint(sampleX, 6) || []),
            ...(doc.elementsFromPoint(sampleX, 18) || []),
          ];
          let minTopHeaderBottom = 0;
          for (const el of topStack) {
            if (!el || el.closest?.('[data-lattice-owned="1"]')) continue;
            const rect = el.getBoundingClientRect();
            if (rect.top > 2 || rect.top < -2) continue;
            if (rect.height < 26 || rect.height > 64) continue;
            if (rect.width < mainW * 0.45) continue;
            if (minTopHeaderBottom === 0 || rect.bottom < minTopHeaderBottom) {
              minTopHeaderBottom = rect.bottom;
            }
          }
          if (minTopHeaderBottom > 0) {
            topBarBottom = minTopHeaderBottom;
          }
        }

        // 3. 若找到第一层顶栏，仅检测紧贴其下方（|top - topBarBottom| <= 2）的第二层会话标题栏
        if (topBarBottom > 0 && typeof doc.elementsFromPoint === 'function') {
          const sampleX = Math.min(winW - 48, Math.max(sidebarRight + 48, sidebarRight + Math.floor(mainW * 0.35)));
          const secondStack = doc.elementsFromPoint(sampleX, Math.floor(topBarBottom) + 6) || [];
          for (const el of secondStack) {
            if (!el || el.closest?.('[data-lattice-owned="1"]')) continue;
            const rect = el.getBoundingClientRect();
            if (Math.abs(rect.top - topBarBottom) > 2) continue;
            if (rect.height < 28 || rect.height > 56) continue;
            if (rect.width < mainW * 0.5) continue;
            if (sidebarRight > 40 && rect.left < sidebarRight - 12) continue;
            const cs = win?.getComputedStyle ? win.getComputedStyle(el) : null;
            const hasBottomBorder = cs && parseFloat(cs.borderBottomWidth || '0') > 0;
            const isHeaderTag = el.tagName === 'HEADER' || el.getAttribute?.('role') === 'banner';
            if ((hasBottomBorder || isHeaderTag) && rect.bottom > topBarBottom && rect.bottom <= 108) {
              topBarBottom = rect.bottom;
              break;
            }
          }
        }

        if (topBarBottom >= 24 && topBarBottom <= 112) {
          return Math.floor(topBarBottom);
        }

        // 4. 兜底参考左侧边栏顶边（宿主全局顶栏下沿通常与侧边栏顶边平齐）
        const sb = doc.querySelector('[data-testid="conversation-list-sidebar"]');
        if (sb) {
          const sr = sb.getBoundingClientRect();
          if (sr.top >= 28 && sr.top <= 60) return Math.floor(sr.top);
        }
      } catch {}
      return 38;
    }

    function encodeViewKey(v) {
      if (!v || v.kind === 'global') return 'global';
      if (v.kind === 'substrate') return `substrate:${v.scope === 'conversations' ? 'conversations' : 'projects'}`;
      if (v.kind === 'domain') return `domain:${v.spaceId || '__ungrouped__'}`;
      if (v.kind === 'core') return `core:${v.projectId || ''}`;
      return 'global';
    }

    /**
     * 左上方标题：视图分类名称 · 面包屑名称
     */
    function formatHeaderTitle(view) {
      const spaces = Array.isArray(currentState?.projectsScope?.spaces) ? currentState.projectsScope.spaces : [];
      const projects = Array.isArray(currentCatalog?.projects) ? currentCatalog.projects : [];
      const projToSpace = currentState?.projectsScope?.projectToSpace || {};

      if (!view || view.kind === 'global') {
        return `${tr('graph.view.global')} · ${tr('graph.breadcrumb.all')}`;
      }
      if (view.kind === 'substrate') {
        const subName = view.scope === 'conversations' ? tr('section.conversations') : tr('section.projects');
        return `${tr('graph.view.substrate')} · ${subName}`;
      }
      if (view.kind === 'domain') {
        if (view.spaceId === '__ungrouped__') {
          return `${tr('graph.view.domain')} · ${tr('graph.view.ungroupedDomain')}`;
        }
        const sp = spaces.find((s) => s.id === view.spaceId);
        return `${tr('graph.view.domain')} · ${sp?.name || view.spaceId || ''}`;
      }
      if (view.kind === 'core') {
        if (view.projectId === '__conversations__') {
          return `${tr('graph.view.core')} · ${tr('section.conversations')}`;
        }
        const proj = projects.find((p) => p.id === view.projectId);
        const sid = projToSpace[view.projectId];
        const sp = sid ? spaces.find((s) => s.id === sid) : null;
        const crumb = sp ? `${sp.name} / ${proj?.name || view.projectId}` : proj?.name || view.projectId || '';
        return `${tr('graph.view.core')} · ${crumb}`;
      }
      return tr('graph.title');
    }

    function updateHeaderTitle() {
      if (titleTextEl) {
        const text = formatHeaderTitle(currentView);
        titleTextEl.textContent = text;
        titleTextEl.title = text;
      }
    }

    function renderNavSidebar() {
      if (!navListEl) return;
      navListEl.innerHTML = '';
      const activeKey = encodeViewKey(currentView);

      const bindViewClick = (btn, viewObj) => {
        btn.addEventListener('click', () => {
          currentView = viewObj;
          updateHeaderTitle();
          renderNavSidebar();
          rebuildGraph({ isViewSwitch: true, fitCamera: true });
          onViewStateChange({ opened: true, view: currentView });
        });
      };

      // 顶级入口：全景晶阵（与分组标题保持一致视觉层级并带图谱图标）
      const globalBtn = doc.createElement('button');
      globalBtn.type = 'button';
      globalBtn.className = `lt-graph-nav-top${activeKey === 'global' ? ' is-active' : ''}`;
      globalBtn.title = tr('graph.view.global');
      const globalIc = doc.createElement('span');
      globalIc.className = 'lt-graph-nav-section-icon';
      globalIc.appendChild(Ui.makeIcon(doc, 'graph', 15));
      const globalLbl = doc.createElement('span');
      globalLbl.className = 'lt-graph-nav-label';
      globalLbl.textContent = tr('graph.view.global');
      globalBtn.appendChild(globalIc);
      globalBtn.appendChild(globalLbl);
      bindViewClick(globalBtn, { kind: 'global' });
      navListEl.appendChild(globalBtn);

      const addGroup = (sectionKey, heading, iconName, items) => {
        const isOpen = navSectionOpen[sectionKey] !== false;
        const secWrap = doc.createElement('div');
        secWrap.className = 'lt-graph-nav-group';

        const headBtn = doc.createElement('button');
        headBtn.type = 'button';
        headBtn.className = `lt-graph-nav-section-btn${isOpen ? ' is-open' : ''}`;
        headBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');

        const ic = doc.createElement('span');
        ic.className = 'lt-graph-nav-section-icon';
        ic.appendChild(Ui.makeIcon(doc, iconName, 15));

        const lbl = doc.createElement('span');
        lbl.className = 'lt-graph-nav-label';
        lbl.textContent = heading;

        const chev = doc.createElement('span');
        chev.className = 'lt-graph-nav-section-chev';
        chev.appendChild(Ui.makeIcon(doc, 'chevronRight', 13));

        headBtn.appendChild(ic);
        headBtn.appendChild(lbl);
        headBtn.appendChild(chev);
        headBtn.addEventListener('click', () => {
          navSectionOpen[sectionKey] = !isOpen;
          renderNavSidebar();
        });
        secWrap.appendChild(headBtn);

        if (isOpen && items.length > 0) {
          const list = doc.createElement('div');
          list.className = 'lt-graph-nav-sublist';
          for (const it of items) {
            const key = encodeViewKey(it.view);
            const btn = doc.createElement('button');
            btn.type = 'button';
            btn.className = `lt-graph-nav-item is-child${key === activeKey ? ' is-active' : ''}`;
            btn.title = it.label;
            const txt = doc.createElement('span');
            txt.className = 'lt-graph-nav-label';
            txt.textContent = it.label;
            btn.appendChild(txt);
            bindViewClick(btn, it.view);
            list.appendChild(btn);
          }
          secWrap.appendChild(list);
        }

        navListEl.appendChild(secWrap);
      };

      addGroup('substrate', tr('graph.view.substrate'), 'dockLeft', [
        { view: { kind: 'substrate', scope: 'projects' }, label: tr('section.projects') },
        { view: { kind: 'substrate', scope: 'conversations' }, label: tr('section.conversations') },
      ]);

      const spaces = Array.isArray(currentState?.projectsScope?.spaces) ? currentState.projectsScope.spaces : [];
      const domainItems = spaces.map((sp) => ({
        view: { kind: 'domain', spaceId: sp.id },
        label: sp.name || sp.id,
      }));
      domainItems.push({ view: { kind: 'domain', spaceId: '__ungrouped__' }, label: tr('graph.view.ungroupedDomain') });
      addGroup('domain', tr('graph.view.domain'), 'space', domainItems);

      const projects = Array.isArray(currentCatalog?.projects) ? currentCatalog.projects : [];
      const coreItems = projects.map((p) => ({
        view: { kind: 'core', projectId: p.id },
        label: p.name || p.id,
      }));
      coreItems.push({ view: { kind: 'core', projectId: '__conversations__' }, label: tr('section.conversations') });
      addGroup('core', tr('graph.view.core'), 'folderOpen', coreItems);
    }

    function setNavOpen(next, persist = true) {
      navOpen = Boolean(next);
      if (navPanelEl) navPanelEl.classList.toggle('is-open', navOpen);
      if (navToggleBtn) navToggleBtn.classList.toggle('is-active', navOpen);
      if (persist) onUpdateGraphSettings({ navOpen });
    }

    function closeMoreMenu() {
      moreOpen = false;
      if (moreMenuEl) {
        moreMenuEl.remove();
        moreMenuEl = null;
      }
    }

    function saveCanvasImage() {
      if (!renderer) return;
      const bg = isDarkMode() ? '#11131a' : '#f8fafc';
      const dataUrl = renderer.exportPngDataUrl(bg);
      if (!dataUrl) return;
      const a = doc.createElement('a');
      a.href = dataUrl;
      const safeSlug = encodeViewKey(currentView).replace(/[^a-zA-Z0-9_-]+/g, '-');
      a.download = `agy-lattice-graph-${safeSlug}.png`;
      doc.body.appendChild(a);
      a.click();
      a.remove();
    }

    function toggleMoreMenu() {
      if (moreOpen) {
        closeMoreMenu();
        return;
      }
      closeMoreMenu();
      moreOpen = true;
      const menu = doc.createElement('div');
      menu.className = 'lt-graph-more-menu';
      menu.setAttribute('data-lattice-owned', '1');
      menu.setAttribute('translate', 'no');

      const saveBtn = doc.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'lt-graph-more-item';
      saveBtn.appendChild(Ui.makeIcon(doc, 'download', 15));
      const lbl = doc.createElement('span');
      lbl.textContent = tr('graph.action.saveImage');
      saveBtn.appendChild(lbl);
      saveBtn.addEventListener('click', () => {
        closeMoreMenu();
        saveCanvasImage();
      });

      menu.appendChild(saveBtn);
      drawerEl.appendChild(menu);
      moreMenuEl = menu;
    }

    function closeSettingsPanel() {
      settingsOpen = false;
      if (settingsPanelEl) {
        settingsPanelEl.remove();
        settingsPanelEl = null;
      }
      if (settingsBtnEl) settingsBtnEl.classList.remove('is-active');
    }

    function resetAllGraphSettings() {
      searchQuery = '';
      const patch = {
        filters: { ...DEFAULT_FILTERS },
        appearance: { ...DEFAULT_APPEARANCE },
        forces: { ...DEFAULT_FORCES },
        sharedFiles: { enabled: false },
      };
      // 本地即时应用
      currentSettings = {
        ...currentSettings,
        graph: { ...(currentSettings?.graph || {}), ...patch },
      };
      onUpdateGraphSettings(patch);
      renderer?.setAppearanceAndForces(patch.appearance, patch.forces);
      rebuildGraph({ isViewSwitch: true, fitCamera: false });
      if (settingsOpen) renderSettingsPanel();
    }

    function buildSwitchRow(labelText, checked, onChange) {
      const row = doc.createElement('label');
      row.className = 'lt-graph-set-row';
      const lbl = doc.createElement('span');
      lbl.className = 'lt-graph-set-label';
      lbl.textContent = labelText;
      const sw = doc.createElement('input');
      sw.type = 'checkbox';
      sw.className = 'lt-graph-switch';
      sw.checked = Boolean(checked);
      sw.addEventListener('change', () => onChange(Boolean(sw.checked)));
      row.appendChild(lbl);
      row.appendChild(sw);
      return row;
    }

    function buildSliderRow(labelText, { min, max, step, value, decimals = 2 }, onInput, onCommit) {
      const wrap = doc.createElement('div');
      wrap.className = 'lt-graph-slider-wrap';
      const top = doc.createElement('div');
      top.className = 'lt-graph-slider-head';
      const lbl = doc.createElement('span');
      lbl.className = 'lt-graph-set-label';
      lbl.textContent = labelText;
      const valEl = doc.createElement('span');
      valEl.className = 'lt-graph-slider-val';
      const fmt = (v) => (decimals === 0 ? String(Math.round(v)) : Number(v).toFixed(decimals));
      valEl.textContent = fmt(value);
      top.appendChild(lbl);
      top.appendChild(valEl);

      const input = doc.createElement('input');
      input.type = 'range';
      input.className = 'lt-graph-range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(value);
      const syncPct = (v) => {
        const span = Math.max(1e-6, Number(max) - Number(min));
        const pct = Math.min(100, Math.max(0, ((Number(v) - Number(min)) / span) * 100));
        input.style.setProperty('--lt-range-pct', `${pct.toFixed(2)}%`);
      };
      syncPct(value);
      input.addEventListener('input', () => {
        const v = Number(input.value);
        valEl.textContent = fmt(v);
        syncPct(v);
        onInput(v);
      });
      input.addEventListener('change', () => {
        onCommit(Number(input.value));
      });

      wrap.appendChild(top);
      wrap.appendChild(input);
      return wrap;
    }

    function buildAccordionSection(key, titleText, extraHeaderActions, bodyNodes) {
      const sec = doc.createElement('div');
      sec.className = `lt-graph-acc${sectionOpen[key] ? ' is-open' : ''}`;

      const head = doc.createElement('div');
      head.className = 'lt-graph-acc-head';

      const toggleBtn = doc.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'lt-graph-acc-toggle';
      const chev = doc.createElement('span');
      chev.className = 'lt-graph-acc-chev';
      chev.appendChild(Ui.makeIcon(doc, 'chevronRight', 13));
      const titleSpan = doc.createElement('span');
      titleSpan.textContent = titleText;
      toggleBtn.appendChild(chev);
      toggleBtn.appendChild(titleSpan);
      toggleBtn.addEventListener('click', () => {
        sectionOpen[key] = !sectionOpen[key];
        sec.classList.toggle('is-open', sectionOpen[key]);
      });
      head.appendChild(toggleBtn);

      if (Array.isArray(extraHeaderActions) && extraHeaderActions.length > 0) {
        const actWrap = doc.createElement('div');
        actWrap.className = 'lt-graph-acc-actions';
        for (const el of extraHeaderActions) actWrap.appendChild(el);
        head.appendChild(actWrap);
      }

      const body = doc.createElement('div');
      body.className = 'lt-graph-acc-body';
      for (const n of bodyNodes) body.appendChild(n);

      sec.appendChild(head);
      sec.appendChild(body);
      return sec;
    }

    function renderSettingsPanel() {
      if (settingsPanelEl) {
        settingsPanelEl.remove();
        settingsPanelEl = null;
      }
      const cfg = getGraphCfg();
      const panel = doc.createElement('div');
      panel.className = 'lt-graph-settings-panel';
      panel.setAttribute('data-lattice-owned', '1');
      panel.setAttribute('translate', 'no');

      const applyLocalAppearance = (partial) => {
        const nextApp = { ...getGraphCfg().appearance, ...partial };
        currentSettings = {
          ...currentSettings,
          graph: { ...(currentSettings?.graph || {}), appearance: nextApp },
        };
        renderer?.setAppearanceAndForces(nextApp, null);
      };
      const applyLocalForces = (partial) => {
        const nextFrc = { ...getGraphCfg().forces, ...partial };
        currentSettings = {
          ...currentSettings,
          graph: { ...(currentSettings?.graph || {}), forces: nextFrc },
        };
        renderer?.setAppearanceAndForces(null, nextFrc);
      };

      // 1. 筛选下拉栏（标题右侧显示恢复默认设置与关闭菜单面板按键）
      const searchInput = doc.createElement('input');
      searchInput.type = 'search';
      searchInput.className = 'lt-graph-search';
      searchInput.placeholder = tr('graph.filter.searchPlaceholder');
      searchInput.value = searchQuery;
      searchInput.addEventListener('input', () => {
        searchQuery = searchInput.value;
        rebuildGraph({ isViewSwitch: true, fitCamera: false });
      });

      const resetBtn = Ui.makeIconBtn(doc, 'reset', 14, tr('graph.action.resetDefaults'), () => resetAllGraphSettings());
      const closeBtn = Ui.makeIconBtn(doc, 'close', 14, tr('graph.action.closePanel'), () => closeSettingsPanel());

      const filterSec = buildAccordionSection(
        'filter',
        tr('graph.panel.filter'),
        [resetBtn, closeBtn],
        [
          searchInput,
          buildSwitchRow(tr('graph.filter.tags'), cfg.filters.showTags, (v) => {
            currentSettings = {
              ...currentSettings,
              graph: { ...(currentSettings?.graph || {}), filters: { ...getGraphCfg().filters, showTags: v } },
            };
            onUpdateGraphSettings({ filters: { showTags: v } });
            rebuildGraph({ isViewSwitch: true, fitCamera: false });
          }),
          buildSwitchRow(tr('graph.filter.sharedFilesToggle'), cfg.filters.showSharedFiles, (v) => {
            currentSettings = {
              ...currentSettings,
              graph: {
                ...(currentSettings?.graph || {}),
                filters: { ...getGraphCfg().filters, showSharedFiles: v },
                sharedFiles: { ...getGraphCfg().sharedFiles, enabled: v },
              },
            };
            onUpdateGraphSettings({ filters: { showSharedFiles: v }, sharedFiles: { enabled: v } });
            rebuildGraph({ isViewSwitch: true, fitCamera: false });
          }),
          buildSwitchRow(tr('graph.filter.orphans'), cfg.filters.showOrphans, (v) => {
            currentSettings = {
              ...currentSettings,
              graph: { ...(currentSettings?.graph || {}), filters: { ...getGraphCfg().filters, showOrphans: v } },
            };
            onUpdateGraphSettings({ filters: { showOrphans: v } });
            rebuildGraph({ isViewSwitch: true, fitCamera: false });
          }),
        ]
      );

      // 2. 外观下拉栏
      const appearanceSec = buildAccordionSection('appearance', tr('graph.panel.appearance'), null, [
        buildSwitchRow(tr('graph.appearance.hulls'), cfg.appearance.showHulls, (v) => {
          applyLocalAppearance({ showHulls: v });
          onUpdateGraphSettings({ appearance: { showHulls: v } });
        }),
        buildSwitchRow(tr('graph.appearance.hotMetrics'), cfg.appearance.showHotMetrics, (v) => {
          applyLocalAppearance({ showHotMetrics: v });
          onUpdateGraphSettings({ appearance: { showHotMetrics: v } });
        }),
        buildSwitchRow(tr('graph.appearance.arrows'), cfg.appearance.showArrows, (v) => {
          applyLocalAppearance({ showArrows: v });
          onUpdateGraphSettings({ appearance: { showArrows: v } });
        }),
        buildSliderRow(
          tr('graph.appearance.textOpacity'),
          { min: 0, max: 1, step: 0.01, value: cfg.appearance.textOpacity, decimals: 2 },
          (v) => applyLocalAppearance({ textOpacity: v }),
          (v) => onUpdateGraphSettings({ appearance: { textOpacity: v } })
        ),
        buildSliderRow(
          tr('graph.appearance.nodeScale'),
          { min: 0.1, max: 5.0, step: 0.1, value: cfg.appearance.nodeScale, decimals: 1 },
          (v) => applyLocalAppearance({ nodeScale: v }),
          (v) => onUpdateGraphSettings({ appearance: { nodeScale: v } })
        ),
        buildSliderRow(
          tr('graph.appearance.edgeWidth'),
          { min: 0.1, max: 5.0, step: 0.1, value: cfg.appearance.edgeWidthScale, decimals: 1 },
          (v) => applyLocalAppearance({ edgeWidthScale: v }),
          (v) => onUpdateGraphSettings({ appearance: { edgeWidthScale: v } })
        ),
      ]);

      // 3. 力度下拉栏
      const forcesSec = buildAccordionSection('forces', tr('graph.panel.forces'), null, [
        buildSliderRow(
          tr('graph.forces.center'),
          { min: 0, max: 1, step: 0.01, value: cfg.forces.centerForce, decimals: 2 },
          (v) => applyLocalForces({ centerForce: v }),
          (v) => onUpdateGraphSettings({ forces: { centerForce: v } })
        ),
        buildSliderRow(
          tr('graph.forces.repel'),
          { min: 0, max: 20, step: 0.1, value: cfg.forces.repelForce, decimals: 2 },
          (v) => applyLocalForces({ repelForce: v }),
          (v) => onUpdateGraphSettings({ forces: { repelForce: v } })
        ),
        buildSliderRow(
          tr('graph.forces.link'),
          { min: 0, max: 1, step: 0.01, value: cfg.forces.linkForce, decimals: 2 },
          (v) => applyLocalForces({ linkForce: v }),
          (v) => onUpdateGraphSettings({ forces: { linkForce: v } })
        ),
        buildSliderRow(
          tr('graph.forces.distance'),
          { min: 20, max: 1000, step: 10, value: cfg.forces.linkDistance, decimals: 0 },
          (v) => applyLocalForces({ linkDistance: v }),
          (v) => onUpdateGraphSettings({ forces: { linkDistance: v } })
        ),
      ]);

      panel.appendChild(filterSec);
      panel.appendChild(appearanceSec);
      panel.appendChild(forcesSec);

      drawerEl.appendChild(panel);
      settingsPanelEl = panel;
    }

    function toggleSettingsPanel() {
      if (settingsOpen) {
        closeSettingsPanel();
        return;
      }
      closeMoreMenu();
      settingsOpen = true;
      if (settingsBtnEl) settingsBtnEl.classList.add('is-active');
      renderSettingsPanel();
    }

    function syncGrowthBtnIcon(growing) {
      if (!growthBtnEl) return;
      growthBtnEl.classList.toggle('is-active', Boolean(growing));
      growthBtnEl.title = growing ? tr('graph.action.stopGrowthAnim') : tr('graph.action.growthAnim');
      growthBtnEl.innerHTML = '';
      growthBtnEl.appendChild(Ui.makeIcon(doc, growing ? 'stop' : 'play', 16));
    }

    function hideTooltip() {
      if (tooltipEl) tooltipEl.style.display = 'none';
    }

    function showTooltip(node, pos) {
      if (!tooltipEl || !node || !pos) {
        hideTooltip();
        return;
      }
      const lines = [];
      if (node.kind === 'conv') {
        lines.push(`${tr('graph.tooltip.turns', { n: node.turns || 0 })} · ${tr('graph.tooltip.tokens', { n: formatCompactTokens(node.tokens) })}`);
      } else if (node.kind === 'file') {
        lines.push(tr('graph.tooltip.sharedCount', { n: node.meta?.sharedCount || 0 }));
        if (node.meta?.fullPath) lines.push(node.meta.fullPath);
      } else {
        if (node.kind === 'space') {
          const parts = [];
          const pCnt = Number(node.projectCount) || 0;
          const cCnt = Number(node.aggregatedConvCount) || 0;
          if (pCnt > 0 || cCnt === 0) parts.push(tr('graph.tooltip.projectsCount', { n: pCnt }));
          if (cCnt > 0) parts.push(tr('graph.tooltip.convsCount', { n: cCnt }));
          lines.push(parts.join(' · '));
        } else if (node.kind === 'project') {
          const parts = [];
          const tCnt = Number(node.topicCount) || 0;
          const cCnt = Number(node.aggregatedConvCount) || 0;
          if (tCnt > 0) parts.push(tr('graph.tooltip.topicsCount', { n: tCnt }));
          parts.push(tr('graph.tooltip.convsCount', { n: cCnt }));
          lines.push(parts.join(' · '));
        } else if (node.kind === 'topic') {
          const cCnt = Number(node.aggregatedConvCount) || 0;
          lines.push(tr('graph.tooltip.convsCount', { n: cCnt }));
        }
        if (node.showHalo && node.haloAggregated) {
          lines.push(
            tr('graph.tooltip.aggregatedTokens', {
              n: formatCompactTokens(node.haloTokens),
              c: node.aggregatedConvCount || 0,
            })
          );
        }
      }

      tooltipEl.innerHTML = '';
      const titleDiv = doc.createElement('div');
      titleDiv.className = 'lt-graph-tip-title';
      titleDiv.textContent = node.label || node.id;
      tooltipEl.appendChild(titleDiv);

      for (const line of lines) {
        const sub = doc.createElement('div');
        sub.className = 'lt-graph-tip-sub';
        sub.textContent = line;
        tooltipEl.appendChild(sub);
      }

      tooltipEl.style.display = 'block';
      const maxX = (win?.innerWidth || 1200) - 270;
      const maxY = (win?.innerHeight || 800) - 110;
      tooltipEl.style.left = `${Math.max(12, Math.min(maxX, pos.clientX + 14))}px`;
      tooltipEl.style.top = `${Math.max(12, Math.min(maxY, pos.clientY + 14))}px`;
    }

    function syncLegendColors() {
      if (!legendDots.length) return;
      const paletteKey = currentSettings?.activeConversations?.shinePalette || 'aurora';
      const list =
        typeof graphEngine.getEnergyPalette === 'function'
          ? graphEngine.getEnergyPalette(Boolean(isDarkMode()), paletteKey)
          : [];
      for (let i = 0; i < legendDots.length; i++) {
        if (list[i] && list[i].color) {
          legendDots[i].style.backgroundColor = list[i].color;
        }
      }
    }

    function applyDrawerWidth() {
      if (!drawerEl) return;
      const shinePalette = currentSettings?.activeConversations?.shinePalette || 'aurora';
      if (drawerEl.getAttribute('data-lattice-shine') !== shinePalette) {
        drawerEl.setAttribute('data-lattice-shine', shinePalette);
      }
      syncLegendColors();
      if (embedded) {
        drawerEl.style.width = '100%';
        drawerEl.style.top = '0px';
        if (canvasWrapEl && renderer) {
          const rect = canvasWrapEl.getBoundingClientRect();
          renderer.resize(rect.width || win?.innerWidth || 640, rect.height || win?.innerHeight || 520);
        }
        return;
      }
      const winW = win?.innerWidth || 1280;
      const sidebarRight = detectSidebarRight();
      const fullMainWidth = Math.max(MIN_WIDTH, Math.floor(winW - sidebarRight));
      const w = expanded ? fullMainWidth : Math.min(fullMainWidth, Math.max(MIN_WIDTH, drawerWidth));
      drawerEl.style.width = `${w}px`;
      drawerEl.style.top = `${detectHeaderTopOffset()}px`;
      if (canvasWrapEl && renderer) {
        const rect = canvasWrapEl.getBoundingClientRect();
        renderer.resize(rect.width || w, rect.height || 520);
      }
    }

    function rebuildGraph({ isViewSwitch = false, fitCamera = false } = {}) {
      if (!opened || !renderer) return;
      const cfg = getGraphCfg();
      renderer.setAppearanceAndForces(cfg.appearance, cfg.forces);
      const graph = graphEngine.buildLatticeGraph({
        view: currentView,
        state: currentState,
        catalog: currentCatalog,
        metrics: currentMetrics,
        graphSettings: currentSettings?.graph || {},
        searchQuery,
        collapsedIds,
        selectedFacets,
        labels: {
          untitled: tr('common.untitled'),
          freeCluster: tr('graph.node.freeCluster'),
        },
      });
      renderer.setGraph(graph, { isViewSwitch, fitCamera });

      if (emptyEl) {
        emptyEl.style.display = graph.nodes.length === 0 ? 'flex' : 'none';
      }
      if (statusTextEl) {
        statusTextEl.textContent = currentMetrics?.indexing
          ? `${tr('graph.status.summary', { nodes: graph.nodes.length, edges: graph.edges.length })} · ${tr('graph.status.indexing')}`
          : tr('graph.status.summary', { nodes: graph.nodes.length, edges: graph.edges.length });
      }
    }

    function ensureDom() {
      if (drawerEl) return;
      drawerEl = doc.createElement('aside');
      drawerEl.id = DRAWER_ID;
      drawerEl.className = embedded ? 'lt-graph-drawer is-embedded is-open' : 'lt-graph-drawer';
      drawerEl.setAttribute('data-lattice-owned', '1');
      drawerEl.setAttribute('translate', 'no');
      drawerEl.setAttribute('role', 'region');
      drawerEl.setAttribute('aria-label', tr('graph.title'));

      // 左边缘拖拽调宽手柄（仅非嵌入 CDP 抽屉模式启用）
      if (!embedded) {
        const resizeHandle = doc.createElement('div');
        resizeHandle.className = 'lt-graph-resize';
        resizeHandle.addEventListener('mousedown', (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          expanded = false;
          drawerEl.classList.add('is-resizing');
          resizeDrag = { startX: e.clientX, startWidth: drawerEl.getBoundingClientRect().width };
        });
        drawerEl.appendChild(resizeHandle);
      }

      // 铺满整个抽屉的统一画布层（无上下分隔线）
      canvasWrapEl = doc.createElement('div');
      canvasWrapEl.className = 'lt-graph-canvas-wrap';

      canvasEl = doc.createElement('canvas');
      canvasEl.className = 'lt-graph-canvas';
      canvasWrapEl.appendChild(canvasEl);

      emptyEl = doc.createElement('div');
      emptyEl.className = 'lt-graph-empty';
      emptyEl.textContent = tr('graph.empty');
      emptyEl.style.display = 'none';
      canvasWrapEl.appendChild(emptyEl);
      drawerEl.appendChild(canvasWrapEl);

      // 左上角悬浮栏：左侧视角栏开关 + 视图分类名称 · 面包屑名称
      const topLeft = doc.createElement('div');
      topLeft.className = 'lt-graph-float-tl';
      navToggleBtn = Ui.makeIconBtn(doc, 'dockLeft', 16, tr('graph.action.toggleNav'), () => setNavOpen(!navOpen, true));
      titleTextEl = doc.createElement('span');
      titleTextEl.className = 'lt-graph-title-crumb';
      topLeft.appendChild(navToggleBtn);
      topLeft.appendChild(titleTextEl);
      drawerEl.appendChild(topLeft);

      // 右上角悬浮工具：适应画布（嵌入模式仅显示适应画布；抽屉模式额外显示切换宽屏与关闭）
      const topRight = doc.createElement('div');
      topRight.className = 'lt-graph-float-tr';
      const fitBtn = Ui.makeIconBtn(doc, 'fitView', 16, tr('graph.action.fitView'), () => {
        renderer?.fitToBounds({ animate: true });
      });
      topRight.appendChild(fitBtn);
      if (!embedded) {
        const expandBtn = Ui.makeIconBtn(doc, 'maximize', 16, tr('graph.action.toggleExpand'), () => {
          expanded = !expanded;
          applyDrawerWidth();
          renderer?.fitToBounds({ animate: true });
        });
        const closeBtn = Ui.makeIconBtn(doc, 'close', 16, tr('graph.action.close'), () => close());
        topRight.appendChild(expandBtn);
        topRight.appendChild(closeBtn);
      }
      drawerEl.appendChild(topRight);

      // 右侧竖排功能性图标入口：更多设置、设置图标、生长动画
      const rightRail = doc.createElement('div');
      rightRail.className = 'lt-graph-right-rail';
      const moreBtn = Ui.makeIconBtn(doc, 'moreHoriz', 16, tr('graph.action.more'), () => toggleMoreMenu());
      settingsBtnEl = Ui.makeIconBtn(doc, 'settings', 16, tr('graph.action.settings'), () => toggleSettingsPanel());
      growthBtnEl = Ui.makeIconBtn(doc, 'play', 16, tr('graph.action.growthAnim'), () => {
        if (!renderer) return;
        const started = renderer.startGrowthAnimation(() => {
          syncGrowthBtnIcon(false);
          if (pendingRebuildAfterGrowth) {
            pendingRebuildAfterGrowth = false;
            rebuildGraph({ isViewSwitch: true, fitCamera: false });
          }
        });
        syncGrowthBtnIcon(started);
      });
      rightRail.appendChild(moreBtn);
      rightRail.appendChild(settingsBtnEl);
      rightRail.appendChild(growthBtnEl);
      drawerEl.appendChild(rightRail);

      // 抽屉内左侧可展开/收起视角栏
      navPanelEl = doc.createElement('div');
      navPanelEl.className = 'lt-graph-nav-panel';
      navListEl = doc.createElement('div');
      navListEl.className = 'lt-graph-nav-list';
      navPanelEl.appendChild(navListEl);
      drawerEl.appendChild(navPanelEl);

      // 左下角轻量悬浮状态与可交互能级色/Token 图例（无底部分隔线）
      const bottomFloat = doc.createElement('div');
      bottomFloat.className = 'lt-graph-float-bl';
      statusTextEl = doc.createElement('span');
      statusTextEl.className = 'lt-graph-status';
      bottomFloat.appendChild(statusTextEl);

      const legend = doc.createElement('div');
      legend.className = 'lt-graph-legend';
      const turnsLabel = doc.createElement('span');
      turnsLabel.className = 'lt-graph-legend-label';
      turnsLabel.textContent = tr('graph.legend.turns');
      legend.appendChild(turnsLabel);

      const energyChips = [
        { level: 0, text: '0+' },
        { level: 1, text: '3+' },
        { level: 2, text: '9+' },
        { level: 3, text: '21+' },
        { level: 4, text: '46+' },
      ];
      legendDots = [];
      const chipEls = [];
      const syncLegendChips = () => {
        for (const item of chipEls) {
          item.btn.classList.toggle('is-active', lockedEnergyLevel === item.level);
        }
      };
      for (const item of energyChips) {
        const chipBtn = doc.createElement('button');
        chipBtn.type = 'button';
        chipBtn.className = 'lt-graph-legend-chip';
        chipBtn.title = `${tr('graph.legend.turns')} ${item.text}`;
        const d = doc.createElement('span');
        d.className = 'lt-graph-legend-dot';
        legendDots.push(d);
        const txt = doc.createElement('span');
        txt.textContent = item.text;
        chipBtn.appendChild(d);
        chipBtn.appendChild(txt);
        chipBtn.addEventListener('mouseenter', () => {
          if (lockedEnergyLevel === null) renderer?.setEnergyFilter?.(item.level);
        });
        chipBtn.addEventListener('mouseleave', () => {
          renderer?.setEnergyFilter?.(lockedEnergyLevel);
        });
        chipBtn.addEventListener('click', () => {
          lockedEnergyLevel = lockedEnergyLevel === item.level ? null : item.level;
          syncLegendChips();
          renderer?.setEnergyFilter?.(lockedEnergyLevel);
        });
        chipEls.push({ level: item.level, btn: chipBtn });
        legend.appendChild(chipBtn);
      }
      const sep = doc.createElement('span');
      sep.className = 'lt-graph-legend-sep';
      sep.textContent = '·';
      legend.appendChild(sep);
      const haloHint = doc.createElement('span');
      haloHint.className = 'lt-graph-legend-label';
      haloHint.textContent = tr('graph.legend.haloToken');
      legend.appendChild(haloHint);

      bottomFloat.appendChild(legend);
      drawerEl.appendChild(bottomFloat);
      syncLegendColors();

      tooltipEl = doc.createElement('div');
      tooltipEl.className = 'lt-graph-tooltip';
      tooltipEl.setAttribute('data-lattice-owned', '1');
      tooltipEl.style.display = 'none';

      doc.body.appendChild(drawerEl);
      doc.body.appendChild(tooltipEl);

      renderer = graphCanvas.createGraphCanvasRenderer({
        win,
        doc,
        canvas: canvasEl,
        graphEngine,
        isDarkMode,
        isPowerSavingPaused,
        getShinePalette: () => currentSettings?.activeConversations?.shinePalette || 'aurora',
        onHoverChange: (node, pos) => showTooltip(node, pos),
        onClickConv: (node) => onOpenConv(node),
        onClickContainer: (node) => onLocateNode(node),
        onDoubleClickContainer: (node) => {
          if (!node || !node.collapsible) return;
          if (collapsedIds.has(node.id)) collapsedIds.delete(node.id);
          else collapsedIds.add(node.id);
          rebuildGraph({ isViewSwitch: true, fitCamera: false });
        },
        onContextMenu: (node, pos) => {
          hideTooltip();
          closeMoreMenu();
          onOpenNodeMenu(node, pos);
        },
        onCanvasInteract: () => {
          closeMoreMenu();
          renderer?.setPinnedFocus('');
          onDismissMenus();
        },
      });

      if (typeof win?.ResizeObserver === 'function') {
        resizeObserver = new win.ResizeObserver(() => {
          if (!opened || !canvasWrapEl || !renderer) return;
          const rect = canvasWrapEl.getBoundingClientRect();
          renderer.resize(rect.width, rect.height);
        });
        resizeObserver.observe(canvasWrapEl);
      }
    }

    function onWinMouseMove(e) {
      if (!resizeDrag || !drawerEl) return;
      const dx = resizeDrag.startX - e.clientX;
      const winW = win?.innerWidth || 1280;
      const maxW = Math.max(MIN_WIDTH, Math.floor(winW - detectSidebarRight()));
      drawerWidth = Math.min(maxW, Math.max(MIN_WIDTH, Math.round(resizeDrag.startWidth + dx)));
      applyDrawerWidth();
    }

    function onWinMouseUp() {
      if (!resizeDrag) return;
      resizeDrag = null;
      drawerEl?.classList.remove('is-resizing');
      onUpdateGraphSettings({ drawerWidth });
    }

    function onWinResize() {
      if (!opened || !drawerEl) return;
      applyDrawerWidth();
    }

    function onKeyDown(e) {
      if (!opened) return;
      if (e.key === 'Escape') {
        if (moreOpen) {
          closeMoreMenu();
          return;
        }
        if (settingsOpen) {
          closeSettingsPanel();
          return;
        }
        if (!embedded) close();
      }
    }

    win.addEventListener('mousemove', onWinMouseMove);
    win.addEventListener('mouseup', onWinMouseUp);
    win.addEventListener('resize', onWinResize);
    win.addEventListener('keydown', onKeyDown);

    function open(view = null) {
      if (destroyed) return;
      const wasOpened = opened;
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      if (view && typeof view === 'object') {
        currentView = view;
      }
      if (currentSettings?.graph?.drawerWidth) {
        drawerWidth = Number(currentSettings.graph.drawerWidth) || 520;
      }
      ensureDom();
      // 首次从关闭状态打开时默认贴齐左侧边栏右边缘覆盖会话区
      if (!wasOpened && !embedded) {
        expanded = true;
      }
      opened = true;
      drawerEl.style.display = 'block';
      setNavOpen(Boolean(currentSettings?.graph?.navOpen), false);
      updateHeaderTitle();
      renderNavSidebar();
      applyDrawerWidth();
      if (!embedded && !wasOpened) {
        // 触发从右侧渐入的过渡动效
        void drawerEl.offsetWidth;
        drawerEl.classList.add('is-open');
      } else {
        drawerEl.classList.add('is-open');
      }
      lastDataSig = computeDataSig();
      rebuildGraph({ isViewSwitch: wasOpened, fitCamera: true });
      onViewStateChange({ opened: true, view: currentView });
      onRequestMetrics();
    }

    function toggle(view = null) {
      if (destroyed) return false;
      const targetView = view && typeof view === 'object' ? view : { kind: 'global' };
      if (opened && !embedded && encodeViewKey(targetView) === encodeViewKey(currentView)) {
        close();
        return false;
      }
      open(targetView);
      return true;
    }

    function close() {
      if (!opened || embedded) return;
      opened = false;
      closeMoreMenu();
      closeSettingsPanel();
      hideTooltip();
      renderer?.setPinnedFocus('');
      renderer?.stopGrowthAnimation();
      syncGrowthBtnIcon(false);
      onViewStateChange({ opened: false, view: currentView });
      if (drawerEl) {
        drawerEl.classList.remove('is-open');
        if (closeTimer) clearTimeout(closeTimer);
        closeTimer = setTimeout(() => {
          closeTimer = null;
          if (!opened && drawerEl) {
            drawerEl.style.display = 'none';
          }
        }, 220);
      }
    }

    function computeDataSig() {
      const rev = Number(currentState?.revision) || 0;
      const projIds = (currentCatalog?.projects || []).map((p) => `${p.id}:${p.name}`).join(',');
      const convSig = (currentCatalog?.conversations || [])
        .map((c) => `${c.cascadeId}:${c.projectId}:${c.title}:${c.running ? 1 : 0}:${c.hasError ? 1 : 0}`)
        .join(',');
      const metricsAt = `${currentMetrics?.generatedAt || 0}:${currentMetrics?.indexing ? 1 : 0}`;
      const flt = currentSettings?.graph?.filters || {};
      const fltSig = `${flt.showTags ? 1 : 0}:${flt.showSharedFiles ? 1 : 0}:${flt.showOrphans !== false ? 1 : 0}`;
      return `${rev}|${projIds}|${convSig}|${metricsAt}|${fltSig}`;
    }

    function setData({ state, catalog, settings, metrics, isMetricsOnly = false } = {}) {
      if (state) currentState = state;
      if (catalog) currentCatalog = catalog;
      if (settings) {
        currentSettings = settings;
        if (drawerEl) {
          const shinePalette = settings?.activeConversations?.shinePalette || 'aurora';
          if (drawerEl.getAttribute('data-lattice-shine') !== shinePalette) {
            drawerEl.setAttribute('data-lattice-shine', shinePalette);
            syncLegendColors();
            renderer?.requestDraw?.();
          }
        }
        if (!resizeDrag && settings?.graph?.drawerWidth) {
          drawerWidth = Number(settings.graph.drawerWidth) || drawerWidth;
        }
      }
      if (metrics) currentMetrics = metrics;

      if (!opened) return;
      const nextSig = computeDataSig();
      if (nextSig === lastDataSig) return;
      lastDataSig = nextSig;

      if (!isMetricsOnly) {
        updateHeaderTitle();
        renderNavSidebar();
      }
      // 生长动画播放期间不打断演变，待播完后再同步最新数据
      if (renderer && renderer.isGrowing?.()) {
        pendingRebuildAfterGrowth = true;
        return;
      }
      rebuildGraph({ isViewSwitch: true, fitCamera: false });
    }

    function setFacetFilter(tags) {
      selectedFacets = new Set(Array.isArray(tags) ? tags.filter(Boolean) : []);
      if (opened) rebuildGraph({ isViewSwitch: true, fitCamera: false });
    }

    function clearPinnedFocus() {
      renderer?.setPinnedFocus('');
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      opened = false;
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      closeMoreMenu();
      closeSettingsPanel();
      hideTooltip();
      win.removeEventListener('mousemove', onWinMouseMove);
      win.removeEventListener('mouseup', onWinMouseUp);
      win.removeEventListener('resize', onWinResize);
      win.removeEventListener('keydown', onKeyDown);
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      if (renderer) {
        renderer.destroy();
        renderer = null;
      }
      drawerEl?.remove();
      tooltipEl?.remove();
      drawerEl = null;
      tooltipEl = null;
    }

    return {
      open,
      toggle,
      close,
      isOpen: () => opened,
      getView: () => currentView,
      getViewKey: () => encodeViewKey(currentView),
      setData,
      setFacetFilter,
      clearPinnedFocus,
      destroy,
    };
  }

  const api = { DRAWER_ID, createGraphDrawer };
  G.__AGY_LATTICE_MODS__ = G.__AGY_LATTICE_MODS__ || {};
  G.__AGY_LATTICE_MODS__.graphDrawer = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
