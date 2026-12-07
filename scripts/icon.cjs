// Renders scripts/icon.html to build/icon.png (1024×1024): `npx electron scripts/icon.cjs`
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1024, height: 1024, show: false, transparent: true, frame: false, useContentSize: true, enableLargerThanScreen: true, webPreferences: { offscreen: true, zoomFactor: 1 } })
  await win.loadFile(path.join(__dirname, 'icon.html'))
  await new Promise((r) => setTimeout(r, 800))
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 })
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.png'), img.resize({ width: 1024, height: 1024 }).toPNG())
  app.quit()
})
