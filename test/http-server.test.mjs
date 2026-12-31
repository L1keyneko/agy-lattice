import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { bundleRendererSource } from '../src/cdp/bundle.mjs';
import { createCdpInjector } from '../src/cdp/injector.mjs';
import { assertAllowedCdpMethod, isEligibleTarget } from '../src/cdp/transport.mjs';
import { createLatticeDaemon } from '../src/daemon/lattice-daemon.mjs';

test('CDP domain allowlist blocks non-whitelisted domains and filters targets safely', () => {
  assert.equal(assertAllowedCdpMethod('Page.enable'), 'Page.enable');
  assert.equal(assertAllowedCdpMethod('Runtime.evaluate'), 'Runtime.evaluate');
  assert.equal(assertAllowedCdpMethod('Target.getTargets'), 'Target.getTargets');
  assert.throws(() => assertAllowedCdpMethod('Network.getCookies'), /Blocked CDP domain/);

  assert.equal(
    isEligibleTarget({ type: 'page', url: 'vscode-file://vscode-app/workbench.html', title: 'Antigravity', webSocketDebuggerUrl: 'ws://127.0.0.1/1' }),
    true
  );
  assert.equal(
    isEligibleTarget({ type: 'page', url: 'devtools://devtools/bundled/inspector.html', title: 'DevTools', webSocketDebuggerUrl: 'ws://127.0.0.1/2' }),
    false
  );
  assert.equal(
    isEligibleTarget({ type: 'page', url: 'http://127.0.0.1:4555/settings.html', title: 'AGY Lattice Settings', webSocketDebuggerUrl: 'ws://127.0.0.1/3' }),
    false
  );
});

test('bundleRendererSource produces syntactically valid browser bundle with stable hash', () => {
  const { source, bundleHash } = bundleRendererSource();
  assert.equal(typeof bundleHash, 'string');
  assert.equal(bundleHash.length, 12);
  assert.ok(source.length > 5000);
  // Syntax check via Function constructor (does not execute body)
  assert.doesNotThrow(() => new Function(source));
});

