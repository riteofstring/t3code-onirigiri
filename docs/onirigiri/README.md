# Onirigiri for T3 Code

This fork replaces T3 Code's chat area with an [Onirigiri](https://github.com/riteofstring/onirigiri)
workspace: a niri-style canvas where every conversation, terminal, browser, file view and diff is a
pane you can arrange in rows and columns, pan across and zoom out to an overview. T3's sidebar,
settings and providers are unchanged. The spatial app lives in `apps/spatial`.

This is an alpha. Expect rough edges; the [root README](../../README.md#known-limits) lists the
known limits. To install a packaged build, download it from
[Releases](https://github.com/riteofstring/t3code-onirigiri/releases).

## Get it running

You need Git, [Node](https://nodejs.org) at the version pinned in `package.json` (`engines`) and
Corepack for pnpm. Node no longer bundles Corepack, so install it with
`npm install --global corepack`. The engine and the `onirigiri-t3-adapter` package are vendored as
tarballs in `apps/spatial/vendor`; each file name ends with the commit it was packed from, so
nothing else needs cloning.

```bash
git clone https://github.com/riteofstring/t3code-onirigiri.git
cd t3code-onirigiri
corepack pnpm install --frozen-lockfile --ignore-scripts
T3CODE_SINGLE_ORIGIN_DEV=1 npx vp run --filter @t3tools/spatial build
```

To change the engine or adapter, build and `pnpm pack` it, replace the tarball in
`apps/spatial/vendor`, update the path in `apps/spatial/package.json` and reinstall.

### As a packaged desktop app

For a separate installation with a fresh T3 workspace, set `ONIRIGIRI_TRIAL=true`. For the existing T3 profile, set `ONIRIGIRI_TRIAL=false` (the default). Set `T3CODE_DESKTOP_UPDATE_REPOSITORY=none` for both unsigned builds. Run the command on the target platform with Rust installed.

| Platform      | Command                             | Output under `release/`     |
| ------------- | ----------------------------------- | --------------------------- |
| Apple silicon | `npx vp run dist:desktop:dmg:arm64` | Disk image                  |
| Linux x64     | `npx vp run dist:desktop:linux`     | Debian package and AppImage |
| Windows x64   | `npx vp run dist:desktop:win:x64`   | Installer                   |

The `Onirigiri Desktop Alpha` workflow builds both editions. A tag named `onirigiri-alpha-*` collects the downloads into a draft prerelease. See [Install](../../README.md#install) before running either build. The existing-profile installer replaces T3 on Windows.

### In the browser

Start the backend in one terminal. It keeps its data in its own directory, separate from any T3 Code
installation:

```bash
npx vp run dev:server --port 5734 --dev-url http://localhost:5743 --home-dir "$HOME/.t3-onirigiri"
```

Serve the spatial app in a second terminal:

```bash
T3CODE_SINGLE_ORIGIN_DEV=1 T3CODE_PORT=5734 npx vp run --filter @t3tools/spatial preview --port 5743 --strictPort
```

Open the pairing URL the backend prints (`http://localhost:5743/pair#token=…`) in Chrome. Then add a
project and enable an installed, signed-in provider in Settings → Providers. Embedded browser panes
need the desktop app.

Pane pictures need WebGPU and Chrome's HTML-in-Canvas flag (`chrome://flags/#canvas-draw-element`);
the desktop app turns the feature on by itself. Without them every pane stays live and nothing else
changes.

### In the desktop app

Keep the second terminal above running and start the desktop client in place of the backend:

```bash
npx vp run dev:desktop --port 5734 --dev-url http://127.0.0.1:5743 --home-dir "$HOME/.t3-onirigiri"
```

For hot reload while editing, replace the `preview` command with
`T3CODE_SINGLE_ORIGIN_DEV=1 T3CODE_PORT=5734 npx vp run --filter @t3tools/spatial dev`.

## Using the workspace

Open **Workspace controls** at the bottom right, then **Advanced workspace controls**.
Choose **2D** for a grid or **Strip** for one horizontal row. Switching views keeps your
organization choice. Each combination has its own saved layout.

- **Freeform** lets you arrange panes independently in either view. Sidebar changes leave your
  positions intact.
- **Sidebar groups** follows the sidebar in either view. In 2D, moving a pane between groups
  updates its sidebar group. Moving past the last group creates an Ungrouped row if needed.
  In Strip, panes follow sidebar order. Choose Freeform to reorder them independently.

Every chat keeps its working folder. In 2D, **Sidebar groups** starts with one row per group. Choose **Columns** to move left and right between groups
and up and down within a group. Ungrouped chats come last. Groups with a sidebar icon color show a
colored edge line along their row or column; toggle this under **Layout → Group colors**. If you
only see one group, check **Settings → Labs → Thread groups** and assign chats to groups in the
sidebar.
Drag a tab to any edge of a pane (or right-click a tab) to split it left, right, above, or below
inside the same cell, including nested 2D splits. Internal split dividers remain resizable and
rearrangeable even in **Full screen** mode. The workspace follows T3 Code's custom themes,
background images, and border radius.
The settings pane overlays the right side of the workspace. Try layouts and sizes while you work.
Changes apply immediately. Close the pane with **×** or press **Escape** inside it to keep working
with the full workspace visible. The browser remembers each layout separately.

In **Pane size**, choose **Manual**, **Fit to window** or **Full screen**. Use **Hints** in the header for descriptions.

**Fit to window** starts with three panes across and two rows down. Choose one to four
for either count. Strip uses a single row and remembers your 2D row count. The grid resizes with the
workspace, including when you open the sidebar. Split panes share one slot. Switch back to
**Manual** to use your saved width, height and maximums. Compact screens keep a single pane in view.

**Move camera** controls what happens when focus changes. Choose **Always** to follow every
move or **If needed** to keep the view still while the selected pane is fully visible.
Under **Focus position**, choose **Nearest edge** to reveal clipped panes while keeping the usual workspace margins.
With **Always**, this aligns visible panes to the closer edge along the direction of travel.
Choose **Alignment** to use **Auto**, **Left** or **Center**. The default is **Always**
with **Alignment**. These settings apply to both views. Overview keeps its own camera. A maximized pane stays
centered until you restore it.

The same pane has pane sizes, overview zoom and **Keyboard shortcuts**. The main shortcuts use
Option on macOS and Alt elsewhere.

| Keys                      | Action                                                     |
| ------------------------- | ---------------------------------------------------------- |
| Option + arrows           | Move between panes                                         |
| Shift + Option + arrows   | Move between panes while typing                            |
| Option + Control + arrows | Move the focused pane                                      |
| Option + O                | Overview                                                   |
| Option + N                | New pane                                                   |
| Shift + Option + N        | New pane below the focused one, as a split                 |
| Option + [ / ]            | Pull a pane into the column beside it, or out of its split |
| Option + R                | Cycle the column through a third, half, two thirds, full   |
| Option + C                | Center the focused pane, or keep it at the left            |
| Option + T                | New chat as a tab in the focused pane                      |
| Shift + Option + [ / ]    | Move the chat into the pane beside it, as a tab            |
| Control + Tab             | Next tab in the pane (Shift for the previous one)          |
| Option + W                | Close the tab, or the pane when it has one tab             |
| Shift + Option + T        | Reopen the last closed tab or chat                         |
| Enter                     | Leave the overview at the selection, or fill an empty cell |

Click **New pane** in an empty cell to add a chat, terminal, browser, files, diff or other tool beside
the conversation it belongs to.

A column can hold several panes stacked as a split, such as a chat with its terminal below it. Option

- Control + Up and Down swap panes within a split.

Chats can share a pane as tabs too. Option+T opens a new chat as a tab, and Shift+Option+[ or ]
moves the focused chat into the pane beside it. Only the chat on show is loaded; picking another tab
swaps it into the same place, and opening a tabbed chat from the sidebar shows its tab.

Tabs of either kind can be dragged. Click a tab to show it, or middle-click to close it. Drop a tab
on the top bar of another pane to add it there (tool tabs join side panes of the same chat), or on
a pane's top or bottom half to split that pane's column with it. Escape cancels a drag.

These workspace settings control tools and chat loading.

- **Open tools as tabs** (on by default). Files, diffs and pull requests open as tabs in their chat's
  side pane instead of a pane each. A diff the agent opens on its own is added behind the tab you
  are reading.
- **Open terminals below their chat** (off by default). A new terminal opens as a split under its
  chat.
- **Keep recent chats loaded** (off by default). The eight chats you viewed last stay loaded wherever
  they are, instead of the ones nearest the focused pane.

## Troubleshooting pane pictures

The workspace has a readout that shows whether pictures are being taken: the browser version,
whether HTML-in-Canvas and WebGPU are available, and how many captures started, were saved or
failed. In the browser, add `?pictureStatus=1` to the address; `?pictureStatus=0` hides it again.
In the desktop app, open View → Toggle Developer Tools and run this in the Console:

```js
sessionStorage.setItem("onirigiri.pictureStatus", "1");
location.reload();
```

The Pane pictures button in the workspace controls turns pictures off and on, which reloads the
window, so you can compare the two.

`?otherPanes=pictures` is an experiment that also pictures terminal, file and browser panes while
they move. It is not supported, and `?otherPanes=live` switches it off again.

## Notes

Design constraints that span files are in [design.md](design.md).
