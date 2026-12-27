// AGY Lattice - High-DPI Canvas 2D Graph Renderer, Halo Sprite Cache, Growth Animation & Gesture State Machine
(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const DRAG_THRESHOLD_PX = 5;
  const DBLCLICK_WINDOW_MS = 300;
  const SINGLE_CLICK_DEFER_MS = 260;

  const SHINE_PALETTES = {
    aurora: ['#48c6ef', '#5aa8e3', '#6f86d6', '#8882d8', '#a97dd1', '#c876ba', '#e86f8c'],
    starlight: ['#0ea5e9', '#2563eb', '#3b82f6', '#6366f1', '#a855f7', '#d946ef', '#f43f5e'],
    celadon: ['#84fab0', '#89e7d2', '#8fd3f4', '#9ec2f2', '#c2b3e8', '#e5a6b8', '#f28b6e'],
    mist: ['#f5f7fa', '#dce3ee', '#c3cfe2', '#bcc2d9', '#cab8cd', '#d9a7b0', '#e08a7e'],
  };

  function hexToRgba(hex, alpha) {
    const raw = String(hex || '#48c6ef').replace('#', '').trim();
    if (raw.length !== 6) return `rgba(72, 198, 239, ${alpha})`;
    const r = parseInt(raw.slice(0, 2), 16) || 0;
    const g = parseInt(raw.slice(2, 4), 16) || 0;
    const b = parseInt(raw.slice(4, 6), 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function formatCompactMetricTokens(num) {
    const n = Math.max(0, Number(num) || 0);
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
    return String(Math.round(n));
  }

  function hashPhaseOffset(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 360) * (Math.PI / 180);
  }
  const MIN_SCALE = 0.08;
  const MAX_SCALE = 4.5;

  function createGraphCanvasRenderer({
    win,
    doc,
    canvas,
    graphEngine,
    isDarkMode = () => true,
    isPowerSavingPaused = () => false,
    getShinePalette = () => 'aurora',
    onHoverChange = () => {},
    onClickConv = () => {},
    onClickContainer = () => {},
    onDoubleClickContainer = () => {},
    onContextMenu = () => {},
    onCanvasInteract = () => {},
  } = {}) {
    const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!ctx || !graphEngine) return null;

    let destroyed = false;
    let width = 520;
    let height = 560;
    let dpr = Math.min(2, Number(win?.devicePixelRatio) || 1);

    let cam = { tx: width * 0.5, ty: height * 0.5, scale: 1 };
    let flyAnim = null;

    let graphData = null;
    let sim = null;
    let hoveredNodeId = '';
    let pinnedFocusNodeId = ''; // 右键菜单呼出期间锁定当前节点及关系高亮
    let rafId = 0;
    let pulsePhase = 0;

    // 外观与力度实时配置
    let appearance = {
      showArrows: false,
      showHulls: false,
      showHotMetrics: false,
      textOpacity: 1.0,
      nodeScale: 1.0,
      edgeWidthScale: 1.0,
    };
    let forces = {
      centerForce: 0.52,
      repelForce: 10.0,
      linkForce: 1.0,
      linkDistance: 500,
    };
    let activeEnergyFilter = null; // null | 0..4

    // 按会话创建时间播放的生长动画状态
    let growthAnim = null; // { sortedIds, startAt, duration, onEnd }

    const haloSpriteCache = new Map();
    let pointerState = null;
    let lastLeftClick = { nodeId: '', at: 0 };
    let pendingClickTimer = null;

    function cancelPendingClick() {
      if (pendingClickTimer) {
        clearTimeout(pendingClickTimer);
        pendingClickTimer = null;
      }
    }

    function getHaloSprite(color) {
      const key = String(color || '');
      let sprite = haloSpriteCache.get(key);
      if (sprite) return sprite;
      const size = 128;
      const half = size * 0.5;
      const off = doc.createElement('canvas');
      off.width = size;
      off.height = size;
      const octx = off.getContext('2d');
      if (octx) {
        const grad = octx.createRadialGradient(half, half, 2, half, half, half);
        grad.addColorStop(0, color);
        grad.addColorStop(0.28, color.replace(/[\d.]+\)\s*$/, (m) => `${(parseFloat(m) * 0.56).toFixed(2)})`));
        grad.addColorStop(0.62, color.replace(/[\d.]+\)\s*$/, (m) => `${(parseFloat(m) * 0.18).toFixed(2)})`));
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        octx.fillStyle = grad;
        octx.fillRect(0, 0, size, size);
      }
      haloSpriteCache.set(key, off);
      return off;
    }

    function resize(w, h) {
      const nextW = Math.max(120, Math.floor(Number(w) || 0));
      const nextH = Math.max(120, Math.floor(Number(h) || 0));
      const nextDpr = Math.min(2, Number(win?.devicePixelRatio) || 1);
      if (nextW === width && nextH === height && nextDpr === dpr) return;
      const dx = (nextW - width) * 0.5;
      const dy = (nextH - height) * 0.5;
      width = nextW;
      height = nextH;
      dpr = nextDpr;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      cam.tx += dx;
      cam.ty += dy;
      requestDraw();
    }

    function screenToWorld(sx, sy) {
      return {
        x: (sx - cam.tx) / cam.scale,
        y: (sy - cam.ty) / cam.scale,
      };
    }

    function hitTest(sx, sy) {
      if (!sim) return null;
      const { x, y } = screenToWorld(sx, sy);
      const hitPad = 6 / Math.max(0.35, cam.scale);
      const ns = appearance.nodeScale;
      for (let i = sim.nodes.length - 1; i >= 0; i--) {
        const n = sim.nodes[i];
        if (n.growthAlpha <= 0.05) continue;
        const r = n.radius * ns + hitPad;
        const dx = x - n.x;
        const dy = y - n.y;
        if (dx * dx + dy * dy <= r * r) return n;
      }
      return null;
    }

    function fitToBounds({ animate = true, padding = 64 } = {}) {
      if (!sim || sim.nodes.length === 0) {
        cam = { tx: width * 0.5, ty: height * 0.5, scale: 1 };
        requestDraw();
        return;
      }
      const b = sim.getBounds();
      const bw = Math.max(100, b.maxX - b.minX);
      const bh = Math.max(100, b.maxY - b.minY);
      const availW = Math.max(100, width - padding * 2);
      const availH = Math.max(100, height - padding * 2);
      const targetScale = Math.min(1.4, Math.max(MIN_SCALE, Math.min(availW / bw, availH / bh)));
      const targetTx = width * 0.5 - b.cx * targetScale;
      const targetTy = height * 0.5 - b.cy * targetScale;

      if (!animate) {
        flyAnim = null;
        cam.tx = targetTx;
        cam.ty = targetTy;
        cam.scale = targetScale;
        requestDraw();
        return;
      }
      flyAnim = {
        startTx: cam.tx,
        startTy: cam.ty,
        startScale: cam.scale,
        endTx: targetTx,
        endTy: targetTy,
        endScale: targetScale,
        startAt: Date.now(),
        duration: 360,
      };
      requestDraw();
    }

    function setAppearanceAndForces(nextAppearance, nextForces) {
      if (nextAppearance && typeof nextAppearance === 'object') {
        appearance = {
          showArrows: Boolean(nextAppearance.showArrows),
          showHulls: Boolean(nextAppearance.showHulls),
          showHotMetrics: Boolean(nextAppearance.showHotMetrics),
          textOpacity: Math.min(1, Math.max(0, Number(nextAppearance.textOpacity) || 0)),
          nodeScale: Math.min(5, Math.max(0.1, Number(nextAppearance.nodeScale) || 1.0)),
          edgeWidthScale: Math.min(5, Math.max(0.1, Number(nextAppearance.edgeWidthScale) || 1.0)),
        };
      }
      if (nextForces && typeof nextForces === 'object') {
        forces = {
          centerForce: Math.min(1, Math.max(0, Number(nextForces.centerForce ?? forces.centerForce))),
          repelForce: Math.min(20, Math.max(0, Number(nextForces.repelForce ?? forces.repelForce))),
          linkForce: Math.min(1, Math.max(0, Number(nextForces.linkForce ?? forces.linkForce))),
          linkDistance: Math.min(1000, Math.max(20, Number(nextForces.linkDistance ?? forces.linkDistance))),
        };
        if (sim && typeof sim.updateForces === 'function') {
          sim.updateForces(forces, appearance.nodeScale);
        }
      } else if (sim && typeof sim.updateForces === 'function') {
        sim.updateForces(null, appearance.nodeScale);
      }
      requestDraw();
    }

    function setPinnedFocus(nodeId) {
      const next = String(nodeId || '');
      if (pinnedFocusNodeId !== next) {
        pinnedFocusNodeId = next;
        requestDraw();
      }
    }

    function setEnergyFilter(level) {
      const next = typeof level === 'number' && level >= 0 && level <= 4 ? level : null;
      if (activeEnergyFilter !== next) {
        activeEnergyFilter = next;
        requestDraw();
      }
    }

    function stopGrowthAnimation() {
      if (!growthAnim) return;
      const cb = growthAnim.onEnd;
      growthAnim = null;
      if (sim) {
        for (const n of sim.nodes) {
          n.born = true;
          n.growthAlpha = 1;
        }
        sim.reheat(0.22, 0);
      }
      requestDraw();
      if (typeof cb === 'function') cb();
    }

    function startGrowthAnimation(onEnd) {
      if (!sim || sim.nodes.length === 0) return false;
      if (growthAnim) {
        stopGrowthAnimation();
        return false;
      }

      // 按话题（会话 conv）创建时间升序排列；全景晶阵无 conv 时按叶子节点创建时间排序
      const convNodes = sim.nodes.filter((n) => n.kind === 'conv');
      const primaryDrivers =
        convNodes.length > 0
          ? convNodes
          : sim.nodes.filter((n) => n.kind !== 'file' && n.kind !== 'tag');
      primaryDrivers.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.id.localeCompare(b.id));

      // 构建演进队列：主驱动节点按创建时间依次触发，末尾补齐无子节点的空容器与关联文件/标签
      const planned = new Set();
      const driverQueue = [];
      for (const n of primaryDrivers) {
        driverQueue.push(n.id);
        planned.add(n.id);
      }
      // 把没有子节点驱动的孤立容器追加在末尾，确保完整播放
      for (const n of sim.nodes) {
        if (!planned.has(n.id) && n.kind !== 'file' && n.kind !== 'tag') {
          driverQueue.push(n.id);
          planned.add(n.id);
        }
      }

      for (const n of sim.nodes) {
        n.born = false;
        n.growthAlpha = 0;
        n.vx = 0;
        n.vy = 0;
      }

      const totalSteps = Math.max(1, driverQueue.length);
      const stepIntervalMs = Math.min(180, Math.max(35, Math.round(4800 / totalSteps)));
      growthAnim = {
        driverQueue,
        cursor: 0,
        spawnSeq: 0,
        lastSpawnAt: 0,
        stepIntervalMs,
        onEnd,
      };
      // 保留当前缩放比例与视角，仅在世界原点已偏出可视区时将原点居中
      flyAnim = null;
      if (cam.tx < width * 0.1 || cam.tx > width * 0.9 || cam.ty < height * 0.1 || cam.ty > height * 0.9) {
        cam = { tx: width * 0.5, ty: height * 0.5, scale: cam.scale };
      }
      requestDraw();
      return true;
    }

    function exportPngDataUrl(bgColor) {
      const out = doc.createElement('canvas');
      out.width = canvas.width;
      out.height = canvas.height;
      const octx = out.getContext('2d');
      if (!octx) return '';
      octx.fillStyle = bgColor || (isDarkMode() ? '#11131a' : '#f8fafc');
      octx.fillRect(0, 0, out.width, out.height);
      octx.drawImage(canvas, 0, 0);
      try {
        return out.toDataURL('image/png');
      } catch {
        return '';
      }
    }

    function setGraph(nextGraph, { isViewSwitch = false, fitCamera = true } = {}) {
      if (growthAnim) stopGrowthAnimation();
      const prevPositions = sim ? sim.snapshotPositions() : null;
      graphData = nextGraph;
      sim = graphEngine.createForceSimulation({
        nodes: nextGraph.nodes,
        edges: nextGraph.edges,
        hullGroups: nextGraph.hullGroups || [],
        prevPositions,
        isViewSwitch,
        forces,
        nodeScale: appearance.nodeScale,
      });
      if (hoveredNodeId && !sim.byId.has(hoveredNodeId)) {
        hoveredNodeId = '';
        onHoverChange(null, null);
      }
      if (pinnedFocusNodeId && !sim.byId.has(pinnedFocusNodeId)) {
        pinnedFocusNodeId = '';
      }
      sim.tick(isViewSwitch ? 4 : 8);
      if (fitCamera) {
        fitToBounds({ animate: isViewSwitch });
      }
      requestDraw();
    }

    function getActivePaletteColors() {
      const key = String(getShinePalette?.() || 'aurora');
      return SHINE_PALETTES[key] || SHINE_PALETTES.aurora;
    }

    function drawDotGrid(isDark) {
      if (!width || !height) return;
      let stepWorld = 48;
      while (stepWorld * cam.scale < 22) stepWorld *= 2;
      while (stepWorld * cam.scale > 76) stepWorld *= 0.5;
      const stepPx = stepWorld * cam.scale;
      const offsetX = ((cam.tx % stepPx) + stepPx) % stepPx;
      const offsetY = ((cam.ty % stepPx) + stepPx) % stepPx;

      ctx.save();
      ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.085)' : 'rgba(71, 85, 105, 0.10)';
      const dotR = 0.9;
      for (let x = offsetX; x < width; x += stepPx) {
        for (let y = offsetY; y < height; y += stepPx) {
          ctx.fillRect(x - dotR * 0.5, y - dotR * 0.5, dotR * 1.4, dotR * 1.4);
        }
      }
      ctx.restore();
    }

    function drawHullGroup(hull, isDark, dimmed, colorIndex = 0, focusedCluster = false) {
      if (!hull || hull.kind === 'empty') return;
      const palette = getActivePaletteColors();
      const accentHex = palette[colorIndex % palette.length] || palette[0];
      ctx.save();
      ctx.globalAlpha = dimmed ? 0.04 : 1;
      // 取消边缘描边，改用柔和羽化雾面填充，让领地边缘自然淡出
      ctx.fillStyle = hexToRgba(accentHex, focusedCluster ? (isDark ? 0.08 : 0.07) : isDark ? 0.042 : 0.036);
      ctx.shadowColor = hexToRgba(accentHex, focusedCluster ? (isDark ? 0.24 : 0.18) : isDark ? 0.14 : 0.10);
      ctx.shadowBlur = focusedCluster ? 22 : 16;

      if (hull.kind === 'circle') {
        ctx.beginPath();
        ctx.arc(hull.cx, hull.cy, hull.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (hull.kind === 'capsule') {
        const dx = hull.p2.x - hull.p1.x;
        const dy = hull.p2.y - hull.p1.y;
        const ang = Math.atan2(dy, dx);
        ctx.beginPath();
        ctx.arc(hull.p1.x, hull.p1.y, hull.r, ang + Math.PI * 0.5, ang + Math.PI * 1.5);
        ctx.arc(hull.p2.x, hull.p2.y, hull.r, ang - Math.PI * 0.5, ang + Math.PI * 0.5);
        ctx.closePath();
        ctx.fill();
      } else if (hull.kind === 'polygon' && hull.points.length >= 3) {
        const pts = hull.points;
        ctx.beginPath();
        const midLast = {
          x: (pts[pts.length - 1].x + pts[0].x) * 0.5,
          y: (pts[pts.length - 1].y + pts[0].y) * 0.5,
        };
        ctx.moveTo(midLast.x, midLast.y);
        for (let i = 0; i < pts.length; i++) {
          const cur = pts[i];
          const next = pts[(i + 1) % pts.length];
          const mid = { x: (cur.x + next.x) * 0.5, y: (cur.y + next.y) * 0.5 };
          ctx.quadraticCurveTo(cur.x, cur.y, mid.x, mid.y);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    function drawNodeShape(n, isDark, energy) {
      const r = n.radius * appearance.nodeScale;
      const palette = getActivePaletteColors();
      const l1Stroke = palette[0] || '#48c6ef';
      const l2Stroke = palette[3] || '#8882d8';
      const l3Stroke = palette[1] || '#5aa8e3';
      ctx.beginPath();
      if (n.kind === 'space') {
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i - Math.PI / 6;
          const px = n.x + Math.cos(a) * r;
          const py = n.y + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = isDark ? '#182032' : '#EEF2FF';
        ctx.fill();
        ctx.lineWidth = 1.7;
        ctx.strokeStyle = l1Stroke;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 2.6, 0, Math.PI * 2);
        ctx.lineWidth = 0.9;
        ctx.strokeStyle = hexToRgba(l1Stroke, isDark ? 0.36 : 0.28);
        ctx.stroke();
      } else if (n.kind === 'project') {
        const s = r * 1.56;
        const rr = Math.min(4.5, r * 0.48);
        const x0 = n.x - s * 0.5;
        const y0 = n.y - s * 0.5;
        ctx.moveTo(x0 + rr, y0);
        ctx.arcTo(x0 + s, y0, x0 + s, y0 + s, rr);
        ctx.arcTo(x0 + s, y0 + s, x0, y0 + s, rr);
        ctx.arcTo(x0, y0 + s, x0, y0, rr);
        ctx.arcTo(x0, y0, x0 + s, y0, rr);
        ctx.closePath();
        ctx.fillStyle = isDark ? '#1C2234' : '#F8FAFC';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = l2Stroke;
        ctx.stroke();
      } else if (n.kind === 'topic') {
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? '#141926' : '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = l3Stroke;
        ctx.stroke();
      } else if (n.kind === 'freeCluster') {
        ctx.save();
        ctx.setLineDash([2.5, 2.5]);
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(100, 116, 139, 0.14)';
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = isDark ? '#94A3B8' : '#64748B';
        ctx.stroke();
        ctx.restore();
      } else if (n.kind === 'file') {
        ctx.moveTo(n.x, n.y - r);
        ctx.lineTo(n.x + r, n.y);
        ctx.lineTo(n.x, n.y + r);
        ctx.lineTo(n.x - r, n.y);
        ctx.closePath();
        ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.72)' : 'rgba(71, 85, 105, 0.68)';
        ctx.fill();
      } else if (n.kind === 'tag') {
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? '#34D399' : '#10B981';
        ctx.fill();
      } else {
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = energy.color;
        ctx.fill();
        // 高轮次深度会话（E3 跃迁 / E4 炽核）点亮柔和白核，小尺度也能一眼定位
        if (energy.level >= 3) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, Math.max(1.15, r * 0.36), 0, Math.PI * 2);
          ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.88)' : 'rgba(255, 255, 255, 0.92)';
          ctx.fill();
        }
      }

      if (n.collapsible && n.collapsed) {
        ctx.save();
        ctx.fillStyle = isDark ? '#E2E8F0' : '#0F172A';
        ctx.font = `bold ${Math.max(7, Math.round(r * 1.15))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', n.x, n.y + 0.5);
        ctx.restore();
      }

      if (n.status === 'running') {
        const paletteKey = String(getShinePalette?.() || 'aurora');
        const colors = SHINE_PALETTES[paletteKey] || SHINE_PALETTES.aurora;
        const spinAngle = (pulsePhase * 1.45 + hashPhaseOffset(n.id)) % (Math.PI * 2);
        const ringR = r + 1.9;
        const lineW = Math.max(1.65, Math.min(2.8, r * 0.34));

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineWidth = lineW;
        if (typeof ctx.createConicGradient === 'function') {
          const grad = ctx.createConicGradient(spinAngle, n.x, n.y);
          grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.08)');
          grad.addColorStop(0.18, colors[0]);
          grad.addColorStop(0.38, colors[2]);
          grad.addColorStop(0.58, colors[4]);
          grad.addColorStop(0.78, colors[6]);
          grad.addColorStop(0.92, colors[0]);
          grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.08)');
          ctx.strokeStyle = grad;
          ctx.shadowColor = colors[0];
          ctx.shadowBlur = isDark ? 7 : 4;
          ctx.beginPath();
          ctx.arc(n.x, n.y, ringR, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          // 降级方案：无 createConicGradient 时绘制旋转流光弧段
          const segs = colors.length;
          const segArc = (Math.PI * 1.65) / segs;
          for (let i = 0; i < segs; i += 1) {
            const a0 = spinAngle + i * segArc;
            const a1 = a0 + segArc + 0.06;
            ctx.beginPath();
            ctx.strokeStyle = colors[i];
            ctx.arc(n.x, n.y, ringR, a0, a1);
            ctx.stroke();
          }
        }
        ctx.restore();
      } else if (n.status === 'error_or_waiting') {
        const pulse = 0.5 + 0.5 * Math.sin(pulsePhase);
        ctx.save();
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 2.0 + pulse * 1.6, 0, Math.PI * 2);
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = `rgba(239, 68, 68, ${(0.5 + pulse * 0.45).toFixed(2)})`;
        ctx.stroke();
        ctx.restore();
      }
    }

    function renderFrame() {
      if (destroyed) return;
      rafId = 0;
      const isDark = Boolean(isDarkMode());

      // 更新生长动画进度：按会话创建时间依次出生，首次出现时沿 parentId 链路唤醒所属父级
      let growthActive = false;
      if (growthAnim && sim) {
        const spawnSingleNode = (node) => {
          if (!node || node.born) return;
          let anchor = node.parentId ? sim.byId.get(node.parentId) : null;
          if (!anchor || !anchor.born) {
            const adj = graphData?.adjacency?.get(node.id);
            if (adj) {
              for (const nbId of adj) {
                const nb = sim.byId.get(nbId);
                if (nb && nb.born) {
                  anchor = nb;
                  break;
                }
              }
            }
          }
          if (!growthAnim.parentSeq) growthAnim.parentSeq = new Map();
          const pKey = anchor ? anchor.id : '__root__';
          const localSeq = (growthAnim.parentSeq.get(pKey) || 0) + 1;
          growthAnim.parentSeq.set(pKey, localSeq);
          growthAnim.spawnSeq += 1;
          const ang = localSeq * 2.399963229728653;
          const dist = anchor ? 20 + (localSeq % 5) * 6 : 16 + (localSeq % 7) * 8;
          node.x = (anchor ? anchor.x : 0) + Math.cos(ang) * dist;
          node.y = (anchor ? anchor.y : 0) + Math.sin(ang) * dist;
          node.vx = Math.cos(ang) * 1.5;
          node.vy = Math.sin(ang) * 1.5;
          node.born = true;
          node.growthAlpha = 0.08;
        };

        const awakenWithAncestors = (nodeId) => {
          const chain = [];
          const visited = new Set();
          let cur = sim.byId.get(nodeId);
          while (cur && !visited.has(cur.id)) {
            visited.add(cur.id);
            if (!cur.born) chain.push(cur);
            cur = cur.parentId ? sim.byId.get(cur.parentId) : null;
          }
          // 从最顶层未出生祖先向下依次唤醒，再出生当前节点
          for (let k = chain.length - 1; k >= 0; k--) {
            spawnSingleNode(chain[k]);
          }
          // 检查关联的跨晶键文件或标签节点：当已有 >=2 个关联会话出生（或标签有 >=1 个）时唤醒
          const adj = graphData?.adjacency?.get(nodeId);
          if (adj) {
            for (const nbId of adj) {
              const nb = sim.byId.get(nbId);
              if (!nb || nb.born || (nb.kind !== 'file' && nb.kind !== 'tag')) continue;
              const nbAdj = graphData?.adjacency?.get(nbId);
              let bornNeighbors = 0;
              if (nbAdj) {
                for (const cId of nbAdj) {
                  if (sim.byId.get(cId)?.born) bornNeighbors += 1;
                }
              }
              if ((nb.kind === 'tag' && bornNeighbors >= 1) || (nb.kind === 'file' && bornNeighbors >= 2)) {
                spawnSingleNode(nb);
              }
            }
          }
        };

        const now = Date.now();
        const total = growthAnim.driverQueue.length;
        if (growthAnim.cursor < total) {
          if (growthAnim.lastSpawnAt === 0 || now - growthAnim.lastSpawnAt >= growthAnim.stepIntervalMs) {
            const batch = total > 160 ? Math.ceil(total / 120) : 1;
            for (let b = 0; b < batch && growthAnim.cursor < total; b++) {
              awakenWithAncestors(growthAnim.driverQueue[growthAnim.cursor++]);
            }
            growthAnim.lastSpawnAt = now;
            sim.reheat(0.5, 0);
          }
        }

        let allDone = growthAnim.cursor >= total;
        for (let i = 0; i < sim.nodes.length; i++) {
          const n = sim.nodes[i];
          if (n.born && n.growthAlpha < 1) {
            n.growthAlpha = Math.min(1, n.growthAlpha + 0.08);
            if (n.growthAlpha < 1) allDone = false;
          }
        }

        if (allDone) {
          stopGrowthAnimation();
        } else {
          growthActive = true;
        }
      }

      let animatingCam = false;
      if (flyAnim) {
        const t = Math.min(1, (Date.now() - flyAnim.startAt) / flyAnim.duration);
        const ease = 1 - Math.pow(1 - t, 3);
        cam.tx = flyAnim.startTx + (flyAnim.endTx - flyAnim.startTx) * ease;
        cam.ty = flyAnim.startTy + (flyAnim.endTy - flyAnim.startTy) * ease;
        cam.scale = flyAnim.startScale + (flyAnim.endScale - flyAnim.startScale) * ease;
        if (t >= 1) flyAnim = null;
        else animatingCam = true;
      }

      const simActive = sim && !isPowerSavingPaused() ? sim.tick(1) : false;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // 0. 晶格微点阵背景（随画布平移缩放，增强空间秩序感）
      drawDotGrid(isDark);

      if (!sim || sim.nodes.length === 0) {
        ctx.restore();
        return;
      }

      ctx.translate(cam.tx, cam.ty);
      ctx.scale(cam.scale, cam.scale);

      // 右键菜单呼出时优先锁定 pinnedFocusNodeId，保持当前节点及其关系高亮
      const activeFocusId = pinnedFocusNodeId || hoveredNodeId;
      const neighbors = activeFocusId ? graphData?.adjacency?.get(activeFocusId) || null : null;
      const hasFocus = Boolean(activeFocusId);
      const hasFacet = Boolean(graphData?.hasFacetFilter);
      const hasEnergyFilter = activeEnergyFilter !== null;
      const isNodeHighlighted = (n) => {
        if (hasFocus) return n.id === activeFocusId || Boolean(neighbors && neighbors.has(n.id));
        if (hasEnergyFilter) {
          if (n.kind !== 'conv') return false;
          return graphEngine.resolveEnergyLevel(n.turns, isDark).level === activeEnergyFilter;
        }
        if (hasFacet) return Boolean(n.facetMatched);
        return true;
      };

      const ns = appearance.nodeScale;
      const ews = appearance.edgeWidthScale;
      const paletteKey = String(getShinePalette?.() || 'aurora');
      const palette = getActivePaletteColors();

      // 1. 晶簇范围轮廓：开关打开时绘制全部簇领地，关闭时仅绘制当前高亮节点相关的簇领地
      if (graphData && Array.isArray(graphData.hullGroups) && graphData.hullGroups.length > 0) {
        for (let hi = 0; hi < graphData.hullGroups.length; hi++) {
          const g = graphData.hullGroups[hi];
          const isFocusedGroup = hasFocus && g.memberIds.includes(activeFocusId);
          if (!appearance.showHulls && !isFocusedGroup) continue;
          const pts = [];
          let anyHighlighted = false;
          for (const mid of g.memberIds) {
            const sn = sim.byId.get(mid);
            if (sn && sn.growthAlpha > 0.1) {
              pts.push(sn);
              if (isNodeHighlighted(sn)) anyHighlighted = true;
            }
          }
          const hull = graphEngine.computeRoundedHull(pts, 15 * ns);
          drawHullGroup(hull, isDark, (hasFocus || hasFacet || hasEnergyFilter) && !anyHighlighted, g.colorIndex ?? hi, isFocusedGroup);
        }
      }

      // 2. 合批分级绘制异构连线（按类型+高亮态分桶，大幅减少 Canvas save/setLineDash/stroke 次数，彻底消除多跨晶键卡顿）
      const edgeScaleDiv = Math.max(0.55, Math.sqrt(cam.scale));
      const useLightFileLines = sim.edges.length > 140;
      const edgeStyles = {
        fork: {
          stroke: isDark ? 'rgba(245, 185, 82, 0.72)' : 'rgba(217, 119, 6, 0.65)',
          width: 1.4,
          dash: null,
        },
        ref: {
          stroke: isDark ? 'rgba(245, 185, 82, 0.72)' : 'rgba(217, 119, 6, 0.65)',
          width: 1.4,
          dash: null,
        },
        spaceProject: {
          stroke: hexToRgba(palette[0], isDark ? (hasFocus ? 0.56 : 0.36) : 0.32),
          width: 1.65,
          dash: null,
        },
        projectTopic: {
          stroke: hexToRgba(palette[3], isDark ? (hasFocus ? 0.48 : 0.28) : 0.25),
          width: 1.15,
          dash: null,
        },
        topicConv: {
          stroke: hexToRgba(palette[1], isDark ? (hasFocus ? 0.46 : 0.22) : 0.20),
          width: 0.78,
          dash: null,
        },
        projectConv: {
          stroke: isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(100, 116, 139, 0.20)',
          width: 0.75,
          dash: useLightFileLines ? null : [3, 4],
        },
        tag: {
          stroke: isDark ? 'rgba(52, 211, 153, 0.32)' : 'rgba(16, 185, 129, 0.28)',
          width: 0.75,
          dash: useLightFileLines ? null : [2, 3],
        },
        file: {
          stroke: isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(71, 85, 105, 0.15)',
          width: 0.65,
          dash: useLightFileLines ? null : [2, 5],
        },
      };

      const edgeBuckets = new Map();
      const arrowEdges = appearance.showArrows ? [] : null;
      for (let i = 0; i < sim.edges.length; i++) {
        const e = sim.edges[i];
        const s = e.sourceNode;
        const t = e.targetNode;
        const vis = Math.min(s.opacity * s.growthAlpha, t.opacity * t.growthAlpha);
        if (vis <= 0.01) continue;

        const edgeHighlighted = hasFocus
          ? e.source === activeFocusId || e.target === activeFocusId
          : hasEnergyFilter
          ? isNodeHighlighted(s) || isNodeHighlighted(t)
          : !hasFacet || (s.facetMatched && t.facetMatched);

        const typeKey = edgeStyles[e.type] ? e.type : 'file';
        // 若正在淡入（vis < 0.98），单独保留近似透明度分桶；常规完全可见边直接合批为 1 次 stroke
        const alphaQ = vis >= 0.98 ? (edgeHighlighted ? 10 : 1) : Math.max(1, Math.round(vis * (edgeHighlighted ? 10 : 1)));
        const bucketKey = `${typeKey}|${alphaQ}`;
        let list = edgeBuckets.get(bucketKey);
        if (!list) {
          list = { typeKey, alpha: alphaQ / 10, edges: [] };
          edgeBuckets.set(bucketKey, list);
        }
        list.edges.push(e);
        if (arrowEdges && edgeHighlighted) {
          arrowEdges.push({ e, stroke: edgeStyles[typeKey].stroke, alpha: vis });
        }
      }

      for (const bucket of edgeBuckets.values()) {
        const cfg = edgeStyles[bucket.typeKey];
        ctx.save();
        ctx.globalAlpha = bucket.alpha;
        ctx.strokeStyle = cfg.stroke;
        ctx.lineWidth = (cfg.width * ews) / edgeScaleDiv;
        if (cfg.dash) ctx.setLineDash(cfg.dash);
        ctx.beginPath();
        for (let i = 0; i < bucket.edges.length; i++) {
          const e = bucket.edges[i];
          ctx.moveTo(e.sourceNode.x, e.sourceNode.y);
          ctx.lineTo(e.targetNode.x, e.targetNode.y);
        }
        ctx.stroke();
        ctx.restore();
      }

      if (arrowEdges && arrowEdges.length > 0) {
        const arrLen = Math.max(4.5, 5.5 * Math.sqrt(ews));
        for (let i = 0; i < arrowEdges.length; i++) {
          const { e, stroke, alpha } = arrowEdges[i];
          const s = e.sourceNode;
          const t = e.targetNode;
          const ang = Math.atan2(t.y - s.y, t.x - s.x);
          const tipX = t.x - Math.cos(ang) * (t.radius * ns + 3);
          const tipY = t.y - Math.sin(ang) * (t.radius * ns + 3);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = stroke;
          ctx.beginPath();
          ctx.moveTo(tipX, tipY);
          ctx.lineTo(tipX - arrLen * Math.cos(ang - 0.4), tipY - arrLen * Math.sin(ang - 0.4));
          ctx.lineTo(tipX - arrLen * Math.cos(ang + 0.4), tipY - arrLen * Math.sin(ang + 0.4));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // 3. 最小展开层 Token 光晕（允许光晕之间重叠染色：深色 screen 叠加提亮，浅色 multiply 柔和叠色）
      let hasRunningOrAlert = false;
      ctx.save();
      ctx.globalCompositeOperation = isDark ? 'screen' : 'multiply';
      for (let i = 0; i < sim.nodes.length; i++) {
        const n = sim.nodes[i];
        const vis = n.opacity * n.growthAlpha;
        if (vis <= 0.01) continue;
        if (n.status === 'running' || n.status === 'error_or_waiting') hasRunningOrAlert = true;
        if (!n.showHalo) continue;
        const highlighted = isNodeHighlighted(n);
        const energy = graphEngine.resolveEnergyLevel(n.turns, isDark, paletteKey);
        const haloColor = n.haloAggregated
          ? hexToRgba(palette[3], isDark ? 0.50 : 0.36)
          : energy.halo;
        // 单会话与收起态父节点使用同一 Token 比例尺（以 L4 基准半径计算，同时保底完整包裹容器本体）
        const refRadius = (n.haloAggregated ? Math.min(n.radius, graphEngine.NODE_RADIUS.conv || 3.2) : n.radius) * ns;
        const haloR = Math.max(
          n.radius * ns * 1.35,
          graphEngine.computeHaloRadius(refRadius, n.haloTokens, n.haloAggregated)
        );
        const sprite = getHaloSprite(haloColor);
        ctx.globalAlpha = vis * (highlighted ? 0.94 : 0.12);
        ctx.drawImage(sprite, n.x - haloR, n.y - haloR, haloR * 2, haloR * 2);
        // 超重型节点（>= 10M Token，含收起汇总态）叠加柔和双层扩散外晕
        if ((n.haloTokens || 0) >= 10_000_000) {
          const outerR = haloR * 1.38;
          ctx.globalAlpha = vis * (highlighted ? 0.34 : 0.04);
          ctx.drawImage(sprite, n.x - outerR, n.y - outerR, outerR * 2, outerR * 2);
        }
      }
      ctx.restore();

      // 4. 绘制节点本体
      for (let i = 0; i < sim.nodes.length; i++) {
        const n = sim.nodes[i];
        const vis = n.opacity * n.growthAlpha;
        if (vis <= 0.01) continue;
        const highlighted = isNodeHighlighted(n);
        const energy = graphEngine.resolveEnergyLevel(n.turns, isDark, paletteKey);
        ctx.save();
        ctx.globalAlpha = vis * (highlighted ? 1 : 0.14);
        drawNodeShape(n, isDark, energy);
        ctx.restore();
      }

      // 5. 分层语义缩放标签 LOD（远景看枢纽骨架、中景看主题、近景/聚焦看会话与热点微标）
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const baseFont = Math.max(4.6, Math.min(7.2, 6.2 / Math.sqrt(Math.max(0.45, cam.scale))));

      for (let i = 0; i < sim.nodes.length; i++) {
        const n = sim.nodes[i];
        const vis = n.opacity * n.growthAlpha;
        if (vis <= 0.01 || !n.label) continue;
        const isFocused = n.id === activeFocusId;
        const highlighted = isNodeHighlighted(n);
        const isMajorHub = n.kind === 'space' || n.kind === 'project';
        const isTopicHub = n.kind === 'topic';

        let lodAlpha = 1;
        if (!isFocused && !(hasFocus && highlighted) && !(hasEnergyFilter && highlighted)) {
          if (isMajorHub) {
            lodAlpha = 1;
          } else if (isTopicHub) {
            lodAlpha = cam.scale < 0.52 ? 0 : Math.min(1, (cam.scale - 0.52) / 0.28);
          } else if (n.isHotNode) {
            lodAlpha = cam.scale < 0.62 ? 0 : Math.min(1, (cam.scale - 0.62) / 0.28);
          } else {
            lodAlpha = cam.scale < 0.88 ? 0 : Math.min(1, (cam.scale - 0.88) / 0.30);
          }
        }

        let textAlpha = 0;
        if (isFocused) {
          textAlpha = 1;
        } else if ((hasFocus || hasEnergyFilter) && highlighted) {
          textAlpha = 0.94;
        } else if (appearance.textOpacity > 0 && lodAlpha > 0.02) {
          textAlpha = highlighted
            ? appearance.textOpacity * lodAlpha * (isMajorHub ? 0.94 : 0.84)
            : appearance.textOpacity * lodAlpha * 0.12;
        }
        if (textAlpha <= 0.01) continue;

        const nodeFont = isMajorHub ? baseFont * 1.24 : isTopicHub ? baseFont * 1.08 : baseFont;
        const fontWeight = isMajorHub || isFocused ? 600 : 500;
        const maxLen = isFocused ? 30 : isMajorHub ? 20 : 15;
        const text = n.label.length > maxLen ? `${n.label.slice(0, maxLen - 1)}…` : n.label;
        const labelY = n.y + n.radius * ns + 2.6;

        ctx.save();
        ctx.globalAlpha = vis * textAlpha;
        ctx.font = `${fontWeight} ${nodeFont.toFixed(1)}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = isDark
          ? isMajorHub || isFocused
            ? '#F1F5F9'
            : '#CBD5E1'
          : isMajorHub || isFocused
          ? '#0F172A'
          : '#334155';
        ctx.fillText(text, n.x, labelY);

        // 热点指标：开关打开时给所有可见 L4 子节点显示，关闭时仅高亮/聚焦时显示
        const shouldShowMetrics =
          n.kind === 'conv' &&
          ((n.turns || 0) > 0 || (n.haloTokens || 0) > 0) &&
          (appearance.showHotMetrics ? true : isFocused || ((hasFocus || hasEnergyFilter) && highlighted));
        if (shouldShowMetrics) {
          const metricParts = [];
          if ((n.turns || 0) > 0) metricParts.push(`${n.turns}t`);
          if ((n.haloTokens || 0) > 0) metricParts.push(formatCompactMetricTokens(n.haloTokens));
          const subText = metricParts.join(' · ');
          const subFont = Math.max(4.0, baseFont * 0.82);
          ctx.font = `500 ${subFont.toFixed(1)}px system-ui, -apple-system, sans-serif`;
          ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.88)' : 'rgba(71, 85, 105, 0.88)';
          ctx.fillText(subText, n.x, labelY + nodeFont + 1.4);
        }
        ctx.restore();
      }

      ctx.restore();

      if (hasRunningOrAlert && !isPowerSavingPaused()) {
        pulsePhase = (pulsePhase + 0.08) % (Math.PI * 2);
      }

      if (simActive || animatingCam || growthActive || (hasRunningOrAlert && !isPowerSavingPaused())) {
        requestDraw();
      }
    }

    function requestDraw() {
      if (destroyed || rafId) return;
      const raf = typeof win?.requestAnimationFrame === 'function' ? win.requestAnimationFrame.bind(win) : null;
      if (raf) rafId = raf(renderFrame);
      else rafId = setTimeout(renderFrame, 16);
    }

    function getLocalCoords(e) {
      const rect = canvas.getBoundingClientRect();
      return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
    }

    function onMouseDown(e) {
      if (destroyed) return;
      if (e.button !== 0 && e.button !== 2) return;
      flyAnim = null;
      const { sx, sy } = getLocalCoords(e);
      const hit = hitTest(sx, sy);

      // 左键点击任意位置或右键空白时通知外部关闭已有菜单
      if (e.button === 0 || !hit) {
        onCanvasInteract();
      }

      pointerState = {
        button: e.button,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false,
        dragNode: e.button === 0 ? hit : null,
        contextNode: e.button === 2 ? hit : null,
      };
      // 若按下空白区域、右键或切换点击其他节点，立即取消待执行的单击跳转
      if (e.button !== 0 || !hit || (lastLeftClick.nodeId && lastLeftClick.nodeId !== hit.id)) {
        cancelPendingClick();
      }
    }

    function onMouseMove(e) {
      if (destroyed) return;
      const { sx, sy } = getLocalCoords(e);
      if (pointerState) {
        const totalDx = e.clientX - pointerState.startX;
        const totalDy = e.clientY - pointerState.startY;
        if (!pointerState.moved && Math.hypot(totalDx, totalDy) >= DRAG_THRESHOLD_PX) {
          pointerState.moved = true;
          cancelPendingClick();
          lastLeftClick = { nodeId: '', at: 0 };
          // 真正进入拖拽后再锁定节点并给物理引擎注入能量，避免双击第一下抖动跑偏
          if (pointerState.dragNode && sim) {
            pointerState.dragNode.fx = pointerState.dragNode.x;
            pointerState.dragNode.fy = pointerState.dragNode.y;
            sim.reheat(0.35, 0.32);
          }
          // 发生移动画布或拖拽节点操作时立即关闭已呼出的菜单
          onCanvasInteract();
        }
        const stepDx = e.clientX - pointerState.lastX;
        const stepDy = e.clientY - pointerState.lastY;
        pointerState.lastX = e.clientX;
        pointerState.lastY = e.clientY;

        if (pointerState.moved) {
          if (pointerState.dragNode) {
            const world = screenToWorld(sx, sy);
            pointerState.dragNode.fx = world.x;
            pointerState.dragNode.fy = world.y;
            pointerState.dragNode.x = world.x;
            pointerState.dragNode.y = world.y;
            canvas.style.cursor = 'grabbing';
            requestDraw();
          } else {
            cam.tx += stepDx;
            cam.ty += stepDy;
            canvas.style.cursor = 'grabbing';
            requestDraw();
          }
        }
        return;
      }

      const hit = hitTest(sx, sy);
      const nextId = hit ? hit.id : '';
      canvas.style.cursor = hit ? 'pointer' : 'grab';
      if (nextId !== hoveredNodeId) {
        hoveredNodeId = nextId;
        if (!pinnedFocusNodeId) {
          onHoverChange(hit || null, hit ? { clientX: e.clientX, clientY: e.clientY } : null);
        }
        requestDraw();
      } else if (hit && !pinnedFocusNodeId) {
        onHoverChange(hit, { clientX: e.clientX, clientY: e.clientY });
      }
    }

    function onMouseUp(e) {
      if (destroyed || !pointerState) return;
      const ps = pointerState;
      pointerState = null;

      if (ps.dragNode && ps.moved) {
        ps.dragNode.fx = null;
        ps.dragNode.fy = null;
        if (sim) sim.setAlphaTarget(0);
        requestDraw();
      }
      canvas.style.cursor = hoveredNodeId ? 'pointer' : 'grab';

      if (!ps.moved && ps.button === 0 && ps.dragNode) {
        const node = ps.dragNode;
        if (node.kind === 'conv') {
          cancelPendingClick();
          lastLeftClick = { nodeId: '', at: 0 };
          onClickConv(node);
        } else if (node.kind === 'space' || node.kind === 'project' || node.kind === 'topic') {
          const now = Date.now();
          if (lastLeftClick.nodeId === node.id && now - lastLeftClick.at <= DBLCLICK_WINDOW_MS) {
            cancelPendingClick();
            lastLeftClick = { nodeId: '', at: 0 };
            onDoubleClickContainer(node);
          } else if (node.collapsible) {
            cancelPendingClick();
            lastLeftClick = { nodeId: node.id, at: now };
            // 延迟确认单击定位，避免双击展开/收起时第一下误触直接跳转
            pendingClickTimer = setTimeout(() => {
              pendingClickTimer = null;
              if (destroyed) return;
              if (lastLeftClick.nodeId === node.id) {
                lastLeftClick = { nodeId: '', at: 0 };
              }
              onClickContainer(node);
            }, SINGLE_CLICK_DEFER_MS);
          } else {
            cancelPendingClick();
            lastLeftClick = { nodeId: '', at: 0 };
            onClickContainer(node);
          }
        }
      } else if (!ps.moved && ps.button === 2 && ps.contextNode) {
        cancelPendingClick();
        lastLeftClick = { nodeId: '', at: 0 };
        setPinnedFocus(ps.contextNode.id);
        onContextMenu(ps.contextNode, { clientX: e.clientX, clientY: e.clientY });
      }
    }

    function onMouseLeave() {
      if (pointerState) return;
      if (hoveredNodeId) {
        hoveredNodeId = '';
        if (!pinnedFocusNodeId) {
          onHoverChange(null, null);
        }
        requestDraw();
      }
    }

    function onContextMenuDom(e) {
      e.preventDefault();
      e.stopPropagation();
    }

    function onWheel(e) {
      if (destroyed) return;
      e.preventDefault();
      flyAnim = null;
      cancelPendingClick();
      // 放大缩小操作时立即关闭已呼出的菜单
      onCanvasInteract();
      const { sx, sy } = getLocalCoords(e);
      const factor = Math.exp(-e.deltaY * 0.0014);
      const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, cam.scale * factor));
      const ratio = nextScale / cam.scale;
      cam.tx = sx - (sx - cam.tx) * ratio;
      cam.ty = sy - (sy - cam.ty) * ratio;
      cam.scale = nextScale;
      requestDraw();
    }

    canvas.addEventListener('mousedown', onMouseDown);
    win.addEventListener('mousemove', onMouseMove);
    win.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('mouseleave', onMouseLeave);
    canvas.addEventListener('contextmenu', onContextMenuDom);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    return {
      resize,
      setGraph,
      fitToBounds,
      setAppearanceAndForces,
      setPinnedFocus,
      setEnergyFilter,
      startGrowthAnimation,
      stopGrowthAnimation,
      isGrowing: () => Boolean(growthAnim),
      exportPngDataUrl,
      requestDraw,
      reheat(a, t) {
        if (sim) {
          sim.reheat(a, t);
          requestDraw();
        }
      },
      destroy() {
        destroyed = true;
        cancelPendingClick();
        if (growthAnim) growthAnim = null;
        if (rafId) {
          if (typeof win?.cancelAnimationFrame === 'function') win.cancelAnimationFrame(rafId);
          else clearTimeout(rafId);
          rafId = 0;
        }
        canvas.removeEventListener('mousedown', onMouseDown);
        win.removeEventListener('mousemove', onMouseMove);
        win.removeEventListener('mouseup', onMouseUp);
        canvas.removeEventListener('mouseleave', onMouseLeave);
        canvas.removeEventListener('contextmenu', onContextMenuDom);
        canvas.removeEventListener('wheel', onWheel);
        haloSpriteCache.clear();
      },
    };
  }

  const api = { createGraphCanvasRenderer };
  G.__AGY_LATTICE_MODS__ = G.__AGY_LATTICE_MODS__ || {};
  G.__AGY_LATTICE_MODS__.graphCanvas = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
