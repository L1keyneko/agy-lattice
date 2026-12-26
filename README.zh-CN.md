# Lattice · 晶格序列侧栏

<p align="center">
  <img src="https://raw.githubusercontent.com/L1keyneko/agy-lattice/main/assets/logo.svg" alt="AGY Lattice">
</p>

<p align="center">
  <a href="https://github.com/L1keyneko/agy-lattice/blob/main/README.md">English</a> | <b>简体中文</b>
</p>

**Google Antigravity 2.0** 侧栏会话整理增强插件，让会话和晶格序列一样整洁明晰。

## 功能特性

### 五层结构框架与上浮控制

<p align="center">
  <img src="https://raw.githubusercontent.com/L1keyneko/agy-lattice/main/assets/demos/hierarchy-expand.webp" width="300" alt="五层结构依次展开">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="https://raw.githubusercontent.com/L1keyneko/agy-lattice/main/assets/demos/drag-reorder.webp" width="300" alt="拖拽排序动效">
</p>

将侧边栏结构分为 5 层，可以对会话精准分类存放，也可以用于管理相近的工作区：

- `L0`：`Pinned`、`Projects`、`Conversations` 原生根分区。
- `L1`：**空间（Space）**，用于归类多个工作区。
- `L2`：**工作区（Project）**，原生工作区。
- `L3`：**主题（Topic）**，会话的组织分类。
- `L4`：**会话（Conversation）**，原生会话。

支持在设置中切换**活跃模式**与**自由模式**排序，并对活跃上浮行为进行精确控制。

> 例如保持空间与工作区位置不变，让主题和会话在活跃时进行上浮，在多会话交替进行时也能保持明晰的项目结构。

其他的一些小特性：

- **空缺层级自动升阶**：无主题归属的 `L4` 会话将被自动视为 `L3` 层级，与其他 `L3` 主题一起进行排序和上浮。
- **拖拽整理**：支持同作用域内的拖拽排序——附带一个手感很好的动效！不同层级的归属梳理也支持拖拽进行，同时在不可拖拽时给予校验提醒。

### 活跃会话区

<p align="center">
  <img src="https://raw.githubusercontent.com/L1keyneko/agy-lattice/main/assets/demos/active-running.webp" width="300" alt="活跃会话区与折叠上层流光提醒">
</p>

在导航区下方增加了活跃会话区，工作中的活跃会话在此汇总显示，方便快速查看当前需要关注的会话。

- **同步定位跳转**：活跃会话区没有创建完整的会话副本，点击其中的会话时会同步展开并高亮其在真实层级中的位置。
- **双展示模式**：
  - **近期活跃**：保留已读会话直到达到展示上限（支持设置 `1–20` 条），超出时自动淘汰较早的已读会话。
  - **即时活跃**：会话已读且未选中时立刻移出活跃会话区，不占据注意力。
- **全新视觉与主题定制**：按优先级呈现状态提醒（`等待确认 / 报错` > `未读` > `进行中` > `空闲`），内置 3 套主题皮肤（原生风格 / 极简通透 / 层次卡片）、4 套配色方案（极光 / 星璨 / 青岚 / 雾霭），并支持窗口失焦或隐藏时冻结动画的**省电模式**。

### 标记（局部置顶）与状态透传

<p align="center">
  <img src="https://raw.githubusercontent.com/L1keyneko/agy-lattice/main/assets/demos/local-stick.webp" width="300" alt="会话标记局部置顶">
</p>

- **标记**：与原生全局 `Pin` 区分的局部置顶，可在当前层级内部置顶标记而不打乱原有归属位置。L1~L4 层级均支持！
- **父级状态透传**：空间、工作区与主题会自动聚合子级会话的运行中、等待与未读状态，即使折叠也能一眼掌握进展。

### 设置面板、数据安全与自动更新

<p align="center">
  <img src="https://raw.githubusercontent.com/L1keyneko/agy-lattice/main/assets/demos/settings-scroll.webp" width="420" alt="侧栏设置面板一览">
</p>

- **内置侧栏设置面板**：在 Plugins 中打开侧边栏设置面板，可以在调整的过程中同步看到设置效果。
- **外观自定义**：支持界面语言切换、间距缩进风格、层级引导线、下拉图标、内容计数、配色方案等多种外观设定。
- **配置导入导出**：支持将当前的布局配置导出为 JSON 备份，或从备份文件恢复，也可一键重置分组布局。
- **自动更新**：启动时自动检查 GitHub Releases 并静默更新，支持自定义更新源。
- **数据安全隔离**：持久化数据独立保存于 `~/.gemini/config/agy-lattice/`，更新和常规卸载均默认保留数据；删除空间或从 Antigravity 移除工作区记录时不会影响本地磁盘文件，和 Antigravity 原生操作保持一致。

## 环境要求

- **运行环境**：`Node.js >= 20.0.0`、`Google Antigravity 2.0`
- **平台支持**：
  - **Windows**：完整支持
  - **macOS**：理论支持
  - **Linux**：理论支持

## 快速开始

### 方式一：通过 NPM 一键安装（推荐）

