const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ramaControl", {
  getProject: () => ipcRenderer.invoke("project:get"),
  chooseProject: () => ipcRenderer.invoke("project:choose"),
  setPreferredMode: (mode) => ipcRenderer.invoke("settings:mode", mode),
  run: (action, mode, service) => ipcRenderer.invoke("control:run", {
    action: action,
    mode: mode,
    service: service || "api"
  }),
  openLocal: (url) => ipcRenderer.invoke("link:open", url),
  restoreBackup: (mode) => ipcRenderer.invoke("backup:restore", mode),
  openBackupFolder: () => ipcRenderer.invoke("backup:open-folder")
});
