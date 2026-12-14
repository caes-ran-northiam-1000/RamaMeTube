const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const MODES = ["hybrid", "native", "docker"];
let windowRef;
const settingsPath = () => path.join(app.getPath("userData"), "settings.json");
const readSettings = () => {
  try { return JSON.parse(fs.readFileSync(settingsPath(), "utf8")); }
  catch { return {}; }
};
const writeSettings = (settings) => {
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2), { mode: 0o600 });
};
const projectRoot = () => readSettings().projectRoot || process.env.RAMAMETUBE_PROJECT || "";

function validateProject(root) {
  if (!root || !path.isAbsolute(root)) throw new Error("Select the local RamaMeTube project folder first.");
  const script = path.join(root, "scripts", "native_control.py");
  if (!fs.existsSync(script) || !fs.existsSync(path.join(root, "docker-compose.dev.yml"))) {
    throw new Error("That folder is not an updated RamaMeTube checkout.");
  }
  return { root, script };
}

function runController(action, mode, service, options = {}) {
  const validActions = ["install", "configure", "start", "stop", "restart", "restart-service", "status", "overview", "logs", "backup", "restore"];
  const validServices = ["api", "worker", "beat", "web", "postgres", "redis", "minio", "controller"];
  if (!validActions.includes(action) || !MODES.includes(mode) || !validServices.includes(service)) {
    throw new Error("Unsupported control-center action.");
  }
  const target = validateProject(projectRoot());
  const python = process.env.RAMAMETUBE_PYTHON || "python3";
  const args = [target.script, action, "--mode", mode];
  if (action === "logs" || action === "restart-service") args.push("--service", service);
  if (action === "restore") {
    const backupPath = options.backupPath;
    if (typeof backupPath !== "string" || !path.isAbsolute(backupPath)) {
      throw new Error("Choose a local encrypted backup file.");
    }
    const backupStat = fs.lstatSync(backupPath);
    if (backupStat.isSymbolicLink() || !backupStat.isFile() || ![".age", ".gpg"].includes(path.extname(backupPath))) {
      throw new Error("The selected restore file must be a regular .age or .gpg backup.");
    }
    args.push("--backup", backupPath);
  }
  return new Promise((resolve, reject) => {
    execFile(python, args, {
      cwd: target.root,
      timeout: 30 * 60 * 1000,
      maxBuffer: 2 * 1024 * 1024,
      env: { ...process.env, PATH: ["/opt/homebrew/bin", "/usr/local/bin", process.env.PATH || ""].join(path.delimiter) }
    }, (error, stdout, stderr) => {
      let parsed;
      try { parsed = JSON.parse(stdout || "{}"); }
      catch { parsed = { ok: false, error: stderr || stdout || "Unreadable controller response." }; }
      if (error || parsed.ok === false) reject(new Error(parsed.error || stderr || error.message));
      else resolve(parsed.result);
    });
  });
}

function createWindow() {
  windowRef = new BrowserWindow({
    width: 1040, height: 760, minWidth: 820, minHeight: 620,
    title: "RamaMeTube Control Center",
    backgroundColor: "#101318",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  windowRef.loadFile(path.join(__dirname, "renderer", "index.html"));
  windowRef.on("closed", () => { windowRef = null; });
}

app.whenReady().then(() => {
  ipcMain.handle("project:get", () => {
    const settings = readSettings();
    return {
      projectRoot: projectRoot(),
      preferredMode: MODES.includes(settings.preferredMode) ? settings.preferredMode : "hybrid"
    };
  });
  ipcMain.handle("settings:mode", (_event, mode) => {
    if (!MODES.includes(mode)) throw new Error("Unsupported runtime mode.");
    writeSettings({ ...readSettings(), preferredMode: mode });
    return { preferredMode: mode };
  });
  ipcMain.handle("project:choose", async () => {
    const result = await dialog.showOpenDialog(windowRef, {
      title: "Choose the RamaMeTube project folder",
      properties: ["openDirectory"]
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    validateProject(result.filePaths[0]);
    writeSettings({ ...readSettings(), projectRoot: result.filePaths[0] });
    return { projectRoot: result.filePaths[0] };
  });
  ipcMain.handle("control:run", async (_event, payload) => {
    if (!payload || typeof payload.action !== "string") throw new Error("Invalid control request.");
    if (payload.action === "restart-service" && ["postgres", "redis", "minio"].includes(payload.service)) {
      const confirmation = await dialog.showMessageBox(windowRef, {
        type: "warning",
        buttons: ["Cancel", "Restart service"],
        defaultId: 0,
        cancelId: 0,
        title: `Restart ${payload.service}?`,
        message: "This briefly interrupts a shared data service.",
        detail: "Existing databases, queues and media volumes are retained. The API or background workers may reconnect after the service returns."
      });
      if (confirmation.response !== 1) return { canceled: true };
    }
    return runController(payload.action, payload.mode || "hybrid", payload.service || "api");
  });
  ipcMain.handle("backup:restore", async (_event, mode) => {
    if (!MODES.includes(mode) || mode === "native") {
      throw new Error("Restore is available only in Hybrid or Docker mode.");
    }
    const selected = await dialog.showOpenDialog(windowRef, {
      title: "Choose an encrypted RamaMeTube database backup",
      properties: ["openFile"],
      filters: [{ name: "Encrypted database backups", extensions: ["age", "gpg"] }]
    });
    if (selected.canceled || !selected.filePaths[0]) return { canceled: true };
    const confirmation = await dialog.showMessageBox(windowRef, {
      type: "warning",
      buttons: ["Cancel", "Restore database"],
      defaultId: 0,
      cancelId: 0,
      title: "Confirm database restore",
      message: "Restore will replace the active RamaMeTube database.",
      detail: "Before changing it, Control Center creates an encrypted safety backup and restores the selected archive into a temporary database. The current database is retained under a rollback name; media files are not changed. Continue only with a trusted backup and configured encryption keys."
    });
    if (confirmation.response !== 1) return { canceled: true };
    return runController("restore", mode, "api", { backupPath: selected.filePaths[0] });
  });
  ipcMain.handle("backup:open-folder", async () => {
    const root = validateProject(projectRoot()).root;
    const configured = process.env.BACKUP_DIR;
    const folder = configured
      ? path.resolve(root, configured)
      : path.join(root, "backups", "ramametube");
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const error = await shell.openPath(folder);
    if (error) throw new Error(error);
    return true;
  });
  ipcMain.handle("link:open", async (_event, url) => {
    const allowed = new Set([
      "http://localhost:7000",
      "http://127.0.0.1:7000",
      "http://localhost:8000/docs",
      "http://127.0.0.1:8000/docs",
      "http://localhost:9001",
      "http://127.0.0.1:9001"
    ]);
    if (!allowed.has(url)) throw new Error("Only local RamaMeTube service URLs can be opened.");
    await shell.openExternal(url);
    return true;
  });
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
