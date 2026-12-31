import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MESSAGES, normalizeLocale, t } from '../shared/i18n.mjs';
import { PLUGIN_VERSION } from '../shared/constants.mjs';

const LOGO_SVG_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'logo.svg');

function loadLogoHtml() {
  try {
    const svgBuf = fs.readFileSync(LOGO_SVG_PATH);
    if (svgBuf && svgBuf.length > 0) {
      const dataUri = `data:image/svg+xml;base64,${svgBuf.toString('base64')}`;
      return `<img class="lt-logo-img" src="${dataUri}" width="52" height="52" alt="" aria-hidden="true" draggable="false" />`;
    }
  } catch {}
  return '';
}

const LATTICE_LOGO_HTML = loadLogoHtml();

function escapeHtml(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeJsonEmbed(value) {
  return JSON.stringify(value)
    .replace(/<\//g, '<\\/')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const CHEVRON_DOWN_SVG = `<svg width="14" height="14" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M466.54-375.23q-6.23-2.31-11.85-7.92L274.92-562.92q-8.31-8.31-8.5-20.88t8.5-21.27T296-613.77t21.08,8.69L480-442.15L642.92-605.08q8.31-8.31 20.88-8.5t21.27,8.5T693.77-584t-8.69,21.08L505.31-383.15q-5.62,5.62-11.85,7.92T480-372.92t-13.46-2.31Z"/></svg>`;
const CHECK_SVG = `<svg width="14" height="14" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M382-339.38L727.54-684.92q8.92-8.92 20.88-9.12t21.27,9.12T779-663.54t-9.31,21.38l-362.38,363Q396.46-268.31 382-268.31t-25.31-10.85l-167-167q-8.92-8.92-8.81-21.19t9.42-21.58t21.38-9.31t21.38,9.31L382-339.38Z"/></svg>`;

/**
 * 生成 Antigravity Aux Pane 设置面板页面（视觉与交互体系参考 agy-paw-pace）。
 * 遵循 Modern Web Guidance：
 * - <meta name="color-scheme" content="light dark"> + :root { color-scheme: light dark; }
 * - 原生 <dialog> + showModal() 确认弹窗（无冗余 role="dialog" / aria-modal，overscroll-behavior: contain）
 * - 底部悬浮圆角 Toast，不占用侧栏设置文档流排版
 */
export function renderSettingsPageHtml({
  authToken = '',
  initialPayload = null,
} = {}) {
  const settings = initialPayload?.settings || {};
  const hostLocale = initialPayload?.hostMeta?.locale || 'en';
  const resolvedLocale = normalizeLocale(settings.locale || 'auto', hostLocale);
  const title = t('settings.pageTitle', null, resolvedLocale, hostLocale);
  const version = String(initialPayload?.version || PLUGIN_VERSION);

  return `<!DOCTYPE html>
<html lang="${escapeHtml(resolvedLocale)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      color-scheme: light dark;
      --lt-bg: #F8FAFC;
      --lt-card: #FFFFFF;
      --lt-border: #E5E7EB;
      --lt-divider: #F1F5F9;
      --lt-text: #111827;
      --lt-muted: #6B7280;
      --lt-input-bg: #F3F4F6;
      --lt-input-hover: #E5E7EB;
      --lt-seg-bg: #F3F4F6;
      --lt-seg-active: #FFFFFF;
      --lt-seg-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
      --lt-blue: #2873D3;
      --lt-blue-soft: rgba(40, 115, 211, 0.10);
      --lt-blue-border: rgba(40, 115, 211, 0.36);
      --lt-dropdown-bg: #FFFFFF;
      --lt-dropdown-shadow: 0 4px 12px rgba(15, 23, 42, 0.10), 0 1px 3px rgba(15, 23, 42, 0.06);
      --lt-dropdown-trigger-shadow: inset 0 1px 2.5px rgba(15, 23, 42, 0.09), inset 0 0.5px 1px rgba(15, 23, 42, 0.05);
      --lt-dropdown-active-bg: #F3F4F6;
      --lt-dropdown-active-border: #E5E7EB;
      --lt-toggle-off: #D1D5DB;
      --lt-danger: #EF4444;
      --lt-danger-hover: #DC2626;
      --lt-danger-border: rgba(239, 68, 68, 0.45);
      --lt-danger-soft: rgba(239, 68, 68, 0.06);
      --lt-modal-bg: #FFFFFF;
      --lt-backdrop: rgba(15, 23, 42, 0.42);
      --lt-toast-bg: rgba(17, 24, 39, 0.92);
      --lt-toast-fg: #F9FAFB;
      --lt-toast-border: rgba(255, 255, 255, 0.12);
      --lt-toast-shadow: 0 10px 28px rgba(15, 23, 42, 0.24), 0 2px 8px rgba(15, 23, 42, 0.12);
      --lt-toast-err-bg: rgba(220, 38, 38, 0.94);
      --lt-toast-err-fg: #FFFFFF;
      --lt-toast-err-border: rgba(254, 202, 202, 0.38);
      --lt-font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
    }

    @media (prefers-color-scheme: dark) {
      :root:not([data-host-theme="light"]) {
        --lt-bg: #14171F;
        --lt-card: #1B1F2A;
        --lt-border: rgba(255, 255, 255, 0.09);
        --lt-divider: rgba(255, 255, 255, 0.07);
        --lt-text: #F3F4F6;
        --lt-muted: #9CA3AF;
        --lt-input-bg: rgba(255, 255, 255, 0.07);
        --lt-input-hover: rgba(255, 255, 255, 0.11);
        --lt-seg-bg: rgba(255, 255, 255, 0.06);
        --lt-seg-active: rgba(255, 255, 255, 0.14);
        --lt-seg-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
        --lt-blue: #3B82F6;
        --lt-blue-soft: rgba(59, 130, 246, 0.16);
        --lt-blue-border: rgba(59, 130, 246, 0.45);
        --lt-dropdown-bg: #222634;
        --lt-dropdown-shadow: 0 6px 16px rgba(0, 0, 0, 0.36), 0 1px 4px rgba(0, 0, 0, 0.22);
        --lt-dropdown-trigger-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.36), inset 0 0.5px 1px rgba(0, 0, 0, 0.20);
        --lt-dropdown-active-bg: rgba(255, 255, 255, 0.08);
        --lt-dropdown-active-border: rgba(255, 255, 255, 0.12);
        --lt-toggle-off: rgba(255, 255, 255, 0.20);
        --lt-danger: #EF4444;
        --lt-danger-hover: #DC2626;
        --lt-danger-border: rgba(248, 113, 113, 0.48);
        --lt-danger-soft: rgba(239, 68, 68, 0.10);
        --lt-modal-bg: #1E222E;
        --lt-backdrop: rgba(0, 0, 0, 0.62);
        --lt-toast-bg: rgba(34, 38, 52, 0.95);
        --lt-toast-fg: #F3F4F6;
        --lt-toast-border: rgba(255, 255, 255, 0.14);
        --lt-toast-shadow: 0 12px 30px rgba(0, 0, 0, 0.45), 0 2px 8px rgba(0, 0, 0, 0.28);
        --lt-toast-err-bg: rgba(185, 28, 28, 0.96);
        --lt-toast-err-fg: #FEF2F2;
        --lt-toast-err-border: rgba(248, 113, 113, 0.45);
      }
    }

    :root[data-host-theme="dark"] {
      color-scheme: dark;
      --lt-bg: #14171F;
      --lt-card: #1B1F2A;
      --lt-border: rgba(255, 255, 255, 0.09);
      --lt-divider: rgba(255, 255, 255, 0.07);
      --lt-text: #F3F4F6;
      --lt-muted: #9CA3AF;
      --lt-input-bg: rgba(255, 255, 255, 0.07);
      --lt-input-hover: rgba(255, 255, 255, 0.11);
      --lt-seg-bg: rgba(255, 255, 255, 0.06);
      --lt-seg-active: rgba(255, 255, 255, 0.14);
      --lt-seg-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
      --lt-blue: #3B82F6;
      --lt-blue-soft: rgba(59, 130, 246, 0.16);
      --lt-blue-border: rgba(59, 130, 246, 0.45);
      --lt-dropdown-bg: #222634;
      --lt-dropdown-shadow: 0 6px 16px rgba(0, 0, 0, 0.36), 0 1px 4px rgba(0, 0, 0, 0.22);
      --lt-dropdown-trigger-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.36), inset 0 0.5px 1px rgba(0, 0, 0, 0.20);
      --lt-dropdown-active-bg: rgba(255, 255, 255, 0.08);
      --lt-dropdown-active-border: rgba(255, 255, 255, 0.12);
      --lt-toggle-off: rgba(255, 255, 255, 0.20);
      --lt-danger: #EF4444;
      --lt-danger-hover: #DC2626;
      --lt-danger-border: rgba(248, 113, 113, 0.48);
      --lt-danger-soft: rgba(239, 68, 68, 0.10);
      --lt-modal-bg: #1E222E;
      --lt-backdrop: rgba(0, 0, 0, 0.62);
      --lt-toast-bg: rgba(34, 38, 52, 0.95);
      --lt-toast-fg: #F3F4F6;
      --lt-toast-border: rgba(255, 255, 255, 0.14);
      --lt-toast-shadow: 0 12px 30px rgba(0, 0, 0, 0.45), 0 2px 8px rgba(0, 0, 0, 0.28);
      --lt-toast-err-bg: rgba(185, 28, 28, 0.96);
      --lt-toast-err-fg: #FEF2F2;
      --lt-toast-err-border: rgba(248, 113, 113, 0.45);
    }

    :root[data-host-theme="light"] {
      color-scheme: light;
    }

    * { box-sizing: border-box; }

    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      min-height: 100%;
      background: var(--lt-bg);
      color: var(--lt-text);
      font-family: var(--host-font-sans, var(--lt-font));
      font-size: 13px;
      line-height: 1.45;
      overflow-x: hidden;
      -webkit-font-smoothing: antialiased;
    }

    .lt-page {
      width: 100%;
      min-height: 100vh;
      padding: 16px 16px 40px;
    }

    .lt-inner {
      max-width: 760px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    /* 顶部插件 Hero Header（参考 agy-paw-pace） */
    .lt-hero {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding-bottom: 4px;
    }

    .lt-hero-left {
      display: flex;
      align-items: center;
      gap: 14px;
      min-width: 0;
      flex: 1 1 auto;
    }

    .lt-logo-box {
      width: 52px;
      height: 52px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      overflow: visible;
    }

    .lt-logo-img {
      width: 52px;
      height: 52px;
      display: block;
      user-select: none;
    }

    .lt-hero-meta {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .lt-hero-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .lt-hero-title {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
      line-height: 1.25;
      color: var(--lt-text);
    }

    .lt-ver-badge {
      display: inline-flex;
      align-items: center;
      height: 20px;
      padding: 0 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      color: var(--lt-blue);
      background: var(--lt-blue-soft);
      border: 1px solid var(--lt-blue-border);
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }

    .lt-hero-desc {
      margin: 0;
      font-size: 12.5px;
      line-height: 1.45;
      color: var(--lt-muted);
    }

    /* 分组与圆角卡片 */
    .lt-group {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .lt-group-title {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--lt-text);
      padding-left: 2px;
    }

    .lt-group-title[data-danger="1"] {
      color: var(--lt-danger);
    }

    .lt-card {
      background: var(--lt-card);
      border: 1px solid var(--lt-border);
      border-radius: 12px;
      overflow: visible;
    }

    .lt-card[data-danger="1"] {
      border-color: var(--lt-danger-border);
    }

    .lt-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 16px;
      transition: opacity 160ms ease;
    }

    .lt-row[data-disabled="1"] {
      opacity: 0.45;
      pointer-events: none;
    }

    .lt-row[hidden] {
      display: none !important;
    }

    .lt-row + .lt-row {
      border-top: 1px solid var(--lt-divider);
    }

    .lt-info {
      display: flex;
      flex-direction: column;
      gap: 3px;
      flex: 1 1 200px;
      min-width: 0;
    }

    .lt-label {
      font-size: 13.5px;
      font-weight: 500;
      line-height: 1.35;
      color: var(--lt-text);
    }

    .lt-desc {
      font-size: 12px;
      line-height: 1.5;
      color: var(--lt-muted);
    }

    .lt-ctrl {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
      flex-wrap: wrap;
      max-width: 100%;
    }

    .lt-label-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      min-width: 0;
    }

    .lt-status-hint {
      position: relative;
      isolation: isolate;
      display: inline-flex;
      align-items: center;
      width: fit-content;
      max-width: 100%;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 500;
      line-height: 1.4;
      color: var(--lt-muted);
      background: var(--lt-input-bg);
      border: 1px solid var(--lt-border);
      transition: color 180ms ease, border-color 180ms ease, background-color 180ms ease;
    }

    .lt-status-hint[data-shine="aurora"] {
      --lt-shine-c1: #48c6ef;
      --lt-shine-c2: #5aa8e3;
      --lt-shine-blue: #6f86d6;
      --lt-shine-indigo: #8882d8;
      --lt-shine-violet: #a97dd1;
      --lt-shine-magenta: #c876ba;
      --lt-shine-red: #e86f8c;
    }

    .lt-status-hint[data-shine="starlight"] {
      --lt-shine-c1: #0ea5e9;
      --lt-shine-c2: #2563eb;
      --lt-shine-blue: #3b82f6;
      --lt-shine-indigo: #6366f1;
      --lt-shine-violet: #a855f7;
      --lt-shine-magenta: #d946ef;
      --lt-shine-red: #f43f5e;
    }

    .lt-status-hint[data-shine="celadon"] {
      --lt-shine-c1: #84fab0;
      --lt-shine-c2: #89e7d2;
      --lt-shine-blue: #8fd3f4;
      --lt-shine-indigo: #9ec2f2;
      --lt-shine-violet: #c2b3e8;
      --lt-shine-magenta: #e5a6b8;
      --lt-shine-red: #f28b6e;
    }

    .lt-status-hint[data-shine="mist"] {
      --lt-shine-c1: #f5f7fa;
      --lt-shine-c2: #dce3ee;
      --lt-shine-blue: #c3cfe2;
      --lt-shine-indigo: #bcc2d9;
      --lt-shine-violet: #cab8cd;
      --lt-shine-magenta: #d9a7b0;
      --lt-shine-red: #e08a7e;
    }

    .lt-status-hint[data-connected="1"] {
      border-color: transparent;
      color: var(--lt-text);
    }

    .lt-status-shine-border {
      position: absolute;
      inset: -1px;
      border-radius: inherit;
      padding: 1.5px;
      pointer-events: none;
      overflow: hidden;
      opacity: 0;
      -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      -webkit-mask-composite: xor;
      mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      mask-composite: exclude;
      transition: opacity 220ms ease;
    }

    .lt-status-shine-flow {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 260%;
      aspect-ratio: 1 / 1;
      margin-left: -130%;
      margin-top: -130%;
      background-image: conic-gradient(
        from 0deg,
        var(--lt-shine-c1) 0deg,
        var(--lt-shine-c2) 55deg,
        var(--lt-shine-blue) 115deg,
        var(--lt-shine-indigo) 175deg,
        var(--lt-shine-violet) 235deg,
        var(--lt-shine-magenta) 290deg,
        var(--lt-shine-red) 325deg,
        var(--lt-shine-c1) 360deg
      );
      will-change: transform;
      animation: lt-dd-shine-spin 5.5s linear infinite;
      animation-play-state: paused;
    }

    .lt-status-hint[data-connected="1"] .lt-status-shine-border {
      opacity: 0.92;
    }

    .lt-status-hint[data-connected="1"] .lt-status-shine-flow {
      animation-play-state: running;
    }

    .lt-status-hint.is-shine-appear .lt-status-shine-border {
      animation: lt-status-border-appear 950ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .lt-status-shine-burst {
      position: absolute;
      inset: -1.5px;
      border-radius: inherit;
      padding: 2px;
      pointer-events: none;
      z-index: 2;
      overflow: hidden;
      -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      -webkit-mask-composite: xor;
      mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      mask-composite: exclude;
      animation: lt-status-burst-fade 1250ms ease-out forwards;
    }

    .lt-status-shine-burst-rotor {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 260%;
      aspect-ratio: 1 / 1;
      margin-left: -130%;
      margin-top: -130%;
      background-image: conic-gradient(
        from 0deg,
        transparent 0deg,
        var(--lt-shine-c1) 45deg,
        var(--lt-shine-c2) 95deg,
        var(--lt-shine-blue) 145deg,
        var(--lt-shine-indigo) 195deg,
        var(--lt-shine-violet) 245deg,
        var(--lt-shine-magenta) 295deg,
        var(--lt-shine-red) 330deg,
        transparent 360deg
      );
      will-change: transform;
      animation: lt-dd-shine-spin 1250ms cubic-bezier(0.36, 0.08, 0.24, 1) forwards;
    }

    @keyframes lt-status-border-appear {
      0% { opacity: 0; }
      35% { opacity: 0.45; }
      100% { opacity: 0.92; }
    }

    @keyframes lt-status-burst-fade {
      0% { opacity: 0; }
      14% { opacity: 1; }
      78% { opacity: 1; }
      100% { opacity: 0; }
    }

    @media (prefers-reduced-motion: reduce) {
      .lt-status-hint.is-shine-appear .lt-status-shine-border,
      .lt-status-shine-flow,
      .lt-status-shine-burst,
      .lt-status-shine-burst-rotor {
        animation: none !important;
      }
    }

    /* 原生风格 Toggle 开关（44x22 修长轨道 + 14px 圆滑块） */
    .lt-toggle {
      position: relative;
      appearance: none;
      border: 0;
      width: 44px;
      height: 22px;
      border-radius: 999px;
      background: var(--lt-toggle-off);
      cursor: pointer;
      padding: 0;
      transition: background-color 160ms ease;
      flex-shrink: 0;
    }

    .lt-toggle::after {
      content: '';
      position: absolute;
      top: 4px;
      left: 4px;
      width: 14px;
      height: 14px;
      border-radius: 999px;
      background: #FFFFFF;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
      transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .lt-toggle[aria-checked="true"] {
      background: var(--lt-blue);
    }

    .lt-toggle[aria-checked="true"]::after {
      transform: translateX(22px);
    }

    .lt-toggle:focus-visible,
    .lt-btn:focus-visible,
    .lt-seg-btn:focus-visible,
    .lt-dd-trigger:focus-visible,
    .lt-dd-opt:focus-visible {
      outline: 2px solid var(--lt-blue);
      outline-offset: 2px;
    }

    /* 原生风格自定义下拉菜单（参考 agy-paw-pace） */
    .lt-dd {
      position: relative;
      display: inline-block;
      max-width: 100%;
    }

    .lt-dd-trigger {
      position: relative;
      isolation: isolate;
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 112px;
      max-width: 240px;
      height: 32px;
      padding: 0 10px 0 12px;
      border-radius: 8px;
      border: 1px solid var(--lt-border);
      background: var(--lt-input-bg);
      box-shadow: var(--lt-dropdown-trigger-shadow);
      color: var(--lt-text);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
    }

    /* 配色方案切换后在下拉框外框演示一圈所选流光 */
    .lt-dd-shine-ring {
      position: absolute;
      inset: -1.5px;
      border-radius: 9.5px;
      padding: 2px;
      pointer-events: none;
      z-index: 2;
      overflow: hidden;
      -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      -webkit-mask-composite: xor;
      mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      mask-composite: exclude;
      animation: lt-dd-shine-fade 1250ms ease-out forwards;
    }

    .lt-dd-shine-ring[data-shine="aurora"] {
      --lt-shine-c1: #48c6ef;
      --lt-shine-c2: #5aa8e3;
      --lt-shine-blue: #6f86d6;
      --lt-shine-indigo: #8882d8;
      --lt-shine-violet: #a97dd1;
      --lt-shine-magenta: #c876ba;
      --lt-shine-red: #e86f8c;
    }

    .lt-dd-shine-ring[data-shine="starlight"] {
      --lt-shine-c1: #0ea5e9;
      --lt-shine-c2: #2563eb;
      --lt-shine-blue: #3b82f6;
      --lt-shine-indigo: #6366f1;
      --lt-shine-violet: #a855f7;
      --lt-shine-magenta: #d946ef;
      --lt-shine-red: #f43f5e;
    }

    .lt-dd-shine-ring[data-shine="celadon"] {
      --lt-shine-c1: #84fab0;
      --lt-shine-c2: #89e7d2;
      --lt-shine-blue: #8fd3f4;
      --lt-shine-indigo: #9ec2f2;
      --lt-shine-violet: #c2b3e8;
      --lt-shine-magenta: #e5a6b8;
      --lt-shine-red: #f28b6e;
    }

    .lt-dd-shine-ring[data-shine="mist"] {
      --lt-shine-c1: #f5f7fa;
      --lt-shine-c2: #dce3ee;
      --lt-shine-blue: #c3cfe2;
      --lt-shine-indigo: #bcc2d9;
      --lt-shine-violet: #cab8cd;
      --lt-shine-magenta: #d9a7b0;
      --lt-shine-red: #e08a7e;
    }

    .lt-dd-shine-rotor {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 240%;
      aspect-ratio: 1 / 1;
      margin-left: -120%;
      margin-top: -120%;
      background-image: conic-gradient(
        from 0deg,
        transparent 0deg,
        var(--lt-shine-c1) 45deg,
        var(--lt-shine-c2) 95deg,
        var(--lt-shine-blue) 145deg,
        var(--lt-shine-indigo) 195deg,
        var(--lt-shine-violet) 245deg,
        var(--lt-shine-magenta) 295deg,
        var(--lt-shine-red) 330deg,
        transparent 360deg
      );
      will-change: transform;
      animation: lt-dd-shine-spin 1250ms cubic-bezier(0.36, 0.08, 0.24, 1) forwards;
    }

    @keyframes lt-dd-shine-spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    @keyframes lt-dd-shine-fade {
      0% { opacity: 0; }
      12% { opacity: 1; }
      82% { opacity: 1; }
      100% { opacity: 0; }
    }

    .lt-dd-trigger:hover {
      background: var(--lt-input-hover);
    }

    .lt-dd-label {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }

    .lt-dd-opt-main {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .lt-swatches {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      flex-shrink: 0;
    }

    .lt-swatch {
      width: 10px;
      height: 10px;
      border-radius: 3px;
      flex-shrink: 0;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.24), 0 0 0 0.5px rgba(0, 0, 0, 0.14);
    }

    .lt-dd-caret {
      display: inline-flex;
      align-items: center;
      color: var(--lt-muted);
      transition: transform 160ms ease;
      flex-shrink: 0;
    }

    .lt-dd[data-open="1"] .lt-dd-caret {
      transform: rotate(180deg);
    }

    .lt-dd-menu {
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      min-width: 168px;
      max-width: min(320px, calc(100vw - 40px));
      padding: 5px;
      border-radius: 12px;
      background: var(--lt-dropdown-bg);
      border: 1px solid var(--lt-border);
      box-shadow: var(--lt-dropdown-shadow);
      display: flex;
      flex-direction: column;
      gap: 2px;
      z-index: 80;
      transform-origin: top right;
      animation: lt-dd-in 130ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .lt-dd-menu[hidden] {
      display: none;
    }

    @keyframes lt-dd-in {
      from {
        opacity: 0;
        transform: translateY(-4px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    .lt-dd-opt {
      position: relative;
      appearance: none;
      border: 1px solid transparent;
      background: transparent;
      color: var(--lt-text);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 400;
      width: 100%;
      min-height: 32px;
      padding: 6px 10px 6px 12px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      cursor: pointer;
      text-align: left;
      line-height: 1.35;
      transition: background-color 120ms ease;
    }

    .lt-dd-opt:hover {
      background: var(--lt-dropdown-active-bg);
    }

    .lt-dd-opt[data-selected="1"] {
      background: var(--lt-dropdown-active-bg);
      border-color: var(--lt-dropdown-active-border);
      font-weight: 500;
    }

    .lt-dd-opt[data-selected="1"]::before {
      content: '';
      position: absolute;
      left: 4px;
      top: 6px;
      bottom: 6px;
      width: 2px;
      border-radius: 999px;
      background: var(--lt-blue);
    }

    .lt-dd-check {
      display: inline-flex;
      align-items: center;
      color: var(--lt-text);
      opacity: 0;
      flex-shrink: 0;
    }

    .lt-dd-opt[data-selected="1"] .lt-dd-check {
      opacity: 1;
    }

    /* 数字输入盒（参考 .pp-num-box） */
    .lt-num-box {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: var(--lt-input-bg);
      border: 1px solid transparent;
      border-radius: 8px;
      height: 32px;
      padding: 0 10px;
      transition: border-color 140ms ease, background-color 140ms ease;
    }

    .lt-num-box:hover {
      background: var(--lt-input-hover);
    }

    .lt-num-box:focus-within {
      border-color: var(--lt-blue);
      background: var(--lt-card);
    }

    .lt-num-box input {
      appearance: none;
      border: 0;
      background: transparent;
      color: var(--lt-text);
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      width: 44px;
      outline: none;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    .lt-num-unit {
      font-size: 12px;
      color: var(--lt-muted);
      user-select: none;
    }

    /* 文本输入盒（与数字输入盒同源风格） */
    .lt-text-box {
      display: inline-flex;
      align-items: center;
      background: var(--lt-input-bg);
      border: 1px solid transparent;
      border-radius: 8px;
      height: 32px;
      padding: 0 10px;
      width: 220px;
      max-width: 100%;
      transition: border-color 140ms ease, background-color 140ms ease;
    }

    .lt-text-box:hover {
      background: var(--lt-input-hover);
    }

    .lt-text-box:focus-within {
      border-color: var(--lt-blue);
      background: var(--lt-card);
    }

    .lt-text-box input {
      appearance: none;
      border: 0;
      background: transparent;
      color: var(--lt-text);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 500;
      width: 100%;
      min-width: 0;
      outline: none;
    }

    .lt-text-box input::placeholder {
      color: var(--lt-muted);
      opacity: 0.7;
    }

    /* 原生风格分段胶囊组（单选 / 多选共用，参考 agy-paw-pace .pp-seg） */
    .lt-seg {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border-radius: 9px;
      background: var(--lt-seg-bg);
      flex-wrap: wrap;
    }

    .lt-seg-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 0;
      background: transparent;
      color: var(--lt-muted);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      height: 26px;
      padding: 0 11px;
      border-radius: 7px;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 140ms ease, color 140ms ease, box-shadow 140ms ease;
    }

    .lt-seg-btn:hover {
      color: var(--lt-text);
    }

    .lt-seg-btn[aria-checked="true"],
    .lt-seg-btn[aria-pressed="true"] {
      background: var(--lt-seg-active);
      color: var(--lt-text);
      font-weight: 600;
      box-shadow: var(--lt-seg-shadow);
    }

    /* 按钮体系 */
    .lt-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 1px solid transparent;
      background: var(--lt-input-bg);
      color: var(--lt-text);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 500;
      height: 32px;
      padding: 0 14px;
      border-radius: 8px;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, opacity 140ms ease;
      white-space: nowrap;
    }

    .lt-btn:hover:not(:disabled) {
      background: var(--lt-input-hover);
    }

    .lt-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .lt-btn-danger-outline {
      background: transparent;
      border-color: var(--lt-danger-border);
      color: var(--lt-danger);
    }

    .lt-btn-danger-outline:hover:not(:disabled) {
      background: var(--lt-danger-soft);
      border-color: var(--lt-danger);
    }

    .lt-btn-danger-solid {
      background: var(--lt-danger);
      border-color: var(--lt-danger);
      color: #FFFFFF;
    }

    .lt-btn-danger-solid:hover:not(:disabled) {
      background: var(--lt-danger-hover);
      border-color: var(--lt-danger-hover);
    }

    /* 底部悬浮圆角 Toast（不占排版空间） */
    .lt-toast {
      position: fixed;
      left: 50%;
      bottom: 20px;
      z-index: 9999;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      max-width: calc(100vw - 32px);
      padding: 9px 16px;
      border-radius: 999px;
      background: var(--lt-toast-bg);
      color: var(--lt-toast-fg);
      border: 1px solid var(--lt-toast-border);
      box-shadow: var(--lt-toast-shadow);
      font-size: 12.5px;
      font-weight: 500;
      line-height: 1.3;
      pointer-events: none;
      opacity: 0;
      transform: translate(-50%, 10px) scale(0.96);
      transition: opacity 180ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
    }

    .lt-toast[data-visible="1"] {
      opacity: 1;
      transform: translate(-50%, 0) scale(1);
    }

    .lt-toast[data-tone="error"] {
      background: var(--lt-toast-err-bg);
      color: var(--lt-toast-err-fg);
      border-color: var(--lt-toast-err-border);
    }

    .lt-toast-dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: #4ADE80;
      flex-shrink: 0;
    }

    .lt-toast[data-tone="error"] .lt-toast-dot {
      background: #FECACA;
    }

    /* 二次确认弹窗（原生 <dialog>，样式对齐 agy-paw-pace .pp-modal） */
    dialog {
      border: 1px solid var(--lt-border);
      border-radius: 14px;
      padding: 20px 22px 18px;
      width: min(400px, calc(100vw - 32px));
      background: var(--lt-modal-bg);
      color: var(--lt-text);
      box-shadow: 0 20px 44px rgba(0, 0, 0, 0.28);
    }

    dialog:modal {
      overscroll-behavior: contain;
    }

    dialog::backdrop {
      background: var(--lt-backdrop);
      overflow: hidden;
      overscroll-behavior: contain;
    }

    .dlg-title {
      margin: 0 0 10px;
      font-size: 16px;
      font-weight: 600;
      color: var(--lt-text);
    }

    .dlg-desc {
      margin: 0 0 18px;
      font-size: 13px;
      line-height: 1.55;
      color: var(--lt-muted);
    }

    .dlg-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
    }

    @media (max-width: 520px) {
      .lt-row {
        flex-wrap: wrap;
        gap: 10px 14px;
      }
      .lt-info {
        flex: 1 1 180px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .lt-toggle,
      .lt-toggle::after,
      .lt-btn,
      .lt-dd-trigger,
      .lt-dd-caret,
      .lt-dd-menu,
      .lt-toast {
        transition: none !important;
        animation: none !important;
      }
    }
  </style>
</head>
<body>
  <main class="lt-page">
    <div class="lt-inner">
      <!-- 顶部插件 Hero Header -->
      <header class="lt-hero">
        <div class="lt-hero-left">
          <div class="lt-logo-box">${LATTICE_LOGO_HTML}</div>
          <div class="lt-hero-meta">
            <div class="lt-hero-title-row">
              <h1 class="lt-hero-title" id="ui-title">${escapeHtml(title)}</h1>
              <span class="lt-ver-badge" id="ui-version">v${escapeHtml(version)}</span>
            </div>
            <p class="lt-hero-desc" id="ui-subtitle"></p>
          </div>
        </div>
        <button type="button" class="lt-toggle" id="inp-enabled" role="switch" aria-checked="true"></button>
      </header>

      <!-- 1. 外观 -->
      <section class="lt-group">
        <h2 class="lt-group-title" id="grp-appearance"></h2>
        <div class="lt-card">
          <div class="lt-row">
            <div class="lt-info">
              <div class="lt-label" id="lbl-locale"></div>
              <div class="lt-desc" id="desc-locale"></div>
            </div>
            <div class="lt-ctrl" id="ctrl-locale"></div>
          </div>

          <div class="lt-row">
            <div class="lt-info">
              <div class="lt-label" id="lbl-theme"></div>
              <div class="lt-desc" id="desc-theme"></div>
            </div>
            <div class="lt-ctrl" id="ctrl-theme"></div>
          </div>

          <div class="lt-row" id="row-shine-palette">
            <div class="lt-info">
              <div class="lt-label" id="lbl-shine-palette"></div>
              <div class="lt-desc" id="desc-shine-palette"></div>
            </div>
            <div class="lt-ctrl" id="ctrl-shine-palette"></div>
          </div>

          <div class="lt-row">
            <div class="lt-info">
              <div class="lt-label" id="lbl-spacing-mode"></div>
              <div class="lt-desc" id="desc-spacing-mode"></div>
            </div>
            <div class="lt-ctrl" id="ctrl-spacing-mode"></div>
          </div>

          <div class="lt-row">
            <div class="lt-info">
              <div class="lt-label" id="lbl-sticky-level"></div>
              <div class="lt-desc" id="desc-sticky-level"></div>
            </div>
            <div class="lt-ctrl" id="ctrl-sticky-level"></div>
          </div>

          <div class="lt-row">
            <div class="lt-info">
              <div class="lt-label" id="lbl-guides"></div>
              <div class="lt-desc" id="desc-guides"></div>
            </div>
            <div class="lt-ctrl">
              <button type="button" class="lt-toggle" id="inp-guides" role="switch" aria-checked="true"></button>
            </div>
          </div>

          <div class="lt-row">
            <div class="lt-info">
              <div class="lt-label" id="lbl-disclosure"></div>
              <div class="lt-desc" id="desc-disclosure"></div>
            </div>
            <div class="lt-ctrl">
              <button type="button" class="lt-toggle" id="inp-disclosure" role="switch" aria-checked="true"></button>
            </div>
          </div>

          <div class="lt-row">
            <div class="lt-info">
              <div class="lt-label" id="lbl-counts"></div>
              <div class="lt-desc" id="desc-counts"></div>
            </div>
            <div class="lt-ctrl">
              <button type="button" class="lt-toggle" id="inp-counts" role="switch" aria-checked="true"></button>
            </div>
          </div>

          <div class="lt-row">
            <div class="lt-info">
              <div class="lt-label" id="lbl-power-saving"></div>
              <div class="lt-desc" id="desc-power-saving"></div>
            </div>
            <div class="lt-ctrl">
              <button type="button" class="lt-toggle" id="inp-power-saving" role="switch" aria-checked="false"></button>
            </div>
          </div>
        </div>
      </section>

      <!-- 2. 活跃会话 -->
      <section class="lt-group">
        <h2 class="lt-group-title" id="grp-active"></h2>
        <div class="lt-card">
          <div class="lt-row">
            <div class="lt-info">
              <div class="lt-label" id="lbl-active-enabled"></div>
              <div class="lt-desc" id="desc-active-enabled"></div>
            </div>
            <div class="lt-ctrl">
              <button type="button" class="lt-toggle" id="inp-active-enabled" role="switch" aria-checked="true"></button>
            </div>
          </div>

          <div class="lt-row" id="row-active-offscreen-hint">
            <div class="lt-info">
              <div class="lt-label" id="lbl-active-offscreen-hint"></div>
              <div class="lt-desc" id="desc-active-offscreen-hint"></div>
            </div>
            <div class="lt-ctrl">
              <button type="button" class="lt-toggle" id="inp-active-offscreen-hint" role="switch" aria-checked="true"></button>
            </div>
          </div>

          <div class="lt-row" id="row-active-mode">
            <div class="lt-info">
              <div class="lt-label" id="lbl-active-mode"></div>
              <div class="lt-desc" id="desc-active-mode"></div>
            </div>
            <div class="lt-ctrl" id="ctrl-active-mode"></div>
          </div>

          <div class="lt-row" id="row-active-max">
            <div class="lt-info">
              <label class="lt-label" for="inp-active-max" id="lbl-active-max"></label>
              <div class="lt-desc" id="desc-active-max"></div>
            </div>
            <div class="lt-ctrl">
              <div class="lt-num-box">
                <input type="number" id="inp-active-max" min="1" max="20" step="1" />
                <span class="lt-num-unit" id="unit-active-max"></span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 3. 排序与上浮 -->
      <section class="lt-group">
        <h2 class="lt-group-title" id="grp-sorting"></h2>
        <div class="lt-card">
          <div class="lt-row" id="row-sorting-mode">
            <div class="lt-info">
              <div class="lt-label" id="lbl-sorting-mode"></div>
              <div class="lt-desc" id="desc-sorting-mode"></div>
            </div>
            <div class="lt-ctrl">
              <div class="lt-seg" id="ctrl-sorting-mode" role="radiogroup">
                <button type="button" class="lt-seg-btn" id="btn-sort-active" role="radio" aria-checked="true" data-value="active"></button>
                <button type="button" class="lt-seg-btn" id="btn-sort-free" role="radio" aria-checked="false" data-value="free"></button>
              </div>
            </div>
          </div>

          <div class="lt-row" id="row-free-float" hidden>
            <div class="lt-info">
              <div class="lt-label" id="lbl-free-float"></div>
              <div class="lt-desc" id="desc-free-float"></div>
            </div>
            <div class="lt-ctrl">
              <div class="lt-seg" id="ctrl-free-float" role="group">
                <button type="button" class="lt-seg-btn" id="btn-float-spaces" aria-pressed="false" data-key="floatSpaces"></button>
                <button type="button" class="lt-seg-btn" id="btn-float-projects" aria-pressed="false" data-key="floatProjects"></button>
                <button type="button" class="lt-seg-btn" id="btn-float-topics" aria-pressed="false" data-key="floatTopics"></button>
                <button type="button" class="lt-seg-btn" id="btn-float-convs" aria-pressed="false" data-key="floatConvs"></button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 4. 数据与维护 -->
      <section class="lt-group">
        <h2 class="lt-group-title" id="grp-data"></h2>
        <div class="lt-card">
          <div class="lt-row">
            <div class="lt-info">
              <div class="lt-label" id="lbl-export"></div>
              <div class="lt-desc" id="desc-export"></div>
            </div>
            <div class="lt-ctrl">
              <button type="button" class="lt-btn" id="btn-export"></button>
            </div>
          </div>

          <div class="lt-row">
            <div class="lt-info">
              <div class="lt-label" id="lbl-import"></div>
              <div class="lt-desc" id="desc-import"></div>
            </div>
            <div class="lt-ctrl">
              <input type="file" id="inp-import-file" accept="application/json,.json" hidden />
              <button type="button" class="lt-btn" id="btn-import"></button>
            </div>
          </div>

          <div class="lt-row">
            <div class="lt-info">
              <div class="lt-label" id="lbl-reset"></div>
              <div class="lt-desc" id="desc-reset"></div>
            </div>
            <div class="lt-ctrl">
              <button type="button" class="lt-btn lt-btn-danger-outline" id="btn-reset"></button>
            </div>
          </div>
        </div>
      </section>

      <!-- 5. 版本更新 -->
      <section class="lt-group" id="sec-updater">
        <h2 class="lt-group-title" id="grp-updater"></h2>
        <div class="lt-card">
          <div class="lt-row" id="row-auto-update">
            <div class="lt-info">
              <div class="lt-label" id="lbl-auto-update"></div>
              <div class="lt-desc" id="desc-auto-update"></div>
            </div>
            <div class="lt-ctrl">
              <button type="button" class="lt-toggle" id="inp-auto-update" role="switch" aria-checked="true" aria-labelledby="lbl-auto-update"></button>
            </div>
          </div>

          <div class="lt-row" id="row-github-repo">
            <div class="lt-info">
              <div class="lt-label" id="lbl-github-repo"></div>
              <div class="lt-desc" id="desc-github-repo"></div>
            </div>
            <div class="lt-ctrl">
              <div class="lt-text-box">
                <input type="text" id="inp-github-repo" value="L1keyneko/agy-lattice" spellcheck="false" autocomplete="off" aria-labelledby="lbl-github-repo" />
              </div>
            </div>
          </div>

          <div class="lt-row" id="row-reinject">
            <div class="lt-info">
              <div class="lt-label-row">
                <div class="lt-label" id="lbl-reinject"></div>
                <div class="lt-status-hint" id="ui-status-pill" data-connected="0" data-shine="aurora" aria-live="polite">
                  <span class="lt-status-shine-border" aria-hidden="true">
                    <span class="lt-status-shine-flow"></span>
                  </span>
                  <span id="ui-status-summary"></span>
                </div>
              </div>
              <div class="lt-desc" id="desc-reinject"></div>
            </div>
            <div class="lt-ctrl">
              <button type="button" class="lt-btn" id="btn-reinject"></button>
            </div>
          </div>
        </div>
      </section>

      <!-- 6. 危险区域 -->
      <section class="lt-group" id="sec-danger">
        <h2 class="lt-group-title" id="grp-danger" data-danger="1"></h2>
        <div class="lt-card" data-danger="1">
          <div class="lt-row" id="row-delete-plugin">
            <div class="lt-info">
              <div class="lt-label" id="lbl-delete-plugin"></div>
              <div class="lt-desc" id="desc-delete-plugin"></div>
            </div>
            <div class="lt-ctrl">
              <button type="button" class="lt-btn lt-btn-danger-solid" id="btn-delete-plugin"></button>
            </div>
          </div>
        </div>
      </section>
    </div>
  </main>

  <div class="lt-toast" id="ui-toast" role="status" aria-live="polite" data-visible="0" data-tone="info">
    <span class="lt-toast-dot" aria-hidden="true"></span>
    <span id="ui-toast-text"></span>
  </div>

  <dialog id="dlg-reset" closedby="any" aria-labelledby="dlg-reset-title">
    <h1 class="dlg-title" id="dlg-reset-title"></h1>
    <p class="dlg-desc" id="dlg-reset-desc"></p>
    <form method="dialog" class="dlg-actions">
      <button type="submit" value="cancel" class="lt-btn" id="dlg-reset-cancel" autofocus></button>
      <button type="submit" value="confirm" class="lt-btn lt-btn-danger-solid" id="dlg-reset-confirm"></button>
    </form>
  </dialog>

  <dialog id="dlg-delete" closedby="any" aria-labelledby="dlg-delete-title">
    <h1 class="dlg-title" id="dlg-delete-title"></h1>
    <p class="dlg-desc" id="dlg-delete-desc"></p>
    <form method="dialog" class="dlg-actions">
      <button type="submit" value="cancel" class="lt-btn" id="dlg-delete-cancel" autofocus></button>
      <button type="submit" value="confirm" class="lt-btn lt-btn-danger-solid" id="dlg-delete-confirm"></button>
    </form>
  </dialog>

  <script>
    (function () {
      'use strict';
      const AUTH_TOKEN = ${safeJsonEmbed(String(authToken || ''))};
      const MESSAGES = ${safeJsonEmbed(MESSAGES)};
      const CHEVRON_SVG = ${safeJsonEmbed(CHEVRON_DOWN_SVG)};
      const CHECK_SVG = ${safeJsonEmbed(CHECK_SVG)};
      let currentPayload = ${safeJsonEmbed(initialPayload || {})};
      let toastTimer = 0;
      const openDropdownClosers = new Set();

      const $ = (id) => document.getElementById(id);

      function normalizeLocale(raw, hostLocale) {
        const s = String(raw || '').trim().toLowerCase().replace(/_/g, '-');
        if (!s || s === 'auto') {
          const h = String(hostLocale || navigator.language || '').trim().toLowerCase().replace(/_/g, '-');
          return h.startsWith('zh') ? 'zh-CN' : 'en';
        }
        return s.startsWith('zh') ? 'zh-CN' : 'en';
      }

      function tr(key, vars) {
        const loc = normalizeLocale(
          currentPayload?.settings?.locale || 'auto',
          currentPayload?.hostMeta?.locale || navigator.language || 'en'
        );
        const dict = MESSAGES[loc] || MESSAGES.en;
        let tpl = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : (MESSAGES.en[key] || key);
        if (vars && typeof vars === 'object') {
          tpl = tpl.replace(/\\{([a-zA-Z0-9_]+)\\}/g, (_, k) =>
            vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''
          );
        }
        return tpl;
      }

      function showToast(msg, tone) {
        const el = $('ui-toast');
        const txt = $('ui-toast-text');
        if (toastTimer) { clearTimeout(toastTimer); toastTimer = 0; }
        if (!msg) {
          el.setAttribute('data-visible', '0');
          return;
        }
        el.setAttribute('data-tone', tone || 'info');
        txt.textContent = String(msg);
        el.setAttribute('data-visible', '1');
        if (tone !== 'error') {
          toastTimer = setTimeout(() => {
            el.setAttribute('data-visible', '0');
          }, 2400);
        }
      }

      function applyHostTheme(hostMeta) {
        const root = document.documentElement;
        const themeMode = hostMeta && (hostMeta.themeMode === 'light' || hostMeta.themeMode === 'dark') ? hostMeta.themeMode : '';
        if (themeMode) root.setAttribute('data-host-theme', themeMode);
        else root.removeAttribute('data-host-theme');

        const tokens = (hostMeta && hostMeta.cssTokens && typeof hostMeta.cssTokens === 'object') ? hostMeta.cssTokens : {};
        const fontSans = tokens['--font-sans'];
        if (typeof fontSans === 'string' && fontSans.trim()) {
          root.style.setProperty('--host-font-sans', fontSans.trim());
        } else {
          root.style.removeProperty('--host-font-sans');
        }
      }

      function closeAllDropdowns(exceptCloser) {
        for (const closer of openDropdownClosers) {
          if (closer !== exceptCloser) closer();
        }
      }

      function createDropdown(containerEl, options, onChange) {
        const wrap = document.createElement('div');
        wrap.className = 'lt-dd';
        wrap.setAttribute('data-open', '0');

        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'lt-dd-trigger';
        trigger.setAttribute('role', 'combobox');
        trigger.setAttribute('aria-expanded', 'false');

        const labelSpan = document.createElement('span');
        labelSpan.className = 'lt-dd-label';
        const caretSpan = document.createElement('span');
        caretSpan.className = 'lt-dd-caret';
        caretSpan.innerHTML = CHEVRON_SVG;
        trigger.appendChild(labelSpan);
        trigger.appendChild(caretSpan);

        const menu = document.createElement('div');
        menu.className = 'lt-dd-menu';
        menu.setAttribute('role', 'listbox');
        menu.hidden = true;

        let currentVal = options[0] ? String(options[0].value) : '';
        const optItems = [];

        const close = () => {
          wrap.setAttribute('data-open', '0');
          trigger.setAttribute('aria-expanded', 'false');
          menu.hidden = true;
        };
        openDropdownClosers.add(close);

        const buildSwatches = (colors) => {
          if (!Array.isArray(colors) || colors.length === 0) return null;
          const box = document.createElement('span');
          box.className = 'lt-swatches';
          box.setAttribute('aria-hidden', 'true');
          for (const c of colors) {
            const dot = document.createElement('span');
            dot.className = 'lt-swatch';
            dot.style.background = c;
            box.appendChild(dot);
          }
          return box;
        };

        const setValue = (val) => {
          currentVal = String(val);
          let matched = null;
          for (const item of optItems) {
            const sel = item.val === currentVal;
            item.btn.setAttribute('data-selected', sel ? '1' : '0');
            item.btn.setAttribute('aria-selected', sel ? 'true' : 'false');
            if (sel) matched = item;
          }
          if (matched) {
            labelSpan.textContent = '';
            const txt = document.createElement('span');
            txt.textContent = tr(matched.labelKey);
            labelSpan.appendChild(txt);
            const sw = buildSwatches(matched.swatches);
            if (sw) labelSpan.appendChild(sw);
          }
        };

        const refreshLabels = () => {
          for (const item of optItems) {
            item.textSpan.textContent = tr(item.labelKey);
          }
          setValue(currentVal);
        };

        for (const opt of options) {
          const valStr = String(opt.value);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'lt-dd-opt';
          btn.setAttribute('role', 'option');
          btn.setAttribute('data-val', valStr);
          btn.setAttribute('data-selected', '0');

          const mainSpan = document.createElement('span');
          mainSpan.className = 'lt-dd-opt-main';
          const textSpan = document.createElement('span');
          textSpan.textContent = tr(opt.labelKey);
          mainSpan.appendChild(textSpan);
          const sw = buildSwatches(opt.swatches);
          if (sw) mainSpan.appendChild(sw);

          const chk = document.createElement('span');
          chk.className = 'lt-dd-check';
          chk.innerHTML = CHECK_SVG;

          btn.appendChild(mainSpan);
          btn.appendChild(chk);
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            setValue(valStr);
            close();
            onChange(valStr);
          });
          menu.appendChild(btn);
          optItems.push({ val: valStr, labelKey: opt.labelKey, swatches: opt.swatches || null, btn, textSpan });
        }

        trigger.addEventListener('click', (e) => {
          e.stopPropagation();
          const isOpen = wrap.getAttribute('data-open') === '1';
          closeAllDropdowns(close);
          if (isOpen) {
            close();
          } else {
            wrap.setAttribute('data-open', '1');
            trigger.setAttribute('aria-expanded', 'true');
            menu.hidden = false;
          }
        });

        wrap.appendChild(trigger);
        wrap.appendChild(menu);
        containerEl.appendChild(wrap);
        setValue(currentVal);

        return { setValue, refreshLabels, close, trigger };
      }

      function bindToggle(btnEl, onChange) {
        btnEl.addEventListener('click', () => {
          const next = btnEl.getAttribute('aria-checked') !== 'true';
          btnEl.setAttribute('aria-checked', next ? 'true' : 'false');
          onChange(next);
        });
        return {
          setChecked(val) {
            btnEl.setAttribute('aria-checked', val ? 'true' : 'false');
          },
        };
      }

      document.addEventListener('click', () => closeAllDropdowns());
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeAllDropdowns();
      });

      const ddLocale = createDropdown(
        $('ctrl-locale'),
        [
          { value: 'auto', labelKey: 'settings.locale.auto' },
          { value: 'zh-CN', labelKey: 'settings.locale.zh' },
          { value: 'en', labelKey: 'settings.locale.en' },
        ],
        (v) => saveSettings({ locale: v })
      );

      const ddTheme = createDropdown(
        $('ctrl-theme'),
        [
          { value: 'native', labelKey: 'settings.themePreset.native' },
          { value: 'minimal', labelKey: 'settings.themePreset.minimal' },
          { value: 'elevated', labelKey: 'settings.themePreset.elevated' },
        ],
        (v) => saveSettings({ themePreset: v })
      );

      let shinePreviewTimer = 0;
      function playShinePreview(triggerEl, palette) {
        if (!triggerEl) return;
        const prev = triggerEl.querySelector('.lt-dd-shine-ring');
        if (prev) prev.remove();
        if (shinePreviewTimer) {
          clearTimeout(shinePreviewTimer);
          shinePreviewTimer = 0;
        }
        const ring = document.createElement('span');
        ring.className = 'lt-dd-shine-ring';
        ring.setAttribute('data-shine', String(palette || 'aurora'));
        ring.setAttribute('aria-hidden', 'true');
        const rotor = document.createElement('span');
        rotor.className = 'lt-dd-shine-rotor';
        ring.appendChild(rotor);
        triggerEl.appendChild(ring);
        shinePreviewTimer = setTimeout(() => {
          shinePreviewTimer = 0;
          ring.remove();
        }, 1300);
      }

      const ddShinePalette = createDropdown(
        $('ctrl-shine-palette'),
        [
          {
            value: 'aurora',
            labelKey: 'settings.shinePalette.aurora',
            swatches: ['linear-gradient(to top, #48c6ef 0%, #6f86d6 100%)', '#e86f8c'],
          },
          {
            value: 'starlight',
            labelKey: 'settings.shinePalette.starlight',
            swatches: ['linear-gradient(135deg, #0ea5e9, #6366f1 52%, #d946ef)', '#f43f5e'],
          },
          {
            value: 'celadon',
            labelKey: 'settings.shinePalette.celadon',
            swatches: ['linear-gradient(120deg, #84fab0 0%, #8fd3f4 100%)', '#f28b6e'],
          },
          {
            value: 'mist',
            labelKey: 'settings.shinePalette.mist',
            swatches: ['linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%)', '#e08a7e'],
          },
        ],
        (v) => {
          playShinePreview(ddShinePalette.trigger, v);
          saveSettings({ activeConversations: { shinePalette: v } });
        }
      );

      const ddActiveMode = createDropdown(
        $('ctrl-active-mode'),
        [
          { value: 'recent_pool', labelKey: 'settings.activeMode.recentPool' },
          { value: 'strict_remove', labelKey: 'settings.activeMode.strictRemove' },
        ],
        (v) => saveSettings({ activeConversations: { mode: v } })
      );

      const ddSpacingMode = createDropdown(
        $('ctrl-spacing-mode'),
        [
          { value: 'native', labelKey: 'settings.spacingMode.native' },
          { value: 'adaptive', labelKey: 'settings.spacingMode.adaptive' },
          { value: 'compact', labelKey: 'settings.spacingMode.compact' },
        ],
        (v) => saveSettings({ spacingMode: v })
      );

      const ddStickyLevel = createDropdown(
        $('ctrl-sticky-level'),
        [
          { value: 'none', labelKey: 'settings.stickyLevel.none' },
          { value: 'space', labelKey: 'settings.stickyLevel.space' },
          { value: 'project', labelKey: 'settings.stickyLevel.project' },
          { value: 'topic', labelKey: 'settings.stickyLevel.topic' },
        ],
        (v) => saveSettings({ stickyLevel: v })
      );

      const tglEnabled = bindToggle($('inp-enabled'), (v) => saveSettings({ enabled: v }));
      const tglGuides = bindToggle($('inp-guides'), (v) => saveSettings({ showIndentGuides: v }));
      const tglDisclosure = bindToggle($('inp-disclosure'), (v) => saveSettings({ showDisclosureIcons: v }));
      const tglCounts = bindToggle($('inp-counts'), (v) => saveSettings({ showCounts: v }));
      const tglPowerSaving = bindToggle($('inp-power-saving'), (v) => saveSettings({ powerSavingMode: v }));
      const tglActiveEnabled = bindToggle($('inp-active-enabled'), (v) =>
        saveSettings({ activeConversations: { enabled: v } })
      );
      const tglActiveOffscreenHint = bindToggle($('inp-active-offscreen-hint'), (v) =>
        saveSettings({ activeConversations: { offscreenHint: v } })
      );
      const tglAutoUpdate = bindToggle($('inp-auto-update'), (v) =>
        saveSettings({ updater: { autoUpdate: v } })
      );

      let statusShineTimer = 0;
      function playStatusShineAppear(pillEl, palette) {
        if (!pillEl) return;
        const prev = pillEl.querySelector('.lt-status-shine-burst');
        if (prev) prev.remove();
        if (statusShineTimer) {
          clearTimeout(statusShineTimer);
          statusShineTimer = 0;
        }
        pillEl.setAttribute('data-shine', String(palette || 'aurora'));
        pillEl.classList.remove('is-shine-appear');
        void pillEl.offsetWidth;
        pillEl.classList.add('is-shine-appear');

        const burst = document.createElement('span');
        burst.className = 'lt-status-shine-burst';
        burst.setAttribute('aria-hidden', 'true');
        const rotor = document.createElement('span');
        rotor.className = 'lt-status-shine-burst-rotor';
        burst.appendChild(rotor);
        pillEl.appendChild(burst);

        statusShineTimer = setTimeout(() => {
          statusShineTimer = 0;
          burst.remove();
          pillEl.classList.remove('is-shine-appear');
        }, 1300);
      }

      function normalizeGithubRepoInput(raw) {
        let s = String(raw || '').trim();
        if (!s) return '';
        s = s.replace(/^https?:\\/\\/(?:www\\.)?github\\.com\\//i, '');
        s = s.replace(/^git@github\\.com:/i, '');
        s = s.replace(/\\.git$/i, '');
        s = s.replace(/^\\/+|\\/+$/g, '');
        const parts = s.split('/').filter(Boolean);
        if (parts.length < 2) return '';
        const slug = parts[0] + '/' + parts[1];
        if (!/^[A-Za-z0-9_.-]{1,100}\\/[A-Za-z0-9_.-]{1,100}$/.test(slug) || slug.includes('..')) {
          return '';
        }
        return slug;
      }

      const sortModeBtns = [$('btn-sort-active'), $('btn-sort-free')];
      for (const btn of sortModeBtns) {
        btn.addEventListener('click', () => {
          const val = btn.getAttribute('data-value') === 'free' ? 'free' : 'active';
          const cur = currentPayload?.settings?.sorting?.mode || 'active';
          if (val === cur) return;
          for (const b of sortModeBtns) {
            b.setAttribute('aria-checked', b === btn ? 'true' : 'false');
          }
          $('row-free-float').hidden = val !== 'free';
          saveSettings({ sorting: { mode: val } });
        });
      }

      const freeFloatBtns = [
        $('btn-float-spaces'),
        $('btn-float-projects'),
        $('btn-float-topics'),
        $('btn-float-convs'),
      ];
      for (const btn of freeFloatBtns) {
        btn.addEventListener('click', () => {
          const key = btn.getAttribute('data-key');
          if (!key) return;
          const next = btn.getAttribute('aria-pressed') !== 'true';
          btn.setAttribute('aria-pressed', next ? 'true' : 'false');
          saveSettings({ sorting: { [key]: next } });
        });
      }

      function renderTexts() {
        const loc = normalizeLocale(currentPayload?.settings?.locale || 'auto', currentPayload?.hostMeta?.locale);
        document.documentElement.lang = loc;
        document.title = tr('settings.pageTitle');

        $('ui-title').textContent = tr('settings.pageTitle');
        $('ui-subtitle').textContent = tr('settings.subtitle');
        $('inp-enabled').setAttribute('aria-label', tr('settings.enabled.aria'));

        $('grp-appearance').textContent = tr('settings.group.appearance');
        $('lbl-locale').textContent = tr('settings.locale.label');
        $('desc-locale').textContent = tr('settings.locale.desc');
        $('lbl-spacing-mode').textContent = tr('settings.spacingMode.label');
        $('desc-spacing-mode').textContent = tr('settings.spacingMode.desc');
        $('lbl-guides').textContent = tr('settings.guides.label');
        $('desc-guides').textContent = tr('settings.guides.desc');
        $('lbl-disclosure').textContent = tr('settings.disclosureIcons.label');
        $('desc-disclosure').textContent = tr('settings.disclosureIcons.desc');
        $('lbl-counts').textContent = tr('settings.showCounts.label');
        $('desc-counts').textContent = tr('settings.showCounts.desc');
        $('lbl-sticky-level').textContent = tr('settings.stickyLevel.label');
        $('desc-sticky-level').textContent = tr('settings.stickyLevel.desc');
        $('lbl-power-saving').textContent = tr('settings.powerSavingMode.label');
        $('desc-power-saving').textContent = tr('settings.powerSavingMode.desc');
        $('lbl-theme').textContent = tr('settings.themePreset.label');
        $('desc-theme').textContent = tr('settings.themePreset.desc');

        $('grp-active').textContent = tr('settings.group.active');
        $('lbl-shine-palette').textContent = tr('settings.shinePalette.label');
        $('desc-shine-palette').textContent = tr('settings.shinePalette.desc');
        $('lbl-active-enabled').textContent = tr('settings.activeEnabled.label');
        $('desc-active-enabled').textContent = tr('settings.activeEnabled.desc');
        $('lbl-active-offscreen-hint').textContent = tr('settings.activeOffscreenHint.label');
        $('desc-active-offscreen-hint').textContent = tr('settings.activeOffscreenHint.desc');
        $('lbl-active-mode').textContent = tr('settings.activeMode.label');
        $('desc-active-mode').textContent = tr('settings.activeMode.desc');
        $('lbl-active-max').textContent = tr('settings.activeMaxItems.label');
        $('desc-active-max').textContent = tr('settings.activeMaxItems.desc');
        $('unit-active-max').textContent = tr('settings.activeMaxItems.unit');

        $('grp-sorting').textContent = tr('settings.group.sorting');
        $('lbl-sorting-mode').textContent = tr('settings.sortingMode.label');
        $('desc-sorting-mode').textContent = tr('settings.sortingMode.desc');
        $('btn-sort-active').textContent = tr('settings.sortingMode.active');
        $('btn-sort-free').textContent = tr('settings.sortingMode.free');
        $('lbl-free-float').textContent = tr('settings.freeFloat.label');
        $('desc-free-float').textContent = tr('settings.freeFloat.desc');
        $('btn-float-spaces').textContent = tr('settings.freeFloat.spaces');
        $('btn-float-projects').textContent = tr('settings.freeFloat.projects');
        $('btn-float-topics').textContent = tr('settings.freeFloat.topics');
        $('btn-float-convs').textContent = tr('settings.freeFloat.convs');

        $('grp-data').textContent = tr('settings.group.data');
        $('lbl-export').textContent = tr('settings.export.label');
        $('desc-export').textContent = tr('settings.export.desc');
        $('btn-export').textContent = tr('settings.export.btn');
        $('lbl-import').textContent = tr('settings.import.label');
        $('desc-import').textContent = tr('settings.import.desc');
        $('btn-import').textContent = tr('settings.import.btn');
        $('lbl-reset').textContent = tr('settings.reset.label');
        $('desc-reset').textContent = tr('settings.reset.desc');
        $('btn-reset').textContent = tr('settings.reset.btn');

        const verText = 'v' + String(currentPayload.version || '${escapeHtml(version)}');
        $('grp-updater').textContent = tr('settings.group.updater');
        $('lbl-auto-update').textContent = tr('settings.autoUpdate.label');
        $('desc-auto-update').textContent = tr('settings.autoUpdate.desc', { version: verText });
        $('lbl-github-repo').textContent = tr('settings.githubRepo.label');
        $('desc-github-repo').textContent = tr('settings.githubRepo.desc');
        $('inp-github-repo').placeholder = tr('settings.githubRepo.placeholder');
        $('lbl-reinject').textContent = tr('settings.reinject.label');
        $('desc-reinject').textContent = tr('settings.reinject.desc');
        $('btn-reinject').textContent = tr('settings.reinject.btn');

        $('grp-danger').textContent = tr('settings.group.danger');
        $('lbl-delete-plugin').textContent = tr('settings.delete.label');
        $('desc-delete-plugin').textContent = tr('settings.delete.desc');
        $('btn-delete-plugin').textContent = tr('settings.delete.btn');

        $('dlg-reset-title').textContent = tr('dialog.resetLayoutTitle');
        $('dlg-reset-desc').textContent = tr('dialog.resetLayoutDesc');
        $('dlg-reset-cancel').textContent = tr('common.cancel');
        $('dlg-reset-confirm').textContent = tr('common.confirm');

        $('dlg-delete-title').textContent = tr('settings.delete.modalTitle');
        $('dlg-delete-desc').textContent = tr('settings.delete.modalBody');
        $('dlg-delete-cancel').textContent = tr('common.cancel');
        $('dlg-delete-confirm').textContent = tr('settings.delete.confirm');

        ddLocale.refreshLabels();
        ddTheme.refreshLabels();
        ddShinePalette.refreshLabels();
        ddSpacingMode.refreshLabels();
        ddStickyLevel.refreshLabels();
        ddActiveMode.refreshLabels();
      }

      function renderValues() {
        const s = currentPayload.settings || {};
        const ac = s.activeConversations || {};
        const sort = s.sorting || {};
        const upd = s.updater || {};
        const cdp = currentPayload.cdp || {};
        const isEnabled = s.enabled !== false;
        const shinePalette = ac.shinePalette || 'aurora';

        $('ui-version').textContent = 'v' + String(currentPayload.version || '${escapeHtml(version)}');
        tglEnabled.setChecked(isEnabled);

        ddLocale.setValue(s.locale || 'auto');
        ddSpacingMode.setValue(s.spacingMode || (s.compactIndent ? 'compact' : 'adaptive'));
        tglGuides.setChecked(s.showIndentGuides !== false);
        tglDisclosure.setChecked(s.showDisclosureIcons !== false);
        tglCounts.setChecked(s.showCounts !== false);
        ddStickyLevel.setValue(s.stickyLevel || 'none');
        tglPowerSaving.setChecked(Boolean(s.powerSavingMode));
        ddTheme.setValue(s.themePreset || 'native');

        const activeOn = ac.enabled !== false;
        const activeMode = ac.mode || 'recent_pool';
        ddShinePalette.setValue(ac.shinePalette || 'aurora');
        tglActiveEnabled.setChecked(activeOn);
        tglActiveOffscreenHint.setChecked(ac.offscreenHint !== false);
        ddActiveMode.setValue(activeMode);
        const maxInp = $('inp-active-max');
        if (document.activeElement !== maxInp) {
          maxInp.value = String(ac.maxItems || 5);
        }
        $('row-active-mode').setAttribute('data-disabled', activeOn ? '0' : '1');
        $('row-active-max').setAttribute('data-disabled', activeOn ? '0' : '1');

        const sortMode = sort.mode === 'free' ? 'free' : 'active';
        $('btn-sort-active').setAttribute('aria-checked', sortMode === 'active' ? 'true' : 'false');
        $('btn-sort-free').setAttribute('aria-checked', sortMode === 'free' ? 'true' : 'false');
        $('row-free-float').hidden = sortMode !== 'free';
        $('btn-float-spaces').setAttribute('aria-pressed', sort.floatSpaces ? 'true' : 'false');
        $('btn-float-projects').setAttribute('aria-pressed', sort.floatProjects ? 'true' : 'false');
        $('btn-float-topics').setAttribute('aria-pressed', sort.floatTopics ? 'true' : 'false');
        $('btn-float-convs').setAttribute('aria-pressed', sort.floatConvs ? 'true' : 'false');

        const connected = isEnabled && Boolean(cdp.connected);
        const statusPill = $('ui-status-pill');
        statusPill.setAttribute('data-connected', connected ? '1' : '0');
        statusPill.setAttribute('data-shine', shinePalette);
        if (!isEnabled) {
          $('ui-status-summary').textContent = tr('settings.status.disabled');
        } else if (connected) {
          $('ui-status-summary').textContent =
            tr('settings.status.connected') + ' · ' + tr('settings.status.windows', { count: Number(cdp.attachedCount) || 0 });
        } else if (cdp.cdpPort && cdp.lastError) {
          $('ui-status-summary').textContent = tr('settings.status.attachFailed', {
            port: cdp.cdpPort,
            error: cdp.lastError,
          });
        } else if (cdp.cdpPort) {
          $('ui-status-summary').textContent = tr('settings.status.waitingWindow', { port: cdp.cdpPort });
        } else {
          $('ui-status-summary').textContent = tr('settings.status.disconnected');
        }
        tglAutoUpdate.setChecked(upd.autoUpdate !== false);
        const repoInp = $('inp-github-repo');
        if (document.activeElement !== repoInp) {
          repoInp.value = String(upd.githubRepo || 'L1keyneko/agy-lattice');
        }
        $('btn-reinject').disabled = !isEnabled;
      }

      function syncAll(payload) {
        if (!payload || typeof payload !== 'object') return;
        currentPayload = payload;
        applyHostTheme(payload.hostMeta);
        renderTexts();
        renderValues();
      }

      async function postApi(url, body) {
        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-lattice-token': AUTH_TOKEN,
          },
          body: JSON.stringify(body || {}),
        });
        const data = await resp.json().catch(() => ({ ok: false, error: 'Invalid response' }));
        if (!resp.ok || data.ok === false) {
          throw new Error(data.error || 'Request failed');
        }
        return data;
      }

      async function saveSettings(patch) {
        try {
          const res = await postApi('/api/settings', patch);
          if (res.payload) syncAll(res.payload);
          showToast(tr('settings.banner.saved'), 'info');
        } catch (err) {
          showToast(err.message || tr('toast.actionFailed'), 'error');
        }
      }

      $('inp-active-max').addEventListener('change', (e) => {
        const val = Math.min(20, Math.max(1, Math.round(Number(e.target.value) || 5)));
        e.target.value = String(val);
        saveSettings({ activeConversations: { maxItems: val } });
      });

      $('inp-github-repo').addEventListener('change', (e) => {
        const raw = String(e.target.value || '').trim();
        const fallback = currentPayload?.settings?.updater?.githubRepo || 'L1keyneko/agy-lattice';
        const normalized = raw ? normalizeGithubRepoInput(raw) : 'L1keyneko/agy-lattice';
        if (!normalized) {
          e.target.value = fallback;
          showToast(tr('settings.githubRepo.invalid'), 'error');
          return;
        }
        e.target.value = normalized;
        if (normalized !== fallback) {
          saveSettings({ updater: { githubRepo: normalized } });
        }
      });

      $('inp-github-repo').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.target.blur();
        }
      });

      $('btn-reinject').addEventListener('click', async () => {
        if (currentPayload?.settings?.enabled === false) {
          showToast(tr('settings.reinject.disabledHint'), 'error');
          return;
        }
        try {
          const res = await postApi('/api/reinject', {});
          const cnt = Array.isArray(res.results) ? res.results.filter((r) => r.ok).length : 0;
          showToast(tr('settings.status.reinjectDone', { count: cnt }), 'info');
          if (res.payload) syncAll(res.payload);
          const palette = currentPayload?.settings?.activeConversations?.shinePalette || 'aurora';
          playStatusShineAppear($('ui-status-pill'), palette);
        } catch (err) {
          showToast(err.message || tr('toast.actionFailed'), 'error');
        }
      });

      $('btn-export').addEventListener('click', async () => {
        try {
          const resp = await fetch('/api/export', { cache: 'no-store' });
          const data = await resp.json();
          if (!resp.ok || !data.ok || !data.bundle) throw new Error(data.error || 'Export failed');
          const blob = new Blob([JSON.stringify(data.bundle, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'agy-lattice-backup.json';
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (err) {
          showToast(err.message || tr('toast.actionFailed'), 'error');
        }
      });

      $('btn-import').addEventListener('click', () => {
        $('inp-import-file').value = '';
        $('inp-import-file').click();
      });

      $('inp-import-file').addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const res = await postApi('/api/import', parsed);
          if (res.payload) syncAll(res.payload);
          showToast(tr('settings.banner.importSuccess'), 'info');
        } catch (err) {
          showToast(tr('settings.banner.importError', { reason: err.message || 'Invalid JSON' }), 'error');
        }
      });

      function attachDialogBackdropClose(dialogEl) {
        if (!dialogEl || 'closedBy' in HTMLDialogElement.prototype) return;
        const isOutside = (e) => {
          const r = dialogEl.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        let pressedOutside = false;
        dialogEl.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e); });
        dialogEl.addEventListener('pointerup', (e) => { if (pressedOutside && isOutside(e)) dialogEl.close(''); });
      }

      const resetDialog = $('dlg-reset');
      attachDialogBackdropClose(resetDialog);

      $('btn-reset').addEventListener('click', () => {
        resetDialog.returnValue = '';
        resetDialog.showModal();
      });

      resetDialog.addEventListener('close', async () => {
        const choice = resetDialog.returnValue;
        resetDialog.returnValue = '';
        if (choice !== 'confirm') return;
        try {
          const res = await postApi('/api/reset', {});
          if (res.payload) syncAll(res.payload);
          showToast(tr('settings.banner.resetDone'), 'info');
        } catch (err) {
          showToast(err.message || tr('toast.actionFailed'), 'error');
        }
      });

      const deleteDialog = $('dlg-delete');
      attachDialogBackdropClose(deleteDialog);

      $('btn-delete-plugin').addEventListener('click', () => {
        deleteDialog.returnValue = '';
        deleteDialog.showModal();
      });

      deleteDialog.addEventListener('close', async () => {
        const choice = deleteDialog.returnValue;
        deleteDialog.returnValue = '';
        if (choice !== 'confirm') return;
        const btn = $('btn-delete-plugin');
        btn.disabled = true;
        try {
          await postApi('/api/uninstall', {});
          cleanupConnections();
          showToast(tr('settings.banner.uninstallDone'), 'info');
        } catch (err) {
          btn.disabled = false;
          showToast(err.message || tr('toast.actionFailed'), 'error');
        }
      });

      syncAll(currentPayload);

      // 短连接轻量轮询同步（替代长连接 SSE，避免 Chromium HTTP/1.1 6 连接池被占满导致设置页卡死加载不出）
      let pollTimer = 0;
      let stateFetchCtrl = null;
      let pollInFlight = false;

      async function fetchLatestState() {
        if (pollInFlight) return;
        pollInFlight = true;
        try {
          stateFetchCtrl = typeof AbortController === 'function' ? new AbortController() : null;
          const timeoutId = stateFetchCtrl ? setTimeout(() => stateFetchCtrl.abort(), 4000) : 0;
          try {
            const resp = await fetch('/api/state', {
              cache: 'no-store',
              signal: stateFetchCtrl ? stateFetchCtrl.signal : undefined,
            });
            const data = await resp.json().catch(() => null);
            if (!resp.ok || !data || data.ok === false) {
              throw new Error((data && data.error) || 'Fetch state failed');
            }
            syncAll(data);
            const toastEl = $('ui-toast');
            if (toastEl.getAttribute('data-tone') === 'error') {
              showToast('');
            }
          } finally {
            if (timeoutId) clearTimeout(timeoutId);
            stateFetchCtrl = null;
          }
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          showToast(tr('settings.banner.disconnected'), 'error');
        } finally {
          pollInFlight = false;
        }
      }

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          fetchLatestState();
        }
      });
      window.addEventListener('focus', () => {
        fetchLatestState();
      });

      pollTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          fetchLatestState();
        }
      }, 2500);

      const cleanupConnections = () => {
        if (pollTimer) {
          window.clearInterval(pollTimer);
          pollTimer = 0;
        }
        if (stateFetchCtrl) {
          try { stateFetchCtrl.abort(); } catch {}
          stateFetchCtrl = null;
        }
      };
      window.addEventListener('pagehide', cleanupConnections);
      window.addEventListener('beforeunload', cleanupConnections);
    })();
  </script>
</body>
</html>
`;
}
