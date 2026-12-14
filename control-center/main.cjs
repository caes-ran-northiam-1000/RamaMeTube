const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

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

function runController(action, mode, service) {
  const validActions = ["install", "configure", "start", "stop", "restart", "status", "logs"];
  const validModes = ["hybrid", "native", "docker"];
  const validServices = ["api", "worker", "beat", "web", "controller"];
  if (!validActions.includes(action) || !validModes.includes(mode) || !validServices.includes(service)) {
    throw new Error("Unsupported control-center action.");
  }
  const target = validateProject(projectRoot());
  const python = process.env.RAMAMETUBE_PYTHON || "python3";
  const args = [target.script, action, "--mode", mode];
  if (action === "logs") args.push("--service", service);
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
  ipcMain.handle("project:get", () => ({ projectRoot: projectRoot() }));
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
    return runController(payload.action, payload.mode || "hybrid", payload.service || "api");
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
