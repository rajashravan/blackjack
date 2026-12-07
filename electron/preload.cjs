const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  openWidget: () => ipcRenderer.send('widget:open'),
  closeWidget: () => ipcRenderer.send('widget:close'),
})