```bash
npx agy-lattice@latest
```

使用远程调试参数 `--remote-debugging-port=0` 重启 Antigravity 即可加载插件。

> **更新**：建议使用插件内置的自动更新，或手动执行 `npx agy-lattice@latest` / `npx agy-lattice update` 升级。

常用 CLI 指令：

```bash
# 安装或同步最新插件代码（默认指令）
npx agy-lattice

# 从 GitHub Releases 检查并安装更新
npx agy-lattice update

# 查看安装状态与数据目录
npx agy-lattice status

# 卸载插件（默认保留持久化数据）
npx agy-lattice uninstall

# 卸载插件并清空所有用户数据
npx agy-lattice uninstall --purge-data

# 查看完整帮助与可选参数（--target / --data-dir / --repo / --dry-run / --force）
npx agy-lattice --help
```

### 方式二：下载 GitHub Releases 压缩包

1. 前往 [GitHub Releases](https://github.com/L1keyneko/agy-lattice/releases) 下载最新版本的压缩包。
2. 解压后进入目录，在终端执行部署脚本：

```bash
node scripts/setup.mjs --install
```

3. 使用远程调试参数 `--remote-debugging-port=0` 重启 Antigravity。

### 方式三：本地源码部署

本地部署会默认同步插件代码至 Antigravity 全局插件目录，自动清理过期旧文件，并保留 `~/.gemini/config/agy-lattice/` 中的持久化数据：

- **Windows**：`%USERPROFILE%\.gemini\config\plugins\agy-lattice`
- **macOS / Linux**：`~/.gemini/config/plugins/agy-lattice`

```bash
# 预演安装/更新（不修改文件）
npm run deploy:dry

# 安装或更新插件
npm run deploy

# 卸载插件代码（默认保留持久化数据）
npm run undeploy

# 查看部署状态
node scripts/setup.mjs --status
```

使用远程调试参数 `--remote-debugging-port=0` 重启 Antigravity 即可加载插件。

### 卸载与恢复

您可以在插件侧边栏设置的**危险区域**中直接卸载插件并清空用户数据，或使用命令行执行：

```bash
# 通过 CLI 卸载插件（保留持久化数据）
npx agy-lattice uninstall

# 通过 CLI 卸载插件（同时清除所有数据）
npx agy-lattice uninstall --purge-data

# 本地源码方式卸载插件（保留持久化数据）
npm run undeploy

# 本地源码方式卸载插件（同时清除所有数据）
node scripts/setup.mjs --uninstall --purge-data
```

## 环境变量

| 变量名 | 说明 | 默认值 |
| :--- | :--- | :--- |
| `AGY_LATTICE_DATA_DIR` | 自定义持久化数据存储目录 | `~/.gemini/config/agy-lattice` |
| `AGY_LATTICE_CDP_PORT` | 手动指定 Antigravity CDP 调试端口（亦兼容 `AG_CDP_PORT`） | 自动读取 `DevToolsActivePort` |
| `ANTIGRAVITY_SIDECAR_WEB_PORT` | 本地回环 HTTP 设置面板监听端口 | `0`（`127.0.0.1` 随机可用端口） |

## 本地开发与测试

```bash
# 1. 运行全部单元测试
npm test

# 2. 查看 Sidecar 状态
npm run status

# 3. 自定义数据目录启动调试
node sidecars/lattice/main.mjs --port 0 --data-dir ./tmp-data

# 4. 设置页面 / HTTP 控制面调试（禁用 CDP 注入）
node sidecars/lattice/main.mjs --port 0 --no-cdp --data-dir ./tmp-data

# 5. 执行单次 CDP 扫描与注入探测
node sidecars/lattice/main.mjs --once

# 6. 打包 Release 发布归档
npm run pack:release
```

## 项目结构

```text
agy-lattice/
├── plugin.json                  # Antigravity 原生插件清单
├── package.json                 # ESM 配置、CLI 入口与脚本
├── LICENSE                      # MIT License
├── README.md                    # 英文文档（GitHub 默认展示）
├── README.zh-CN.md              # 简体中文文档
├── assets/                      # 插件 Logo 与 README 演示动图
├── bin/agy-lattice.mjs          # CLI 命令行入口（install/uninstall/status/update/start）
├── scripts/                     # 安装部署与发布打包脚本
├── sidecars/lattice/
│   ├── sidecar.json             # Aux Pane Sidecar 声明
│   └── main.mjs                 # Sidecar 进程入口
├── src/
│   ├── shared/                  # 常量、原子 FS、中英文 i18n、树状态引擎
│   ├── store/                   # 持久化状态与设置存储
│   ├── cdp/                     # DevToolsActivePort 发现、白名单传输、打包与多窗口注入器
│   ├── daemon/                  # 本地回环 HTTP 控制面、设置界面与守护进程编排
│   └── updater/                 # GitHub Releases 自动更新模块
├── renderer/                    # 侧栏前端渲染、宿主桥接、样式与拖拽交互
└── test/                        # Node 原生单元测试套件
```

## License

本项目基于 [MIT License](./LICENSE) 开源。
