// AGY Lattice - Native-fidelity Sidebar Styles, Theme Tokens & Motion Effects
(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const LATTICE_CSS = `
/* === AGY Lattice Theme Token Layer (默认 100% 复用宿主原生样式变量，预留多皮肤扩展位) === */
:root {
  --lt-surface: var(--sidebar, var(--background, transparent));
  --lt-surface-solid: var(--sidebar, var(--background, light-dark(#ffffff, #181a20)));
  --lt-surface-hover: var(--sidebar-muted, var(--secondary, color-mix(in srgb, var(--foreground, #fff) 6%, transparent)));
  --lt-surface-active: var(--sidebar-secondary, var(--secondary, color-mix(in srgb, var(--primary, #669df6) 13%, transparent)));
  --lt-popup-bg: var(--lt-native-menu-bg, var(--card, var(--popover, light-dark(#ffffff, #181a20))));
  --lt-popup-border: var(--lt-native-menu-border-color, var(--border, light-dark(rgba(10, 10, 12, 0.08), rgba(255, 255, 255, 0.11))));
  --lt-shadow-inset: light-dark(rgba(255, 255, 255, 0.96), rgba(255, 255, 255, 0.08));
  --lt-shadow-ambient: light-dark(rgba(10, 10, 12, 0.06), rgba(0, 0, 0, 0.48));
  --lt-shadow-key: light-dark(rgba(10, 10, 12, 0.024), rgba(0, 0, 0, 0.26));
  --lt-popup-shadow: var(
    --lt-native-menu-shadow,
    inset 0 1px 0 0 var(--lt-shadow-inset),
    0 14px 34px -10px var(--lt-shadow-ambient),
    0 2px 6px -1px var(--lt-shadow-key)
  );
  --lt-fg: var(--foreground, light-dark(#0a0a0c, #f1f5f9));
  --lt-fg-secondary: var(--secondary-foreground, var(--foreground, light-dark(#3f3f46, #cbd5e1)));
  --lt-fg-muted: var(--muted-foreground, light-dark(#71717a, #94a3b8));
  --lt-primary: var(--primary, #669df6);
  --lt-primary-fg: var(--primary-foreground, #ffffff);
  --lt-danger: var(--destructive, #ef4444);
  --lt-waiting: #f59e0b;
  --lt-error: var(--destructive, #ef4444);
  --lt-guide-color: color-mix(in srgb, var(--border, rgba(148, 163, 184, 0.24)) 82%, transparent);
  --lt-radius-sm: 6px;
  --lt-radius-md: 8px;
  --lt-radius-lg: var(--lt-native-menu-radius, 10px);
  --lt-l0-h: 26px;
  --lt-row-h: 28px;
  --lt-indent-step: 14px;
  --lt-shine-c1: #48c6ef;
  --lt-shine-c2: #5aa8e3;
  --lt-shine-blue: #6f86d6;
  --lt-shine-indigo: #8882d8;
  --lt-shine-violet: #a97dd1;
  --lt-shine-magenta: #c876ba;
  --lt-shine-red: #e86f8c;
  --lt-stick-c1: var(--lt-shine-c1);
  --lt-stick-c2: var(--lt-shine-indigo);
  --lt-stick-c3: var(--lt-shine-red);
  --lt-aurora-c1: #ff0080;
  --lt-aurora-c2: #7928ca;
  --lt-aurora-c3: #0070f3;
  --lt-aurora-c4: #38bdf8;
  --lt-alert-c1: color-mix(in oklch, var(--lt-shine-red) 78%, #fb923c);
  --lt-alert-c2: var(--lt-shine-red);
  --lt-alert-c3: color-mix(in oklch, var(--lt-shine-red) 76%, #ec4899);
  --lt-alert-c4: color-mix(in oklch, var(--lt-shine-red) 72%, #fbbf24);
}

/* 预留换肤扩展预设 */
[data-lattice-theme="minimal"] {
  --lt-surface-hover: color-mix(in srgb, var(--foreground, #fff) 4%, transparent);
  --lt-guide-color: color-mix(in srgb, var(--border, rgba(148, 163, 184, 0.16)) 50%, transparent);
}
[data-lattice-theme="elevated"] {
  --lt-surface-hover: color-mix(in srgb, var(--primary, #669df6) 9%, var(--sidebar-muted, transparent));
  --lt-radius-md: 9px;
}

/* 活跃会话流光配色方案（极光 / 星璨 / 青岚 / 雾霭） */
[data-lattice-shine="aurora"] {
  --lt-shine-c1: #48c6ef;
  --lt-shine-c2: #5aa8e3;
  --lt-shine-blue: #6f86d6;
  --lt-shine-indigo: #8882d8;
  --lt-shine-violet: #a97dd1;
  --lt-shine-magenta: #c876ba;
  --lt-shine-red: #e86f8c;
  --lt-stick-c1: var(--lt-shine-c1);
  --lt-stick-c2: var(--lt-shine-indigo);
  --lt-stick-c3: var(--lt-shine-red);
}
[data-lattice-shine="starlight"] {
  --lt-shine-c1: #0ea5e9;
  --lt-shine-c2: #2563eb;
  --lt-shine-blue: #3b82f6;
  --lt-shine-indigo: #6366f1;
  --lt-shine-violet: #a855f7;
  --lt-shine-magenta: #d946ef;
  --lt-shine-red: #f43f5e;
  --lt-stick-c1: var(--lt-shine-c1);
  --lt-stick-c2: var(--lt-shine-indigo);
  --lt-stick-c3: var(--lt-shine-magenta);
}
[data-lattice-shine="celadon"] {
  --lt-shine-c1: #84fab0;
  --lt-shine-c2: #89e7d2;
  --lt-shine-blue: #8fd3f4;
  --lt-shine-indigo: #9ec2f2;
  --lt-shine-violet: #c2b3e8;
  --lt-shine-magenta: #e5a6b8;
  --lt-shine-red: #f28b6e;
  --lt-stick-c1: light-dark(color-mix(in srgb, var(--lt-shine-c1) 74%, #0d9488), var(--lt-shine-c1));
  --lt-stick-c2: light-dark(color-mix(in srgb, var(--lt-shine-blue) 76%, #0284c7), var(--lt-shine-blue));
  --lt-stick-c3: light-dark(color-mix(in srgb, var(--lt-shine-violet) 78%, #7c3aed), var(--lt-shine-violet));
}
[data-lattice-shine="mist"] {
  --lt-shine-c1: #f5f7fa;
  --lt-shine-c2: #dce3ee;
  --lt-shine-blue: #c3cfe2;
  --lt-shine-indigo: #bcc2d9;
  --lt-shine-violet: #cab8cd;
  --lt-shine-magenta: #d9a7b0;
  --lt-shine-red: #e08a7e;
  --lt-stick-c1: light-dark(color-mix(in srgb, var(--lt-shine-blue) 68%, #475569), var(--lt-shine-c1));
  --lt-stick-c2: light-dark(color-mix(in srgb, var(--lt-shine-indigo) 68%, #475569), var(--lt-shine-blue));
  --lt-stick-c3: light-dark(color-mix(in srgb, var(--lt-shine-red) 78%, #6b4c57), var(--lt-shine-red));
}

/* === 间距缩进预设：原生（native，由宿主原生字体/字号/字重/行高完全接管）、适配（adaptive）、紧凑（compact） === */
[data-lattice-spacing="native"] {
  --lt-l0-h: 28px;
  --lt-row-h: 32px;
  --lt-indent-step: 14px;
}
[data-lattice-spacing="native"] .lt-section-head {
  height: var(--lt-l0-h, 28px);
}
[data-lattice-spacing="native"] .lt-section-toggle {
  font-size: 12px;
  font-weight: 500;
  line-height: 16px;
  letter-spacing: -0.18px;
}
.lt-active-root[data-lattice-spacing="native"] .lt-section-toggle {
  font-size: 12px;
  font-weight: 500;
  line-height: 16px;
  letter-spacing: -0.18px;
  color: color-mix(in srgb, var(--lt-fg) 50%, transparent);
}
.lt-active-root[data-lattice-spacing="native"] .lt-section-toggle .lt-icon {
  color: inherit;
}
.lt-active-root[data-lattice-spacing="native"] .lt-section-toggle:hover,
.lt-active-root[data-lattice-spacing="native"] .lt-section-toggle:hover .lt-icon {
  color: var(--lt-fg-secondary);
}
[data-lattice-spacing="native"] .lt-row-btn {
  font-size: inherit;
  font-weight: inherit;
  line-height: inherit;
  padding: 6px 8px 6px 6px;
}
[data-lattice-spacing="native"] .lt-row-space .lt-row-btn,
[data-lattice-spacing="native"] .lt-row-project .lt-row-btn,
[data-lattice-spacing="native"] .lt-row-topic .lt-row-btn,
[data-lattice-spacing="native"] .lt-row-conv .lt-row-btn,
[data-lattice-spacing="native"] .lt-row-conv-exit .lt-row-btn {
  font-size: inherit;
  font-weight: inherit;
}
[data-lattice-spacing="native"] .lt-row-meta {
  font-size: 12px;
  line-height: 16px;
}
[data-lattice-spacing="native"] .lt-section-count,
[data-lattice-spacing="native"] .lt-row-count {
  font-size: 11px;
}
[data-lattice-spacing="native"] .lt-empty,
[data-lattice-spacing="native"] .lt-more-btn {
  font-size: 12px;
}
[data-lattice-spacing="native"] .lt-inline-input {
  height: 24px;
  font-size: inherit;
}

/* 紧凑缩进模式 */
[data-lattice-spacing="compact"],
[data-lattice-compact="1"] {
  --lt-row-h: 24px;
  --lt-indent-step: 10px;
}

/* === 精准作用域：仅 Group by Projects 激活时隐藏原生虚拟列表，绝不销毁原生 DOM === */
[data-testid="conversation-list-sidebar"][data-lattice-takeover="1"] > :not([data-lattice-owned="1"]) {
  display: none !important;
}

/* === 活跃会话区（位于导航区下方、项目区上方，无内部滚动条，轻量描边内嵌框体） === */
.lt-active-root {
  display: flex;
  flex-direction: column;
  width: calc(100% - 4px);
  margin: 10px 2px 0;
  padding: 4px 4px 5px;
  border-radius: var(--lt-radius-lg, 10px);
  background: transparent;
  border: 1px solid light-dark(
    rgba(10, 10, 12, 0.11),
    rgba(255, 255, 255, 0.1)
  );
  box-shadow: inset 0 1px 2px light-dark(rgba(10, 10, 12, 0.045), rgba(0, 0, 0, 0.18));
  font: inherit;
  color: var(--lt-fg);
  user-select: none;
  flex-shrink: 0;
  box-sizing: border-box;
}
.lt-active-root .lt-section-head {
  height: 30px;
  padding: 0 5px 0 6px;
  border-radius: var(--lt-radius-md);
}
.lt-active-root .lt-section-toggle {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.01em;
  gap: 6px;
  color: var(--lt-fg-secondary);
}
.lt-active-root .lt-section-toggle .lt-icon {
  width: 18px;
  height: 18px;
  color: var(--lt-fg-secondary);
}
.lt-active-root .lt-section-toggle:hover,
.lt-active-root .lt-section-toggle:hover .lt-icon {
  color: var(--lt-fg);
}
.lt-active-root .lt-section-body {
  margin-top: 2px;
}
.lt-active-root .lt-section-body:not([hidden]) {
  min-height: var(--lt-row-h, 28px);
}
.lt-active-root .lt-empty {
  display: flex;
  align-items: center;
  min-height: var(--lt-row-h, 28px);
  padding: 0 10px;
  font-style: normal;
  opacity: 1;
}
.lt-active-root .lt-empty-dia-text {
  display: inline-block;
  font-size: 11.5px;
  font-weight: 500;
  color: color-mix(in srgb, var(--lt-fg-muted) 78%, transparent);
}
.lt-active-root .lt-empty-dia-text.is-revealing {
  background-image: linear-gradient(
    90deg,
    color-mix(in srgb, var(--lt-fg-muted) 78%, transparent) 0%,
    color-mix(in srgb, var(--lt-fg-muted) 78%, transparent) 30%,
    var(--lt-shine-c1) 41%,
    var(--lt-shine-blue) 47%,
    var(--lt-shine-indigo) 53%,
    var(--lt-shine-violet) 59%,
    var(--lt-shine-magenta) 64%,
    transparent 72%,
    transparent 100%
  );
  background-size: 320% 100%;
  background-position: 100% 0;
  background-repeat: no-repeat;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  animation: lt-dia-text-reveal 920ms cubic-bezier(0.22, 0.85, 0.36, 1) 1 forwards;
}
@keyframes lt-dia-text-reveal {
  0% {
    background-position: 100% 0;
  }
  100% {
    background-position: 0% 0;
  }
}
.lt-active-root .lt-active-clear-btn {
  opacity: 0;
  pointer-events: none;
  transition: opacity 110ms ease, background-color 110ms ease, color 110ms ease;
}
.lt-active-root .lt-active-clear-btn[hidden],
.lt-icon-btn[hidden] {
  display: none !important;
}
.lt-active-root .lt-section-head:hover .lt-active-clear-btn,
.lt-active-root .lt-section-head:focus-within .lt-active-clear-btn {
  opacity: 1;
  pointer-events: auto;
}

.lt-root {
  display: flex;
  flex-direction: column;
  width: 100%;
  padding: 0 6px 52px;
  gap: 6px;
  font: inherit;
  color: var(--lt-fg);
  user-select: none;
  box-sizing: border-box;
  overflow-anchor: none;
}

.lt-root *, .lt-active-root *, .lt-popup *, .lt-dialog * {
  box-sizing: border-box;
}

/* === L0 根分区标题 === */
.lt-section {
  display: flex;
  flex-direction: column;
  gap: 1px;
  width: 100%;
}

.lt-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  height: var(--lt-l0-h, 26px);
  padding: 0 4px 0 6px;
  border-radius: var(--lt-radius-sm);
  position: relative;
}
.lt-section-head:hover {
  background: var(--lt-surface-hover);
}

/* L0 分区标题（Pinned / Projects / Conversations）在侧栏滑动时始终吸顶显示，不随列表一起滑走 */
.lt-root .lt-section-head {
  position: sticky;
  top: 0;
  z-index: 12;
  isolation: isolate;
}
.lt-root .lt-section-head::before {
  content: "";
  position: absolute;
  inset: -1px -6px 0;
  background: var(--lt-surface-solid);
  z-index: -2;
  pointer-events: none;
}
.lt-root .lt-section-head::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: transparent;
  z-index: -1;
  pointer-events: none;
  transition: background-color 110ms ease;
}
.lt-root .lt-section-head:hover {
  background: transparent;
}
.lt-root .lt-section-head:hover::after {
  background: var(--lt-surface-hover);
}

/* L1 / L2 / L3 级联吸顶（选择下层层级时，该层级及以上层级依次吸顶；仅展开态生效） */
.lt-root:is([data-lattice-sticky="space"], [data-lattice-sticky="project"], [data-lattice-sticky="topic"])
  .lt-row-space:has(> .lt-row-btn[aria-expanded="true"]) {
  position: sticky;
  top: var(--lt-l0-h, 26px);
  z-index: 11;
  background-color: var(--lt-surface-solid);
  box-shadow:
    -64px 0 0 1px var(--lt-surface-solid),
    16px 0 0 1px var(--lt-surface-solid),
    0 0 0 1px var(--lt-surface-solid);
}

.lt-root:is([data-lattice-sticky="project"], [data-lattice-sticky="topic"])
  .lt-row-project:has(> .lt-row-btn[aria-expanded="true"]) {
  position: sticky;
  top: var(--lt-l0-h, 26px);
  z-index: 10;
  background-color: var(--lt-surface-solid);
  box-shadow:
    -64px 0 0 1px var(--lt-surface-solid),
    16px 0 0 1px var(--lt-surface-solid),
    0 0 0 1px var(--lt-surface-solid);
}
.lt-root:is([data-lattice-sticky="project"], [data-lattice-sticky="topic"])
  .lt-section-body > .lt-node > .lt-children > .lt-node > .lt-row-project:has(> .lt-row-btn[aria-expanded="true"]) {
  top: calc(var(--lt-l0-h, 26px) + var(--lt-row-h, 28px));
}

.lt-root[data-lattice-sticky="topic"]
  .lt-row-topic:has(> .lt-row-btn[aria-expanded="true"]) {
  position: sticky;
  top: var(--lt-l0-h, 26px);
  z-index: 9;
  background-color: var(--lt-surface-solid);
  box-shadow:
    -64px 0 0 1px var(--lt-surface-solid),
    16px 0 0 1px var(--lt-surface-solid),
    0 0 0 1px var(--lt-surface-solid);
}
.lt-root[data-lattice-sticky="topic"]
  .lt-section-body > .lt-node > .lt-children > .lt-node > .lt-row-topic:has(> .lt-row-btn[aria-expanded="true"]) {
  top: calc(var(--lt-l0-h, 26px) + var(--lt-row-h, 28px));
}
.lt-root[data-lattice-sticky="topic"]
  .lt-section-body > .lt-node > .lt-children > .lt-node > .lt-children > .lt-node > .lt-row-topic:has(> .lt-row-btn[aria-expanded="true"]) {
  top: calc(var(--lt-l0-h, 26px) + var(--lt-row-h, 28px) * 2);
}

/* 吸顶行悬停 / 菜单打开 / 图谱激活时，将半透明高亮叠在实色底上，避免透字 */
.lt-root:is([data-lattice-sticky="space"], [data-lattice-sticky="project"], [data-lattice-sticky="topic"])
  .lt-row-space:has(> .lt-row-btn[aria-expanded="true"]):is(:hover, [data-menu-open="1"], [data-graph-active="1"]),
.lt-root:is([data-lattice-sticky="project"], [data-lattice-sticky="topic"])
  .lt-row-project:has(> .lt-row-btn[aria-expanded="true"]):is(:hover, [data-menu-open="1"], [data-graph-active="1"]),
.lt-root[data-lattice-sticky="topic"]
  .lt-row-topic:has(> .lt-row-btn[aria-expanded="true"]):is(:hover, [data-menu-open="1"], [data-graph-active="1"]) {
  background: linear-gradient(var(--lt-surface-hover), var(--lt-surface-hover)), var(--lt-surface-solid);
}

.lt-section-toggle {
  appearance: none;
  border: none;
  background: transparent;
  color: color-mix(in srgb, var(--lt-fg) 50%, transparent);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 16px;
  letter-spacing: -0.18px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  padding: 0;
  cursor: pointer;
  text-align: left;
}
.lt-section-toggle:hover {
  color: var(--lt-fg-secondary);
}

.lt-section-count,
.lt-row-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  font-size: 11px;
  font-weight: 400;
  line-height: 1;
  color: color-mix(in srgb, var(--lt-fg) 40%, transparent);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.lt-section-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.lt-section-body {
  display: flex;
  flex-direction: column;
  gap: 1px;
  width: 100%;
}
.lt-section-body[hidden] {
  display: none !important;
}

/* === 通用树节点行（Space / Project / Topic / Conv） === */
.lt-node {
  display: flex;
  flex-direction: column;
  width: 100%;
  position: relative;
}

.lt-children {
  display: flex;
  flex-direction: column;
  gap: 1px;
  position: relative;
  padding-left: var(--lt-indent-step);
}
.lt-children[hidden] {
  display: none !important;
}

/* 层级导引线 */
[data-lattice-guides="1"] .lt-children::before {
  content: "";
  position: absolute;
  left: calc(var(--lt-indent-step) * 0.52);
  top: 2px;
  bottom: 4px;
  width: 1px;
  background: var(--lt-guide-color);
  pointer-events: none;
}

.lt-row {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  min-height: var(--lt-row-h);
  border-radius: var(--lt-radius-md);
  scroll-margin-top: 34px;
  scroll-margin-bottom: 48px;
  transition: background-color 110ms ease, color 110ms ease;
  isolation: isolate;
}
.lt-row[data-archived="1"] .lt-row-title,
.lt-row[data-archived="1"] .lt-icon {
  opacity: 0.62;
}
.lt-row[data-archived="1"]:hover .lt-row-title,
.lt-row[data-archived="1"]:hover .lt-icon {
  opacity: 0.9;
}

.lt-row:hover,
.lt-row[data-menu-open="1"],
.lt-row[data-graph-active="1"] {
  background: var(--lt-surface-hover);
}
/* 选中会话：左侧灰底变浅以衬托轻透渐变晕染，右侧平滑回到原生底色（配色跟随 --lt-shine-*） */
.lt-row[data-selected="1"] {
  background-color: transparent;
  background-image:
    linear-gradient(
      90deg,
      color-mix(in srgb, var(--lt-shine-c1) 12%, transparent) 0%,
      color-mix(in srgb, var(--lt-shine-indigo) 6%, transparent) 20%,
      color-mix(in srgb, var(--lt-shine-magenta) 2.5%, transparent) 35%,
      transparent 50%
    ),
    linear-gradient(
      90deg,
      color-mix(in srgb, var(--lt-surface-active) 34%, transparent) 0%,
      color-mix(in srgb, var(--lt-surface-active) 68%, transparent) 24%,
      var(--lt-surface-active) 50%
    );
  color: var(--lt-fg);
}
/* 活跃会话定位提示：跳转滚动完成后，会话标题卡片从左往右进行一次配色方案渐变色流动 */
.lt-locate-sweep {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  overflow: hidden;
  pointer-events: none;
  z-index: 2;
  animation: lt-locate-sweep-frame 860ms ease-out 1 forwards;
}
.lt-locate-sweep::before {
  content: "";
  position: absolute;
  inset: 0;
  width: 140%;
  left: -20%;
  background: linear-gradient(
    90deg,
    transparent 0%,
    color-mix(in srgb, var(--lt-shine-c1) 28%, transparent) 18%,
    color-mix(in srgb, var(--lt-shine-blue) 36%, transparent) 36%,
    color-mix(in srgb, var(--lt-shine-indigo) 38%, transparent) 52%,
    color-mix(in srgb, var(--lt-shine-violet) 32%, transparent) 68%,
    color-mix(in srgb, var(--lt-shine-magenta) 22%, transparent) 82%,
    transparent 100%
  );
  will-change: transform, opacity;
  animation: lt-locate-sweep-flow 820ms cubic-bezier(0.22, 0.85, 0.36, 1) 1 forwards;
}
@keyframes lt-locate-sweep-flow {
  0% {
    transform: translateX(-95%);
    opacity: 0;
  }
  12% {
    opacity: 1;
  }
  84% {
    opacity: 1;
  }
  100% {
    transform: translateX(95%);
    opacity: 0;
  }
}
@keyframes lt-locate-sweep-frame {
  0% {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--lt-shine-c1) 0%, transparent);
  }
  18% {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--lt-shine-c1) 46%, transparent);
  }
  100% {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--lt-shine-c1) 0%, transparent);
  }
}

/* === 自动排序上浮/下沉移动动效（活跃置顶 / Stick / Pin，左侧起势物理惯性倾斜 + 到位微弹） === */
.lt-sort-shift {
  position: relative;
  z-index: 1;
  transform-origin: left center;
  will-change: translate, rotate;
  animation:
    lt-sort-shift var(--lt-float-dur, 420ms) cubic-bezier(0.22, 1.08, 0.36, 1) both,
    lt-sort-tilt-down var(--lt-float-dur, 420ms) cubic-bezier(0.25, 0.85, 0.35, 1) both;
}
.lt-section:has(.lt-sort-float-up, .lt-sort-float-enter, .lt-sort-float-exit, .lt-sort-float-exit-batch),
.lt-node:has(.lt-sort-float-up, .lt-sort-float-enter, .lt-sort-float-exit, .lt-sort-float-exit-batch),
.lt-children:has(.lt-sort-float-up, .lt-sort-float-enter, .lt-sort-float-exit, .lt-sort-float-exit-batch),
.lt-active-root:has(.lt-sort-float-up, .lt-sort-float-enter, .lt-sort-float-exit, .lt-sort-float-exit-batch) {
  position: relative;
  z-index: 20;
}
.lt-sort-float-up {
  position: relative;
  z-index: 30;
  transform-origin: left center;
  will-change: translate, scale, rotate;
  animation:
    lt-sort-float-up var(--lt-float-dur, 480ms) cubic-bezier(0.22, 1.18, 0.36, 1) both,
    lt-sort-float-lift var(--lt-float-dur, 480ms) ease-in-out both,
    lt-sort-tilt-up var(--lt-float-dur, 480ms) cubic-bezier(0.25, 0.85, 0.35, 1) both;
}
.lt-row.lt-sort-float-up {
  animation:
    lt-sort-float-up var(--lt-float-dur, 480ms) cubic-bezier(0.22, 1.18, 0.36, 1) both,
    lt-sort-float-lift var(--lt-float-dur, 480ms) ease-in-out both,
    lt-sort-tilt-up var(--lt-float-dur, 480ms) cubic-bezier(0.25, 0.85, 0.35, 1) both,
    lt-sort-float-glow var(--lt-float-dur, 480ms) ease-out both;
}
.lt-row.lt-sort-float-up:not([data-selected="1"]) {
  animation:
    lt-sort-float-up var(--lt-float-dur, 480ms) cubic-bezier(0.22, 1.18, 0.36, 1) both,
    lt-sort-float-lift var(--lt-float-dur, 480ms) ease-in-out both,
    lt-sort-tilt-up var(--lt-float-dur, 480ms) cubic-bezier(0.25, 0.85, 0.35, 1) both,
    lt-sort-float-glow var(--lt-float-dur, 480ms) ease-out both,
    lt-sort-float-surface var(--lt-float-dur, 480ms) ease-out both;
}
.lt-node.lt-sort-float-up > .lt-row {
  animation: lt-sort-float-glow var(--lt-float-dur, 480ms) ease-out both;
}
.lt-node.lt-sort-float-up > .lt-row:not([data-selected="1"]) {
  animation:
    lt-sort-float-glow var(--lt-float-dur, 480ms) ease-out both,
    lt-sort-float-surface var(--lt-float-dur, 480ms) ease-out both;
}
.lt-sort-float-enter {
  position: relative;
  z-index: 28;
  transform-origin: left center;
  will-change: translate, rotate, opacity;
  animation:
    lt-sort-float-enter var(--lt-float-dur, 480ms) cubic-bezier(0.22, 1.16, 0.36, 1) both,
    lt-sort-tilt-up var(--lt-float-dur, 480ms) cubic-bezier(0.25, 0.85, 0.35, 1) both,
    lt-sort-float-fade var(--lt-float-dur, 480ms) ease-out both,
    lt-sort-float-glow var(--lt-float-dur, 480ms) ease-out both;
}
.lt-row.lt-sort-float-enter:not([data-selected="1"]) {
  animation:
    lt-sort-float-enter var(--lt-float-dur, 480ms) cubic-bezier(0.22, 1.16, 0.36, 1) both,
    lt-sort-tilt-up var(--lt-float-dur, 480ms) cubic-bezier(0.25, 0.85, 0.35, 1) both,
    lt-sort-float-fade var(--lt-float-dur, 480ms) ease-out both,
    lt-sort-float-glow var(--lt-float-dur, 480ms) ease-out both,
    lt-sort-float-surface var(--lt-float-dur, 480ms) ease-out both;
}
/* 活跃会话移出动效：轻抽离后顺势向下掉落渐隐 + 平滑高度收起，支持从下到上错峰延迟 */
.lt-sort-float-exit {
  position: relative;
  z-index: 26;
  pointer-events: none;
  transform-origin: left center;
  overflow: visible;
  will-change: translate, rotate, scale, opacity, height, min-height;
  animation:
    lt-sort-float-exit var(--lt-exit-dur, 380ms) cubic-bezier(0.32, 0.06, 0.68, 0.96) var(--lt-exit-delay, 0ms) both,
    lt-sort-tilt-exit var(--lt-exit-dur, 380ms) cubic-bezier(0.28, 0.12, 0.55, 1) var(--lt-exit-delay, 0ms) both,
    lt-sort-exit-fade var(--lt-exit-dur, 380ms) ease-in var(--lt-exit-delay, 0ms) both,
    lt-sort-float-glow var(--lt-exit-dur, 380ms) ease-out var(--lt-exit-delay, 0ms) both,
    lt-sort-exit-collapse var(--lt-exit-dur, 380ms) cubic-bezier(0.22, 1, 0.36, 1) var(--lt-exit-delay, 0ms) both;
}
.lt-row.lt-sort-float-exit:not([data-selected="1"]) {
  animation:
    lt-sort-float-exit var(--lt-exit-dur, 380ms) cubic-bezier(0.32, 0.06, 0.68, 0.96) var(--lt-exit-delay, 0ms) both,
    lt-sort-tilt-exit var(--lt-exit-dur, 380ms) cubic-bezier(0.28, 0.12, 0.55, 1) var(--lt-exit-delay, 0ms) both,
    lt-sort-exit-fade var(--lt-exit-dur, 380ms) ease-in var(--lt-exit-delay, 0ms) both,
    lt-sort-float-glow var(--lt-exit-dur, 380ms) ease-out var(--lt-exit-delay, 0ms) both,
    lt-sort-float-surface var(--lt-exit-dur, 380ms) ease-out var(--lt-exit-delay, 0ms) both,
    lt-sort-exit-collapse var(--lt-exit-dur, 380ms) cubic-bezier(0.22, 1, 0.36, 1) var(--lt-exit-delay, 0ms) both;
}
.lt-sort-float-exit .lt-row-actions,
.lt-sort-float-exit-batch .lt-row-actions {
  display: none !important;
}
/* 活跃会话批量清空动效（方案 1）：无旋转、纯垂直向下滑落收拢，从下到上紧凑错峰 */
.lt-sort-float-exit-batch {
  position: relative;
  z-index: 26;
  pointer-events: none;
  transform-origin: center top;
  overflow: visible;
  will-change: translate, scale, opacity, height, min-height;
  animation:
    lt-sort-float-exit-batch var(--lt-exit-dur, 280ms) cubic-bezier(0.32, 0.08, 0.66, 0.96) var(--lt-exit-delay, 0ms) both,
    lt-sort-exit-fade var(--lt-exit-dur, 280ms) ease-in var(--lt-exit-delay, 0ms) both,
    lt-sort-exit-collapse var(--lt-exit-dur, 280ms) cubic-bezier(0.22, 1, 0.36, 1) var(--lt-exit-delay, 0ms) both;
}
@keyframes lt-sort-float-up {
  0% {
    translate: 0 var(--lt-float-dy, 0px);
  }
  100% {
    translate: 0 0;
  }
}
@keyframes lt-sort-float-lift {
  0%, 100% {
    scale: 1;
  }
  34% {
    scale: 1.008;
  }
}
@keyframes lt-sort-tilt-up {
  0% {
    rotate: 0deg;
  }
  26% {
    rotate: var(--lt-float-tilt, 3.2deg);
  }
  68% {
    rotate: calc(var(--lt-float-tilt, 3.2deg) * -0.22);
  }
  100% {
    rotate: 0deg;
  }
}
@keyframes lt-sort-tilt-down {
  0% {
    rotate: 0deg;
  }
  28% {
    rotate: var(--lt-float-tilt, -2.1deg);
  }
  70% {
    rotate: calc(var(--lt-float-tilt, -2.1deg) * -0.18);
  }
  100% {
    rotate: 0deg;
  }
}
@keyframes lt-sort-float-glow {
  0% {
    box-shadow:
      0 1px 4px -2px rgba(0, 0, 0, 0.06),
      inset 0 0 0 1px color-mix(in srgb, var(--lt-primary) 7%, transparent);
  }
  30% {
    box-shadow:
      0 5px 14px -7px color-mix(in srgb, var(--lt-primary) 11%, rgba(0, 0, 0, 0.16)),
      inset 0 0 0 1px color-mix(in srgb, var(--lt-primary) 14%, transparent);
  }
  100% {
    box-shadow:
      0 0 0 0 transparent,
      inset 0 0 0 0 transparent;
  }
}
@keyframes lt-sort-float-surface {
  0% {
    background-color: color-mix(in srgb, var(--sidebar, var(--background, var(--lt-popup-bg))) 88%, transparent);
  }
  72% {
    background-color: color-mix(in srgb, var(--sidebar, var(--background, var(--lt-popup-bg))) 78%, transparent);
  }
  100% {
    background-color: transparent;
  }
}
@keyframes lt-sort-shift {
  0% {
    translate: 0 var(--lt-float-dy, 0px);
  }
  100% {
    translate: 0 0;
  }
}
@keyframes lt-sort-float-enter {
  0% {
    translate: 0 var(--lt-float-dy, 24px);
  }
  100% {
    translate: 0 0;
  }
}
@keyframes lt-sort-float-fade {
  0% {
    opacity: 0;
  }
  35% {
    opacity: 1;
  }
  100% {
    opacity: 1;
  }
}
@keyframes lt-sort-float-exit {
  0% {
    translate: 0 0;
    scale: 1;
  }
  20% {
    translate: 4px 1px;
    scale: 1.004;
  }
  100% {
    translate: 7px 28px;
    scale: 0.985;
  }
}
@keyframes lt-sort-float-exit-batch {
  0% {
    translate: 0 0;
    scale: 1;
  }
  100% {
    translate: 0 14px;
    scale: 0.97;
  }
}
@keyframes lt-sort-tilt-exit {
  0% {
    rotate: 0deg;
  }
  26% {
    rotate: var(--lt-float-tilt, 1.8deg);
  }
  100% {
    rotate: calc(var(--lt-float-tilt, 1.8deg) * 1.65);
  }
}
@keyframes lt-sort-exit-fade {
  0% {
    opacity: 1;
  }
  24% {
    opacity: 0.94;
  }
  100% {
    opacity: 0;
  }
}
@keyframes lt-sort-exit-collapse {
  0%, 48% {
    height: var(--lt-exit-h, 28px);
    min-height: var(--lt-exit-h, 28px);
  }
  100% {
    height: 0px;
    min-height: 0px;
  }
}

.lt-row-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--lt-fg-secondary);
  font: inherit;
  font-size: 12.5px;
  line-height: 1.35;
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: var(--lt-row-h);
  padding: 3px 8px 3px 6px;
  border-radius: var(--lt-radius-md);
  cursor: pointer;
  text-align: left;
  min-width: 0;
  position: relative;
  z-index: 1;
}
.lt-row-space .lt-row-btn,
.lt-row-project .lt-row-btn,
.lt-row-topic .lt-row-btn {
  color: var(--lt-fg-muted);
}
.lt-row-space:hover .lt-row-btn,
.lt-row-space[data-menu-open="1"] .lt-row-btn,
.lt-row-space[data-graph-active="1"] .lt-row-btn,
.lt-row-project:hover .lt-row-btn,
.lt-row-project[data-menu-open="1"] .lt-row-btn,
.lt-row-project[data-graph-active="1"] .lt-row-btn,
.lt-row-topic:hover .lt-row-btn,
.lt-row-topic[data-menu-open="1"] .lt-row-btn {
  color: var(--lt-fg-secondary);
}
.lt-row-conv:hover .lt-row-btn,
.lt-row-conv[data-menu-open="1"] .lt-row-btn,
.lt-row[data-selected="1"] .lt-row-btn {
  color: var(--lt-fg);
}

.lt-row-space .lt-row-btn {
  font-weight: 600;
  font-size: 12.5px;
}
.lt-row-project .lt-row-btn {
  font-weight: 550;
  font-size: 12.5px;
}
.lt-row-topic .lt-row-btn {
  font-weight: 500;
  font-size: 12.5px;
}
.lt-row-conv .lt-row-btn,
.lt-row-conv-exit .lt-row-btn {
  font-weight: 400;
  font-size: 12.5px;
}
.lt-row[data-unread="1"] .lt-row-title,
.lt-row[data-unread="1"] .lt-inline-input {
  font-weight: 600;
  color: var(--lt-fg);
}

.lt-chev {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  color: var(--lt-fg-muted);
  transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1), color 110ms ease, opacity 130ms ease;
}
.lt-chev[data-expanded="1"] {
  transform: rotate(90deg);
}

/* 标题 + 右侧内联下拉箭头组合（L0 与原生保持一致；关闭左侧下拉图标时 L1 空间与 L3 主题同步） */
.lt-title-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 1 1 auto;
  min-width: 0;
}
.lt-title-group > .lt-row-title {
  flex: 0 1 auto;
}

/* L0 根分区下拉箭头：始终位于标题右侧，展开时仅悬停显示，收起时常显 */
.lt-section-head .lt-chev-inline[data-expanded="1"] {
  opacity: 0;
}
.lt-section-head:hover .lt-chev-inline,
.lt-section-head:has(:focus-visible) .lt-chev-inline,
.lt-section-head .lt-chev-inline[data-expanded="0"] {
  opacity: 1;
}

/* L1 空间 / L2 工作区 / L3 主题下拉箭头显示模式 */
.lt-row .lt-chev-inline {
  display: none;
}
[data-lattice-disclosure="0"] .lt-chev-left {
  display: none;
}
[data-lattice-disclosure="0"] .lt-row-space .lt-chev-inline,
[data-lattice-disclosure="0"] .lt-row-topic .lt-chev-inline {
  display: inline-flex;
}
[data-lattice-disclosure="0"] .lt-row-space .lt-chev-inline[data-expanded="1"],
[data-lattice-disclosure="0"] .lt-row-topic .lt-chev-inline[data-expanded="1"] {
  opacity: 0;
}
[data-lattice-disclosure="0"] .lt-row-space:hover .lt-chev-inline,
[data-lattice-disclosure="0"] .lt-row-space:has(:focus-visible) .lt-chev-inline,
[data-lattice-disclosure="0"] .lt-row-space[data-menu-open="1"] .lt-chev-inline,
[data-lattice-disclosure="0"] .lt-row-space[data-graph-active="1"] .lt-chev-inline,
[data-lattice-disclosure="0"] .lt-row-space .lt-chev-inline[data-expanded="0"],
[data-lattice-disclosure="0"] .lt-row-topic:hover .lt-chev-inline,
[data-lattice-disclosure="0"] .lt-row-topic:has(:focus-visible) .lt-chev-inline,
[data-lattice-disclosure="0"] .lt-row-topic[data-menu-open="1"] .lt-chev-inline,
[data-lattice-disclosure="0"] .lt-row-topic .lt-chev-inline[data-expanded="0"] {
  opacity: 1;
}

/* 显示计数关闭时隐藏 L0/L1/L2/L3 的所有计数 */
[data-lattice-counts="0"] .lt-section-count,
[data-lattice-counts="0"] .lt-row-count {
  display: none !important;
}

/* 仅在折叠态显示内容计数，展开态隐藏以降低视觉噪音 */
.lt-section-toggle[aria-expanded="true"] .lt-section-count,
.lt-row-btn[aria-expanded="true"] .lt-row-count {
  display: none !important;
}

/* 内容计数与未读 / 错误 / 等待中提示点同时存在时，隐藏内容计数做出避让 */
.lt-row[data-lt-has-dot="1"] .lt-row-count,
.lt-row:has(> .lt-row-btn > .lt-row-meta .lt-glow-dot) .lt-row-count,
.lt-section-head[data-lt-has-dot="1"] .lt-section-count,
.lt-section-head:has(> .lt-row-meta .lt-glow-dot) .lt-section-count {
  display: none !important;
}

.lt-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  color: var(--lt-fg-muted);
}
.lt-row:hover .lt-icon {
  color: var(--lt-fg-secondary);
}

/* 局部标记 Stick 占位图标（位于标题前方，随用户配色方案呈现渐变） */
.lt-stick-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 13px;
  height: 13px;
  flex-shrink: 0;
  color: var(--lt-stick-c2, var(--lt-primary));
  opacity: 0.96;
}
.lt-stick-stop-1 {
  stop-color: var(--lt-stick-c1, var(--lt-shine-c1));
}
.lt-stick-stop-2 {
  stop-color: var(--lt-stick-c2, var(--lt-shine-indigo));
}
.lt-stick-stop-3 {
  stop-color: var(--lt-stick-c3, var(--lt-shine-red));
}

.lt-row-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lt-row-meta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
  margin-left: 4px;
  font-size: 11px;
  color: color-mix(in srgb, var(--lt-fg) 60%, transparent);
  font-variant-numeric: tabular-nums;
}

.lt-row-actions {
  position: absolute;
  right: 1.5px;
  top: 50%;
  transform: translateY(-50%);
  height: calc(100% - 3px);
  display: inline-flex;
  align-items: center;
  gap: 2px;
  opacity: 0;
  pointer-events: none;
  z-index: 3;
  padding: 0 3px 0 28px;
  background:
    linear-gradient(
      to left,
      var(--lt-surface-hover) 0%,
      var(--lt-surface-hover) calc(100% - 28px),
      color-mix(in srgb, var(--lt-surface-hover) 62%, transparent) calc(100% - 14px),
      transparent 100%
    ),
    linear-gradient(
      to left,
      var(--lt-surface-solid) 0%,
      var(--lt-surface-solid) calc(100% - 28px),
      color-mix(in srgb, var(--lt-surface-solid) 62%, transparent) calc(100% - 14px),
      transparent 100%
    );
  border-radius: 0 calc(var(--lt-radius-md) - 1.5px) calc(var(--lt-radius-md) - 1.5px) 0;
  transition: opacity 110ms ease;
}
.lt-row[data-selected="1"] .lt-row-actions {
  background:
    linear-gradient(
      to left,
      var(--lt-surface-active) 0%,
      var(--lt-surface-active) calc(100% - 28px),
      color-mix(in srgb, var(--lt-surface-active) 62%, transparent) calc(100% - 14px),
      transparent 100%
    ),
    linear-gradient(
      to left,
      var(--lt-surface-solid) 0%,
      var(--lt-surface-solid) calc(100% - 28px),
      color-mix(in srgb, var(--lt-surface-solid) 62%, transparent) calc(100% - 14px),
      transparent 100%
    );
}
.lt-row:hover .lt-row-actions,
.lt-row:has(:focus-visible) .lt-row-actions,
.lt-row[data-menu-open="1"] .lt-row-actions,
.lt-row[data-graph-active="1"] .lt-row-actions {
  opacity: 1;
  pointer-events: auto;
}
.lt-row[data-graph-active="1"] .lt-icon-btn[data-graph-trigger="1"] {
  color: var(--lt-shine-c1, #48c6ef);
}
.lt-row:hover .lt-row-meta,
.lt-row:has(:focus-visible) .lt-row-meta,
.lt-row[data-menu-open="1"] .lt-row-meta,
.lt-row[data-graph-active="1"] .lt-row-meta {
  opacity: 0;
}
.lt-row[data-no-actions="1"] .lt-row-actions {
  display: none;
}
.lt-row[data-no-actions="1"]:hover .lt-row-meta,
.lt-row[data-no-actions="1"]:has(:focus-visible) .lt-row-meta {
  opacity: 1;
}
.lt-row[data-editing="1"] .lt-row-btn,
.lt-row[data-editing="1"] .lt-row-actions {
  display: none;
}

:where(.lt-icon-btn) {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--lt-fg-muted);
  width: 22px;
  height: 22px;
  padding: 0;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 110ms ease, color 110ms ease;
}
.lt-icon-btn {
  width: 22px;
  height: 22px;
  padding: 0;
  flex-shrink: 0;
}
:where(.lt-icon-btn:hover) {
  background: color-mix(in srgb, var(--lt-fg) 10%, transparent);
  color: var(--lt-fg);
}
.lt-icon-btn:focus-visible {
  outline: 2px solid var(--lt-primary);
  outline-offset: 1px;
}

/* === 内描边 Magic UI Shine Border（进行中 Running，GPU 合成层旋转，防侧边栏 overflow:hidden 裁切） === */
.lt-shine-ring {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1.5px;
  pointer-events: none;
  z-index: 2;
  overflow: hidden;
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
}
.lt-row[data-selected="1"] > .lt-shine-ring.is-entering:not(.is-exiting) {
  animation: lt-shine-enter-from-left 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.lt-shine-ring.is-exiting {
  animation: lt-shine-exit-right 460ms cubic-bezier(0.32, 0.04, 0.22, 1) forwards;
}
.lt-shine-ring-rotor {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 160%;
  aspect-ratio: 1 / 1;
  margin-left: -80%;
  margin-top: -80%;
  background-image: conic-gradient(
    var(--lt-shine-c1) 0deg,
    var(--lt-shine-c2) calc((216deg - 136deg * var(--lt-shine-heat, 0)) * 0.5),
    var(--lt-shine-blue) calc(216deg - 136deg * var(--lt-shine-heat, 0)),
    var(--lt-shine-indigo) calc(234deg - 136deg * var(--lt-shine-heat, 0)),
    var(--lt-shine-violet) calc(252deg - 136deg * var(--lt-shine-heat, 0)),
    var(--lt-shine-magenta) calc(268deg - 136deg * var(--lt-shine-heat, 0)),
    color-mix(in srgb, var(--lt-shine-red) calc(var(--lt-shine-heat, 0) * 100%), var(--lt-shine-magenta))
      calc(268deg - 136deg * var(--lt-shine-heat, 0) + (44deg + 136deg * var(--lt-shine-heat, 0)) * 0.45),
    var(--lt-shine-magenta) 312deg,
    var(--lt-shine-violet) 328deg,
    var(--lt-shine-blue) 344deg,
    var(--lt-shine-c1) 360deg
  );
  will-change: transform;
  animation: lt-rotor-spin var(--lt-shine-duration, 8.6s) cubic-bezier(0.45, 0.42, 0.55, 0.58) var(--lt-shine-delay, 0s) infinite;
}
/* 等待中 / 错误：统一使用提醒色相邻色系自动渐变流光，动效与进行中一致 */
.lt-shine-ring[data-tone="alert"] > .lt-shine-ring-rotor {
  background-image: conic-gradient(
    var(--lt-alert-c2) 0deg,
    var(--lt-alert-c1) 60deg,
    var(--lt-alert-c4) 120deg,
    var(--lt-alert-c1) 180deg,
    var(--lt-alert-c2) 240deg,
    var(--lt-alert-c3) 300deg,
    var(--lt-alert-c2) 360deg
  );
}
@keyframes lt-rotor-spin {
  from { transform: scaleY(0.24) rotate(0deg); }
  to { transform: scaleY(0.24) rotate(360deg); }
}
@keyframes lt-shine-enter-from-left {
  0% {
    clip-path: inset(0 80% 0 0 round 8px);
    opacity: 0.45;
  }
  100% {
    clip-path: inset(0 0 0 0 round 8px);
    opacity: 1;
  }
}
@keyframes lt-shine-exit-right {
  0% {
    clip-path: inset(0 0 0 0 round 8px);
    opacity: 1;
  }
  72% {
    clip-path: inset(0 0 0 92% round 8px);
    opacity: 0.95;
  }
  100% {
    clip-path: inset(26% 6px 26% calc(100% - 14px) round 999px);
    opacity: 0;
  }
}

/* 未读与等待/错误提醒圆点：Magic UI Aurora Text 极光流动圆点 */
.lt-glow-dot {
  position: relative;
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  flex-shrink: 0;
  isolation: isolate;
  background-image: linear-gradient(
    135deg,
    var(--lt-aurora-c1),
    var(--lt-aurora-c2),
    var(--lt-aurora-c3),
    var(--lt-aurora-c4),
    var(--lt-aurora-c1)
  );
  background-size: 280% 280%;
  background-position: 0% 50%;
  animation: lt-aurora-shift 4.5s ease-in-out infinite;
}
.lt-glow-dot::after {
  content: "";
  position: absolute;
  inset: -2px;
  border-radius: inherit;
  background: inherit;
  background-size: inherit;
  background-position: inherit;
  filter: blur(3px);
  opacity: 0.72;
  z-index: -1;
  pointer-events: none;
  animation: inherit;
}
/* 等待中 / 错误统一使用提醒色相邻色系自动渐变，样式与未读极光圆点一致 */
.lt-glow-dot[data-tone="alert"],
.lt-glow-dot[data-tone="waiting"],
.lt-glow-dot[data-tone="error"] {
  background-image: linear-gradient(
    135deg,
    var(--lt-alert-c1),
    var(--lt-alert-c2),
    var(--lt-alert-c3),
    var(--lt-alert-c4),
    var(--lt-alert-c1)
  );
}
.lt-glow-dot.is-converging {
  animation:
    lt-aurora-shift 4.5s ease-in-out infinite,
    lt-dot-converge-in 480ms cubic-bezier(0.22, 1, 0.36, 1) 1;
}

/* 运行中会话行内「停止会话」流光图标 */
.lt-stop-btn {
  opacity: 0.96;
}
.lt-stop-btn:hover {
  opacity: 1;
}
.lt-stop-flow-icon {
  display: inline-block;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  background-image: linear-gradient(
    135deg,
    var(--lt-shine-c1),
    var(--lt-shine-blue),
    var(--lt-shine-indigo),
    var(--lt-shine-violet),
    var(--lt-shine-magenta),
    var(--lt-shine-red),
    var(--lt-shine-c1)
  );
  background-size: 280% 280%;
  background-position: 0% 50%;
  animation: lt-aurora-shift 4.2s ease-in-out infinite;
  -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23000' d='M8,16h8V8H8v8Zm4,6q-2.07,0-3.9-0.79q-1.82-0.79-3.17-2.14Q3.58,17.73 2.79,15.9T2,12Q2,9.92 2.79,8.1Q3.58,6.27 4.93,4.93Q6.28,3.57 8.1,2.79Q9.93,2 12,2t3.9,0.79t3.17,2.14q1.35,1.35 2.14,3.17Q22,9.92 22,12t-0.79,3.9t-2.14,3.17q-1.35,1.35-3.17,2.14T12,22Zm0-2q3.35,0 5.68-2.32T20,12T17.68,6.32T12,4T6.33,6.32T4,12t2.33,5.68T12,20Zm0-8Z'/%3E%3C/svg%3E");
  -webkit-mask-repeat: no-repeat;
  -webkit-mask-position: center;
  -webkit-mask-size: contain;
  mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23000' d='M8,16h8V8H8v8Zm4,6q-2.07,0-3.9-0.79q-1.82-0.79-3.17-2.14Q3.58,17.73 2.79,15.9T2,12Q2,9.92 2.79,8.1Q3.58,6.27 4.93,4.93Q6.28,3.57 8.1,2.79Q9.93,2 12,2t3.9,0.79t3.17,2.14q1.35,1.35 2.14,3.17Q22,9.92 22,12t-0.79,3.9t-2.14,3.17q-1.35,1.35-3.17,2.14T12,22Zm0-2q3.35,0 5.68-2.32T20,12T17.68,6.32T12,4T6.33,6.32T4,12t2.33,5.68T12,20Zm0-8Z'/%3E%3C/svg%3E");
  mask-repeat: no-repeat;
  mask-position: center;
  mask-size: contain;
  will-change: background-position;
}
[data-lattice-spacing="compact"] .lt-stop-flow-icon {
  width: 14px !important;
  height: 14px !important;
}
@keyframes lt-aurora-shift {
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
}
@keyframes lt-dot-converge-in {
  0%, 42% { transform: scale(0.15); opacity: 0; }
  74% { transform: scale(1.45); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes lt-dot-breathe {
  0%, 100% { transform: scale(1); opacity: 0.92; }
  50% { transform: scale(1.2); opacity: 1; }
}

/* 省电模式失焦或隐藏 / 离屏 / prefers-reduced-motion 自动暂停动效 */
html[data-lattice-motion-paused="1"] .lt-shine-ring-rotor,
html[data-lattice-motion-paused="1"] .lt-glow-dot,
html[data-lattice-motion-paused="1"] .lt-glow-dot::after,
html[data-lattice-motion-paused="1"] .lt-stop-flow-icon,
html[data-lattice-motion-paused="1"] .lt-offscreen-ring-rotor,
html[data-lattice-motion-paused="1"] .lt-offscreen-ring-glow,
html[data-lattice-motion-paused="1"] .lt-offscreen-dot,
html[data-lattice-motion-paused="1"] .lt-offscreen-dot::after,
html[data-lattice-motion-paused="1"] .lt-offscreen-arrow,
[data-lattice-offscreen="1"] .lt-shine-ring-rotor,
[data-lattice-offscreen="1"] .lt-glow-dot,
[data-lattice-offscreen="1"] .lt-glow-dot::after,
[data-lattice-offscreen="1"] .lt-stop-flow-icon {
  animation-play-state: paused !important;
}
html[data-lattice-motion-paused="1"] .lt-sort-float-up,
html[data-lattice-motion-paused="1"] .lt-node.lt-sort-float-up > .lt-row,
html[data-lattice-motion-paused="1"] .lt-sort-shift,
html[data-lattice-motion-paused="1"] .lt-sort-float-enter,
html[data-lattice-motion-paused="1"] .lt-sort-float-exit,
html[data-lattice-motion-paused="1"] .lt-sort-float-exit-batch,
html[data-lattice-motion-paused="1"] .lt-empty-dia-text.is-revealing,
html[data-lattice-motion-paused="1"] .lt-offscreen-pill.is-pulse {
  animation: none !important;
}
@media (prefers-reduced-motion: reduce) {
  .lt-shine-ring.is-entering,
  .lt-shine-ring.is-exiting,
  .lt-shine-ring-rotor,
  .lt-glow-dot,
  .lt-glow-dot::after,
  .lt-stop-flow-icon,
  .lt-offscreen-ring,
  .lt-offscreen-ring-rotor,
  .lt-offscreen-ring-glow,
  .lt-offscreen-dot,
  .lt-offscreen-dot::after,
  .lt-offscreen-arrow,
  .lt-offscreen-pill.is-pulse,
  .lt-row[data-locate-flash="1"],
  .lt-locate-sweep,
  .lt-locate-sweep::before,
  .lt-sort-float-up,
  .lt-node.lt-sort-float-up > .lt-row,
  .lt-sort-shift,
  .lt-sort-float-enter,
  .lt-sort-float-exit,
  .lt-sort-float-exit-batch,
  .lt-empty-dia-text.is-revealing {
    animation: none !important;
  }
  .lt-active-root .lt-empty-dia-text.is-revealing {
    background: none !important;
    color: color-mix(in srgb, var(--lt-fg-muted) 78%, transparent) !important;
    -webkit-text-fill-color: currentColor !important;
  }
  .lt-chev, .lt-row, .lt-row-actions, .lt-icon-btn, .lt-offscreen-edge, .lt-offscreen-pill {
    transition: none !important;
  }
}

/* === 空状态与 +N 更多 === */
.lt-empty {
  padding: 4px 10px;
  font-size: 11.5px;
  color: var(--lt-fg-muted);
  opacity: 0.72;
  font-style: italic;
}

.lt-more-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--lt-fg-muted);
  font: inherit;
  font-size: 11.5px;
  padding: 4px 8px;
  border-radius: var(--lt-radius-sm);
  cursor: pointer;
  text-align: left;
  width: 100%;
}
.lt-more-btn:hover {
  color: var(--lt-fg);
  background: var(--lt-surface-hover);
}

/* 行内原地编辑输入框（与 .lt-row-btn 保持完全一致的排版与高度，无底色无边框无缩放） */
.lt-inline-edit {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: var(--lt-row-h);
  padding: 3px 8px 3px 6px;
  border-radius: var(--lt-radius-md);
  color: var(--lt-fg);
  font: inherit;
  font-size: 12.5px;
  line-height: 1.35;
  font-weight: 400;
  min-width: 0;
  position: relative;
  z-index: 1;
}
.lt-inline-edit .lt-inline-input {
  appearance: none;
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
  height: auto;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: inherit;
  line-height: inherit;
  font-weight: inherit;
  letter-spacing: inherit;
  outline: none;
  box-shadow: none;
  caret-color: var(--lt-fg);
}
.lt-inline-edit .lt-inline-input:focus,
.lt-inline-edit .lt-inline-input:focus-visible {
  border: none;
  background: transparent;
  outline: none;
  box-shadow: none;
}

/* === 拖拽交互视觉反馈 === */
.lt-row[data-dragging="1"],
.lt-node[data-dragging-branch="1"] {
  opacity: 0.36;
  transition: opacity 140ms ease;
}
.lt-row[data-drop-pos="inside"] {
  background: color-mix(in srgb, var(--lt-primary) 16%, transparent) !important;
  box-shadow: inset 0 0 0 1.5px var(--lt-primary);
}
.lt-row[data-drop-pos="before"]::before,
.lt-row[data-drop-pos="after"]::after {
  content: "";
  position: absolute;
  left: 6px;
  right: 6px;
  height: 2px;
  border-radius: 999px;
  background: var(--lt-primary);
  box-shadow: 0 0 8px color-mix(in srgb, var(--lt-primary) 55%, transparent);
  z-index: 10;
  pointer-events: none;
}
.lt-row[data-drop-pos="before"]::before { top: -5px; }
.lt-row[data-drop-pos="after"]::after { bottom: -5px; }

/* 方案 A：轻量同级呼吸空槽让位（纯视觉 translate，不修改真实 DOM 顺序） */
.lt-drop-displaced {
  translate: 0 var(--lt-drop-shift, 0px);
  transition: translate 190ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: translate;
}
.lt-drop-displaced.is-resetting {
  translate: 0 0;
  transition: translate 170ms cubic-bezier(0.22, 1, 0.36, 1);
}

.lt-row[data-drop-pos="outdent"] {
  box-shadow: inset 3px 0 0 0 var(--lt-primary);
  background: color-mix(in srgb, var(--lt-primary) 10%, transparent) !important;
}

.lt-row[data-drop-invalid="1"] {
  background: color-mix(in srgb, var(--lt-danger) 14%, transparent) !important;
  box-shadow: inset 0 0 0 1.5px var(--lt-danger) !important;
  cursor: not-allowed !important;
}

.lt-drag-ghost {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 2147483644;
  pointer-events: none;
  will-change: transform, opacity;
  opacity: 0.92;
  transition: opacity 150ms cubic-bezier(0.22, 1, 0.36, 1);
}
.lt-drag-ghost.is-settling {
  opacity: 0;
  transition:
    transform 170ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 150ms ease-out;
}
.lt-drag-card-shell {
  position: relative;
  width: 100%;
  border-radius: var(--lt-native-menu-radius, 10px);
  background: color-mix(in srgb, var(--lt-popup-bg) 92%, transparent);
  border: var(--lt-native-menu-border, 1px solid var(--lt-popup-border));
  box-shadow:
    0 12px 28px -10px light-dark(rgba(10, 10, 12, 0.16), rgba(0, 0, 0, 0.44)),
    0 3px 8px -2px light-dark(rgba(10, 10, 12, 0.08), rgba(0, 0, 0, 0.24)),
    inset 0 1px 0 0 var(--lt-shadow-inset);
  backdrop-filter: var(--lt-native-menu-blur, blur(18px) saturate(1.4));
  color: var(--lt-fg);
  padding: 2px 4px;
  overflow: hidden;
  transition: border-color 120ms ease, box-shadow 120ms ease;
}
.lt-drag-ghost[data-invalid="1"] .lt-drag-card-shell {
  border-color: color-mix(in srgb, var(--lt-danger) 75%, transparent);
  box-shadow:
    0 10px 24px -10px color-mix(in srgb, var(--lt-danger) 28%, rgba(0, 0, 0, 0.26)),
    inset 0 0 0 1px color-mix(in srgb, var(--lt-danger) 24%, transparent);
}
.lt-drag-card-body {
  position: relative;
  width: 100%;
  pointer-events: none;
}
.lt-drag-card-body.is-expanded {
  max-height: 176px;
  overflow: hidden;
}
.lt-drag-card-body.is-clipped {
  -webkit-mask-image: linear-gradient(to bottom, #000 66%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 66%, transparent 100%);
}
.lt-drag-card-body .lt-row {
  background: transparent;
}
.lt-drag-card-body .lt-row-actions,
.lt-drag-card-body .lt-shine-ring {
  display: none !important;
}
.lt-drag-card-fallback {
  padding: 5px 8px;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lt-drag-card-badge {
  position: absolute;
  right: 8px;
  bottom: 6px;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--lt-fg);
  background: color-mix(in srgb, var(--lt-popup-bg) 94%, var(--lt-primary) 10%);
  border: 1px solid color-mix(in srgb, var(--lt-primary) 26%, var(--lt-popup-border));
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.16);
}
.lt-drag-card-hint {
  margin-top: 5px;
  padding: 4px 8px;
  border-radius: var(--lt-radius-sm);
  background: color-mix(in srgb, var(--lt-danger) 16%, var(--lt-popup-bg));
  border: 1px solid color-mix(in srgb, var(--lt-danger) 48%, transparent);
  color: var(--lt-danger);
  font-size: 11.5px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 6px 16px -6px rgba(0, 0, 0, 0.25);
}
.lt-drag-card-hint[hidden] {
  display: none !important;
}
@media (prefers-reduced-motion: reduce) {
  .lt-drag-ghost,
  .lt-drag-ghost.is-settling,
  .lt-drop-displaced,
  .lt-drop-displaced.is-resetting {
    transition: none !important;
  }
}

/* === 弹出菜单与二级菜单（复用宿主原生 .agy-overlay/.agy-overlay-item/[role="separator"] 类，零权重 :where() 兜底 + 动态采样对齐） === */
.lt-popup {
  position: fixed;
  z-index: 2147483640;
  width: max-content;
  max-width: min(360px, calc(100vw - 16px));
  box-sizing: border-box;
  isolation: isolate;
}
.lt-popup-sub {
  z-index: 2147483641;
  transition: transform 90ms cubic-bezier(0.2, 0, 0, 1);
}
.lt-popup-sub[data-parent-pressed="1"] {
  transform: translateX(-2px);
}
.lt-popup-sub[data-lt-side="left"][data-parent-pressed="1"] {
  transform: translateX(2px);
}
:where(.lt-popup) {
  min-width: var(--lt-native-menu-min-w, 180px);
  padding: var(--lt-native-menu-pad, 5px);
  border-radius: var(--lt-native-menu-radius, 10px);
  background-color: var(--lt-native-menu-bg, var(--lt-popup-bg));
  border: var(--lt-native-menu-border, 1px solid var(--lt-popup-border));
  box-shadow: var(--lt-native-menu-shadow, var(--lt-popup-shadow));
  backdrop-filter: var(--lt-native-menu-blur, blur(20px) saturate(1.6));
  color: var(--lt-fg);
  font-family: var(--font-sans, inherit);
  font-size: var(--lt-native-menu-font-size, 14px);
  display: flex;
  flex-direction: column;
  gap: var(--lt-native-menu-gap, 1px);
  outline: none;
  user-select: none;
}

:where(.lt-popup-item) {
  appearance: none;
  border: 0;
  margin: 0;
  background: transparent;
  color: var(--lt-native-item-color, var(--lt-fg-secondary));
  font: inherit;
  font-size: var(--lt-native-item-font-size, 13px);
  line-height: var(--lt-native-item-line-height, 18.57px);
  font-weight: var(--lt-native-item-font-weight, 400);
  width: 100%;
  min-height: var(--lt-native-item-min-h, 30px);
  padding: var(--lt-native-item-pad, 4px 9px);
  border-radius: var(--lt-native-item-radius, 8px);
  display: flex;
  align-items: center;
  gap: var(--lt-native-item-gap, 8px);
  text-align: left;
  cursor: pointer;
  outline: none;
  user-select: none;
  box-sizing: border-box;
  transition: background-color 110ms ease, color 110ms ease, transform 90ms cubic-bezier(0.2, 0, 0, 1);
}
:where(.lt-popup-item:not([aria-disabled="true"]):active),
:where(.lt-popup-item[data-pressed="1"]:not([aria-disabled="true"])) {
  transform: scale(0.98);
}
:where(.lt-popup-item:hover:not([aria-disabled="true"])),
:where(.lt-popup-item:focus-visible:not([aria-disabled="true"])),
:where(.lt-popup-item[data-highlighted]:not([aria-disabled="true"])) {
  background: var(--secondary, var(--lt-surface-hover));
  color: var(--lt-fg);
  outline: none;
}
.lt-popup-item.is-danger {
  color: var(--destructive, var(--lt-danger));
}
.lt-popup-item.is-danger:hover:not([aria-disabled="true"]),
.lt-popup-item.is-danger:focus-visible:not([aria-disabled="true"]),
.lt-popup-item.is-danger[data-highlighted]:not([aria-disabled="true"]) {
  color: var(--destructive, var(--lt-danger));
  background: color-mix(in srgb, var(--destructive, var(--lt-danger)) 12%, transparent);
}
.lt-popup-item[aria-disabled="true"],
.lt-popup-item[data-disabled] {
  opacity: 0.45;
  cursor: not-allowed;
}
.lt-popup-icon {
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: inherit;
  opacity: 0.9;
}
.lt-popup-item:hover .lt-popup-icon,
.lt-popup-item[data-highlighted] .lt-popup-icon {
  opacity: 1;
}
.lt-popup-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lt-popup-hint {
  margin-left: auto;
  padding-left: 8px;
  display: inline-flex;
  align-items: center;
  opacity: 0.65;
  flex-shrink: 0;
}
.lt-popup-shortcut {
  margin-left: auto;
  padding-left: 16px;
  font-size: 11.5px;
  line-height: 1;
  color: var(--lt-fg-muted);
  white-space: nowrap;
  flex-shrink: 0;
  letter-spacing: 0.01em;
}
.lt-popup-item.is-switch {
  gap: 16px;
}
.lt-popup-switch {
  margin-left: auto;
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 28px;
  height: 16px;
  padding: 2px;
  border-radius: 999px;
  background: light-dark(rgba(15, 23, 42, 0.2), rgba(255, 255, 255, 0.22));
  transition: background-color 140ms ease;
  flex-shrink: 0;
  box-sizing: border-box;
}
.lt-popup-switch[data-checked="1"] {
  background: var(--lt-primary, #669df6);
}
.lt-popup-switch-thumb {
  width: 12px;
  height: 12px;
  border-radius: 999px;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.24);
  transform: translateX(0);
  transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
}
.lt-popup-switch[data-checked="1"] .lt-popup-switch-thumb {
  transform: translateX(12px);
}
:where(.lt-popup-sep) {
  border: 0;
  padding: 0;
  height: var(--lt-native-sep-h, 1px);
  margin: var(--lt-native-sep-margin, 4px 8px);
  background-color: var(--lt-native-sep-bg, var(--lt-popup-border));
  background-image: var(--lt-native-sep-bg-img, none);
  flex-shrink: 0;
}
.lt-popup-empty {
  padding: 6px 10px;
  font-size: 12px;
  color: var(--lt-fg-muted);
}

/* === 会话右侧详情浮窗（挂接宿主原生 .agy-overlay.surface-glass + data-hover-card-popup） === */
@keyframes lt-hover-card-in {
  from {
    opacity: 0;
    transform: translate3d(-4px, 0, 0) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
  }
}
@keyframes lt-hover-card-in-left {
  from {
    opacity: 0;
    transform: translate3d(4px, 0, 0) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
  }
}
.lt-hover-card {
  position: fixed;
  z-index: 2147483639;
  pointer-events: none;
  box-sizing: border-box;
  isolation: isolate;
  transform-origin: left center;
  animation: lt-hover-card-in 150ms cubic-bezier(0.16, 1, 0.3, 1) both;
  will-change: opacity, transform;
}
.lt-hover-card[data-lt-side="left"] {
  transform-origin: right center;
  animation-name: lt-hover-card-in-left;
}
@media (prefers-reduced-motion: reduce) {
  .lt-hover-card {
    animation: none;
  }
}
:where(.lt-hover-card) {
  min-width: 200px;
  max-width: min(300px, calc(100vw - 24px));
  padding: 10px 12px;
  border-radius: var(--lt-native-menu-radius, 10px);
  background-color: var(--lt-native-menu-bg, var(--lt-popup-bg));
  border: var(--lt-native-menu-border, 1px solid var(--lt-popup-border));
  box-shadow: var(--lt-native-menu-shadow, var(--lt-popup-shadow));
  backdrop-filter: var(--lt-native-menu-blur, blur(20px) saturate(1.6));
  color: var(--lt-fg);
  font-family: var(--font-sans, inherit);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.lt-hover-card-title {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--lt-fg);
  word-break: break-word;
  overflow-wrap: anywhere;
}
.lt-hover-card-meta {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.lt-hover-card-row,
.lt-hover-card-time {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 1.35;
  color: var(--lt-fg-secondary);
  min-width: 0;
}
.lt-hover-card-time {
  color: var(--lt-fg-muted);
  font-size: 11.5px;
}
.lt-hover-card-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--lt-fg-muted);
}
.lt-hover-card-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* === 原生 <dialog> 模态确认框（遵循 Modern Web Guidance，挂接宿主原生 .agy-dialog） === */
dialog.lt-dialog {
  width: min(380px, calc(100vw - 32px));
  margin: auto;
  padding: 16px;
  outline: none;
}
:where(dialog.lt-dialog) {
  border: var(--lt-native-menu-border, 1px solid var(--lt-popup-border));
  border-radius: 14px;
  background: var(--lt-popup-bg);
  color: var(--lt-fg);
  font-family: var(--font-sans, inherit);
  box-shadow: var(--lt-popup-shadow);
}
dialog.lt-dialog:modal {
  overscroll-behavior: contain;
}
dialog.lt-dialog::backdrop {
  background: rgba(0, 0, 0, 0.48);
  overflow: hidden;
  overscroll-behavior: contain;
}
.lt-dialog-title {
  margin: 0 0 8px;
  font-size: 14.5px;
  font-weight: 650;
}
.lt-dialog-msg {
  margin: 0 0 12px;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--lt-fg-secondary);
}
.lt-dialog-list {
  margin: 0 0 12px;
  padding: 8px 10px 8px 24px;
  max-height: 130px;
  overflow-y: auto;
  border-radius: 8px;
  background: color-mix(in srgb, var(--lt-fg) 5%, transparent);
  font-size: 12px;
  color: var(--lt-fg);
}
.lt-dialog-label {
  display: block;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--lt-fg-muted);
}
.lt-dialog-input {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--lt-popup-border);
  background: var(--background, rgba(0, 0, 0, 0.22));
  color: var(--lt-fg);
  font: inherit;
  font-size: 13px;
  outline: none;
  box-shadow: none;
}
.lt-dialog-input:focus,
.lt-dialog-input:focus-visible {
  border-color: var(--lt-popup-border);
  outline: none;
  box-shadow: none;
}
.lt-dialog-err {
  min-height: 16px;
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--lt-danger);
}
.lt-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}
.lt-btn {
  appearance: none;
  height: 30px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--lt-popup-border);
  background: transparent;
  color: var(--lt-fg-secondary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
}
.lt-btn:hover:not(:disabled) {
  background: var(--lt-surface-hover);
  color: var(--lt-fg);
}
.lt-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.lt-btn-primary {
  border-color: transparent;
  background: var(--lt-primary);
  color: var(--lt-primary-fg);
}
.lt-btn-primary:hover:not(:disabled) {
  filter: brightness(1.08);
  background: var(--lt-primary);
  color: var(--lt-primary-fg);
}
.lt-btn-danger {
  border-color: color-mix(in srgb, var(--lt-danger) 42%, transparent);
  background: color-mix(in srgb, var(--lt-danger) 14%, transparent);
  color: var(--lt-danger);
}
.lt-btn-danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--lt-danger) 24%, transparent);
}

/* === Toast（挂接宿主原生 .agy-toast，零权重 :where() 兜底） === */
.lt-toast {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 2147483642;
  max-width: min(360px, calc(100vw - 32px));
  display: flex;
  align-items: center;
  gap: 10px;
}
:where(.lt-toast) {
  padding: 8px 12px;
  border-radius: var(--lt-native-menu-radius, 10px);
  background: var(--lt-popup-bg);
  border: var(--lt-native-menu-border, 1px solid var(--lt-popup-border));
  box-shadow: var(--lt-popup-shadow);
  backdrop-filter: var(--lt-native-menu-blur, blur(20px) saturate(1.6));
  color: var(--lt-fg);
  font-family: var(--font-sans, inherit);
  font-size: 12.5px;
}
.lt-toast-act {
  appearance: none;
  border: none;
  background: color-mix(in srgb, var(--lt-primary) 16%, transparent);
  color: var(--lt-primary);
  padding: 3px 8px;
  border-radius: 6px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

/* === 新会话页顶部工具栏 Topic 下拉选择器（置于 @layer base 兜底，避免覆盖宿主 Tailwind @layer utilities） === */
@layer base {
  :where(.lt-composer-topic-btn) {
    appearance: none;
    border: none;
    background: transparent;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 6px 4px 8px;
    border-radius: 9999px;
    min-width: 0;
    width: fit-content;
    color: inherit;
    font: inherit;
    cursor: pointer;
    user-select: none;
    transition: background-color 140ms ease, color 140ms ease;
  }
}
.lt-composer-topic-btn {
  max-width: 220px;
}
.lt-composer-topic-btn[data-menu-open="1"] {
  background: var(--lt-surface-hover);
}
.lt-composer-topic-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.lt-composer-topic-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  flex: 1 1 auto;
}
.lt-composer-topic-caret {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  margin-left: -2px;
  transform: rotate(90deg);
}

/* === 左侧栏图谱定位：一次性工作流光环绕一圈 === */
@keyframes lt-locate-shine-once-fade {
  0% { opacity: 0; }
  12% { opacity: 1; }
  82% { opacity: 1; }
  100% { opacity: 0; }
}
.lt-locate-shine-ring {
  pointer-events: none;
  position: absolute;
  inset: 0;
  border-radius: 8px;
  padding: 1.5px;
  overflow: hidden;
  z-index: 3;
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  animation: lt-locate-shine-once-fade 1.48s ease-out forwards;
}
.lt-locate-shine-ring > .lt-shine-ring-rotor {
  animation: lt-rotor-spin 1.45s cubic-bezier(0.35, 0.15, 0.25, 1) 1 forwards;
}

/* === 右侧晶格关系图谱全画布停靠抽屉 (CDP Dock Overlay & Aux Pane Embedded) === */
.lt-graph-drawer {
  position: fixed;
  right: 0;
  bottom: 0;
  top: 38px;
  width: 520px;
  z-index: 1200;
  display: block;
  overflow: hidden;
  background: color-mix(in srgb, var(--background, #11131a) 96%, transparent);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  color: var(--foreground, #e5e7eb);
  border-top: none;
  border-left: 1px solid var(--border, rgba(148, 163, 184, 0.2));
  box-shadow: none;
  font-family: inherit;
  user-select: none;
  opacity: 0;
  transform: translate3d(32px, 0, 0);
  pointer-events: none;
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease;
}
.lt-graph-drawer.is-open {
  opacity: 1;
  transform: translate3d(0, 0, 0);
  pointer-events: auto;
}
.lt-graph-drawer.is-resizing {
  transition: none;
}
.lt-graph-drawer.is-embedded {
  position: fixed;
  inset: 0;
  top: 0 !important;
  width: 100% !important;
  border-left: none;
  opacity: 1;
  transform: none;
  pointer-events: auto;
  transition: none;
}
.lt-graph-resize {
  position: absolute;
  left: -3px;
  top: 0;
  bottom: 0;
  width: 6px;
  cursor: ew-resize;
  z-index: 25;
}
.lt-graph-resize:hover {
  background: color-mix(in srgb, var(--lt-shine-c1, #48c6ef) 45%, transparent);
}
.lt-graph-canvas-wrap {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.lt-graph-canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.lt-graph-empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  color: var(--muted-foreground, #94a3b8);
  pointer-events: none;
}

/* 悬浮左上角标题（无分隔线） */
.lt-graph-float-tl {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 112px;
  z-index: 15;
  display: flex;
  align-items: center;
  gap: 6px;
  pointer-events: none;
}
.lt-graph-float-tl > * {
  pointer-events: auto;
}
.lt-graph-title-crumb {
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--foreground, #e5e7eb);
  opacity: 0.88;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  pointer-events: none;
}

/* 悬浮右上角工具按键 */
.lt-graph-float-tr {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 15;
  display: flex;
  align-items: center;
  gap: 3px;
}

/* 右侧竖排功能性图标入口 */
.lt-graph-right-rail {
  position: absolute;
  top: 46px;
  right: 10px;
  z-index: 15;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 4px 3px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--card, #181c27) 72%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid color-mix(in srgb, var(--border, rgba(148, 163, 184, 0.22)) 65%, transparent);
}
.lt-graph-drawer .lt-icon-btn.is-active {
  background: color-mix(in srgb, var(--lt-shine-blue, #6f86d6) 24%, transparent);
  color: var(--foreground, #fff);
}

/* 抽屉内左侧可展开/收起视角栏 */
.lt-graph-nav-panel {
  position: absolute;
  top: 44px;
  left: 10px;
  bottom: 38px;
  width: 204px;
  z-index: 18;
  border-radius: 10px;
  background: color-mix(in srgb, var(--card, #181c27) 86%, transparent);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid color-mix(in srgb, var(--border, rgba(148, 163, 184, 0.22)) 80%, transparent);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.24);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transform: translateX(-224px);
  opacity: 0;
  pointer-events: none;
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease;
}
.lt-graph-nav-panel.is-open {
  transform: translateX(0);
  opacity: 1;
  pointer-events: auto;
}
.lt-graph-nav-list {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.lt-graph-nav-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 2px;
}
.lt-graph-nav-top,
.lt-graph-nav-section-btn {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--foreground, #e5e7eb);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}
.lt-graph-nav-top:hover,
.lt-graph-nav-section-btn:hover {
  background: color-mix(in srgb, var(--secondary, rgba(148, 163, 184, 0.14)) 75%, transparent);
}
.lt-graph-nav-top.is-active {
  background: color-mix(in srgb, var(--lt-shine-blue, #6f86d6) 24%, transparent);
  color: var(--foreground, #fff);
}
.lt-graph-nav-section-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  opacity: 0.85;
}
.lt-graph-nav-section-chev {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  opacity: 0.6;
  transition: transform 140ms ease;
}
.lt-graph-nav-section-btn.is-open .lt-graph-nav-section-chev {
  transform: rotate(90deg);
}
.lt-graph-nav-sublist {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.lt-graph-nav-item {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 5px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--secondary-foreground, #cbd5e1);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}
.lt-graph-nav-item.is-child {
  padding-left: 30px;
}
.lt-graph-nav-item:hover {
  background: color-mix(in srgb, var(--secondary, rgba(148, 163, 184, 0.16)) 80%, transparent);
  color: var(--foreground, #fff);
}
.lt-graph-nav-item.is-active {
  background: color-mix(in srgb, var(--lt-shine-blue, #6f86d6) 24%, transparent);
  color: var(--foreground, #fff);
  font-weight: 600;
}
.lt-graph-nav-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 更多设置小菜单（保存图片） */
.lt-graph-more-menu {
  position: absolute;
  top: 46px;
  right: 48px;
  z-index: 22;
  min-width: 140px;
  padding: 4px;
  border-radius: 9px;
  background: var(--lt-popup-bg, var(--card, #181c27));
  border: 1px solid var(--lt-popup-border, rgba(148, 163, 184, 0.24));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.3);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.lt-graph-more-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 9px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--foreground, #f1f5f9);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.lt-graph-more-item:hover {
  background: var(--secondary, rgba(148, 163, 184, 0.16));
}

/* Obsidian 风格右侧悬浮设置面板（筛选 / 外观 / 力度可折叠下拉栏） */
.lt-graph-settings-panel {
  position: absolute;
  top: 46px;
  right: 48px;
  width: 268px;
  max-height: calc(100% - 88px);
  overflow-y: auto;
  z-index: 22;
  padding: 6px;
  border-radius: 11px;
  background: color-mix(in srgb, var(--card, #181c27) 92%, transparent);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border: 1px solid var(--lt-popup-border, rgba(148, 163, 184, 0.24));
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.34);
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
}
.lt-graph-acc {
  border-radius: 8px;
  background: color-mix(in srgb, var(--secondary, rgba(148, 163, 184, 0.08)) 55%, transparent);
  overflow: hidden;
}
.lt-graph-acc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 6px;
}
.lt-graph-acc-toggle {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 2px;
  border: none;
  background: transparent;
  color: var(--foreground, #f1f5f9);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}
.lt-graph-acc-chev {
  display: inline-flex;
  transition: transform 140ms ease;
  opacity: 0.72;
}
.lt-graph-acc.is-open .lt-graph-acc-chev {
  transform: rotate(90deg);
}
.lt-graph-acc-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
}
.lt-graph-acc-body {
  display: none;
  flex-direction: column;
  gap: 9px;
  padding: 4px 10px 10px;
}
.lt-graph-acc.is-open .lt-graph-acc-body {
  display: flex;
}
.lt-graph-search {
  width: 100%;
  box-sizing: border-box;
  height: 28px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.24));
  background: var(--background, rgba(0, 0, 0, 0.18));
  color: var(--foreground, #f1f5f9);
  font: inherit;
  font-size: 12px;
  outline: none;
}
.lt-graph-search:focus {
  border-color: var(--lt-shine-c1, #48c6ef);
}
.lt-graph-set-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
}
.lt-graph-set-label {
  font-size: 11.5px;
  color: var(--secondary-foreground, #cbd5e1);
}
.lt-graph-switch {
  appearance: none;
  -webkit-appearance: none;
  width: 30px;
  height: 17px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.32);
  position: relative;
  cursor: pointer;
  transition: background-color 140ms ease;
  flex: none;
}
.lt-graph-switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 13px;
  height: 13px;
  border-radius: 999px;
  background: #fff;
  transition: transform 140ms ease;
}
.lt-graph-switch:checked {
  background: var(--lt-shine-c1, #48c6ef);
}
.lt-graph-switch:checked::after {
  transform: translateX(13px);
}
.lt-graph-slider-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.lt-graph-slider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.lt-graph-slider-val {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--muted-foreground, #94a3b8);
}
.lt-graph-range {
  appearance: none;
  -webkit-appearance: none;
  width: 100%;
  height: 4px;
  margin: 5px 0;
  border: none;
  outline: none;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--lt-shine-c1, #48c6ef) 0%,
    var(--lt-shine-c1, #48c6ef) var(--lt-range-pct, 50%),
    rgba(148, 163, 184, 0.24) var(--lt-range-pct, 50%),
    rgba(148, 163, 184, 0.24) 100%
  );
  cursor: pointer;
}
.lt-graph-range::-webkit-slider-runnable-track {
  height: 4px;
  border: none;
  border-radius: 999px;
  background: transparent;
}
.lt-graph-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 12px;
  height: 12px;
  margin-top: -4px;
  border-radius: 999px;
  background: #ffffff;
  border: none;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.36);
  cursor: pointer;
}
.lt-graph-range::-moz-range-track {
  height: 4px;
  border: none;
  border-radius: 999px;
  background: transparent;
}
.lt-graph-range::-moz-range-thumb {
  width: 12px;
  height: 12px;
  border-radius: 999px;
  background: #ffffff;
  border: none;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.36);
  cursor: pointer;
}

/* 左下角无分隔线悬浮状态条与交互式能级图例 */
.lt-graph-float-bl {
  position: absolute;
  left: 12px;
  bottom: 10px;
  z-index: 12;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 11px;
  color: var(--muted-foreground, #94a3b8);
  pointer-events: none;
}
.lt-graph-legend {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--card, #181c27) 72%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid color-mix(in srgb, var(--border, rgba(148, 163, 184, 0.22)) 65%, transparent);
  pointer-events: auto;
}
.lt-graph-legend-label {
  font-size: 10.5px;
  opacity: 0.78;
  padding: 0 2px;
}
.lt-graph-legend-sep {
  opacity: 0.45;
  padding: 0 2px;
}
.lt-graph-legend-chip {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--muted-foreground, #94a3b8);
  font: inherit;
  font-size: 10.5px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 4px;
  border-radius: 999px;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}
.lt-graph-legend-chip:hover {
  background: color-mix(in srgb, var(--secondary, rgba(148, 163, 184, 0.18)) 80%, transparent);
  color: var(--foreground, #f1f5f9);
}
.lt-graph-legend-chip.is-active {
  background: color-mix(in srgb, var(--lt-shine-c1, #48c6ef) 24%, transparent);
  color: var(--foreground, #fff);
  font-weight: 600;
}
.lt-graph-legend-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  opacity: 0.92;
  flex: none;
}
/* === 列表外活跃会话提示（悬浮玻璃方向胶囊，颜色跟随配色方案） === */
.lt-offscreen-layer {
  position: fixed;
  z-index: 40;
  pointer-events: none;
  overflow: hidden;
  box-sizing: border-box;
  font-family: var(--font-sans, inherit);
}
.lt-offscreen-layer[hidden] {
  display: none !important;
}
.lt-offscreen-layer * {
  box-sizing: border-box;
}
.lt-offscreen-edge {
  position: absolute;
  left: 0;
  right: 0;
  height: 40px;
  display: flex;
  justify-content: center;
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transition:
    opacity 280ms cubic-bezier(0.22, 1, 0.36, 1),
    visibility 0s linear 320ms;
}
.lt-offscreen-edge.is-top {
  top: 0;
  align-items: flex-start;
  padding-top: 6px;
}
.lt-offscreen-edge.is-bottom {
  bottom: 0;
  align-items: flex-end;
  padding-bottom: 8px;
}
.lt-offscreen-edge[data-visible="1"] {
  opacity: 1;
  visibility: visible;
  transition:
    opacity 260ms cubic-bezier(0.22, 1, 0.36, 1),
    visibility 0s linear 0s;
}

/* 悬浮磨砂玻璃方向胶囊 */
.lt-offscreen-pill {
  position: relative;
  z-index: 2;
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 24px;
  max-width: calc(100% - 28px);
  padding: 0 9px 0 7px;
  border-radius: 999px;
  border: none;
  background: light-dark(rgba(255, 255, 255, 0.24), rgba(24, 26, 32, 0.28));
  backdrop-filter: var(--lt-native-menu-blur, blur(16px) saturate(1.6));
  -webkit-backdrop-filter: var(--lt-native-menu-blur, blur(16px) saturate(1.6));
  box-shadow:
    inset 0 1px 0 0 light-dark(rgba(255, 255, 255, 0.48), rgba(255, 255, 255, 0.08)),
    0 4px 14px -4px light-dark(rgba(10, 10, 12, 0.12), rgba(0, 0, 0, 0.42)),
    0 1px 3px 0 light-dark(rgba(10, 10, 12, 0.06), rgba(0, 0, 0, 0.22));
  color: var(--lt-fg);
  font: inherit;
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  letter-spacing: 0.01em;
  white-space: nowrap;
  cursor: pointer;
  pointer-events: none;
  user-select: none;
  transition:
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 140ms ease,
    border-color 140ms ease,
    box-shadow 140ms ease;
}
.lt-offscreen-edge.is-top .lt-offscreen-pill {
  transform: translateY(-7px) scale(0.94);
}
.lt-offscreen-edge.is-bottom .lt-offscreen-pill {
  transform: translateY(7px) scale(0.94);
}
.lt-offscreen-edge[data-visible="1"] .lt-offscreen-pill {
  pointer-events: auto;
  transform: translateY(0) scale(1);
}
.lt-offscreen-edge[data-visible="1"] .lt-offscreen-pill:hover {
  background: light-dark(rgba(255, 255, 255, 0.42), rgba(32, 35, 44, 0.44));
  box-shadow:
    inset 0 1px 0 0 light-dark(rgba(255, 255, 255, 0.62), rgba(255, 255, 255, 0.12)),
    0 6px 18px -4px light-dark(rgba(10, 10, 12, 0.16), rgba(0, 0, 0, 0.5)),
    0 1px 4px 0 light-dark(rgba(10, 10, 12, 0.08), rgba(0, 0, 0, 0.26));
}
.lt-offscreen-edge[data-visible="1"] .lt-offscreen-pill:active {
  transform: translateY(0) scale(0.96);
}
.lt-offscreen-pill:focus-visible {
  outline: 2px solid var(--lt-primary);
  outline-offset: 1px;
}

/* 状态切换/新增活跃项时：极轻弹性呼吸 */
.lt-offscreen-pill.is-pulse {
  animation: lt-offscreen-pill-pulse 340ms cubic-bezier(0.22, 1, 0.36, 1) 1;
}

/* 方向箭头（非连续脉冲轻推，指向目标方向） */
.lt-offscreen-arrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 13px;
  height: 13px;
  flex-shrink: 0;
  color: var(--lt-fg-secondary);
}
.lt-offscreen-edge.is-top .lt-offscreen-arrow svg {
  transform: rotate(-90deg);
}
.lt-offscreen-edge.is-bottom .lt-offscreen-arrow svg {
  transform: rotate(90deg);
}
.lt-offscreen-edge.is-top[data-visible="1"] .lt-offscreen-arrow {
  animation: lt-offscreen-nudge-up 3.6s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}
.lt-offscreen-edge.is-bottom[data-visible="1"] .lt-offscreen-arrow {
  animation: lt-offscreen-nudge-down 3.6s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}

/* 胶囊内流光指示器槽位（极光圆环 <-> 极光圆点 原地平滑形变切换，颜色严格跟随配色方案/提醒色） */
.lt-offscreen-indicator {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 10px;
  height: 10px;
  flex-shrink: 0;
  isolation: isolate;
}

/* 极光流动圆环（进行中：配色方案；待确认：提醒色） */
.lt-offscreen-ring {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  pointer-events: none;
  opacity: 0;
  transform: scale(0.45);
  transition:
    opacity 220ms cubic-bezier(0.32, 0.04, 0.22, 1),
    transform 240ms cubic-bezier(0.32, 0.04, 0.22, 1);
}
.lt-offscreen-ring-shell {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1.75px;
  overflow: hidden;
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
}
.lt-offscreen-ring-rotor {
  position: absolute;
  inset: -2px;
  border-radius: inherit;
  background-image: conic-gradient(
    var(--lt-shine-c1) 0deg,
    var(--lt-shine-blue) 75deg,
    var(--lt-shine-indigo) 145deg,
    var(--lt-shine-violet) 215deg,
    var(--lt-shine-magenta) 285deg,
    var(--lt-shine-c1) 360deg
  );
  will-change: transform;
  animation: lt-offscreen-ring-spin 2.2s linear infinite;
}
.lt-offscreen-ring-glow {
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  background-image: conic-gradient(
    var(--lt-shine-c1) 0deg,
    var(--lt-shine-indigo) 140deg,
    var(--lt-shine-magenta) 260deg,
    var(--lt-shine-c1) 360deg
  );
  filter: blur(2.6px);
  opacity: 0.48;
  z-index: -1;
  animation: lt-offscreen-ring-spin 2.2s linear infinite;
}
.lt-offscreen-edge[data-tone="alert"] .lt-offscreen-ring-rotor,
.lt-offscreen-edge[data-tone="alert"] .lt-offscreen-ring-glow {
  background-image: conic-gradient(
    var(--lt-alert-c2) 0deg,
    var(--lt-alert-c1) 90deg,
    var(--lt-alert-c4) 180deg,
    var(--lt-alert-c3) 270deg,
    var(--lt-alert-c2) 360deg
  );
}
.lt-offscreen-indicator[data-kind="ring"] .lt-offscreen-ring {
  opacity: 1;
  transform: scale(1);
}
.lt-offscreen-ring.is-morph-in {
  animation: lt-offscreen-ring-morph-in 440ms cubic-bezier(0.22, 1, 0.36, 1) 1 forwards;
}

/* 极光流动圆点（未读：配色方案；错误：提醒色） */
.lt-offscreen-dot {
  position: relative;
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 999px;
  flex-shrink: 0;
  isolation: isolate;
  background-image: linear-gradient(
    135deg,
    var(--lt-shine-c1),
    var(--lt-shine-blue),
    var(--lt-shine-indigo),
    var(--lt-shine-violet),
    var(--lt-shine-magenta),
    var(--lt-shine-c1)
  );
  background-size: 280% 280%;
  background-position: 0% 50%;
  opacity: 0;
  transform: scale(1.42);
  pointer-events: none;
  transition:
    opacity 200ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
  animation: lt-aurora-shift 4.5s ease-in-out infinite;
}
.lt-offscreen-indicator[data-kind="dot"] .lt-offscreen-dot {
  opacity: 1;
  transform: scale(1);
}
.lt-offscreen-dot::after {
  content: "";
  position: absolute;
  inset: -2px;
  border-radius: inherit;
  background: inherit;
  background-size: inherit;
  background-position: inherit;
  filter: blur(3px);
  opacity: 0.72;
  z-index: -1;
  pointer-events: none;
  animation: inherit;
}
.lt-offscreen-edge[data-tone="alert"] .lt-offscreen-dot {
  background-image: linear-gradient(
    135deg,
    var(--lt-alert-c1),
    var(--lt-alert-c2),
    var(--lt-alert-c3),
    var(--lt-alert-c4),
    var(--lt-alert-c1)
  );
}
.lt-offscreen-dot.is-converging {
  animation:
    lt-aurora-shift 4.5s ease-in-out infinite,
    lt-dot-converge-in 480ms cubic-bezier(0.22, 1, 0.36, 1) 1;
}
.lt-offscreen-dot.is-appearing {
  animation:
    lt-aurora-shift 4.5s ease-in-out infinite,
    lt-offscreen-dot-appear 480ms cubic-bezier(0.22, 1, 0.36, 1) 1;
}

.lt-offscreen-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

@keyframes lt-offscreen-ring-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes lt-offscreen-ring-morph-in {
  0% {
    transform: scale(0.42);
    opacity: 0;
  }
  64% {
    transform: scale(1.18);
    opacity: 1;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

@keyframes lt-offscreen-pill-pulse {
  0%, 100% {
    transform: translateY(0) scale(1);
  }
  34% {
    transform: translateY(0) scale(1.03);
  }
}
@keyframes lt-offscreen-dot-appear {
  0% {
    transform: scale(0.15);
    opacity: 0;
  }
  58% {
    transform: scale(1.42);
    opacity: 1;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

@keyframes lt-offscreen-nudge-up {
  0%, 82%, 100% {
    transform: translateY(0);
  }
  88% {
    transform: translateY(-2px);
  }
  94% {
    transform: translateY(0.5px);
  }
}
@keyframes lt-offscreen-nudge-down {
  0%, 82%, 100% {
    transform: translateY(0);
  }
  88% {
    transform: translateY(2px);
  }
  94% {
    transform: translateY(-0.5px);
  }
}

.lt-graph-tooltip {
  position: fixed;
  z-index: 1300;
  max-width: 260px;
  padding: 7px 10px;
  border-radius: 9px;
  background: var(--lt-popup-bg, var(--card, rgba(22, 25, 35, 0.96)));
  border: 1px solid var(--lt-popup-border, rgba(148, 163, 184, 0.22));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  color: var(--foreground, #f1f5f9);
  pointer-events: none;
  font-size: 12px;
  line-height: 1.45;
}
.lt-graph-tip-title {
  font-weight: 600;
  margin-bottom: 2px;
  word-break: break-word;
}
.lt-graph-tip-sub {
  font-size: 11px;
  color: var(--muted-foreground, #94a3b8);
  word-break: break-all;
}
`;

  G.__AGY_LATTICE_MODS__ = G.__AGY_LATTICE_MODS__ || {};
  G.__AGY_LATTICE_MODS__.styles = { LATTICE_CSS };
  if (typeof module === 'object' && module.exports) {
    module.exports = { LATTICE_CSS };
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
