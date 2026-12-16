// The only thing the game page gets from the app: start and stop the relay for hosting.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("DepthsApp", {
  app: "windows",
  startRelay: () => ipcRenderer.invoke("relay:start"),
  stopRelay: () => ipcRenderer.invoke("relay:stop")
});
