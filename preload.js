const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('api', {
  getPathFromDrop: (file) => {
    return webUtils.getPathForFile(file)
  },
  compress: (input, targetMB) => ipcRenderer.invoke('compress-video', { input, targetMB }),
  onProgress: (cb) => ipcRenderer.on('compress-progress', (_e, p) => cb(p))
})