test('Sidecar HTTP server enforces auth token and supports settings, patch, export/import, and Aux Pane HTML', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-lattice-http-'));
  const daemon = createLatticeDaemon({
    dataDir: dir,
    httpPort: 0,
    enableCdp: false,
    enableHttp: true,
    enableAutoUpdate: false,
  });
  await daemon.start();
  t.after(async () => {
    await daemon.stop({ teardownDom: false });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const { port } = daemon.httpServer.getAddress();
  const baseUrl = `http://127.0.0.1:${port}`;
  const token = daemon.httpServer.authToken;

  // Aux Pane HTML & HEAD probe support
  const headRes = await fetch(`${baseUrl}/settings.html`, { method: 'HEAD' });
  assert.equal(headRes.status, 200);
  const headHealthRes = await fetch(`${baseUrl}/health`, { method: 'HEAD' });
  assert.equal(headHealthRes.status, 200);

  const htmlRes = await fetch(`${baseUrl}/settings.html`);
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.match(html, /<meta name="color-scheme" content="light dark"/);
  assert.match(html, /<dialog id="dlg-reset"/);
  assert.doesNotMatch(html, /new EventSource\(/, 'settings page should use short-lived polling instead of EventSource to avoid HTTP/1.1 6-connection pool starvation');
  assert.match(html, /id="inp-enabled"/);
  assert.match(html, /id="inp-disclosure"/);
  assert.match(html, /id="inp-counts"/);
  assert.match(html, /id="ui-toast"/);
  assert.doesNotMatch(html, /id="ui-banner"/);
  assert.ok(html.indexOf('id="ctrl-locale"') < html.indexOf('id="ctrl-theme"'));
  assert.ok(html.indexOf('id="ctrl-theme"') < html.indexOf('id="ctrl-shine-palette"'));
  assert.ok(html.indexOf('id="ctrl-shine-palette"') < html.indexOf('id="ctrl-spacing-mode"'));
  assert.ok(html.indexOf('id="ctrl-spacing-mode"') < html.indexOf('id="inp-guides"'));
  assert.ok(html.indexOf('id="inp-guides"') < html.indexOf('id="inp-disclosure"'));
  assert.ok(html.indexOf('id="inp-disclosure"') < html.indexOf('id="inp-counts"'));
  assert.ok(html.indexOf('id="inp-counts"') < html.indexOf('id="inp-power-saving"'));
  assert.ok(html.indexOf('id="grp-data"') < html.indexOf('id="sec-updater"'));
  assert.ok(html.indexOf('id="sec-updater"') < html.indexOf('id="inp-auto-update"'));
  assert.ok(html.indexOf('id="inp-auto-update"') < html.indexOf('id="inp-github-repo"'));
  assert.ok(html.indexOf('id="inp-github-repo"') < html.indexOf('id="btn-reinject"'));
  assert.match(html, /id="ui-status-pill"/);
  assert.match(html, /class="lt-status-shine-border"/);
  assert.match(html, /class="lt-status-shine-flow"/);
  assert.ok(html.indexOf('id="lbl-reinject"') < html.indexOf('id="ui-status-pill"'));
  assert.ok(html.indexOf('id="ui-status-pill"') < html.indexOf('id="desc-reinject"'));
  assert.doesNotMatch(html, /id="ui-status-dot"/);
  assert.match(html, /value="L1keyneko\/agy-lattice"/);
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'settings page should contain inline script');
  assert.doesNotThrow(() => new Function(scriptMatch[1]));

  // Reject unauthenticated POST
  const unauthRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ compactIndent: true }),
  });
  assert.equal(unauthRes.status, 401);

  // Authenticated settings update
  const updRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-lattice-token': token },
    body: JSON.stringify({
      locale: 'zh-CN',
      compactIndent: true,
      activeConversations: { mode: 'strict_remove', maxItems: 8 },
    }),
  });
  assert.equal(updRes.status, 200);
  const updJson = await updRes.json();
  assert.equal(updJson.ok, true);
  assert.equal(updJson.payload.settings.enabled, true);
  assert.equal(updJson.payload.settings.spacingMode, 'compact');
  assert.equal(updJson.payload.settings.compactIndent, true);
  assert.equal(updJson.payload.settings.showDisclosureIcons, true);
  assert.equal(updJson.payload.settings.showCounts, true);
  assert.equal(updJson.payload.settings.powerSavingMode, false);
  assert.equal(updJson.payload.settings.activeConversations.mode, 'strict_remove');
  assert.equal(updJson.payload.settings.activeConversations.maxItems, 8);

  // Chinese title, updater copy, & no English-in-parens for theme presets
  const zhHtmlRes = await fetch(`${baseUrl}/settings.html`);
  const zhHtml = await zhHtmlRes.text();
  assert.match(zhHtml, /Lattice · 晶格序列侧栏/);
  assert.match(zhHtml, /id="inp-power-saving"/);
  assert.match(zhHtml, /启动时进行版本检查与静默更新，当前版本 \{version\}。/);
  assert.match(zhHtml, /更新源设置，更新时自动拉取 Release 发布包。/);
  assert.match(zhHtml, /重新向 Antigravity 窗口注入侧边栏界面。/);
  assert.match(zhHtml, /宿主已连接/);
  assert.match(zhHtml, /接管窗口：\{count\}/);
  assert.doesNotMatch(zhHtml, /原生风格 \(Native\)/);

  // Updater settings normalization & persistence
  const updCfgRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-lattice-token': token },
    body: JSON.stringify({
      updater: {
        autoUpdate: false,
        githubRepo: 'https://github.com/L1keyneko/agy-lattice.git',
      },
    }),
  });
  const updCfgJson = await updCfgRes.json();
  assert.equal(updCfgJson.ok, true);
  assert.equal(updCfgJson.payload.settings.updater.autoUpdate, false);
  assert.equal(updCfgJson.payload.settings.updater.githubRepo, 'L1keyneko/agy-lattice');

  // Unauthenticated /api/update/check must be rejected
  const unauthUpdRes = await fetch(`${baseUrl}/api/update/check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(unauthUpdRes.status, 401);

  // Toggle disclosure icons, counts, and powerSavingMode
  const visRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-lattice-token': token },
    body: JSON.stringify({ showDisclosureIcons: false, showCounts: false, powerSavingMode: true }),
  });
  const visJson = await visRes.json();
  assert.equal(visJson.ok, true);
  assert.equal(visJson.payload.settings.showDisclosureIcons, false);
  assert.equal(visJson.payload.settings.showCounts, false);
  assert.equal(visJson.payload.settings.stickyLevel, 'none');
  assert.equal(visJson.payload.settings.powerSavingMode, true);

  // Update stickyLevel to project and reject invalid values back to default
  const stickyRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-lattice-token': token },
    body: JSON.stringify({ stickyLevel: 'project' }),
  });
  const stickyJson = await stickyRes.json();
  assert.equal(stickyJson.ok, true);
  assert.equal(stickyJson.payload.settings.stickyLevel, 'project');

  const invalidStickyRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-lattice-token': token },
    body: JSON.stringify({ stickyLevel: 'invalid_level' }),
  });
  const invalidStickyJson = await invalidStickyRes.json();
  assert.equal(invalidStickyJson.ok, true);
  assert.equal(invalidStickyJson.payload.settings.stickyLevel, 'none');

  // Settings HTML places stickyLevel dropdown directly above indent guides in Appearance
  const settingsHtmlRes = await fetch(`${baseUrl}/`);
  const settingsHtmlText = await settingsHtmlRes.text();
  const spacingIdx = settingsHtmlText.indexOf('id="ctrl-spacing-mode"');
  const stickyIdx = settingsHtmlText.indexOf('id="ctrl-sticky-level"');
  const guidesIdx = settingsHtmlText.indexOf('id="inp-guides"');
  assert.ok(spacingIdx > 0 && stickyIdx > spacingIdx && guidesIdx > stickyIdx, 'stickyLevel should appear directly above indent guides');

  // Toggle enabled off -> disables reinject; toggle back on -> succeeds
  const offRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-lattice-token': token },
    body: JSON.stringify({ enabled: false }),
  });
  const offJson = await offRes.json();
  assert.equal(offJson.ok, true);
  assert.equal(offJson.payload.settings.enabled, false);

  const reinjectOffRes = await fetch(`${baseUrl}/api/reinject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-lattice-token': token },
    body: JSON.stringify({}),
  });
  const reinjectOffJson = await reinjectOffRes.json();
  assert.equal(reinjectOffJson.ok, false);

  const onRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-lattice-token': token },
    body: JSON.stringify({ enabled: true }),
  });
  const onJson = await onRes.json();
  assert.equal(onJson.ok, true);
  assert.equal(onJson.payload.settings.enabled, true);

  // Authenticated patch & export
  const patchRes = await fetch(`${baseUrl}/api/patch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-lattice-token': token },
    body: JSON.stringify({ type: 'createSpace', name: 'Demo Space' }),
  });
  assert.equal(patchRes.status, 200);
  const exportRes = await fetch(`${baseUrl}/api/export`);
  const exportJson = await exportRes.json();
  assert.equal(exportJson.ok, true);
  assert.equal(exportJson.bundle.state.projectsScope.spaces[0].name, 'Demo Space');
});

test('createCdpInjector preserves attachTarget error in lastError instead of clearing it', async () => {
  const injector = createCdpInjector({
    portDiscovery: {
      discoverActivePort: () => ({ port: 9222, wsPath: '', sourceFile: 'mock' }),
    },
    transport: {
      listEligibleTargets: async () => [
        {
          id: 'target-1',
          title: 'Antigravity',
          url: 'http://127.0.0.1:8027/',
          webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/1',
        },
      ],
      CdpSession: {
        connect: async () => {
          throw new Error('ReferenceError: simulated injection failure');
        },
      },
    },
    scanIntervalMs: 0,
  });

  const status = await injector.scanAndAttach();
  assert.equal(status.cdpPort, 9222);
  assert.equal(status.connected, false);
  assert.equal(status.attachedCount, 0);
  assert.match(status.lastError, /simulated injection failure/);
});

test('settings page hides footer meta, renders danger zone, and /api/uninstall removes data & plugin dirs', async (t) => {
  const tmpPluginRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-lattice-uninst-plugin-'));
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-lattice-uninst-data-'));
  fs.writeFileSync(path.join(tmpPluginRoot, 'package.json'), JSON.stringify({ version: '0.2.0' }), 'utf8');

  let uninstallResult = null;
  const daemon = createLatticeDaemon({
    pluginRoot: tmpPluginRoot,
    dataDir: tmpDataDir,
    enableCdp: false,
    enableHttp: true,
    enableAutoUpdate: false,
    allowRemovePluginRoot: true,
    onUninstallCompleted: async (res) => {
      uninstallResult = res;
    },
  });
  await daemon.start();
  t.after(async () => {
    await daemon.stop({ teardownDom: false });
    fs.rmSync(tmpPluginRoot, { recursive: true, force: true });
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  });

  const { port } = daemon.httpServer.getAddress();
  const baseUrl = `http://127.0.0.1:${port}`;
  const token = daemon.httpServer.authToken;

  const html = await (await fetch(`${baseUrl}/`)).text();
  assert.doesNotMatch(html, /meta-dir-val|meta-rev-val/);
  assert.doesNotMatch(html, /lt-logo-grad/);
  assert.match(html, /class="lt-logo-img" src="data:image\/svg\+xml;base64,/);
  assert.match(html, /id="sec-danger"/);
  assert.match(html, /id="btn-delete-plugin"/);
  assert.match(html, /id="dlg-delete"/);

  const unauthRes = await fetch(`${baseUrl}/api/uninstall`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(unauthRes.status, 401);

  const okRes = await fetch(`${baseUrl}/api/uninstall`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-lattice-token': token },
    body: JSON.stringify({}),
  });
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  assert.equal(okJson.ok, true);
  assert.equal(okJson.uninstalled, true);
  assert.ok(uninstallResult && uninstallResult.ok === true);
  assert.equal(fs.existsSync(tmpDataDir), false);
  assert.equal(fs.existsSync(tmpPluginRoot), false);
});
