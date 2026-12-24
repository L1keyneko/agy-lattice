import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { FORBIDDEN_KEYS } from './constants.mjs';

const RETRYABLE_FS_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isSafeKey(key) {
  return typeof key === 'string' && key.length > 0 && !FORBIDDEN_KEYS.has(key);
}

export function cloneJsonValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => cloneJsonValue(item));
  }
  if (isPlainObject(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (!isSafeKey(k)) continue;
      out[k] = cloneJsonValue(v);
    }
    return out;
  }
  return value;
}

export function deepMergeSafe(base, patch) {
  const result = cloneJsonValue(isPlainObject(base) ? base : {});
  if (!isPlainObject(patch)) return result;
  for (const key of Object.keys(patch)) {
    if (!isSafeKey(key)) continue;
    const nextVal = patch[key];
    if (nextVal === undefined) continue;
    if (isPlainObject(nextVal) && isPlainObject(result[key])) {
      result[key] = deepMergeSafe(result[key], nextVal);
    } else {
      result[key] = cloneJsonValue(nextVal);
    }
  }
  return result;
}

export function ensureDirSync(dirPath) {
  if (!dirPath) return;
  fs.mkdirSync(dirPath, { recursive: true });
}

/**
 * 原子写盘（.tmp -> fsync -> rename），兼容 Windows 短暂文件锁重试。
 */
export function writeFileAtomicSync(filePath, content, encoding = 'utf8') {
  const resolved = path.resolve(filePath);
  const dir = path.dirname(resolved);
  ensureDirSync(dir);

  const tmpName = `.${path.basename(resolved)}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  const tmpPath = path.join(dir, tmpName);
  const buf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), encoding);

  let fd = null;
  try {
    fd = fs.openSync(tmpPath, 'w', 0o600);
    fs.writeSync(fd, buf, 0, buf.length, 0);
    try {
      fs.fsyncSync(fd);
    } catch {
      // 某些虚拟文件系统不支持 fsync，忽略即可
    }
    fs.closeSync(fd);
    fd = null;

    let lastErr = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        fs.renameSync(tmpPath, resolved);
        return;
      } catch (err) {
        lastErr = err;
        if (!RETRYABLE_FS_CODES.has(err && err.code) || attempt === 3) {
          throw err;
        }
        const waitUntil = Date.now() + 20 * (attempt + 1);
        while (Date.now() < waitUntil) {
          // Windows 索引器/杀软瞬时占用短暂退避
        }
      }
    }
    if (lastErr) throw lastErr;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {}
  }
}

export function writeJsonAtomicSync(filePath, data, { pretty = true } = {}) {
  const text = pretty ? `${JSON.stringify(data, null, 2)}\n` : JSON.stringify(data);
  writeFileAtomicSync(filePath, text, 'utf8');
}

export function readJsonSafeSync(filePath, fallback, { backupCorrupt = false, retries = 4 } = {}) {
  const safeFallback = () => cloneJsonValue(fallback);
  if (!fs.existsSync(filePath)) {
    return safeFallback();
  }

  let rawText = '';
  const maxAttempts = Math.max(1, Number(retries) || 1);
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      rawText = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
      break;
    } catch (err) {
      if (err && err.code === 'ENOENT') return safeFallback();
      if (!RETRYABLE_FS_CODES.has(err && err.code) || attempt === maxAttempts - 1) {
        return safeFallback();
      }
      const waitUntil = Date.now() + 20 * (attempt + 1);
      while (Date.now() < waitUntil) {}
    }
  }

  if (!rawText) return safeFallback();
  try {
    return JSON.parse(rawText);
  } catch {
    if (backupCorrupt) {
      try {
        if (fs.existsSync(filePath)) {
          fs.renameSync(filePath, `${filePath}.corrupt.${Date.now()}`);
        }
      } catch {}
    }
    return safeFallback();
  }
}

export function redactSecretText(input) {
  if (input === null || input === undefined) return '';
  let text = String(input);
  text = text.replace(/(https?:\/\/)[^/\s:@]+:[^/\s@]+@/gi, '$1***@');
  text = text.replace(/([?&](?:token|auth|signature|key|secret|csrf)=)[^&\s#"']+/gi, '$1<REDACTED>');
  text = text.replace(
    /((?:x-codeium-csrf-token|x-lattice-token|authorization|csrf[-_ ]?token)\s*[:=]\s*["']?)[^\s"',;]+/gi,
    '$1<REDACTED>'
  );
  return text;
}
