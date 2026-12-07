const { app, BrowserWindow, ipcMain, screen, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const DEV_URL = process.env.VITE_DEV_URL
const WIDGET_SIZE = { width: 340, height: 460 }

let mainWin = null
let widgetWin = null
let quitting = false

const boundsFile = () => path.join(app.getPath('userData'), 'widget-bounds.json')

function loadWidgetPosition() {
  try {
    const { x, y } = JSON.parse(fs.readFileSync(boundsFile(), 'utf8'))
    // Only reuse the saved spot if it's still on a connected display.
    const visible = screen.getAllDisplays().some(({ workArea: a }) => x >= a.x && y >= a.y && x < a.x + a.width - 40 && y < a.y + a.height - 40)
    if (visible) return { x, y }
  } catch {
    /* no saved position yet */
  }
  const a = screen.getPrimaryDisplay().workArea
  return { x: a.x + a.width - WIDGET_SIZE.width - 24, y: a.y + 24 }
}

function load(win, hash) {
  if (DEV_URL) win.loadURL(DEV_URL + (hash ? `#${hash}` : ''))
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), hash ? { hash } : undefined)
}

const webPreferences = { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.cjs') }

function createMainWindow() {
  mainWin = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 1120,
    minHeight: 740,
    title: 'Twenty-One',
    backgroundColor: '#07130e',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 20 },
    show: false,
    webPreferences,
  })
  mainWin.once('ready-to-show', () => mainWin.show())
  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWin.on('closed', () => (mainWin = null))
  load(mainWin)
}

function openWidget() {
  if (widgetWin) return widgetWin.focus()
  widgetWin = new BrowserWindow({
    ...WIDGET_SIZE,
    ...loadWidgetPosition(),
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: true,
    show: false,
    webPreferences,
  })
  widgetWin.setAlwaysOnTop(true, 'floating')
  // visibleOnFullScreen would turn the app into a Dock-less accessory app on macOS, so leave it off.
  widgetWin.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true })
  widgetWin.once('ready-to-show', () => widgetWin.show())
  widgetWin.on('moved', () => {
    const [x, y] = widgetWin.getPosition()
    fs.writeFileSync(boundsFile(), JSON.stringify({ x, y }))
  })
  widgetWin.on('closed', () => {
    widgetWin = null
    if (quitting) return
    // The widget may have changed the bankroll; reload so the full app picks it up.
    if (mainWin) {
      mainWin.reload()
      mainWin.show()
    } else createMainWindow()
  })
  load(widgetWin, 'widget')
  mainWin?.hide()
}

app.on('before-quit', () => (quitting = true))
ipcMain.on('widget:open', openWidget)
ipcMain.on('widget:close', () => widgetWin?.close())

app.whenReady().then(() => {
  // Packaged builds get the icon from the bundle; `npm run dev` needs it set by hand.
  if (!app.isPackaged && process.platform === 'darwin') app.dock?.setIcon(path.join(__dirname, '..', 'build', 'icon.png'))
  createMainWindow()
  app.on('activate', () => {
    if (widgetWin) widgetWin.focus()
    else if (mainWin) mainWin.show()
    else createMainWindow()
  })
})
app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit())
