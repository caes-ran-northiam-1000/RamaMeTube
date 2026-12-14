const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ramaControl", {
  getProject: () => ipcRenderer.invoke("project:get"),
  chooseProject: () => ipcRenderer.invoke("project:choose"),
  run: (action, mode, service) => ipcRenderer.invoke("control:run", {
    action: action,
    mode: mode,
    service: service || "api"
  }),
  openLocal: (url) => ipcRenderer.invoke("link:open", url)
});
