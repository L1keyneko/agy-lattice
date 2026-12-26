import crypto from 'node:crypto';
import http from 'node:http';
import { redactSecretText } from '../shared/fs-safe.mjs';

const LOCAL_HOST_RE = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i;
const LOCAL_ORIGIN_RE = /^(?:vscode-file:\/\/|app:\/\/|file:\/\/|https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$))/i;
const MAX_BODY_BYTES = 512 * 1024;
const MAX_SSE_CLIENTS = 6;

export function validateHostHeader(hostHeader) {
  if (typeof hostHeader !== 'string') return false;
  return LOCAL_HOST_RE.test(hostHeader.trim());
}

export function validateOriginHeader(originHeader) {
  if (originHeader === undefined || originHeader === null || originHeader === '') return true;
  if (typeof originHeader !== 'string') return false;
  const trimmed = originHeader.trim();
  if (!trimmed || trimmed === 'null') return true;
  return LOCAL_ORIGIN_RE.test(trimmed);
}

export function timingSafeTokenEqual(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string') return false;
  if (!actual || !expected) return false;
  const aBuf = Buffer.from(actual, 'utf8');
  const bBuf = Buffer.from(expected, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const fail = (statusCode, message) => {
      if (settled) return;
      settled = true;
      const err = new Error(message);
      err.statusCode = statusCode;
      reject(err);
    };

    req.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      total += buf.length;
      if (total > maxBytes) {
        fail(413, 'Request body too large');
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('JSON body must be an object');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Invalid JSON request body');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      fail(400, err && err.message ? err.message : 'Request stream error');
    });
  });
}

function sendJson(res, statusCode, payload, extraHeaders = {}, headOnly = false) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    ...extraHeaders,
  });
  res.end(headOnly ? undefined : body);
}

function sendText(res, statusCode, contentType, body, extraHeaders = {}, headOnly = false) {
  const text = String(body || '');
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(text, 'utf8'),
    ...extraHeaders,
  });
  res.end(headOnly ? undefined : text);
}

/**
 * 严格绑定 127.0.0.1 的本地 HTTP + SSE 控制面服务，为 Aux Pane 设置面板提供实时双向同步。
 */
