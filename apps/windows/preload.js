// What the game page gets from the app: the relay for hosting, and the save file.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("DepthsApp", {
  app: "windows",
  startRelay: () => ipcRenderer.invoke("relay:start"),
  stopRelay: () => ipcRenderer.invoke("relay:stop"),
  save: {
    load: () => ipcRenderer.sendSync("save:load"),
    write: data => ipcRenderer.sendSync("save:write", data)
  },
  exportSave: text => ipcRenderer.invoke("save:export", text),
  importSave: () => ipcRenderer.invoke("save:import")
});
