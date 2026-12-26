import fs from 'node:fs';
import path from 'node:path';
import { resolveDefaultBrainDir, resolveDefaultDataDir } from '../shared/constants.mjs';
import {
  ensureDirSync,
  isPlainObject,
  readJsonSafeSync,
  writeJsonAtomicSync,
} from '../shared/fs-safe.mjs';

const CACHE_SCHEMA_VERSION = 1;
const CACHE_FILENAME = 'graph-metrics-cache.json';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONV_LINK_RE = /conversation:\/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;
const SENDER_UUID_RE =
  /(?:sender|from|parent)(?:[_\s-]*(?:conversation|conv|id))*\s*[:=]\s*["'`]?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
const FILE_TOOL_PATH_KEYS = ['Path', 'AbsolutePath', 'TargetFile', 'path', 'file_path', 'FilePath'];
const IGNORED_DIR_BASENAMES = new Set(['.', '..', 'node_modules', '.git', 'dist', 'build', '.gemini']);
const MAX_FILES_PER_CONV = 240;
const MAX_REFS_PER_CONV = 64;

/**
 * 规范化文件路径（剔除明显目录与非法短路径），返回 { key, displayPath, basename, ext } 或 null。
 */
export function normalizeTrackableFilePath(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim().replace(/^["'`]+|["'`]+$/g, '');
  if (!s || s.length < 3) return null;
  if (/^file:\/\//i.test(s)) {
    s = s.replace(/^file:\/\//i, '');
    try {
      s = decodeURIComponent(s);
    } catch {}
    if (/^\/[a-zA-Z]:/.test(s)) s = s.slice(1);
  }
  if (s.startsWith('\\\\?\\')) s = s.slice(4);
  s = s.replace(/\\/g, '/').replace(/\/+/g, '/');
  if (s.endsWith('/')) return null; // 显式目录路径
  if (/^[a-zA-Z]:$/.test(s)) return null;

  const lastSlash = s.lastIndexOf('/');
  const basename = lastSlash >= 0 ? s.slice(lastSlash + 1) : s;
  if (!basename || IGNORED_DIR_BASENAMES.has(basename)) return null;
  // 排除没有扩展名且不含特定文件名特征的纯目录样式（保留 Dockerfile/Makefile 等常见无后缀文件）
  const dotIdx = basename.lastIndexOf('.');
  const isKnownNoExt = /^(?:Dockerfile|Makefile|LICENSE|Procfile|Jenkinsfile|Vagrantfile|Gemfile|Rakefile)$/i.test(
    basename
  );
  if (dotIdx <= 0 && !isKnownNoExt) {
    // 若以 . 开头（如 .gitignore、.env），dotIdx === 0，保留
    if (!(dotIdx === 0 && basename.length > 1)) return null;
  }

  const ext = dotIdx > 0 ? basename.slice(dotIdx).toLowerCase() : '';
  const key = /^[a-zA-Z]:\//.test(s) ? s.toLowerCase() : s;
  return {
    key,
    displayPath: s,
    basename,
    ext,
  };
}

function readTokenTriple(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const u = obj.usage || obj.tokenUsage || obj.token_usage || obj.usageMetadata || obj.usage_metadata || obj;
  if (!u || typeof u !== 'object') return null;
  const inTok = Number(u.inputTokens ?? u.input_tokens ?? u.promptTokenCount ?? u.prompt_token_count ?? 0) || 0;
  const cacheTok =
    Number(
      u.cacheReadTokens ??
        u.cache_read_tokens ??
        u.cachedContentTokenCount ??
        u.cached_content_token_count ??
        0
    ) || 0;
  const outTok =
    Number(u.outputTokens ?? u.output_tokens ?? u.candidatesTokenCount ?? u.candidates_token_count ?? 0) || 0;
  const totalDirect = Number(u.totalTokens ?? u.total_tokens ?? u.totalTokenCount ?? u.total_token_count ?? 0) || 0;
  if (inTok > 0 || cacheTok > 0 || outTok > 0) {
    return {
      inTok: Math.max(0, inTok),
      cacheTok: Math.max(0, cacheTok),
      outTok: Math.max(0, outTok),
    };
  }
  if (totalDirect > 0) {
    return { inTok: Math.max(0, totalDirect), cacheTok: 0, outTok: 0 };
  }
  return null;
}

function createEmptyMetricEntry(convId) {
  return {
    id: convId,
    mtimeMs: 0,
    size: 0,
    parsedBytes: 0,
    turns: 0,
    stepCount: 0,
    totalInputTokens: 0,
    totalCacheReadTokens: 0,
    totalOutputTokens: 0,
    totalTokens: 0,
    parentConvId: '',
    isSubagent: false,
    files: [],
    refs: [],
    stepTokMap: {},
  };
}

function parseTranscriptLine(entry, line, isFirstLine) {
  if (!line || line.length < 2) return;
  let obj;
  try {
    obj = JSON.parse(line);
  } catch {
    return;
  }
  if (!obj || typeof obj !== 'object') return;

  const stepIdx = typeof obj.step_index === 'number' ? obj.step_index : -1;
  if (stepIdx >= 0 && stepIdx + 1 > entry.stepCount) {
    entry.stepCount = stepIdx + 1;
  }

  const type = String(obj.type || '').toUpperCase();
  const content = typeof obj.content === 'string' ? obj.content : '';

  if (
    !entry.isSubagent &&
    entry.turns === 0 &&
    (type === 'SYSTEM_MESSAGE' || (isFirstLine && content.startsWith('The following is a <SYSTEM_MESSAGE>')))
  ) {
    const m = SENDER_UUID_RE.exec(content);
    if (m && m[1] && m[1].toLowerCase() !== entry.id.toLowerCase()) {
      entry.isSubagent = true;
      entry.parentConvId = m[1].toLowerCase();
    }
  }

  if (type === 'USER_INPUT') {
    entry.turns += 1;
  }

  if (type === 'PLANNER_RESPONSE' || type === 'ASSISTANT_RESPONSE') {
    const triple = readTokenTriple(obj);
    if (triple) {
      const stepKey = stepIdx >= 0 ? String(stepIdx) : `anon_${entry.stepCount}_${entry.turns}`;
      const prev = entry.stepTokMap[stepKey] || { inTok: 0, cacheTok: 0, outTok: 0 };
      const deltaIn = triple.inTok - prev.inTok;
      const deltaCache = triple.cacheTok - prev.cacheTok;
      const deltaOut = triple.outTok - prev.outTok;
      if (deltaIn !== 0 || deltaCache !== 0 || deltaOut !== 0) {
        entry.totalInputTokens = Math.max(0, entry.totalInputTokens + deltaIn);
        entry.totalCacheReadTokens = Math.max(0, entry.totalCacheReadTokens + deltaCache);
        entry.totalOutputTokens = Math.max(0, entry.totalOutputTokens + deltaOut);
        entry.totalTokens = entry.totalInputTokens + entry.totalCacheReadTokens + entry.totalOutputTokens;
      }
      entry.stepTokMap[stepKey] = triple;
    }

    const toolCalls = Array.isArray(obj.tool_calls)
      ? obj.tool_calls
      : Array.isArray(obj.toolCalls)
        ? obj.toolCalls
        : [];
    if (toolCalls.length > 0 && entry.files.length < MAX_FILES_PER_CONV) {
      const fileSet = new Set(entry.files);
      for (const tc of toolCalls) {
        const args = tc && typeof tc.args === 'object' && tc.args ? tc.args : null;
        if (!args) continue;
        for (const key of FILE_TOOL_PATH_KEYS) {
          if (typeof args[key] === 'string' && args[key].length > 2) {
            const norm = normalizeTrackableFilePath(args[key]);
            if (norm && !fileSet.has(norm.displayPath)) {
              fileSet.add(norm.displayPath);
              entry.files.push(norm.displayPath);
              if (entry.files.length >= MAX_FILES_PER_CONV) break;
            }
          }
        }
        // 兼容 agy-fast apply_edits / read_slices 等批量参数
        if (Array.isArray(args.edits)) {
          for (const ed of args.edits) {
            if (typeof ed?.path === 'string') {
              const norm = normalizeTrackableFilePath(ed.path);
              if (norm && !fileSet.has(norm.displayPath)) {
                fileSet.add(norm.displayPath);
                entry.files.push(norm.displayPath);
                if (entry.files.length >= MAX_FILES_PER_CONV) break;
              }
            }
          }
        }
      }
    }
  }

  // 提取 conversation://<uuid> 互链引用
  if (content && content.includes('conversation://') && entry.refs.length < MAX_REFS_PER_CONV) {
    const refSet = new Set(entry.refs);
    CONV_LINK_RE.lastIndex = 0;
    let match;
    while ((match = CONV_LINK_RE.exec(content)) !== null) {
      const targetId = match[1].toLowerCase();
      if (targetId !== entry.id.toLowerCase() && !refSet.has(targetId)) {
        refSet.add(targetId);
        entry.refs.push(targetId);
        if (entry.refs.length >= MAX_REFS_PER_CONV) break;
      }
    }
  }
}

function matchGlobSimple(text, pattern) {
  const s = String(text || '').toLowerCase();
  const p = String(pattern || '').trim().toLowerCase();
  if (!p) return false;
  if (!p.includes('*')) return s === p || s.endsWith(`/${p}`);
  const escaped = p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  try {
    return new RegExp(`^${escaped}$`, 'i').test(s) || new RegExp(`(?:^|/)${escaped}$`, 'i').test(s);
  } catch {
    return false;
  }
}

function isFileIgnored(normFile, sharedCfg) {
  const ignoredFiles = Array.isArray(sharedCfg?.ignoredFiles) ? sharedCfg.ignoredFiles : [];
  for (const pat of ignoredFiles) {
    if (matchGlobSimple(normFile.basename, pat) || matchGlobSimple(normFile.displayPath, pat)) {
      return true;
    }
  }
  const ignoredExts = Array.isArray(sharedCfg?.ignoredExtensions) ? sharedCfg.ignoredExtensions : [];
  for (const rawExt of ignoredExts) {
    const ext = String(rawExt || '').trim().toLowerCase();
    if (!ext) continue;
    const normalizedExt = ext.startsWith('.') ? ext : `.${ext}`;
    if (normFile.ext === normalizedExt || normFile.basename.toLowerCase().endsWith(normalizedExt)) {
      return true;
    }
  }
  return false;
}

/**
 * AGY Lattice 本地会话指标增量索引器。
 * 职责：
 * - 增量扫描 ~/.gemini/antigravity/brain/<cid>/.system_generated/logs/transcript.jsonl
 * - 提取精确 Token 消耗、用户对话轮次（turns）、共享文件（跨晶键）与会话互链引用
 * - 独立原子缓存至 ~/.gemini/config/agy-lattice/graph-metrics-cache.json，绝不污染 state.json
 */
export function createGraphMetricsIndexer({
  dataDir = resolveDefaultDataDir(),
  brainDir = resolveDefaultBrainDir(),
  logger = null,
} = {}) {
  const resolvedDataDir = path.resolve(dataDir);
  const resolvedBrainDir = path.resolve(brainDir);
  const cachePath = path.join(resolvedDataDir, CACHE_FILENAME);

  const entries = new Map();
  let initialized = false;
  let dirty = false;
  let refreshing = false;
  let lastRefreshAt = 0;

  function loadCache() {
    if (initialized) return;
    initialized = true;
    const raw = readJsonSafeSync(cachePath, null, { backupCorrupt: true });
    if (!isPlainObject(raw) || raw.schemaVersion !== CACHE_SCHEMA_VERSION || !isPlainObject(raw.entries)) {
      return;
    }
    for (const [cid, item] of Object.entries(raw.entries)) {
      if (!cid || !isPlainObject(item)) continue;
      entries.set(cid.toLowerCase(), {
        id: cid.toLowerCase(),
        mtimeMs: Number(item.mtimeMs) || 0,
        size: Number(item.size) || 0,
        parsedBytes: Number(item.parsedBytes) || 0,
        turns: Math.max(0, Math.floor(Number(item.turns) || 0)),
        stepCount: Math.max(0, Math.floor(Number(item.stepCount) || 0)),
        totalInputTokens: Math.max(0, Number(item.totalInputTokens) || 0),
        totalCacheReadTokens: Math.max(0, Number(item.totalCacheReadTokens) || 0),
        totalOutputTokens: Math.max(0, Number(item.totalOutputTokens) || 0),
        totalTokens: Math.max(0, Number(item.totalTokens) || 0),
        parentConvId: typeof item.parentConvId === 'string' ? item.parentConvId.toLowerCase() : '',
        isSubagent: Boolean(item.isSubagent),
        files: Array.isArray(item.files) ? item.files.filter((x) => typeof x === 'string') : [],
        refs: Array.isArray(item.refs) ? item.refs.filter((x) => typeof x === 'string') : [],
        stepTokMap: isPlainObject(item.stepTokMap) ? { ...item.stepTokMap } : {},
      });
    }
  }

  function saveCache() {
    if (!dirty) return;
    try {
      ensureDirSync(resolvedDataDir);
      const serialized = {};
      for (const [cid, e] of entries.entries()) {
        serialized[cid] = {
          mtimeMs: e.mtimeMs,
          size: e.size,
          parsedBytes: e.parsedBytes,
          turns: e.turns,
          stepCount: e.stepCount,
          totalInputTokens: e.totalInputTokens,
          totalCacheReadTokens: e.totalCacheReadTokens,
          totalOutputTokens: e.totalOutputTokens,
          totalTokens: e.totalTokens,
          parentConvId: e.parentConvId,
          isSubagent: e.isSubagent,
          files: e.files,
          refs: e.refs,
          stepTokMap: e.stepTokMap,
        };
      }
      writeJsonAtomicSync(cachePath, {
        schemaVersion: CACHE_SCHEMA_VERSION,
        updatedAt: Date.now(),
        entries: serialized,
      });
      dirty = false;
    } catch (err) {
      if (logger && typeof logger.warn === 'function') {
        logger.warn('[agy-lattice] Failed to persist graph metrics cache:', err && err.message);
      }
    }
  }

  function updateSingleConversation(convId) {
    const cleanId = String(convId || '').trim().toLowerCase();
    if (!cleanId) return false;
    const transcriptPath = path.join(resolvedBrainDir, cleanId, '.system_generated', 'logs', 'transcript.jsonl');
    let stat;
    try {
      stat = fs.statSync(transcriptPath);
      if (!stat.isFile()) return false;
    } catch {
      return false;
    }

    const size = Number(stat.size) || 0;
    const mtimeMs = Math.floor(Number(stat.mtimeMs) || 0);
    let entry = entries.get(cleanId);

    if (entry && entry.size === size && entry.mtimeMs === mtimeMs && entry.parsedBytes === size) {
      return false;
    }

    // 文件被截断/重写则全量重读，否则从 parsedBytes 尾部增量续读
    let startOffset = 0;
    if (!entry || size < entry.parsedBytes) {
      entry = createEmptyMetricEntry(cleanId);
      entries.set(cleanId, entry);
      startOffset = 0;
    } else {
      startOffset = entry.parsedBytes;
    }

    const bytesToRead = size - startOffset;
    if (bytesToRead <= 0) {
      entry.mtimeMs = mtimeMs;
      entry.size = size;
      return false;
    }

    let fd;
    try {
      fd = fs.openSync(transcriptPath, 'r');
      const buf = Buffer.allocUnsafe(bytesToRead);
      const readLen = fs.readSync(fd, buf, 0, bytesToRead, startOffset);
      const chunk = buf.subarray(0, readLen);
      const lastNl = chunk.lastIndexOf(0x0a);
      let completeBytes = readLen;
      let text = '';
      if (lastNl >= 0) {
        completeBytes = lastNl + 1;
        text = chunk.subarray(0, completeBytes).toString('utf8');
      } else {
        // 单行尚未换行，尝试直接解析（若为完整 JSON 则消费，否则下次续读）
        const candidate = chunk.toString('utf8').trim();
        if (candidate.startsWith('{') && candidate.endsWith('}')) {
          text = candidate;
          completeBytes = readLen;
        } else {
          return false;
        }
      }

      const lines = text.split(/\r?\n/);
      let isFirst = startOffset === 0;
      for (const rawLine of lines) {
        const trimmed = rawLine.trim();
        if (!trimmed) continue;
        parseTranscriptLine(entry, trimmed, isFirst);
        isFirst = false;
      }

      entry.parsedBytes = startOffset + completeBytes;
      entry.size = size;
      entry.mtimeMs = mtimeMs;
      dirty = true;
      return true;
    } catch {
      return false;
    } finally {
      if (fd !== undefined) {
        try {
          fs.closeSync(fd);
        } catch {}
      }
    }
  }

  /**
   * 异步分批增量刷新，避免阻塞 Sidecar 事件循环。
   */
  async function refresh({ conversationIds = null } = {}) {
    loadCache();
    if (refreshing) return { updated: 0, skipped: true };
    refreshing = true;
    let updated = 0;
    try {
      const targetIds = new Set();
      if (Array.isArray(conversationIds)) {
        for (const id of conversationIds) {
          const clean = String(id || '').trim().toLowerCase();
          if (clean) targetIds.add(clean);
        }
      }
      // 同步扫描 brainDir 发现子代理目录，用于归并子代理 Token 到父会话
      try {
        const dirEntries = fs.readdirSync(resolvedBrainDir, { withFileTypes: true });
        for (const d of dirEntries) {
          if (d.isDirectory() && UUID_RE.test(d.name)) {
            targetIds.add(d.name.toLowerCase());
          }
        }
      } catch {}

      let count = 0;
      for (const cid of targetIds) {
        if (updateSingleConversation(cid)) {
          updated += 1;
        }
        count += 1;
        if (count % 24 === 0) {
          await new Promise((resolve) => setImmediate(resolve));
        }
      }
      if (dirty) saveCache();
      lastRefreshAt = Date.now();
      return { updated, totalIndexed: entries.size };
    } finally {
      refreshing = false;
    }
  }

  /**
   * 生成按需下发给前端图谱抽屉的轻量载荷：
   * - conversations: { [cid]: { turns, totalTokens, refs, forkParentId, tags } }
   * - sharedFiles: [{ id, path, basename, ext, conversations: string[] }]（已按配置过滤，体积最小化）
   */
  function getMetricsPayload({ conversationIds = null, graphSettings = null } = {}) {
    loadCache();
    const filterSet =
      Array.isArray(conversationIds) && conversationIds.length > 0
        ? new Set(conversationIds.map((id) => String(id || '').trim().toLowerCase()).filter(Boolean))
        : null;

    // 1. 归并子代理 Token 到父会话
    const subagentTokensByParent = new Map();
    for (const e of entries.values()) {
      if (e.isSubagent && e.parentConvId && e.totalTokens > 0) {
        subagentTokensByParent.set(
          e.parentConvId,
          (subagentTokensByParent.get(e.parentConvId) || 0) + e.totalTokens
        );
      }
    }

    const conversations = {};
    const fileToConvs = new Map();
    const sharedCfg = graphSettings && graphSettings.sharedFiles ? graphSettings.sharedFiles : {};
    const minShared = Math.max(2, Math.floor(Number(sharedCfg.minSharedConversations) || 2));

    for (const e of entries.values()) {
      if (e.isSubagent) continue;
      if (filterSet && !filterSet.has(e.id)) continue;

      const mergedTokens = Math.max(0, e.totalTokens + (subagentTokensByParent.get(e.id) || 0));
      const validRefs = filterSet ? e.refs.filter((r) => filterSet.has(r)) : [...e.refs];

      conversations[e.id] = {
        turns: e.turns,
        stepCount: e.stepCount,
        totalTokens: mergedTokens,
        refs: validRefs,
        forkParentId: null, // Stage 4 晶轴预留
        tags: [], // Stage 4 晶面预留
      };

      if (e.files.length > 0) {
        for (const rawFile of e.files) {
          const norm = normalizeTrackableFilePath(rawFile);
          if (!norm) continue;
          if (isFileIgnored(norm, sharedCfg)) continue;
          let rec = fileToConvs.get(norm.key);
          if (!rec) {
            rec = {
              id: `file:${norm.key}`,
              path: norm.displayPath,
              basename: norm.basename,
              ext: norm.ext,
              convSet: new Set(),
            };
            fileToConvs.set(norm.key, rec);
          }
          rec.convSet.add(e.id);
        }
      }
    }

    const sharedFiles = [];
    for (const rec of fileToConvs.values()) {
      if (rec.convSet.size >= minShared) {
        sharedFiles.push({
          id: rec.id,
          path: rec.path,
          basename: rec.basename,
          ext: rec.ext,
          conversations: [...rec.convSet],
        });
      }
    }
    sharedFiles.sort((a, b) => b.conversations.length - a.conversations.length || a.basename.localeCompare(b.basename));

    return {
      generatedAt: Date.now(),
      lastRefreshAt,
      indexing: refreshing,
      conversations,
      sharedFiles,
    };
  }

  return {
    cachePath,
    refresh,
    getMetricsPayload,
    getStats: () => {
      loadCache();
      return { totalIndexed: entries.size, refreshing, lastRefreshAt };
    },
  };
}
