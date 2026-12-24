// AGY Lattice - Pointer DnD Engine, Cross-Scope Guard & Hover Auto-Expand State Machine
(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const DRAG_THRESHOLD_PX = 5;
  const OUTDENT_LEFT_ZONE_PX = 28;
  const DEFAULT_EXPAND_DELAY_MS = 420;
  const DEFAULT_COLLAPSE_DELAY_MS = 380;

  /**
   * 拖拽悬停自动展开与恢复状态机（纯逻辑，支持独立单元测试）：
   * - 仅在拖拽排序期间生效
   * - 悬停折叠容器超过 expandDelayMs 自动临时展开
   * - 离开焦点（且不在其祖先链中）延迟 collapseDelayMs 自动重新折叠临时展开项
   * - 拖拽开始前已展开的容器不会因离开而折叠
   * - 拖拽结束后清空临时展开态，完全恢复排序前状态（目标落点展开由调用方持久化执行）
   */
  function createDragHoverStateMachine({
    onChange = null,
    expandDelayMs = DEFAULT_EXPAND_DELAY_MS,
    collapseDelayMs = DEFAULT_COLLAPSE_DELAY_MS,
  } = {}) {
    let active = false;
    let initialCollapsedKeys = new Set();
    const tempExpandedIds = new Set();
    let pendingExpandKey = '';
    let pendingExpandTimer = 0;
    const pendingCollapseTimers = new Map();

    const clearExpandTimer = () => {
      if (pendingExpandTimer) {
        clearTimeout(pendingExpandTimer);
        pendingExpandTimer = 0;
      }
      pendingExpandKey = '';
    };

    const clearCollapseTimer = (key) => {
      const tm = pendingCollapseTimers.get(key);
      if (tm) {
        clearTimeout(tm);
        pendingCollapseTimers.delete(key);
      }
    };

    const clearAllTimers = () => {
      clearExpandTimer();
      for (const tm of pendingCollapseTimers.values()) clearTimeout(tm);
      pendingCollapseTimers.clear();
    };

    function beginDrag(collapsedKeysIterable) {
      clearAllTimers();
      tempExpandedIds.clear();
      initialCollapsedKeys = new Set(collapsedKeysIterable || []);
      active = true;
    }

    function hoverTarget(hoveredContainerKey, ancestorChainKeys = []) {
      if (!active) return;
      const keepSet = new Set(ancestorChainKeys || []);
      if (hoveredContainerKey) keepSet.add(hoveredContainerKey);

      // 对已经临时展开但当前离开其子树焦点的容器，安排延迟折叠
      for (const expKey of tempExpandedIds) {
        if (keepSet.has(expKey)) {
          clearCollapseTimer(expKey);
        } else if (!pendingCollapseTimers.has(expKey)) {
          const tm = setTimeout(() => {
            pendingCollapseTimers.delete(expKey);
            if (!active) return;
            if (tempExpandedIds.delete(expKey)) {
              onChange?.(new Set(tempExpandedIds));
            }
          }, collapseDelayMs);
          pendingCollapseTimers.set(expKey, tm);
        }
      }

      // 悬停在原本折叠且尚未展开的容器上 -> 安排延迟展开
      if (hoveredContainerKey && initialCollapsedKeys.has(hoveredContainerKey) && !tempExpandedIds.has(hoveredContainerKey)) {
        if (pendingExpandKey !== hoveredContainerKey) {
          clearExpandTimer();
          pendingExpandKey = hoveredContainerKey;
          pendingExpandTimer = setTimeout(() => {
            const key = pendingExpandKey;
            pendingExpandTimer = 0;
            pendingExpandKey = '';
            if (!active || !key) return;
            tempExpandedIds.add(key);
            onChange?.(new Set(tempExpandedIds));
          }, expandDelayMs);
        }
      } else {
        clearExpandTimer();
      }
    }

    function endDrag() {
      const hadTemp = tempExpandedIds.size > 0;
      active = false;
      clearAllTimers();
      tempExpandedIds.clear();
      initialCollapsedKeys.clear();
      if (hadTemp) {
        onChange?.(new Set());
      }
    }

    return {
      beginDrag,
      hoverTarget,
      endDrag,
      getTempExpandedIds: () => new Set(tempExpandedIds),
      isActive: () => active,
    };
  }

  /**
   * 判定一次拖放操作是否合法并解析落点动作。
   * 严格执行跨 scope / 跨工作区禁止拖放规则。
   * - sortingMode === 'active'：禁止同级手动重排（含 Stick 项），仅允许跨空间/跨主题调整归属。
   * - sortingMode === 'free'：允许同级自由排序（含 Stick/普通双向自动转换）与跨容器精准落点。
   */
  function evaluateDropTarget(dragItem, targetMeta, pointerMetrics = {}) {
    if (!dragItem || !targetMeta) return { valid: false, reason: 'none' };
    const { relY = 0.5, offsetX = 50, sortingMode = 'active' } = pointerMetrics;
    const isFree = sortingMode === 'free';
    const isLeftOutdent = offsetX <= OUTDENT_LEFT_ZONE_PX;

    // 1. 拖拽空间（Space）
    if (dragItem.kind === 'space') {
      if (!isFree) return { valid: false, reason: 'auto_sort_locked' };
      if (targetMeta.kind === 'space' && targetMeta.id !== dragItem.id) {
        return {
          valid: true,
          action: 'reorderSpace',
          targetId: targetMeta.id,
          pos: relY < 0.5 ? 'before' : 'after',
          targetSticked: Boolean(targetMeta.sticked),
        };
      }
      return { valid: false, reason: 'invalid_target' };
    }

    // 2. 拖拽工作区（Project）
    if (dragItem.kind === 'project') {
      if (targetMeta.scope === 'conversations') {
        return { valid: false, reason: 'cross_scope' };
      }
      if (targetMeta.kind === 'projects_root') {
        return { valid: true, action: 'assignProjectToSpace', spaceId: null, pos: 'inside' };
      }
      if (targetMeta.kind === 'space') {
        if (isLeftOutdent && dragItem.spaceId) {
          return { valid: true, action: 'assignProjectToSpace', spaceId: null, pos: 'outdent' };
        }
        return {
          valid: true,
          action: 'assignProjectToSpace',
          spaceId: targetMeta.id,
          pos: 'inside',
          expandKey: `space:${targetMeta.id}`,
        };
      }
      if (targetMeta.kind === 'project' && targetMeta.id !== dragItem.id) {
        // 拖拽工作区至空间内另一工作区的最左侧 -> 识别向上一级退回未分区
        if (isLeftOutdent && dragItem.spaceId && targetMeta.spaceId) {
          return { valid: true, action: 'assignProjectToSpace', spaceId: null, pos: 'outdent' };
        }
        if (isFree) {
          return {
            valid: true,
            action: 'reorderProjects',
            targetId: targetMeta.id,
            spaceId: targetMeta.spaceId || '',
            pos: relY < 0.5 ? 'before' : 'after',
            isMove: (targetMeta.spaceId || '') !== (dragItem.spaceId || ''),
            expandKey: targetMeta.spaceId ? `space:${targetMeta.spaceId}` : '',
          };
        }
        // 活跃模式：禁止同容器手动排序，仅允许跨空间归属移动
        if (targetMeta.spaceId !== dragItem.spaceId) {
          return {
            valid: true,
            action: 'assignProjectToSpace',
            spaceId: targetMeta.spaceId || null,
            pos: relY < 0.5 ? 'before' : 'after',
            expandKey: targetMeta.spaceId ? `space:${targetMeta.spaceId}` : '',
          };
        }
        return { valid: false, reason: 'auto_sort_locked' };
      }
      return { valid: false, reason: 'invalid_target' };
    }

    // 3. 拖拽主题（Topic）：仅自由模式允许同工作区（或同 Conversations）L3 混排排序，禁止跨工作区/跨 scope
    if (dragItem.kind === 'topic') {
      if (targetMeta.scope && targetMeta.scope !== dragItem.scope) {
        return { valid: false, reason: 'cross_scope' };
      }
      if (dragItem.scope === 'projects' && targetMeta.projectId && targetMeta.projectId !== dragItem.projectId) {
        return { valid: false, reason: 'cross_project' };
      }
      if (!isFree) return { valid: false, reason: 'auto_sort_locked' };
      if (
        (targetMeta.kind === 'topic' || (targetMeta.kind === 'conv' && !targetMeta.topicId)) &&
        targetMeta.id !== dragItem.id
      ) {
        return {
          valid: true,
          action: 'reorderL3',
          scope: dragItem.scope,
          projectId: dragItem.projectId || '',
          targetKind: targetMeta.kind,
          targetId: targetMeta.id,
          pos: relY < 0.5 ? 'before' : 'after',
        };
      }
      return { valid: false, reason: 'invalid_target' };
    }

    // 4. 拖拽会话（Conversation）：仅允许在同一工作区（或同一 Conversations）内移入/移出主题与自由排序
    if (dragItem.kind === 'conv') {
      if (dragItem.pinned) {
        return { valid: false, reason: 'pinned_immutable' };
      }
      if (targetMeta.kind === 'space') {
        return { valid: false, reason: 'cross_scope' };
      }
      if (targetMeta.scope && targetMeta.scope !== dragItem.scope) {
        return { valid: false, reason: 'cross_scope' };
      }
      if (dragItem.scope === 'projects' && targetMeta.projectId && targetMeta.projectId !== dragItem.projectId) {
        return { valid: false, reason: 'cross_project' };
      }
      if (targetMeta.kind === 'project' || targetMeta.kind === 'conversations_root') {
        if (dragItem.topicId) {
          return {
            valid: true,
            action: 'assignConvToTopic',
            scope: dragItem.scope,
            projectId: dragItem.projectId || '',
            topicId: null,
            pos: 'inside',
          };
        }
        return { valid: false, reason: 'same_container' };
      }
      if (targetMeta.kind === 'topic') {
        // 拖拽至主题行左侧 -> 识别向上一级，移出主题回到未分类
        if (isLeftOutdent && dragItem.topicId) {
          return {
            valid: true,
            action: 'assignConvToTopic',
            scope: dragItem.scope,
            projectId: dragItem.projectId || '',
            topicId: null,
            pos: 'outdent',
          };
        }
        // 自由模式：未分类会话拖到主题上下边缘 28% 触发 L3 同级排序，中部触发移入主题
        if (isFree && !dragItem.topicId && (relY < 0.28 || relY > 0.72)) {
          return {
            valid: true,
            action: 'reorderL3',
            scope: dragItem.scope,
            projectId: dragItem.projectId || '',
            targetKind: 'topic',
            targetId: targetMeta.id,
            pos: relY < 0.5 ? 'before' : 'after',
          };
        }
        if (dragItem.topicId !== targetMeta.id) {
          return {
            valid: true,
            action: 'assignConvToTopic',
            scope: dragItem.scope,
            projectId: dragItem.projectId || '',
            topicId: targetMeta.id,
            pos: 'inside',
            expandKey: `topic:${targetMeta.id}`,
          };
        }
        return { valid: false, reason: 'same_container' };
      }
      if (targetMeta.kind === 'conv' && targetMeta.id !== dragItem.id) {
        if (isLeftOutdent && dragItem.topicId && targetMeta.topicId) {
          return {
            valid: true,
            action: 'assignConvToTopic',
            scope: dragItem.scope,
            projectId: dragItem.projectId || '',
            topicId: null,
            pos: 'outdent',
          };
        }
        if (isFree) {
          if (targetMeta.topicId) {
            return {
              valid: true,
              action: 'reorderTopicConvs',
              scope: dragItem.scope,
              projectId: dragItem.projectId || '',
              topicId: targetMeta.topicId,
              targetKind: 'conv',
              targetId: targetMeta.id,
              pos: relY < 0.5 ? 'before' : 'after',
              isMove: (dragItem.topicId || '') !== targetMeta.topicId,
              expandKey: `topic:${targetMeta.topicId}`,
            };
          }
          return {
            valid: true,
            action: 'reorderL3',
            scope: dragItem.scope,
            projectId: dragItem.projectId || '',
            targetKind: 'conv',
            targetId: targetMeta.id,
            pos: relY < 0.5 ? 'before' : 'after',
            isMove: Boolean(dragItem.topicId),
          };
        }
        // 活跃模式：仅允许跨主题/移出主题，禁止同级排序
        if ((targetMeta.topicId || '') !== (dragItem.topicId || '')) {
          return {
            valid: true,
            action: 'assignConvToTopic',
            scope: dragItem.scope,
            projectId: dragItem.projectId || '',
            topicId: targetMeta.topicId || null,
            pos: relY < 0.5 ? 'before' : 'after',
            expandKey: targetMeta.topicId ? `topic:${targetMeta.topicId}` : '',
          };
        }
        return { valid: false, reason: 'auto_sort_locked' };
      }
    }

    return { valid: false, reason: 'invalid_target' };
  }

  function readMetaFromElement(el) {
    if (!el || !el.getAttribute) return null;
    const kind = el.getAttribute('data-lt-kind');
    if (!kind) return null;
    return {
      el,
      kind,
      id: el.getAttribute('data-lt-id') || '',
      scope: el.getAttribute('data-lt-scope') || 'projects',
      spaceId: el.getAttribute('data-lt-space-id') || '',
      projectId: el.getAttribute('data-lt-project-id') || '',
      topicId: el.getAttribute('data-lt-topic-id') || '',
      sticked: el.getAttribute('data-lt-sticked') === '1',
      pinned: el.getAttribute('data-lt-pinned') === '1',
      label: el.getAttribute('data-lt-label') || '',
      containerKey: el.getAttribute('data-lt-container-key') || '',
    };
  }

  function collectAncestorContainerKeys(el) {
    const keys = [];
    let cur = el;
    while (cur && cur.getAttribute) {
      const ck = cur.getAttribute('data-lt-node-key');
      if (ck) keys.push(ck);
      cur = cur.parentElement;
    }
    return keys;
  }

  function createDndController({
    win,
    doc,
    getCollapsedContainerKeys,
    getSortingMode,
    onTempExpandedChange,
    onDropAction,
    onInvalidDrop,
    getInvalidHintText,
  }) {
    const hoverMachine = createDragHoverStateMachine({
      onChange: onTempExpandedChange,
    });

    let pending = null;
    let dragging = null;
    let ghostEl = null;
    let ghostHintEl = null;
    let settlingGhostEl = null;
    let settlingTimer = 0;
    let dragPhysicsRaf = 0;
    let dragPhysics = null;
    let lastDropRowEl = null;
    let lastEval = null;
    let displacedEls = new Set();
    let lastGapSig = '';
    let suppressNextClickUntil = 0;
    const DROP_GAP_HALF_PX = 8;

    function isReducedDragMotion() {
      if (doc.documentElement?.getAttribute?.('data-lattice-motion-paused') === '1') return true;
      try {
        if (win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return true;
      } catch {}
      return false;
    }

    function resolveListItemEl(rowEl) {
      if (!rowEl) return null;
      const parent = rowEl.parentElement;
      if (parent && parent.getAttribute?.('data-lt-node-key')) {
        return parent;
      }
      return rowEl;
    }

    function setElDropShift(el, shiftPx) {
      if (!el || !el.style) return;
      el.__ltDropShiftY = shiftPx;
      const val = `${shiftPx}px`;
      if (typeof el.style.setProperty === 'function') {
        el.style.setProperty('--lt-drop-shift', val);
      } else {
        el.style['--lt-drop-shift'] = val;
      }
      el.classList?.remove?.('is-resetting');
      el.classList?.add?.('lt-drop-displaced');
    }

    function resetElDropShift(el, { immediate = false } = {}) {
      if (!el) return;
      el.__ltDropShiftY = 0;
      if (el.__ltDropResetTimer) {
        clearTimeout(el.__ltDropResetTimer);
        el.__ltDropResetTimer = 0;
      }
      if (immediate || isReducedDragMotion() || !el.classList) {
        el.classList?.remove?.('lt-drop-displaced', 'is-resetting');
        if (el.style) {
          el.style.removeProperty?.('--lt-drop-shift');
          if (typeof el.style.removeProperty !== 'function') delete el.style['--lt-drop-shift'];
        }
        return;
      }
      el.classList.add('is-resetting');
      if (el.style) {
        if (typeof el.style.setProperty === 'function') el.style.setProperty('--lt-drop-shift', '0px');
        else el.style['--lt-drop-shift'] = '0px';
      }
      const tm = setTimeout(() => {
        el.__ltDropResetTimer = 0;
        el.classList?.remove?.('lt-drop-displaced', 'is-resetting');
        if (el.style) {
          el.style.removeProperty?.('--lt-drop-shift');
          if (typeof el.style.removeProperty !== 'function') delete el.style['--lt-drop-shift'];
        }
      }, 185);
      tm?.unref?.();
      el.__ltDropResetTimer = tm;
    }

    function clearDropDisplacement({ immediate = false } = {}) {
      lastGapSig = '';
      if (displacedEls.size === 0) return;
      for (const el of displacedEls) {
        resetElDropShift(el, { immediate });
      }
      displacedEls.clear();
    }

    function applyDropDisplacement(targetRow, pos) {
      if (isReducedDragMotion() || !targetRow || (pos !== 'before' && pos !== 'after')) {
        clearDropDisplacement({ immediate: false });
        return;
      }
      const targetItem = resolveListItemEl(targetRow);
      const container = targetItem?.parentElement;
      if (!targetItem || !container) {
        clearDropDisplacement({ immediate: false });
        return;
      }
      const siblings = Array.from(container.children || []).filter(
        (ch) =>
          ch &&
          (ch.getAttribute?.('data-lt-node-key') || ch.getAttribute?.('data-lt-kind') === 'conv')
      );
      const targetIdx = siblings.indexOf(targetItem);
      if (targetIdx < 0) {
        clearDropDisplacement({ immediate: false });
        return;
      }
      const insertIdx = pos === 'before' ? targetIdx : targetIdx + 1;
      const sig = `${container.getAttribute?.('data-lt-node-key') || container.className || ''}:${insertIdx}:${siblings.length}`;
      if (sig === lastGapSig && displacedEls.size > 0) return;
      lastGapSig = sig;

      const nextSet = new Set();
      for (let i = 0; i < siblings.length; i++) {
        const sib = siblings[i];
        const shift = i < insertIdx ? -DROP_GAP_HALF_PX : DROP_GAP_HALF_PX;
        setElDropShift(sib, shift);
        nextSet.add(sib);
      }
      for (const oldEl of displacedEls) {
        if (!nextSet.has(oldEl)) {
          resetElDropShift(oldEl, { immediate: false });
        }
      }
      displacedEls = nextSet;
    }

    function clearVisualTarget({ immediateDisplacement = false } = {}) {
      if (lastDropRowEl) {
        lastDropRowEl.removeAttribute('data-drop-pos');
        lastDropRowEl.removeAttribute('data-drop-invalid');
        lastDropRowEl = null;
      }
      lastEval = null;
      clearDropDisplacement({ immediate: immediateDisplacement });
    }

    function stopDragPhysics() {
      if (dragPhysicsRaf) {
        win.cancelAnimationFrame?.(dragPhysicsRaf);
        dragPhysicsRaf = 0;
      }
    }

    function clearSettlingGhost() {
      if (settlingTimer) {
        clearTimeout(settlingTimer);
        settlingTimer = 0;
      }
      if (settlingGhostEl) {
        settlingGhostEl.remove();
        settlingGhostEl = null;
      }
    }

    function removeGhost({ settle = false } = {}) {
      stopDragPhysics();
      const activeGhost = ghostEl;
      const phys = dragPhysics;
      ghostEl = null;
      ghostHintEl = null;
      dragPhysics = null;
      if (!activeGhost) return;
      if (settle && !isReducedDragMotion() && activeGhost.classList) {
        clearSettlingGhost();
        settlingGhostEl = activeGhost;
        if (phys && activeGhost.style) {
          activeGhost.style.transform = `translate3d(${phys.curX.toFixed(1)}px, ${phys.curY.toFixed(1)}px, 0) rotate(0deg) scale(0.97)`;
        }
        activeGhost.classList.add('is-settling');
        settlingTimer = setTimeout(() => {
          clearSettlingGhost();
        }, 185);
        settlingTimer?.unref?.();
      } else {
        activeGhost.remove();
      }
    }

    function sanitizeClonedTree(rootClone) {
      if (!rootClone) return;
      const stack = [rootClone];
      while (stack.length) {
        const el = stack.pop();
        if (!el || el.nodeType !== 1) continue;
        el.removeAttribute?.('id');
        el.removeAttribute?.('data-dragging');
        el.removeAttribute?.('data-dragging-branch');
        el.removeAttribute?.('data-drop-pos');
        el.removeAttribute?.('data-drop-invalid');
        el.removeAttribute?.('data-lt-draggable');
        el.removeAttribute?.('data-lt-drop-target');
        el.removeAttribute?.('data-locate-flash');
        el.classList?.remove?.('lt-sort-float-up', 'lt-sort-shift', 'lt-sort-float-enter');
        const cls = String(el.className || '');
        if (cls.includes('lt-row-actions') || cls.includes('lt-shine-ring')) {
          el.remove?.();
          continue;
        }
        const children = Array.from(el.children || []);
        for (const ch of children) stack.push(ch);
      }
    }

    function resolveDragBranchNode(sourceEl, meta) {
      if (!sourceEl || meta?.kind === 'conv') return null;
      const branch = sourceEl.parentElement;
      if (!branch || !branch.getAttribute?.('data-lt-node-key')) return null;
      const childrenWrap = Array.from(branch.children || []).find((ch) =>
        String(ch.className || '').split(/\s+/).includes('lt-children')
      );
      if (!childrenWrap || childrenWrap.getAttribute?.('hidden') !== null) return null;
      const childRows = childrenWrap.querySelectorAll ? childrenWrap.querySelectorAll('.lt-row') : [];
      if (!childRows || childRows.length === 0) return null;
      return { branch, childRowCount: childRows.length };
    }

    function setGhostHint(invalidText) {
      if (!ghostEl) return;
      if (invalidText) {
        ghostEl.setAttribute('data-invalid', '1');
        if (ghostHintEl) {
          ghostHintEl.textContent = invalidText;
          ghostHintEl.removeAttribute('hidden');
        }
      } else {
        ghostEl.removeAttribute('data-invalid');
        if (ghostHintEl) {
          ghostHintEl.textContent = '';
          ghostHintEl.setAttribute('hidden', '');
        }
      }
    }

    function applyGhostTransform(el, x, y, angleDeg) {
      if (!el || !el.style) return;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${angleDeg.toFixed(2)}deg)`;
    }

    function startDragPhysicsLoop() {
      if (dragPhysicsRaf || !ghostEl || !dragPhysics) return;
      if (typeof win.requestAnimationFrame !== 'function') return;
      const nowFn = () => (typeof win.performance?.now === 'function' ? win.performance.now() : Date.now());
      dragPhysics.lastTs = nowFn();

      const tick = (ts) => {
        dragPhysicsRaf = 0;
        if (!dragging || !ghostEl || !dragPhysics) return;
        const now = typeof ts === 'number' ? ts : nowFn();
        const dt = Math.min(0.05, Math.max(0.001, (now - dragPhysics.lastTs) / 1000));
        dragPhysics.lastTs = now;

        const dx = dragPhysics.targetX - dragPhysics.curX;
        const dy = dragPhysics.targetY - dragPhysics.curY;
        const followPos = 1 - Math.exp(-15 * dt);
        dragPhysics.curX += dx * followPos;
        dragPhysics.curY += dy * followPos;

        // 水平拖拽产生拖尾摆角；垂直拖拽按捏持点相对卡片中心的力臂（gripBias ∈ [-1, 1]）计算真实力矩：
        // 越靠左侧拖动，左侧先动幅度越大；越靠右侧拖动，右侧先动幅度越大；正中垂直拖动保持平衡
        const rawTiltInput = dx * 0.48 + (dragPhysics.gripBias || 0) * dy * 0.36;
        const targetAngle = 9.5 * Math.tanh(rawTiltInput / 9.5);
        const angleAcc = (targetAngle - dragPhysics.curAngle) * 185 - dragPhysics.angleVel * 17;
        dragPhysics.angleVel += angleAcc * dt;
        dragPhysics.curAngle += dragPhysics.angleVel * dt;

        applyGhostTransform(ghostEl, dragPhysics.curX, dragPhysics.curY, dragPhysics.curAngle);

        if (
          Math.abs(dragPhysics.targetX - dragPhysics.curX) > 0.15 ||
          Math.abs(dragPhysics.targetY - dragPhysics.curY) > 0.15 ||
          Math.abs(dragPhysics.curAngle) > 0.04 ||
          Math.abs(dragPhysics.angleVel) > 0.1
        ) {
          dragPhysicsRaf = win.requestAnimationFrame(tick);
        } else {
          dragPhysics.curX = dragPhysics.targetX;
          dragPhysics.curY = dragPhysics.targetY;
          dragPhysics.curAngle = 0;
          dragPhysics.angleVel = 0;
          applyGhostTransform(ghostEl, dragPhysics.curX, dragPhysics.curY, 0);
        }
      };

      dragPhysicsRaf = win.requestAnimationFrame(tick);
    }

    function createGhost(sourceEl, meta, startX, startY, pointerX, pointerY) {
      clearSettlingGhost();
      removeGhost({ settle: false });

      const expandedInfo = resolveDragBranchNode(sourceEl, meta);
      const anchorEl = expandedInfo ? expandedInfo.branch : sourceEl;
      const anchorRect = anchorEl?.getBoundingClientRect
        ? anchorEl.getBoundingClientRect()
        : { left: startX - 24, top: startY - 14, width: 224, height: 28 };
      const cardWidth = Math.max(150, Math.min(300, Math.round(anchorRect.width || 224)));
      const grabOffsetX = Math.max(8, Math.min(cardWidth - 8, startX - anchorRect.left));
      const grabOffsetY = Math.max(6, Math.min(36, startY - anchorRect.top));

      const node = doc.createElement('div');
      node.className = 'lt-drag-ghost lt-drag-card';
      node.setAttribute('data-lattice-owned', '1');
      node.setAttribute('data-lt-drag-card', expandedInfo ? 'branch' : 'row');
      if (node.style) {
        node.style.width = `${cardWidth}px`;
        node.style.transformOrigin = `${Math.round(grabOffsetX)}px ${Math.round(grabOffsetY)}px`;
      }

      const shell = doc.createElement('div');
      shell.className = 'lt-drag-card-shell';

      const body = doc.createElement('div');
      body.className = expandedInfo ? 'lt-drag-card-body is-expanded' : 'lt-drag-card-body';

      const cloneTarget = expandedInfo ? expandedInfo.branch : sourceEl;
      if (cloneTarget && typeof cloneTarget.cloneNode === 'function') {
        const cloned = cloneTarget.cloneNode(true);
        sanitizeClonedTree(cloned);
        body.appendChild(cloned);
      } else {
        const fallback = doc.createElement('div');
        fallback.className = 'lt-drag-card-fallback';
        fallback.textContent = meta?.label || '';
        body.appendChild(fallback);
      }

      shell.appendChild(body);

      if (expandedInfo) {
        if (expandedInfo.childRowCount >= 4 || (anchorRect.height && anchorRect.height > 172)) {
          body.classList?.add('is-clipped');
        }
        const badge = doc.createElement('span');
        badge.className = 'lt-drag-card-badge';
        badge.textContent = `+${expandedInfo.childRowCount}`;
        shell.appendChild(badge);
      }

      const hint = doc.createElement('div');
      hint.className = 'lt-drag-card-hint';
      hint.setAttribute('hidden', '');

      node.appendChild(shell);
      node.appendChild(hint);
      doc.body.appendChild(node);

      ghostEl = node;
      ghostHintEl = hint;
      const initX = anchorRect.left;
      const initY = anchorRect.top;
      const halfWidth = Math.max(1, cardWidth * 0.5);
      const gripBias = Math.max(-1, Math.min(1, (grabOffsetX - halfWidth) / halfWidth));
      dragPhysics = {
        grabOffsetX,
        grabOffsetY,
        gripBias,
        curX: initX,
        curY: initY,
        targetX: pointerX - grabOffsetX,
        targetY: pointerY - grabOffsetY,
        curAngle: 0,
        angleVel: 0,
        lastTs: 0,
        branchEl: expandedInfo ? expandedInfo.branch : null,
      };
      if (dragPhysics.branchEl) {
        dragPhysics.branchEl.setAttribute('data-dragging-branch', '1');
      }
      applyGhostTransform(ghostEl, initX, initY, 0);
      if (!isReducedDragMotion()) {
        startDragPhysicsLoop();
      } else {
        dragPhysics.curX = dragPhysics.targetX;
        dragPhysics.curY = dragPhysics.targetY;
        applyGhostTransform(ghostEl, dragPhysics.curX, dragPhysics.curY, 0);
      }
    }

    function cleanupDrag({ settleGhost = false, immediateDisplacement = false } = {}) {
      clearVisualTarget({ immediateDisplacement });
      if (dragPhysics?.branchEl) {
        dragPhysics.branchEl.removeAttribute('data-dragging-branch');
      }
      removeGhost({ settle: settleGhost });
      if (dragging?.sourceEl) {
        dragging.sourceEl.removeAttribute('data-dragging');
      }
      pending = null;
      dragging = null;
      hoverMachine.endDrag();
    }

    function onPointerDown(e) {
      if (e.button !== 0) return;
      if (e.target?.closest?.('button.lt-icon-btn, input, .lt-popup, dialog')) return;
      const row = e.target?.closest?.('[data-lt-draggable="1"]');
      if (!row) return;
      const meta = readMetaFromElement(row);
      if (!meta) return;
      pending = {
        meta,
        sourceEl: row,
        startX: e.clientX,
        startY: e.clientY,
      };
    }

    function onPointerMove(e) {
      if (!pending && !dragging) return;
      if (pending && !dragging) {
        const dx = e.clientX - pending.startX;
        const dy = e.clientY - pending.startY;
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        dragging = pending;
        pending = null;
        dragging.sourceEl.setAttribute('data-dragging', '1');
        createGhost(dragging.sourceEl, dragging.meta, dragging.startX, dragging.startY, e.clientX, e.clientY);
        hoverMachine.beginDrag(getCollapsedContainerKeys ? getCollapsedContainerKeys() : []);
      }

      if (!dragging) return;
      if (ghostEl && dragPhysics) {
        dragPhysics.targetX = e.clientX - dragPhysics.grabOffsetX;
        dragPhysics.targetY = e.clientY - dragPhysics.grabOffsetY;
        if (isReducedDragMotion() || typeof win.requestAnimationFrame !== 'function') {
          dragPhysics.curX = dragPhysics.targetX;
          dragPhysics.curY = dragPhysics.targetY;
          dragPhysics.curAngle = 0;
          applyGhostTransform(ghostEl, dragPhysics.curX, dragPhysics.curY, 0);
        } else {
          startDragPhysicsLoop();
        }
      }

      const hit = doc.elementFromPoint ? doc.elementFromPoint(e.clientX, e.clientY) : null;
      let targetRow = hit?.closest?.('[data-lt-drop-target="1"]') || null;
      // 若光标恰好落在撑开的呼吸空槽缝隙中，基于原始静态坐标无缝衔接最近落点，避免闪烁
      if (!targetRow && lastDropRowEl && lastDropRowEl.getBoundingClientRect) {
        const prevItem = resolveListItemEl(lastDropRowEl);
        const prevShift = Number(prevItem?.__ltDropShiftY || 0);
        const prevRect = lastDropRowEl.getBoundingClientRect();
        const staticTop = prevRect.top - prevShift;
        const staticBottom = staticTop + (prevRect.height || 28);
        if (
          e.clientY >= staticTop - DROP_GAP_HALF_PX - 4 &&
          e.clientY <= staticBottom + DROP_GAP_HALF_PX + 4
        ) {
          targetRow = lastDropRowEl;
        }
      }
      const targetMeta = readMetaFromElement(targetRow);

      // 悬停自动展开折叠容器状态机更新
      const hoveredContainerKey = targetMeta?.containerKey || '';
      const ancestors = targetRow ? collectAncestorContainerKeys(targetRow) : [];
      hoverMachine.hoverTarget(hoveredContainerKey, ancestors);

      if (!targetRow || !targetMeta) {
        clearVisualTarget();
        setGhostHint('');
        return;
      }

      const rect = targetRow.getBoundingClientRect ? targetRow.getBoundingClientRect() : { top: 0, left: 0, height: 28 };
      const targetItemEl = resolveListItemEl(targetRow);
      const appliedShiftY = Number(targetItemEl?.__ltDropShiftY || 0);
      const staticTop = rect.top - appliedShiftY;
      const relY = rect.height > 0 ? Math.max(0, Math.min(1, (e.clientY - staticTop) / rect.height)) : 0.5;
      const offsetX = e.clientX - rect.left;
      const sortingMode = typeof getSortingMode === 'function' ? getSortingMode() : 'active';
      const res = evaluateDropTarget(dragging.meta, targetMeta, { relY, offsetX, sortingMode });

      if (lastDropRowEl && lastDropRowEl !== targetRow) {
        lastDropRowEl.removeAttribute('data-drop-pos');
        lastDropRowEl.removeAttribute('data-drop-invalid');
      }
      lastDropRowEl = targetRow;
      lastEval = res;

      if (res.valid) {
        targetRow.removeAttribute('data-drop-invalid');
        targetRow.setAttribute('data-drop-pos', res.pos || 'inside');
        applyDropDisplacement(targetRow, res.pos);
        setGhostHint('');
      } else {
        targetRow.removeAttribute('data-drop-pos');
        clearDropDisplacement({ immediate: false });
        if (res.reason === 'cross_scope' || res.reason === 'cross_project') {
          targetRow.setAttribute('data-drop-invalid', '1');
          setGhostHint((typeof getInvalidHintText === 'function' && getInvalidHintText()) || dragging.meta.label);
        } else {
          targetRow.removeAttribute('data-drop-invalid');
          setGhostHint('');
        }
      }
    }

    function onPointerUp() {
      if (!dragging) {
        pending = null;
        return;
      }
      const dragMeta = dragging.meta;
      const evalRes = lastEval;
      suppressNextClickUntil = Date.now() + 260;
      cleanupDrag({ settleGhost: true, immediateDisplacement: Boolean(evalRes && evalRes.valid) });

      if (evalRes && evalRes.valid) {
        onDropAction?.(dragMeta, evalRes);
      } else if (evalRes && (evalRes.reason === 'cross_scope' || evalRes.reason === 'cross_project')) {
        onInvalidDrop?.(evalRes.reason);
      }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape' && (dragging || pending)) {
        e.preventDefault();
        cleanupDrag({ settleGhost: true });
      }
    }

    function onPointerCancel() {
      cleanupDrag({ settleGhost: false });
    }

    doc.addEventListener('pointerdown', onPointerDown, true);
    win.addEventListener('pointermove', onPointerMove, true);
    win.addEventListener('pointerup', onPointerUp, true);
    win.addEventListener('pointercancel', onPointerCancel, true);
    doc.addEventListener('keydown', onKeyDown, true);

    return {
      shouldSuppressClick: () => Date.now() < suppressNextClickUntil,
      isDragging: () => Boolean(dragging),
      destroy() {
        cleanupDrag({ settleGhost: false });
        clearSettlingGhost();
        doc.removeEventListener('pointerdown', onPointerDown, true);
        win.removeEventListener('pointermove', onPointerMove, true);
        win.removeEventListener('pointerup', onPointerUp, true);
        win.removeEventListener('pointercancel', onPointerCancel, true);
        doc.removeEventListener('keydown', onKeyDown, true);
      },
    };
  }

  G.__AGY_LATTICE_MODS__ = G.__AGY_LATTICE_MODS__ || {};
  G.__AGY_LATTICE_MODS__.dnd = {
    createDragHoverStateMachine,
    evaluateDropTarget,
    createDndController,
  };
  if (typeof module === 'object' && module.exports) {
    module.exports = G.__AGY_LATTICE_MODS__.dnd;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
