import {
  App,
  Editor,
  MarkdownView,
  Notice,
  ObsidianProtocolData,
  Plugin,
  PluginSettingTab,
  Setting,
  TAbstractFile,
  TFile,
  normalizePath,
} from "obsidian";
import { exec, spawn } from "child_process";
import * as nodePath from "path";
import * as fs from "fs";
import * as os from "os";

/** A 1-based line/column pair, the form the editor CLI expects. */
interface CursorPosition {
  line: number;
  column: number;
}

interface OpenInVSCodeSettings {
  executable: string;
  reuseWindow: boolean;
  extraArgs: string;
  debug: boolean;
}

const DEFAULT_SETTINGS: OpenInVSCodeSettings = {
  executable: "",
  reuseWindow: true,
  extraArgs: "",
  debug: false,
};

const SUPPORTED_EDITORS: Record<string, string> = {
  code: "VS Code",
  cursor: "Cursor",
  trae: "Trae",
  zed: "Zed",
  windsurf: "Windsurf",
};

function detectExecutable(): string {
  const home = os.homedir();
  const candidates: string[] = [];

  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA ?? "";
    const programFiles = process.env["ProgramFiles"] ?? "";
    const programFilesX86 = process.env["ProgramFiles(x86)"] ?? "";
    const suffixes = [
      ["Microsoft VS Code", "code.cmd"],
      ["Cursor", "cursor.cmd"],
    ];
    for (const [dir, bin] of suffixes) {
      candidates.push(nodePath.join(localAppData, "Programs", dir, "bin", bin));
      candidates.push(nodePath.join(programFiles, dir, "bin", bin));
      candidates.push(nodePath.join(programFilesX86, dir, "bin", bin));
    }
    candidates.push(
      nodePath.join(localAppData, "Programs", "Microsoft VS Code", "bin", "code.cmd")
    );
  } else if (process.platform === "darwin") {
    candidates.push(
      "/usr/local/bin/code",
      "/opt/homebrew/bin/code",
      "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code",
      nodePath.join(
        home,
        "Applications",
        "Visual Studio Code.app",
        "Contents",
        "Resources",
        "app",
        "bin",
        "code"
      )
    );
  } else {
    candidates.push(
      "/usr/bin/code",
      "/usr/local/bin/code",
      "/snap/bin/code",
      "/usr/share/code/bin/code"
    );
  }

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      continue;
    }
  }
  return "code";
}

function quote(value: string): string {
  return `"${value.replace(/"/g, '\\"')}"`;
}

/**
 * On Windows a user will usually browse to the main application executable,
 * for example Code.exe. That launches the editor but does not reliably accept
 * the CLI flag this plugin relies on, namely -r. When we can find the
 * matching command line entry point next to it, prefer that instead.
 * Returns the input unchanged when no CLI entry point is found.
 */
function normalizeExecutable(exe: string): string {
  if (process.platform !== "win32") return exe;
  if (!nodePath.isAbsolute(exe)) return exe;

  const base = nodePath.basename(exe);
  if (!base.toLowerCase().endsWith(".exe")) return exe;

  const dir = nodePath.dirname(exe);
  const cliName = base.slice(0, -4).toLowerCase() + ".cmd";
  const candidates = [
    nodePath.join(dir, "bin", cliName),
    nodePath.join(dir, "resources", "app", "bin", cliName),
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      continue;
    }
  }
  return exe;
}

