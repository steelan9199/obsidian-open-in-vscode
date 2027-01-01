搭配使用 [markdown-open-typora-obsidian](https://github.com/steelan9199/markdown-open-typora-obsidian)

# Open in VSCode

[English](#english) | [简体中文](#简体中文)

Open the current Obsidian note in VS Code with one command: open the active file, or open the whole vault as a folder.

## Features

- Open the **current file** in VS Code, landing on the same line and column as your Obsidian cursor
- Open the **entire vault folder** in VS Code
- The other direction: let VS Code open a note here on the **same line and column** through `obsidian://open-in-vscode` — works for files inside the vault and for files outside it
- The current-file command is available from the command palette, the file explorer context menu, the editor context menu and a ribbon icon; the vault-folder command is run from the command palette or a hotkey you assign
- Detects the editor automatically on Windows, macOS and Linux
- The editor executable can be overridden, so `cursor`, `trae`, `zed` and `windsurf` work too

## How it works

Every command in this plugin ends in the same four steps. Only the target that gets passed along changes.

1. **Work out the target** — the absolute path of the active note, or the vault folder. Obsidian stores note paths relative to the vault, so the plugin prefixes them with the vault's path on disk.
2. **Work out which editor to run** — the interesting part, broken down below.
3. **Build the command line** — `<editor> [-r] <target> [extra arguments]`. `-r` reuses an already open window. When the cursor position is known, the target becomes `-g "<file>:<line>:<column>"` instead of a bare path, so the editor jumps straight to the cursor. Note that line and column are 1-based; Obsidian counts from 0, so the plugin adds one to each.
4. **Start it and let go** — the editor is launched detached, so Obsidian does not wait for it and stays responsive while the editor opens.

### How the editor is picked

This single step is behind nearly every "nothing happens" report, so here it is in full.

1. **Start from what you configured.** The value in *Editor executable* is used as is. If you left it empty, the plugin runs its own detection instead.
2. **Detect, when the field is empty.** A list of standard install locations for your platform is checked on disk, in order; the first one that exists wins. If none of them do, it falls back to the bare command name `code`.
3. **Correct `.exe` on Windows.** If the value points at a main application executable such as `Code.exe`, the plugin looks for the command line entry point next to it (`bin\code.cmd` or `resources\app\bin\code.cmd`) and silently uses that instead — only the CLI entry point reliably accepts `-r`.
4. **Resolve command names to a real path.** A bare name like `code`, `cursor` or `trae` is looked up with `where` on Windows and `command -v` on macOS and Linux, using the same `PATH` Obsidian itself was launched with. When several matches come back, a `.cmd`/`.bat` entry point wins.
5. **Only then start the editor.** The plugin never hands a bare command name to the shell — it always spawns the concrete absolute path it ended up with.

Step 5 is deliberate, not incidental. Obsidian runs on Electron, and the environment Electron passes to a child shell on Windows is incomplete: `PATHEXT` is missing. Without it `cmd` cannot expand `code` into `code.cmd`, and the launch fails with **exit code 9009** even though `code` is perfectly on your `PATH`. Resolving the path first sidesteps that entirely.

The practical consequence: **a full absolute path is the most reliable thing you can put in the setting** — there is nothing left to look up. A command name that is genuinely on `PATH` works just as well in practice, exactly because the plugin resolves it before launching. The only setup that cannot work is an editor that is neither at a standard location, nor on `PATH`, nor entered as an absolute path.

## Installation

### From the community plugin browser

Search for **Open in VSCode** in Settings → Community plugins → Browse.

### Manually

Download `main.js` and `manifest.json` from the [latest release](https://github.com/steelan9199/obsidian-open-in-vscode/releases/latest), put them in `<your vault>/.obsidian/plugins/open-in-vscode/`, then restart Obsidian and enable the plugin.

## Usage

### Open the current file

1. Open a note in Obsidian.
2. Trigger **Open in VSCode: Open the current file** in any of these ways:
   - Command palette: `Ctrl+P` (macOS `Cmd+P`), type `Open in VSCode`, pick **Open in VSCode: Open the current file**
   - Ribbon: click the file-code icon on the left sidebar
   - Editor: right-click in the note and choose **Open in VS Code**
   - File explorer: right-click a note and choose **Open in VS Code**
3. VS Code opens the file at the same line and column as the Obsidian cursor. Entries that have an editor (command palette, editor menu, ribbon) pass the cursor; the file explorer menu has no cursor to read and opens the plain file.

### Open the whole vault folder

1. Open the command palette: `Ctrl+P` (macOS `Cmd+P`).
2. Type `Open in VSCode` and pick **Open in VSCode: Open the vault folder**.
3. VS Code opens the vault folder as a workspace.

This command only exists in the command palette — there is no ribbon icon or context menu item for it. To make it quicker, open **Settings → Hotkeys**, search for `Open the vault folder` and assign a shortcut. Note that opening a vault as a workspace is heavier than opening one file: VS Code watches the whole vault, scans git and activates workspace extensions.

| Command | Where | Description |
| --- | --- | --- |
| Open in VSCode: Open the current file | Command palette, ribbon icon, editor menu, file explorer menu | Opens the active note at the cursor position |
| Open in VSCode: Open the vault folder | Command palette, or a hotkey you assign | Opens the whole vault as a folder |

### Opening a note from VS Code (URI handler)

The plugin also registers the `obsidian://open-in-vscode` action. The paired VS Code extension [markdown-open-typora-obsidian](https://github.com/steelan9199/markdown-open-typora-obsidian) calls it to hand a note and its cursor position back to Obsidian:

```
obsidian://open-in-vscode?vault=<vault name>&file=<absolute path>&line=<line>&col=<column>
```

| Parameter | Meaning |
| --- | --- |
| `vault` | Vault name, URL-encoded. Obsidian's own URL router uses it to pick the vault window. Required for files outside every vault: without it Obsidian either routes the link to the active vault or shows **Vault not found** |
| `file` | Absolute path of the file, URL-encoded (a vault-relative path also works). Do **not** rename this to `path`: when a link has `path`, Obsidian's router treats it as "the file must live in some vault" and ignores `vault`, so external files fail with **Vault not found** |
| `line`, `col` | Optional 1-based cursor position. Missing or invalid values fall back to line 1, column 1; out-of-range values are clamped to the note |

What it does: if the path is inside the vault, the indexed note is opened; if it is outside, Obsidian's external file view is used, so no copy or symlink is created in the vault and the file does not show up in search or the graph. The plugin as a whole requires Obsidian 1.16.2 or newer. The note opens in the active tab, reading view is switched to editing mode (reading view has no cursor to place), the cursor moves there and scrolls into view, and the window is focused. If the file cannot be found, a notice tells you instead. The handler only exists while this plugin is installed and enabled in that vault; without it the link does nothing.

## Settings

Settings → Community plugins → Open in VSCode

| Setting | Description |
| --- | --- |
| Editor executable | What to launch. Leave empty for automatic detection, or enter a command name or an absolute path |
| Reuse the existing window | Enabled by default, passes `-r`. Disable it to always open a new window |
| Extra arguments | For example `--new-window`. Usually left empty |
| Test | Resolves the configured executable and opens the active note with it |
| Debug logging | Off by default. Logs the resolved command line to the developer console and reports the exit code. Turn it on when the editor does not open |

### What to put in "Editor executable"

Three kinds of values are accepted.

**1. Leave it empty (default)**

The plugin looks for VS Code at the standard install locations on Windows, macOS and Linux. If none of them match, it falls back to the bare command `code`, which your system resolves through `PATH`. This is what `Automatic (currently code)` in the placeholder means.

**2. A command name** — resolved through `PATH`

| Value | Opens |
| --- | --- |
| `code` | VS Code |
| `cursor` | Cursor |
| `trae` | Trae |
| `zed` | Zed |
| `windsurf` | Windsurf |

Any other command line tool that accepts a file path works too. Use this only if the command is actually on your `PATH`.

**3. A full absolute path** — the most reliable option, and the one to use when the command is not on `PATH`

| Platform | VS Code | Cursor |
| --- | --- | --- |
| Windows | `C:\Users\<you>\AppData\Local\Programs\Microsoft VS Code\bin\code.cmd` | `C:\Users\<you>\AppData\Local\Programs\cursor\resources\app\bin\cursor.cmd` |
| macOS | `/usr/local/bin/code` | `/usr/local/bin/cursor` |
| Linux | `/usr/bin/code` | `/usr/bin/cursor` |

If you installed VS Code somewhere else — for example `D:\software\vscode\Microsoft VS Code\bin\code.cmd` — that value works as well. Check the placeholder text under the setting to see what the plugin currently resolved to.

### Which file to point at on Windows

Windows ships two executables, and they do not behave the same:

| File | Location | Behaviour |
| --- | --- | --- |
| `code.cmd` | `...\Microsoft VS Code\bin\code.cmd` | **Recommended.** The official command line entry point, fully supports `-r` |
| `Code.exe` | `...\Microsoft VS Code\Code.exe` | Opens the file, but does not reliably accept the CLI flag, so reusing the window may not work |

You can enter either one. When you point at the `.exe`, the plugin looks for the command line entry point next to it and silently uses that instead, so you get the full behaviour either way. The Test button shows a notice whenever it makes this switch.

The same applies to other Electron based editors: if a `bin\*.cmd` or `resources\app\bin\*.cmd` exists beside the executable you picked, it will be preferred.

### Using the Test button

The **Test** button verifies your configuration before you rely on it.

**Prerequisites:**

1. **A note must be open in Obsidian.** The test opens the active note; with no note open it will tell you to open one first.
2. **The value must be resolvable.** For an absolute path the file must exist. For a command name, the command must be on the `PATH` that Obsidian itself can see.
3. **Obsidian must have been started after you changed `PATH`.** Obsidian inherits `PATH` at launch. If you add an editor to `PATH` while Obsidian is running, restart Obsidian first, otherwise the plugin still cannot see it.

**What you get:**

- On success a notice shows the path the command resolved to, and the editor opens your active note.
- On failure a notice tells you the value could not be resolved and suggests entering an absolute path.

If the test succeeds but nothing opens, check whether the editor itself supports being started from a terminal with a file argument — VS Code, Cursor, Trae, Zed and Windsurf all do.

### About PATH

Registering an editor on `PATH` does not break anything — it is one of the two setups that work well. The plugin resolves the executable in this order:

1. **Absolute path you configured** — checked directly on disk
2. **Standard install location** — checked directly on disk, no `PATH` involved (only when you left the setting empty)
3. **Bare command name** — looked up through `PATH` with `where` / `command -v`, then turned into a concrete path before the editor is launched

So an editor installed in a non-standard location still works as long as its command is on `PATH`. The only broken case is an editor that is neither in a standard location nor on `PATH` — in that situation you must supply the absolute path yourself.

Two things worth knowing:

- **Obsidian inherits `PATH` when it starts.** If you add an editor to `PATH` while Obsidian is running, restart Obsidian before testing — otherwise the plugin still cannot see it.
- **The plugin resolves before it launches.** It never lets the shell expand a command name, because the shell environment Obsidian provides on Windows is missing `PATHEXT` and would fail with exit code 9009. See [How it works](#how-it-works).

On macOS, an Obsidian launched from Finder or the Dock may not see `PATH` entries defined in `.zshrc`. If the test says the command is unresolvable there, enter the absolute path instead.

## Permissions

The community directory review flags two things about this plugin. Both are inherent to what it does, and neither is used for anything beyond launching an editor:

- **Shell execution via `child_process`** — the plugin starts the editor process. There is no other way to open an external application from Obsidian.
- **Filesystem access via `fs`/`path`** — used once, at load time, to check whether an editor executable exists at the expected location. It never reads or writes note content.

The plugin makes **no network requests** and stores nothing outside your vault. You can read every line of what it does in [`src/main.ts`](src/main.ts).

## Development

```bash
git clone https://github.com/steelan9199/obsidian-open-in-vscode.git
cd obsidian-open-in-vscode
npm install
npm run dev      # watch mode, rebuilds main.js on save
npm run build    # typecheck + production build
```

To test against a vault, symlink or copy the repository into `<your vault>/.obsidian/plugins/open-in-vscode/`. `main.js` is a build artifact and is not committed.

Releases are automated. Bump `version` in `manifest.json` and `package.json`, commit, then push a matching tag:

```bash
git tag 1.0.3
git push origin 1.0.3
```

The [release workflow](.github/workflows/release.yml) verifies that the tag matches the manifest version, typechecks, builds, and publishes a release with `main.js` and `manifest.json` attached, along with build provenance attestations.

## License

MIT

---

## 简体中文

在 Obsidian 里一键用 VS Code 打开当前笔记，或者直接打开整个库。

### 功能

- 在 VS Code 中打开**当前文件**，并直接定位到 Obsidian 光标所在的行和列
- 用 VS Code 打开**整个库文件夹**
- 反方向：让 VS Code 通过 `obsidian://open-in-vscode` 在 Obsidian 里打开笔记并落到**同一行同一列**，库内和库外的文件都支持
- 打开当前文件：命令面板、左侧栏图标、编辑器右键菜单、文件树右键菜单；打开整个库文件夹：命令面板或自己绑的快捷键
- 自动探测本机编辑器路径（Windows / macOS / Linux）
- 命令行路径可自定义，填 `cursor` / `trae` / `zed` / `windsurf` 就能换成别的编辑器

### 工作原理

插件的每条命令都走同样四步，只有传出去的目标不一样。

1. **确定目标** —— 当前笔记的绝对路径，或者整个库文件夹路径。Obsidian 里的笔记路径是相对库的，所以插件会拼上库在磁盘上的真实路径。
2. **确定用哪个编辑器打开** —— 关键一步，下面单独展开。
3. **拼命令行** —— `<编辑器> [-r] <目标> [附加参数]`。`-r` 复用已打开的窗口。拿得到光标位置时，目标会变成 `-g "<文件>:<行>:<列>"` 而不是裸路径，编辑器打开后直接跳到光标处。注意行列是 1-based，Obsidian 从 0 开始数，所以插件各加了 1。
4. **启动并放手** —— 编辑器以独立进程启动，Obsidian 不等它，界面不会卡住。

### 编辑器是怎么选出来的

几乎所有「点了没反应」都出在这一步，所以完整说一遍。

1. **以你填的值为准。** 取「编辑器命令行路径」里的内容原样使用；留空则进入自动探测。
2. **自动探测（留空时）。** 按平台依次检查一批标准安装位置是否存在，命中第一个就停；都没命中就退回裸命令 `code`。
3. **Windows 上纠正 `.exe`。** 如果填的是主程序 `Code.exe`，插件会在它旁边找命令行入口（`bin\code.cmd` 或 `resources\app\bin\code.cmd`）并改用后者 —— 只有命令行入口能稳定接受 `-r`。
4. **命令名解析成真实路径。** `code` / `cursor` / `trae` 这类裸命令，Windows 上用 `where`、macOS 和 Linux 上用 `command -v` 查询，用的是 Obsidian 启动时继承的那份 `PATH`。查到多个结果时优先取 `.cmd` / `.bat`。
5. **解析完成后才启动。** 插件绝不把裸命令名丢给 shell，它启动的永远是最终拿到的那个完整绝对路径。

第 5 步是特意这么设计的，不是顺手写的。Obsidian 基于 Electron，而 Electron 传给子 shell 的环境在 Windows 上是不完整的 —— 少了 `PATHEXT`。没有它，`cmd` 无法把 `code` 展开成 `code.cmd`，于是启动直接失败，报 **退出码 9009**，哪怕 `code` 明明在 `PATH` 里。先把路径解析出来，就彻底绕开了这个问题。

实际影响只有一句：**填完整绝对路径是最可靠的填法**，因为什么都不用再查。填命令名（只要它真在 `PATH` 里）实践上同样稳，原因也正是插件会先解析再启动。唯一用不了的情况是：既不在标准位置、又没进 `PATH`、你也没手填路径。

### 安装

- **插件市场**：设置 → 第三方插件 → 浏览，搜索 **Open in VSCode**
- **手动**：从 Releases 下载 `main.js` 和 `manifest.json`，放进 `<你的库>/.obsidian/plugins/open-in-vscode/`，重启 Obsidian 后启用

### 使用

#### 打开当前文件

1. 在 Obsidian 里打开一篇笔记
2. 任选一种方式触发 **Open in VSCode: Open the current file**：
   - 命令面板：按 `Ctrl+P`（macOS 按 `Cmd+P`），输入 `Open in VSCode`，选 **Open in VSCode: Open the current file**
   - 左侧栏：点击 file-code 图标
   - 编辑器：在笔记里右键，选 **Open in VS Code**
   - 文件树：右键某篇笔记，选 **Open in VS Code**
3. VS Code 打开该文件，并落在与 Obsidian 光标相同的行列。有编辑器的入口（命令面板、编辑器右键、左侧栏）会带上光标；文件树右键读不到光标，只打开文件。

#### 打开整个库文件夹

1. 按 `Ctrl+P`（macOS 按 `Cmd+P`）打开命令面板
2. 输入 `Open in VSCode`，选中 **Open in VSCode: Open the vault folder**
3. VS Code 会把整个库作为工作区打开

这条命令只在命令面板里有，没有对应的左侧栏图标或右键菜单。想更快触发，可以到 **设置 → 快捷键** 搜 `Open the vault folder` 给它绑一个组合键。注意：以工作区方式打开整个库比打开单个文件更重，VS Code 会监听全库、扫描 Git、激活依赖工作区的扩展。

| 命令 | 入口 | 说明 |
| --- | --- | --- |
| Open in VSCode: Open the current file | 命令面板、左侧栏图标、编辑器右键菜单、文件树右键菜单 | 用 VS Code 打开当前激活的笔记，并定位到光标位置 |
| Open in VSCode: Open the vault folder | 命令面板，或自己绑的快捷键 | 以文件夹方式打开整个库 |

### 从 VS Code 打开笔记（URI 处理器）

插件同时注册了 `obsidian://open-in-vscode` 动作，配套的 VS Code 扩展 [markdown-open-typora-obsidian](https://github.com/steelan9199/markdown-open-typora-obsidian) 用它把笔记和光标位置交回 Obsidian：

```
obsidian://open-in-vscode?vault=<库名>&file=<文件绝对路径>&line=<行>&col=<列>
```

| 参数 | 说明 |
| --- | --- |
| `vault` | 库名，需要 URL 编码。Obsidian 主进程用它决定把链接交给哪个库窗口。**库外文件必须带**：不带时要么落到当前库，要么弹 **Vault not found** |
| `file` | 文件绝对路径，需要 URL 编码；库内相对路径也接受。**不要改成 `path`**：链接里一带 `path`，Obsidian 的路由就只按「文件属于哪个库」处理并忽略 `vault`，库外文件必然报 **Vault not found** |
| `line`、`col` | 可选的 1-based 光标位置。缺失或非法按第 1 行第 1 列处理，超出范围会被夹到笔记范围内 |

具体行为：路径在库内就走库索引打开对应笔记；在库外则使用 Obsidian 的外部文件视图，不会在库里建副本或软链，也不会出现在搜索和图谱里。插件整体要求 Obsidian 1.16.2 及以上。笔记在当前标签页打开，阅读视图会先切回编辑模式（阅读视图没有光标可放），把光标移过去、滚动到可见并聚焦窗口。找不到文件时弹提示。这个处理器只在插件于该库中安装并启用时存在，没装时该链接不会有任何反应。

### 配置

设置 → 第三方插件 → Open in VSCode

| 项 | 说明 |
| --- | --- |
| 编辑器命令行路径 | 要启动什么。留空自动探测，也可填命令名或绝对路径 |
| 复用已打开的窗口 | 默认开启，传 `-r`；关闭则每次新开窗口 |
| 附加参数 | 例如 `--new-window`，一般留空 |
| 测试 | 解析当前配置并用它打开当前笔记 |
| 调试日志 | 默认关闭。把解析出的命令行打到开发者控制台并回报退出码；编辑器打不开时打开它 |

### 命令行路径里能填什么

接受三种填法。

**1. 留空（默认）**

按 Windows / macOS / Linux 的标准安装位置依次查找 VS Code，都没命中就退回裸命令 `code`，由系统的 `PATH` 解析。设置框下方 `Automatic (currently code)` 里的 `code` 就是当前解析到的值。

**2. 命令名** —— 通过 `PATH` 解析

| 填 | 打开 |
| --- | --- |
| `code` | VS Code |
| `cursor` | Cursor |
| `trae` | Trae |
| `zed` | Zed |
| `windsurf` | Windsurf |

其它能接受文件路径参数的命令行工具也行。前提是这些命令确实在 `PATH` 里。

**3. 完整绝对路径** —— 最可靠的填法，命令不在 `PATH` 时就填这个

| 平台 | VS Code | Cursor |
| --- | --- | --- |
| Windows | `C:\Users\<你>\AppData\Local\Programs\Microsoft VS Code\bin\code.cmd` | `C:\Users\<你>\AppData\Local\Programs\cursor\resources\app\bin\cursor.cmd` |
| macOS | `/usr/local/bin/code` | `/usr/local/bin/cursor` |
| Linux | `/usr/bin/code` | `/usr/bin/cursor` |

装在其它位置的也可以直接填，比如 `D:\software\vscode\Microsoft VS Code\bin\code.cmd`。

### Windows 上应该指向哪个文件

Windows 下 VS Code 有两个可执行文件，行为不一样：

| 文件 | 位置 | 表现 |
| --- | --- | --- |
| `code.cmd` | `...\Microsoft VS Code\bin\code.cmd` | **推荐。** 官方命令行入口，完整支持 `-r` |
| `Code.exe` | `...\Microsoft VS Code\Code.exe` | 能打开文件，但对命令行参数支持不完整，复用窗口可能失效 |

填哪个都行。填 `.exe` 时，插件会自动在它旁边找命令行入口并使用，所以最终行为一致。Test 按钮在发生这种切换时会明确提示你。

其它基于 Electron 的编辑器同理：如果所选可执行文件旁边存在 `bin\*.cmd` 或 `resources\app\bin\*.cmd`，会优先使用后者。

### Test 按钮怎么用

**前提条件：**

1. **必须先打开一个笔记** —— Test 打开的是当前激活的笔记，没打开会提示你先开一个
2. **填写的值必须可解析** —— 绝对路径要求文件真实存在，命令名要求能在 `PATH` 中查到
3. **改过 `PATH` 后要重启 Obsidian** —— Obsidian 在启动时才继承 `PATH`，运行中改动它看不到

**你会看到什么：**

- 成功：弹窗显示解析到的具体路径，同时编辑器打开当前笔记
- 失败：弹窗明确告诉你解析不到，并建议改填绝对路径

如果测试成功但编辑器没打开，检查该编辑器是否支持从命令行带文件路径启动（VS Code、Cursor、Trae、Zed、Windsurf 都支持）。再打开**调试日志**，看开发者控制台（`Ctrl+Shift+I`）：里面会打印插件实际拼出的命令行和编辑器的退出码。

### 关于 PATH

把编辑器注册进 `PATH` 不会导致插件失效，这是两种最稳的情况之一。插件按这个顺序解析可执行文件：

1. **你填的绝对路径** —— 直接检查文件是否存在
2. **标准安装位置** —— 直接检查，不涉及 `PATH`（仅在你留空时）
3. **裸命令名** —— 用 `where` / `command -v` 通过 `PATH` 查找，再转成具体路径后才启动

所以装在非标准位置的编辑器，只要命令在 `PATH` 里就照样能用。唯一会失败的情况是：既不在标准位置、又没进 `PATH`，这时必须手动填绝对路径。

还有两点值得知道：

- **Obsidian 在启动时才继承 `PATH`。** 运行中改了 `PATH` 要先重启 Obsidian 再测试，否则插件仍然看不到。
- **插件是先解析再启动。** 它从不让 shell 去展开命令名，因为 Obsidian 在 Windows 上提供的 shell 环境缺 `PATHEXT`，那样会以退出码 9009 失败。详见上面的「工作原理」。

macOS 上从 Finder 或 Dock 启动的 Obsidian 可能读不到 `.zshrc` 里配置的 `PATH`，遇到解析失败直接填绝对路径即可。

### 权限说明

插件市场审核会提示两点，都属于功能本身必需，且仅用于启动编辑器：

- **通过 `child_process` 执行命令** —— 插件需要启动编辑器进程，这是打开外部程序的唯一途径
- **通过 `fs`/`path` 访问文件系统** —— 仅在加载时检查编辑器可执行文件是否存在，从不读写笔记内容

插件**不发起任何网络请求**，也不在你的库之外存储任何数据。全部行为都可以在 [`src/main.ts`](src/main.ts) 中逐行查看。

### 开发

```bash
git clone https://github.com/steelan9199/obsidian-open-in-vscode.git
cd obsidian-open-in-vscode
npm install
npm run dev      # 监听模式，保存即重建 main.js
npm run build    # 类型检查 + 生产构建
```

`main.js` 是构建产物，不纳入版本控制。发版流程见上方英文部分的说明。

## License

MIT
