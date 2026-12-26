# Lattice · Crystal Sidebar

<p align="center">
  <img src="https://raw.githubusercontent.com/L1keyneko/agy-lattice/main/assets/logo.svg" alt="AGY Lattice">
</p>

<p align="center">
  <b>English</b> | <a href="https://github.com/L1keyneko/agy-lattice/blob/main/README.zh-CN.md">简体中文</a>
</p>

A left-sidebar workspace and conversation organizer plugin for **Google Antigravity 2.0**, keeping your sessions as structured and clear as a crystal lattice.

## Features

### 5-Level Hierarchy & Float Control

<p align="center">
  <img src="https://raw.githubusercontent.com/L1keyneko/agy-lattice/main/assets/demos/hierarchy-expand.webp" width="300" alt="5-Level Hierarchy Expand">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="https://raw.githubusercontent.com/L1keyneko/agy-lattice/main/assets/demos/drag-reorder.webp" width="300" alt="Drag and Drop Reordering">
</p>

Organize the sidebar into 5 clear levels to categorize conversations precisely and group related workspaces together:

- `L0`: Native root sections (`Pinned`, `Projects`, `Conversations`).
- `L1`: **Space** — groups multiple related projects/workspaces.
- `L2`: **Project** — native Antigravity workspace.
- `L3`: **Topic** — organizes conversations within a project or standalone scope.
- `L4`: **Conversation** — native conversation session.

Switch between **Active** sorting and **Free** sorting in Settings for precise control over active floating behavior.

> For example, keep Spaces and Projects fixed in place while letting Topics and Conversations float up on activity—maintaining a clear project structure even when switching between multiple active sessions.

Other handy details:

- **Auto-promotion on empty levels**: Uncategorized `L4` conversations without a Topic are automatically promoted to `L3` and participate in sorting and floating alongside `L3` Topics.
- **Drag & Drop Organization**: Supports in-scope drag-and-drop reordering—complete with smooth animations! Moving items across hierarchy levels (such as Projects into Spaces or Conversations into Topics) is also supported via drag and drop, with validation alerts whenever a drop target is not allowed.

### Active Conversations

<p align="center">
  <img src="https://raw.githubusercontent.com/L1keyneko/agy-lattice/main/assets/demos/active-running.webp" width="300" alt="Active Conversations Running Glow & Roll-up">
</p>

Adds an **Active Conversations** section right below the navigation bar, surfacing active sessions in progress so you can quickly check conversations that need your attention.

- **Synchronized navigation**: Active Conversations does not create a separate full copy of your sessions—clicking an item automatically expands and highlights its real position in the hierarchy.
- **Two display modes**:
  - **Recent Active**: Retains read sessions up to a configurable limit (`1–20` items) before evicting older read items.
  - **Instant Active**: Removes sessions immediately once they are read and unselected so they don't distract you.
- **Redesigned status visuals & themes**: Prioritizes status indicators (`Needs attention / Error` > `Unread` > `Running` > `Idle`) with 3 theme skins (`Native`, `Minimal`, `Elevated`), 4 color schemes (`Aurora`, `Starlight`, `Celadon`, `Mist`), and an optional **Power Saving Mode** that freezes animations when the window loses focus or is hidden.

### Stick (Local Pinning) & Status Roll-up

<p align="center">
  <img src="https://raw.githubusercontent.com/L1keyneko/agy-lattice/main/assets/demos/local-stick.webp" width="300" alt="Local Stick Pinning">
</p>

- **Stick**: Distinct from native global `Pin`, Stick pins an item locally within its own hierarchy level without disrupting its original placement. Supported across L1–L4!
- **Status roll-up**: Parent Spaces, Projects, and Topics reflect aggregated running, waiting, and unread indicators from their children so progress stays visible even when collapsed.

### Settings Panel, Data Safety & Auto Update

<p align="center">
  <img src="https://raw.githubusercontent.com/L1keyneko/agy-lattice/main/assets/demos/settings-scroll.webp" width="420" alt="Settings Aux Pane Overview">
</p>

- **Built-in Aux Pane Settings**: Open the sidebar settings panel inside Plugins and preview your changes live as you adjust them.
- **Appearance Customization**: Supports display language, spacing & indentation styles, indent guides, disclosure icons, item counts, color schemes, and more.
- **Backup & Restore**: Export your current layout configuration as a JSON backup, restore from a backup file, or reset the custom layout in one click.
- **Auto Update**: Automatically checks GitHub Releases on startup and updates silently, with support for custom update sources.
- **Safe Persistence**: User data is stored separately in `~/.gemini/config/agy-lattice/` and preserved across upgrades and standard uninstalls. Deleting a Space or removing a Project record from Antigravity never affects local files on disk, consistent with native Antigravity behavior.

## Prerequisites

- **Runtime**: `Node.js >= 20.0.0`, `Google Antigravity 2.0`
- **Platform Support**:
  - **Windows**: Full support
  - **macOS**: Theoretical support
  - **Linux**: Theoretical support