export function createLocalHttpServer({
  host = '127.0.0.1',
  port = 0,
  authToken = crypto.randomBytes(24).toString('hex'),
  getHealth = () => ({ ok: true }),
  getFullPayload = () => ({}),
  getGraphMetrics = async () => ({ conversations: {}, sharedFiles: [] }),
  getSettingsHtml = null,
  getGraphHtml = null,
  onGraphAction = async () => ({ ok: true }),
  onUpdateSettings = async () => ({ ok: true }),
  onPatch = async () => ({ ok: true }),
  onExport = async () => ({}),
  onImport = async () => ({ ok: true }),
  onReset = async () => ({ ok: true }),
  onReinject = async () => ({ ok: true }),
  onCheckUpdate = async () => ({ ok: true }),
  onApplyUpdate = async () => ({ ok: true }),
  onUninstall = async () => ({ ok: true }),
  logger,
} = {}) {
  if (host !== '127.0.0.1') {
    throw new Error(`Local HTTP server must bind to 127.0.0.1, got "${host}"`);
  }

  const sseClients = new Set();

  function broadcastSse(eventName, data) {
    if (sseClients.size === 0) return;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of [...sseClients]) {
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  async function handleRequest(req, res) {
    const headers = req && req.headers ? req.headers : {};
    if (!validateHostHeader(headers.host)) {
      sendJson(res, 403, { ok: false, error: 'Forbidden host header' });
      return;
    }
    if (!validateOriginHeader(headers.origin)) {
      sendJson(res, 403, { ok: false, error: 'Forbidden origin header' });
      return;
    }

    const extraHeaders = {};
    if (headers.origin) {
      extraHeaders.Vary = 'Origin';
    }

    let pathname = '/';
    try {
      const urlObj = new URL(String(req.url || '/'), 'http://127.0.0.1');
      pathname = urlObj.pathname;
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid URL' }, extraHeaders);
      return;
    }

    const method = String(req.method || 'GET').toUpperCase();

    try {
      if ((pathname === '/' || pathname === '/settings.html') && typeof getSettingsHtml === 'function') {
        if (method !== 'GET' && method !== 'HEAD') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        const html = await getSettingsHtml();
        sendText(res, 200, 'text/html; charset=utf-8', html, extraHeaders, method === 'HEAD');
        return;
      }

      if (pathname === '/graph.html' && typeof getGraphHtml === 'function') {
        if (method !== 'GET' && method !== 'HEAD') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        const html = await getGraphHtml();
        sendText(res, 200, 'text/html; charset=utf-8', html, extraHeaders, method === 'HEAD');
        return;
      }

      if (pathname === '/health') {
        if (method !== 'GET' && method !== 'HEAD') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        const health = await getHealth();
        sendJson(res, 200, { ok: true, ...health }, extraHeaders, method === 'HEAD');
        return;
      }

      if (pathname === '/api/state') {
        if (method !== 'GET' && method !== 'HEAD') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        const payload = await getFullPayload();
        sendJson(res, 200, { ok: true, ...payload }, extraHeaders, method === 'HEAD');
        return;
      }

      if (pathname === '/api/graph-metrics') {
        if (method !== 'GET' && method !== 'HEAD') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        const metrics = await getGraphMetrics();
        sendJson(res, 200, { ok: true, metrics }, extraHeaders, method === 'HEAD');
        return;
      }

      if (pathname === '/api/events') {
        if (method !== 'GET') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        // 限制最大 SSE 并发连接数，避免占满浏览器 HTTP/1.1 6 连接池
        while (sseClients.size >= MAX_SSE_CLIENTS) {
          const oldest = sseClients.values().next().value;
          if (!oldest) break;
          sseClients.delete(oldest);
          try {
            oldest.end();
          } catch {}
        }
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
          'X-Content-Type-Options': 'nosniff',
          ...extraHeaders,
        });
        if (typeof res.flushHeaders === 'function') res.flushHeaders();
        sseClients.add(res);
        const initial = await getFullPayload();
        res.write(`event: sync\ndata: ${JSON.stringify(initial)}\n\n`);
        let cleaned = false;
        const cleanup = () => {
          if (cleaned) return;
          cleaned = true;
          clearInterval(heartbeat);
          sseClients.delete(res);
        };
        const heartbeat = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            cleanup();
          }
        }, 25_000);
        if (typeof heartbeat.unref === 'function') heartbeat.unref();
        req.on('close', cleanup);
        res.on('close', cleanup);
        res.on('error', cleanup);
        return;
      }

      if (pathname === '/api/export') {
        if (method !== 'GET') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        const bundle = await onExport();
        sendJson(res, 200, { ok: true, bundle }, extraHeaders);
        return;
      }

      if (
        pathname === '/api/settings' ||
        pathname === '/api/patch' ||
        pathname === '/api/graph-action' ||
        pathname === '/api/import' ||
        pathname === '/api/reset' ||
        pathname === '/api/reinject' ||
        pathname === '/api/update/check' ||
        pathname === '/api/update/apply' ||
        pathname === '/api/uninstall'
      ) {
        if (method !== 'POST') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        const suppliedToken = Array.isArray(headers['x-lattice-token'])
          ? headers['x-lattice-token'][0]
          : headers['x-lattice-token'];
        if (!timingSafeTokenEqual(suppliedToken, authToken)) {
          sendJson(res, 401, { ok: false, error: 'Unauthorized' }, extraHeaders);
          return;
        }
        const body = await readJsonBody(req);
        if (pathname === '/api/settings') {
          const result = await onUpdateSettings(body);
          sendJson(res, result.ok === false ? 400 : 200, result, extraHeaders);
          return;
        }
        if (pathname === '/api/patch') {
          const result = await onPatch(body);
          sendJson(res, result.ok === false ? 400 : 200, result, extraHeaders);
          return;
        }
        if (pathname === '/api/graph-action') {
          const result = await onGraphAction(body);
          sendJson(res, result.ok === false ? 400 : 200, result, extraHeaders);
          return;
        }
        if (pathname === '/api/import') {
          const result = await onImport(body);
          sendJson(res, result.ok === false ? 400 : 200, result, extraHeaders);
          return;
        }
        if (pathname === '/api/reset') {
          const result = await onReset(body);
          sendJson(res, 200, result, extraHeaders);
          return;
        }
        if (pathname === '/api/update/check') {
          const result = await onCheckUpdate(body);
          sendJson(res, 200, result, extraHeaders);
          return;
        }
        if (pathname === '/api/update/apply') {
          const result = await onApplyUpdate(body);
          sendJson(res, 200, result, extraHeaders);
          return;
        }
        if (pathname === '/api/uninstall') {
          const result = await onUninstall(body);
          sendJson(res, 200, result, extraHeaders);
          return;
        }
        const result = await onReinject(body);
        sendJson(res, 200, result, extraHeaders);
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Not found' }, extraHeaders);
    } catch (err) {
      const code = Number(err && err.statusCode) || 500;
      const msg = redactSecretText(err && err.message ? err.message : 'Internal server error');
      if (code >= 500 && logger && typeof logger.error === 'function') {
        logger.error('HTTP request error:', msg);
      }
      sendJson(res, code, { ok: false, error: msg }, extraHeaders);
    }
  }

  const server = http.createServer((req, res) => {
    handleRequest(req, res);
  });

  function start() {
    return new Promise((resolve, reject) => {
      const onErr = (err) => {
        server.off('listening', onListen);
        reject(err);
      };
      const onListen = () => {
        server.off('error', onErr);
        resolve(getAddress());
      };
      server.once('error', onErr);
      server.once('listening', onListen);
      server.listen(port, '127.0.0.1');
    });
  }

  function stop() {
    for (const res of [...sseClients]) {
      try {
        res.end();
      } catch {}
    }
    sseClients.clear();
    return new Promise((resolve) => {
      if (!server.listening) {
        resolve();
        return;
      }
      server.close(() => resolve());
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
    });
  }

  function getAddress() {
    const addr = server.address();
    if (!addr || typeof addr === 'string') return { host: '127.0.0.1', port: 0 };
    return { host: addr.address || '127.0.0.1', port: addr.port || 0 };
  }

  return {
    server,
    authToken,
    handleRequest,
    broadcastSse,
    start,
    stop,
    getAddress,
  };
}