/** Parses a 1-based line/column from a URI parameter, defaulting to 1. */
function parseCoordinate(value: string | undefined): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export default class OpenInVSCodePlugin extends Plugin {
  settings: OpenInVSCodeSettings = { ...DEFAULT_SETTINGS };

  async onload(): Promise<void> {
    await this.loadSettings();

    this.addCommand({
      id: "open-current-file",
      name: "Open the current file",
      checkCallback: (checking: boolean) => {
        const file = this.app.workspace.getActiveFile();
        if (!file) return false;
        if (!checking) void this.launch(this.absPath(file), this.activeCursor());
        return true;
      },
    });

    this.addCommand({
      id: "open-vault-folder",
      name: "Open the vault folder",
      callback: () => void this.launch(this.vaultPath()),
    });

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof TFile)) return;
        menu.addItem((item) =>
          item
            .setTitle("Open in VS Code")
            .setIcon("file-code")
            .onClick(() => void this.launch(this.absPath(file)))
        );
      })
    );

    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, view) => {
        const file = view?.file;
        if (!file) return;
        menu.addItem((item) =>
          item
            .setTitle("Open in VS Code")
            .setIcon("file-code")
            .onClick(() => void this.launch(this.absPath(file), this.cursorOf(editor)))
        );
      })
    );

    this.addRibbonIcon("file-code", "Open the current file in VS Code", () => {
      const file = this.app.workspace.getActiveFile();
      if (!file) {
        new Notice("No active file.");
        return;
      }
      void this.launch(this.absPath(file), this.activeCursor());
    });

    this.registerObsidianProtocolHandler("open-in-vscode", (params) => {
      void this.openFromUri(params);
    });

    this.addSettingTab(new OpenInVSCodeSettingTab(this.app, this));
  }

  /**
   * Handles `obsidian://open-in-vscode?vault=<name>&file=<absolute or vault-relative path>&line=<n>&col=<n>`
   * (and the `path` alias), sent by the VS Code side
   * (markdown-open-typora-obsidian) to bring the cursor position back.
   * Callers must keep the path in `file`, not `path`: Obsidian's URL router
   * treats `path` as "find a vault containing this file" and ignores `vault`,
   * so files outside every vault fail with "Vault not found" before reaching
   * this handler. Line and column are 1-based and optional; without them the
   * file is simply opened. Obsidian passes already-decoded values.
   */
  async openFromUri(params: ObsidianProtocolData): Promise<void> {
    const vaultName = (params.vault ?? "").trim();
    if (vaultName && vaultName !== this.app.vault.getName()) return;

    const rawPath = params.path ?? params.file ?? "";
    const file = await this.resolveUriFile(rawPath);

    if (!file) {
      new Notice(`Open in VSCode: cannot find "${rawPath}".`);
      return;
    }

    const line = parseCoordinate(params.line);
    const column = parseCoordinate(params.col);
    const leaf = this.app.workspace.getLeaf(false);
    await leaf.openFile(file);

    // Reading view has no editor cursor; switch to editing mode first.
    if (leaf.view instanceof MarkdownView && leaf.view.getMode() === "preview") {
      await leaf.setViewState({
        type: "markdown",
        state: { ...leaf.view.getState(), mode: "source" },
      });
    }
    if (!(leaf.view instanceof MarkdownView)) return;

    const editor = leaf.view.editor;
    const lineIndex = clamp(line - 1, 0, Math.max(editor.lineCount() - 1, 0));
    const ch = clamp(column - 1, 0, editor.getLine(lineIndex).length);
    const position = { line: lineIndex, ch };
    editor.setCursor(position);
    editor.scrollIntoView({ from: position, to: position }, true);
    editor.focus();
    await this.app.workspace.revealLeaf(leaf);
  }

  /**
   * Turns a path received over the URI into an openable note, whether it
   * points inside or outside the vault:
   * - `file:<absolute path>` — already in Obsidian's external-file form
   * - an absolute path inside the vault — converted to a vault-relative path
   * - an absolute path outside the vault — looked up via Obsidian 1.14+'s
   *   `file:` external file form (no copy, no symlink, no vault pollution)
   * - anything else — treated as a vault-relative path
   */
  async resolveUriFile(rawPath: string): Promise<TFile | null> {
    const target = (rawPath ?? "").trim();
    if (!target) return null;

    if (/^file:/i.test(target)) {
      return this.asNoteFile(this.app.vault.getAbstractFileByPath(target));
    }

    // On Windows nodePath.isAbsolute also accepts forward slashes and UNC paths.
    const isAbsolute =
      nodePath.isAbsolute(target) || /^[a-zA-Z]:[\\/]/.test(target);
    if (!isAbsolute) {
      return this.resolveNoteFile(normalizePath(target));
    }

    const relative = this.vaultRelativePath(target);
    if (relative !== null) {
      return this.resolveNoteFile(normalizePath(relative));
    }

    // External files need forward slashes; the original drive letter case is kept.
    const externalPath = "file:" + target.replace(/\\/g, "/");
    return this.asNoteFile(this.app.vault.getAbstractFileByPath(externalPath));
  }

  /**
   * Returns the vault-relative path for an absolute path inside the vault,
   * or null when the path is outside it (or the vault path is unknown).
   */
  vaultRelativePath(target: string): string | null {
    const base = this.vaultPath();
    if (!base) return null;
    const relative = nodePath.relative(nodePath.resolve(base), nodePath.resolve(target));
    if (!relative || relative.startsWith("..") || nodePath.isAbsolute(relative)) {
      return null;
    }
    return relative;
  }

  /**
   * Obsidian represents files outside the vault as TExternalFile, which
   * extends TFile; folders have no `extension`, so that is our filter.
   */
  asNoteFile(abstract: TAbstractFile | null): TFile | null {
    if (!abstract || !("extension" in abstract)) return null;
    return abstract as TFile;
  }

  /**
   * Poll briefly for a vault-relative file: the VS Code side may have just
   * saved a new file and opened the URI before the vault index caught up.
   * Give up right away when nothing is on disk either.
   */
  async resolveNoteFile(path: string, timeoutMs = 3000): Promise<TFile | null> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const file = this.asNoteFile(this.app.vault.getAbstractFileByPath(path));
      if (file) return file;
      if (Date.now() >= deadline) return null;
      try {
        if (!(await this.app.vault.adapter.exists(path))) return null;
      } catch {
        return null;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  vaultPath(): string {
    const adapter = this.app.vault.adapter as { getBasePath?: () => string };
    return adapter.getBasePath?.() ?? "";
  }

  /**
   * Absolute path of a note. Files outside the vault (TExternalFile) know
   * their real path; vault files are relative to the vault root.
   */
  absPath(file: TFile): string {
    const external = file as TFile & { getRealPath?: () => string };
    if (typeof external.getRealPath === "function") {
      return nodePath.normalize(external.getRealPath());
    }
    return nodePath.join(this.vaultPath(), file.path);
  }

  /**
   * Converts an Obsidian cursor (0-based line and column) into the 1-based
   * pair the editor CLI expects after the `:line:column` suffix.
   * Returns undefined when there is no editor, so callers fall back to
   * opening the file without a position.
   */
  cursorOf(editor?: Editor | null): CursorPosition | undefined {
    if (!editor) return undefined;
    const cursor = editor.getCursor();
    return { line: cursor.line + 1, column: cursor.ch + 1 };
  }

  /** Cursor of the active markdown editor, if one is focused. */
  activeCursor(): CursorPosition | undefined {
    return this.cursorOf(this.app.workspace.activeEditor?.editor);
  }

  /** What the user configured, before any CLI entry point correction. */
  rawExecutable(): string {
    return (this.settings.executable ?? "").trim() || detectExecutable();
  }

  /** What will actually be launched. */
  executable(): string {
    return normalizeExecutable(this.rawExecutable());
  }

  /**
   * Resolves what the configured executable actually points to.
   * Absolute paths are checked on disk, bare command names are looked up
   * on the PATH using the same environment Obsidian itself was launched with.
   * Returns the resolved path, or null when nothing could be found.
   */
  verifyExecutable(exe: string): Promise<string | null> {
    return new Promise((resolve) => {
      if (nodePath.isAbsolute(exe)) {
        try {
          resolve(fs.existsSync(exe) ? exe : null);
        } catch {
          resolve(null);
        }
        return;
      }

      const probe =
        process.platform === "win32"
          ? `where "${exe}" 2>nul`
          : `command -v "${exe}" 2>/dev/null`;

      exec(probe, (_err, stdout) => {
        const lines = (stdout ?? "")
          .trim()
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);

        if (!lines.length) {
          resolve(null);
          return;
        }

        // `where` can return several hits: a .cmd shim, a Store alias and so on.
        // The .cmd/.bat entry point is the one that reliably accepts flags.
        const script = lines.find((line) => /\.(cmd|bat)$/i.test(line));
        resolve(script ?? lines[0]);
      });
    });
  }

  async launch(target: string, cursor?: CursorPosition): Promise<void> {
    const args: string[] = [];
    if (this.settings.reuseWindow) args.push("-r");
    if (cursor) {
      // -g takes one argument: the path with an optional :line:column suffix.
      args.push("-g", `${target}:${cursor.line}:${cursor.column}`);
    } else {
      args.push(target);
    }

    // Resolve to a concrete file before spawning. A bare command name cannot
    // be spawned reliably from Obsidian: the Electron process hands the shell
    // an incomplete environment (PATHEXT is missing on Windows), so "cmd /c code"
    // fails with exit code 9009 even though "code" is on PATH. Resolving first
    // sidesteps that entirely.
    const exe = await this.resolveExecutable();

    if (!exe) {
      new Notice(
        `Cannot find "${this.rawExecutable()}". Set a full absolute path in the Open in VSCode settings.`,
        15000
      );
      return;
    }

    const extra = (this.settings.extraArgs ?? "").trim();
    const commandLine = [quote(exe), ...args.map(quote), extra]
      .filter(Boolean)
      .join(" ");

    if (this.settings.debug) {
      console.log("[open-in-vscode] executable =", exe);
      console.log("[open-in-vscode] commandLine =", commandLine);
      console.log("[open-in-vscode] platform =", process.platform);
    }

    let child;
    try {
      child = spawn(commandLine, {
        shell: true,
        detached: true,
        stdio: this.settings.debug ? "inherit" : "ignore",
        windowsHide: true,
      });
    } catch (err) {
      const message = (err as Error).message;
      new Notice(`Could not start the editor: ${message}`);
      console.error("[open-in-vscode] spawn threw", err);
      return;
    }

    child.on("error", (err: Error) => {
      new Notice(`Could not start the editor: ${err.message}`);
      console.error("[open-in-vscode] spawn error", err);
    });

    if (this.settings.debug) {
      child.on("exit", (code) => {
        console.log("[open-in-vscode] child exited with code", code);
        if (code !== 0) {
          new Notice(
            `Editor exited with code ${code}. On Windows 9009 usually means the executable could not be found.`,
            15000
          );
        }
      });
    }

    child.unref();
  }

  /**
   * Returns an absolute path to something that can actually be executed,
   * or null when the configured value cannot be resolved.
   */
  async resolveExecutable(): Promise<string | null> {
    const exe = this.executable();

    // Already an absolute path: trust it after the .exe correction.
    if (nodePath.isAbsolute(exe)) {
      try {
        return fs.existsSync(exe) ? exe : null;
      } catch {
        return null;
      }
    }

    // A bare command name: find out what the system would run, then use that.
    const found = await this.verifyExecutable(exe);
    if (!found) return null;

    // Prefer a .cmd/.bat over anything else when several matches come back,
    // since a Windows Store alias or an extensionless shim may not accept flags.
    return nodePath.isAbsolute(found) ? normalizeExecutable(found) : found;
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}

