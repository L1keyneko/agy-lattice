import os from 'node:os';
import path from 'node:path';

export const PLUGIN_ID = 'agy-lattice';
export const PLUGIN_DISPLAY_NAME = 'AGY Lattice';
export const PLUGIN_VERSION = '0.1.2';
export const DEFAULT_GITHUB_REPO = 'L1keyneko/agy-lattice';

export const WINDOW_GLOBAL_KEY = '__AGY_LATTICE__';
export const BOOTSTRAP_GLOBAL_KEY = '__AGY_LATTICE_BOOTSTRAP__';
export const CDP_BRIDGE_BINDING = '__agyLatticeBridge';
export const ROOT_ELEMENT_ID = 'agy-lattice-root';
export const ACTIVE_ROOT_ELEMENT_ID = 'agy-lattice-active-root';
export const STYLE_ELEMENT_ID = 'agy-lattice-style';
export const HIDE_NATIVE_STYLE_ID = 'agy-lattice-hide-native-style';
export const ROOT_ACTIVE_ATTR = 'data-agy-lattice-active';

export const ALLOWED_CDP_DOMAINS = Object.freeze(new Set(['Page', 'Runtime', 'Target']));

export const SETTINGS_SCHEMA_VERSION = 1;
export const STATE_SCHEMA_VERSION = 1;

export const VALID_LOCALES = Object.freeze(new Set(['auto', 'zh-CN', 'en']));
export const VALID_THEME_PRESETS = Object.freeze(new Set(['native', 'minimal', 'elevated']));
export const VALID_ACTIVE_MODES = Object.freeze(new Set(['recent_pool', 'strict_remove']));
export const VALID_SORTING_MODES = Object.freeze(new Set(['active', 'free']));

export const ACTIVE_MAX_ITEMS_MIN = 1;
export const ACTIVE_MAX_ITEMS_MAX = 20;
export const ACTIVE_MAX_ITEMS_DEFAULT = 5;

export const ORPHAN_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
export const HOVER_INTENT_MS = 150;
export const DND_HOVER_EXPAND_MS = 420;
export const DND_HOVER_COLLAPSE_MS = 380;

export const STATUS_LEVEL = Object.freeze({
  IDLE: 'idle',
  RUNNING: 'running',
  UNREAD: 'unread',
  ERROR_OR_WAITING: 'error_or_waiting',
});

export const STATUS_PRIORITY = Object.freeze({
  [STATUS_LEVEL.IDLE]: 0,
  [STATUS_LEVEL.RUNNING]: 1,
  [STATUS_LEVEL.UNREAD]: 2,
  [STATUS_LEVEL.ERROR_OR_WAITING]: 3,
});

export const DEFAULT_SETTINGS = Object.freeze({
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  enabled: true,
  locale: 'auto',
  spacingMode: 'adaptive',
  compactIndent: false,
  showIndentGuides: true,
  showDisclosureIcons: true,
  showCounts: true,
  stickyLevel: 'none',
  showArchived: false,
  onlyArchived: false,
  powerSavingMode: false,
  themePreset: 'native',
  activeConversations: Object.freeze({
    shinePalette: 'aurora',
    enabled: true,
    offscreenHint: true,
    collapsed: false,
    mode: 'recent_pool',
    maxItems: ACTIVE_MAX_ITEMS_DEFAULT,
  }),
  sorting: Object.freeze({
    mode: 'active',
    floatSpaces: false,
    floatProjects: false,
    floatTopics: false,
    floatConvs: false,
  }),
  updater: Object.freeze({
    autoUpdate: true,
    githubRepo: DEFAULT_GITHUB_REPO,
  }),
  graph: Object.freeze({
    drawerWidth: 520,
    navOpen: false,
    filters: Object.freeze({
      showTags: false,
      showSharedFiles: false,
      showOrphans: true,
    }),
    appearance: Object.freeze({
      showArrows: false,
      textOpacity: 1.0,
      nodeScale: 1.0,
      edgeWidthScale: 1.0,
    }),
    forces: Object.freeze({
      centerForce: 0.52,
      repelForce: 10.0,
      linkForce: 1.0,
      linkDistance: 500,
    }),
    sharedFiles: Object.freeze({
      enabled: false,
      minSharedConversations: 2,
      ignoredFiles: Object.freeze([
        'package.json',
        'package-lock.json',
        'pnpm-lock.yaml',
        'yarn.lock',
        'bun.lockb',
        'tsconfig.json',
        'jsconfig.json',
        '.gitignore',
        'README.md',
        'AGENTS.md',
        'CLAUDE.md',
      ]),
      ignoredExtensions: Object.freeze(['.lock', '.log', '.map']),
    }),
  }),
});

export const DEFAULT_STATE = Object.freeze({
  schemaVersion: STATE_SCHEMA_VERSION,
  revision: 0,
  projectsScope: Object.freeze({
    spaces: Object.freeze([]),
    projectToSpace: Object.freeze({}),
    projectMeta: Object.freeze({}),
    projectOrderBySpace: Object.freeze({}),
    topicsByProject: Object.freeze({}),
    l3OrderByProject: Object.freeze({}),
    convOrderByTopic: Object.freeze({}),
    convToTopic: Object.freeze({}),
    convMeta: Object.freeze({}),
  }),
  conversationsScope: Object.freeze({
    topics: Object.freeze([]),
    l3Order: Object.freeze([]),
    convOrderByTopic: Object.freeze({}),
    convToTopic: Object.freeze({}),
    convMeta: Object.freeze({}),
  }),
  sectionCollapsed: Object.freeze({
    pinned: false,
    projects: false,
    conversations: false,
  }),
  orphans: Object.freeze({
    projects: Object.freeze({}),
    conversations: Object.freeze({}),
  }),
});

export const FORBIDDEN_KEYS = Object.freeze(new Set(['__proto__', 'constructor', 'prototype']));

export function resolveDefaultDataDir({ homeDir = os.homedir(), env = process.env } = {}) {
  if (env && typeof env.AGY_LATTICE_DATA_DIR === 'string' && env.AGY_LATTICE_DATA_DIR.trim()) {
    return path.resolve(env.AGY_LATTICE_DATA_DIR.trim());
  }
  return path.join(homeDir, '.gemini', 'config', 'agy-lattice');
}

export function resolveDefaultBrainDir({ homeDir = os.homedir(), env = process.env } = {}) {
  if (env && typeof env.AGY_LATTICE_BRAIN_DIR === 'string' && env.AGY_LATTICE_BRAIN_DIR.trim()) {
    return path.resolve(env.AGY_LATTICE_BRAIN_DIR.trim());
  }
  return path.join(homeDir, '.gemini', 'antigravity', 'brain');
}
