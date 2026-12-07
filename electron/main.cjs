const { app, BrowserWindow, ipcMain, screen, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const DEV_URL = process.env.VITE_DEV_URL
const WIDGET_SIZE = { width: 340, height: 460 }
const WIDGET_MIN_WIDTH = 240
const WIDGET_MAX_WIDTH = 720
const widgetHeightFor = (width) => Math.round((width * WIDGET_SIZE.height) / WIDGET_SIZE.width)

let mainWin = null
let widgetWin = null
let quitting = false

const boundsFile = () => path.join(app.getPath('userData'), 'widget-bounds.json')

function loadWidgetBounds() {
  let width = WIDGET_SIZE.width
  try {
    const saved = JSON.parse(fs.readFileSync(boundsFile(), 'utf8'))
    if (saved.width) width = Math.min(WIDGET_MAX_WIDTH, Math.max(WIDGET_MIN_WIDTH, saved.width))
    const { x, y } = saved
    // Only reuse the saved spot if it's still on a connected display.
    const visible = screen.getAllDisplays().some(({ workArea: a }) => x >= a.x && y >= a.y && x < a.x + a.width - 40 && y < a.y + a.height - 40)
    if (visible) return { x, y, width, height: widgetHeightFor(width) }
  } catch {
    /* no saved bounds yet */
  }
  const a = screen.getPrimaryDisplay().workArea
  return { x: a.x + a.width - width - 24, y: a.y + 24, width, height: widgetHeightFor(width) }
}

function saveWidgetBounds() {
  const { x, y, width } = widgetWin.getBounds()
  fs.writeFileSync(boundsFile(), JSON.stringify({ x, y, width }))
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
    ...loadWidgetBounds(),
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
  widgetWin.on('moved', saveWidgetBounds)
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
// Transparent windows can't be resized from their edges reliably, so the widget drives resizing from its own grip.
ipcMain.on('widget:resize', (_e, requested) => {
  if (!widgetWin || typeof requested !== 'number') return
  const width = Math.round(Math.min(WIDGET_MAX_WIDTH, Math.max(WIDGET_MIN_WIDTH, requested)))
  const height = widgetHeightFor(width)
  const bounds = widgetWin.getBounds()
  // Grow toward open space: keep the widget inside the display it's on.
  const a = screen.getDisplayMatching(bounds).workArea
  const x = Math.max(a.x, Math.min(bounds.x, a.x + a.width - width))
  const y = Math.max(a.y, Math.min(bounds.y, a.y + a.height - height))
  widgetWin.setBounds({ x, y, width, height })
  saveWidgetBounds()
})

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