class OpenInVSCodeSettingTab extends PluginSettingTab {
  private plugin: OpenInVSCodePlugin;

  constructor(app: App, plugin: OpenInVSCodePlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Editor executable")
      .setDesc(
        "Leave empty to detect the editor automatically. Enter a command name such as cursor, trae, zed or windsurf, or a full absolute path."
      )
      .addText((text) =>
        text
          .setPlaceholder(`Automatic (currently ${this.plugin.executable()})`)
          .setValue(this.plugin.settings.executable)
          .onChange(async (value) => {
            this.plugin.settings.executable = value.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Reuse the existing window")
      .setDesc("Passes -r so an already open editor window is reused instead of opening a new one.")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.reuseWindow).onChange(async (value) => {
          this.plugin.settings.reuseWindow = value;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Extra arguments")
      .setDesc("Optional. For example --new-window. Usually left empty.")
      .addText((text) =>
        text
          .setPlaceholder("Empty")
          .setValue(this.plugin.settings.extraArgs)
          .onChange(async (value) => {
            this.plugin.settings.extraArgs = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Test")
      .setDesc(
        "Resolves the configured executable and opens the active note with it. Requires a note to be open."
      )
      .addButton((button) =>
        button.setButtonText("Test").onClick(async () => {
          const file = this.plugin.app.workspace.getActiveFile();
          if (!file) {
            new Notice("Open a note first, then run the test.", 8000);
            return;
          }

          const raw = this.plugin.rawExecutable();
          const resolved = await this.plugin.resolveExecutable();

          if (!resolved) {
            new Notice(
              `Cannot resolve "${raw}". It is not on your PATH and no file exists at that path. Enter a full absolute path instead, then restart Obsidian if you just changed PATH.`,
              15000
            );
            return;
          }

          const switched = resolved !== raw;
          const note = switched
            ? `Resolved to:\n${resolved}\n\nOpening the active note...`
            : `Using:\n${resolved}\n\nOpening the active note...`;

          new Notice(note, 10000);
          await this.plugin.launch(this.plugin.absPath(file), this.plugin.activeCursor());
        })
      );

    new Setting(containerEl)
      .setName("Debug logging")
      .setDesc(
        "Logs the resolved command line to the developer console, and reports the exit code. Enable this when the editor does not open."
      )
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.debug).onChange(async (value) => {
          this.plugin.settings.debug = value;
          await this.plugin.saveSettings();
        })
      );

    containerEl.createEl("p", {
      text: `Vault path: ${this.plugin.vaultPath()}`,
      cls: "setting-item-description",
    });

    const editors = Object.entries(SUPPORTED_EDITORS)
      .map(([bin, label]) => `${bin} = ${label}`)
      .join("  ·  ");
    containerEl.createEl("p", {
      text: `Command names you can enter: ${editors}.`,
      cls: "setting-item-description",
    });
  }
}
