<p align="center">
  <img src="docs/onirigiri/images/banner.jpg" alt="Onirigiri × T3 Code: spatial windows for T3 Code" width="880">
</p>

# Onirigiri for T3 Code (Alpha)

An unofficial fork of [T3 Code](https://github.com/pingdotgg/t3code) that replaces the chat area
with an [Onirigiri](https://github.com/riteofstring/onirigiri) spatial workspace. Every
conversation, terminal, browser, file view and diff is a pane on a niri-style canvas: arrange panes
in rows and columns, pan across them and zoom out to an overview. T3 Code's sidebar, settings and
providers are unchanged.

<p align="center">
  <a href="https://onirigiri.dev/t3"><img src="docs/onirigiri/images/workspace.gif" alt="Option and the arrow keys move focus between chat panes beside T3 Code's thread sidebar, then the workspace zooms out to an overview of every chat, terminal and file pane" width="880"></a>
</p>

<p align="center"><em>Switch between panes with Option + arrows, then zoom out to see them all. <a href="https://onirigiri.dev/t3">Watch the full video</a>.</em></p>

This is an alpha. It is not made, endorsed or supported by the T3 Code team.

## Install

Open [Releases](https://github.com/riteofstring/t3code-onirigiri/releases) and choose your platform under **Try Onirigiri**. Open the download and launch **T3 Onirigiri Trial**. It includes T3 Code and opens the normal workspace. Click **Start without a project** or **Add project**. You can leave your usual T3 app running.

The trial uses `~/.onirigiri-trial` for its local data and has a separate desktop profile. It does not install a global `t3` command. Your project files and any agents you choose to use are real. To send prompts, use an installed provider or follow [provider setup](docs/user/install.md).

**Already using T3?** Choose **Use existing T3 data** only if you want the fork to open your existing projects, chats and settings. Quit T3 and back up your T3 data folder (normally `~/.t3`) first. Opening this build can upgrade the database. The Windows installer replaces T3 Code. On macOS and Linux, keep the original app closed while using this build.

Look for **Try** or **Use-T3** in the filename. Older releases without those labels share T3 data.

| Platform              | Open this file                                                                                |
| --------------------- | --------------------------------------------------------------------------------------------- |
| macOS, Apple silicon  | Open the `.dmg`, drag the app into Applications and open it there.                            |
| Windows, x64          | Run the `.exe`. The installer launches the app when it finishes.                              |
| Ubuntu or Debian, x64 | Open the `.deb` in the software installer, choose **Install**, then launch from the app menu. |
| Other Linux, x64      | In the `.AppImage` file’s properties, allow running it as a program, then double-click it.    |

These alpha builds are unsigned and do not update automatically. Only continue if you trust the download and have checked that it came from this repository’s Releases page.

- [macOS](https://support.apple.com/en-us/102445) may ask you to confirm the first launch. After trying to open the app, go to **System Settings → Privacy & Security → Open Anyway**.
- [Windows SmartScreen](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/publish-first-app) may show **Windows protected your PC**. Select **More info → Run anyway** if available. If your device blocks the app, leave its security settings in place.

Unlike T3 Code, this fork sends no product usage data unless you set
`T3CODE_TELEMETRY_ENABLED=true`. [Product usage data](docs/user/telemetry.md) lists what T3 Code
sends.

To build from source or run it in a browser, see the [Onirigiri guide](docs/onirigiri/README.md).

## Using the workspace

Open **Workspace controls → Advanced workspace controls** at the bottom right. Choose **2D**
for a grid or **Strip** for one horizontal row. In either view, choose **Freeform** for a manual
layout or **Sidebar groups** to follow the sidebar. Moving chats between groups in 2D updates
the sidebar and keeps their working folders. Each combination remembers its own layout.
Changes appear immediately while the settings pane is open. Use Option on macOS and Alt elsewhere.

In **Sidebar groups**, overview labels each row or column and draws a colored edge line for groups
that have a sidebar icon color (toggleable under **Layout → Group colors**). Press
**Option + Control + ↑/↓** to move a chat pane and its tabs into the adjacent group. In Columns mode
use **←/→** instead. Moving to **Ungrouped** removes group membership. Each conversation keeps its
project.

You can split tabs **left, right, above, or below** inside the same cell — including nested 2D
splits — via drag-and-drop or the tab context menu. Internal split dividers stay draggable and
rearrangeable in both normal and Full screen views. The spatial workspace also follows T3 Code's
custom themes, background images, and pane border radius.

The minimap shows a blue ring while a chat works and a green check when a completed reply
is unread. A red exclamation marks a failure, an amber one a usage limit, and a shield an
approval request. A pane with several tabs shows the most urgent status across its tabs.

| Keys                      | Action                                                     |
| ------------------------- | ---------------------------------------------------------- |
| Option + arrows           | Move between panes                                         |
| Shift + Option + arrows   | Move between panes while typing                            |
| Option + Control + arrows | Move the focused pane                                      |
| Option + O                | Overview                                                   |
| Option + N                | New pane                                                   |
| Shift + Option + N        | New pane below, as a split                                 |
| Option + [ / ]            | Pull a pane into the column beside it, or out of its split |
| Option + R                | Cycle column width                                         |
| Option + T                | New chat as a tab                                          |
| Shift + Option + [ / ]    | Move the chat into the pane beside it, as a tab            |
| Control + Tab             | Next tab in the pane                                       |
| Enter                     | Leave the overview at the selection, or fill an empty cell |

The [Onirigiri guide](docs/onirigiri/README.md#using-the-workspace) covers the rest.

## Known limits

- Shortly after a move, about one key press in ten takes more than 100 ms to appear, and up to
  about 0.4 s, while a chat is pictured or a neighbour loads in the background.
- Terminal and file panes drop keys typed before their text field takes focus on arrival.
- Leaving a maximized pane measured slower in this build than in the one before it; the cause is
  not yet traced.
- With the processor slowed four times, about one move in twenty has a frame gap of about a second
  as it comes to rest.
- Only chats have pictures. Other panes stay live while moving and in the overview.
- 4K displays and graphics memory use are untested.
- The Windows build leaves out the runtime T3 Code installs into a WSL distro, so running agents
  in WSL is untested and may not work.
- The app does not update itself. Download newer builds from Releases.
- This branch includes T3 Code nightly `0.1.17-nightly.20261218.6431`.

## Reporting problems

Report problems with this fork in
[its own issues](https://github.com/riteofstring/t3code-onirigiri/issues), not in T3 Code's issue
tracker, Discussions or Discord.

## T3 Code

Everything outside the workspace is T3 Code, and its [documentation](docs/) applies unchanged. For
the standard app, its installers and its community, go to
[pingdotgg/t3code](https://github.com/pingdotgg/t3code).

The repository keeps T3 Code's [MIT license](LICENSE). The Onirigiri engine is licensed under
Apache 2.0.