## Quick Start

### Option 1: Install via NPM (Recommended)

```bash
npx agy-lattice@latest
```

Restart Antigravity with the remote debugging flag `--remote-debugging-port=0` to load the plugin.

> **Updating**: Use the built-in Auto Update in Settings, or run `npx agy-lattice@latest` / `npx agy-lattice update` manually.

Common CLI commands:

```bash
# Install or sync the latest plugin code (default command)
npx agy-lattice

# Check GitHub Releases and install updates
npx agy-lattice update

# Check installation and data directory status
npx agy-lattice status

# Uninstall plugin (preserves user data by default)
npx agy-lattice uninstall

# Uninstall plugin and remove all user data
npx agy-lattice uninstall --purge-data

# Show full CLI help and options (--target, --data-dir, --repo, --dry-run, --force)
npx agy-lattice --help
```

### Option 2: Download from GitHub Releases

1. Download the latest release archive from [GitHub Releases](https://github.com/L1keyneko/agy-lattice/releases).
2. Extract the archive, open a terminal in the extracted folder, and run the deployment script:

```bash
node scripts/setup.mjs --install
```

3. Restart Antigravity with the remote debugging flag `--remote-debugging-port=0`.

### Option 3: Deploy from Local Source

Local deployment syncs plugin code into Antigravity's global plugins directory, prunes stale files automatically, and preserves persistent data in `~/.gemini/config/agy-lattice/`:

- **Windows**: `%USERPROFILE%\.gemini\config\plugins\agy-lattice`
- **macOS / Linux**: `~/.gemini/config/plugins/agy-lattice`

```bash
# Preview install/update without modifying files
npm run deploy:dry

# Install or update plugin
npm run deploy

# Uninstall plugin code (preserves persistent data)
npm run undeploy

# Check deployment status
node scripts/setup.mjs --status
```

Restart Antigravity with the remote debugging flag `--remote-debugging-port=0` to load the plugin.

### Uninstall & Cleanup

You can uninstall the plugin and clear user data directly from the **Danger Zone** in the sidebar Settings panel, or via the command line:

```bash
# Uninstall via CLI (preserves persistent data)
npx agy-lattice uninstall

# Uninstall via CLI (also removes all persistent data)
npx agy-lattice uninstall --purge-data

# Uninstall from local source (preserves persistent data)
npm run undeploy

# Uninstall from local source (also removes all persistent data)
node scripts/setup.mjs --uninstall --purge-data
```

## Environment Variables

| Variable | Description | Default |
| :--- | :--- | :--- |
| `AGY_LATTICE_DATA_DIR` | Override persistent data directory | `~/.gemini/config/agy-lattice` |
| `AGY_LATTICE_CDP_PORT` | Override Antigravity CDP debugging port (also accepts `AG_CDP_PORT`) | Auto-discovered via `DevToolsActivePort` |
| `ANTIGRAVITY_SIDECAR_WEB_PORT` | Local loopback HTTP port for the Settings Aux Pane | `0` (random available port on `127.0.0.1`) |

## Local Development & Testing

```bash
# 1. Run all unit tests
npm test

# 2. Check Sidecar status
npm run status

# 3. Start daemon with a custom data directory
node sidecars/lattice/main.mjs --port 0 --data-dir ./tmp-data

# 4. Debug Settings UI / local HTTP control plane without CDP injection
node sidecars/lattice/main.mjs --port 0 --no-cdp --data-dir ./tmp-data

# 5. Run a single CDP scan and injection probe
node sidecars/lattice/main.mjs --once

# 6. Build a release package
npm run pack:release
```

## Project Structure

```text
agy-lattice/
├── plugin.json                  # Antigravity native plugin manifest
├── package.json                 # ESM configuration, CLI bin, and npm scripts
├── LICENSE                      # MIT License
├── README.md                    # English documentation (default)
├── README.zh-CN.md              # Simplified Chinese documentation
├── assets/                      # Plugin logo and README demo animations
├── bin/agy-lattice.mjs          # CLI entry point (install/uninstall/status/update/start)
├── scripts/                     # Setup/deployment and release packaging scripts
├── sidecars/lattice/
│   ├── sidecar.json             # Aux Pane Sidecar manifest
│   └── main.mjs                 # Sidecar daemon entry point
├── src/
│   ├── shared/                  # Constants, atomic FS, EN/ZH i18n, tree state engine
│   ├── store/                   # Persistent state and settings store
│   ├── cdp/                     # DevToolsActivePort discovery, allowlisted transport, bundler & multi-window injector
│   ├── daemon/                  # Local loopback HTTP control plane, Settings UI, and daemon orchestrator
│   └── updater/                 # GitHub Releases auto-updater
├── renderer/                    # Injected sidebar UI, host bridge, styles, and drag-and-drop
└── test/                        # Node.js built-in unit test suite
```

## License

This project is open-sourced under the [MIT License](./LICENSE).
