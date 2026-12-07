// Drives the real main process through app → widget → app: `npx electron scripts/widget-shot.cjs <outDir>`
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const out = process.argv[process.argv.length - 1]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
require('../electron/main.cjs')

app.whenReady().then(async () => {
  fs.mkdirSync(out, { recursive: true })
  await sleep(1500)
  const main = BrowserWindow.getAllWindows()[0]
  await main.webContents.executeJavaScript('window.desktop.openWidget()')
  await sleep(1500)
  const widget = BrowserWindow.getAllWindows().find((w) => w !== main)
  console.log('widget open:', !!widget, 'main hidden:', !main.isVisible(), 'on top:', widget?.isAlwaysOnTop(), 'size:', widget?.getSize())
  const js = (c) => widget.webContents.executeJavaScript(c)
  fs.writeFileSync(path.join(out, 'widget-betting.png'), (await widget.webContents.capturePage()).toPNG())
  await js(`document.querySelector('.widget-deal').click()`)
  await sleep(1600)
  fs.writeFileSync(path.join(out, 'widget-playing.png'), (await widget.webContents.capturePage()).toPNG())
  await js(`document.querySelectorAll('.widget-action')[1]?.click()`)
  await sleep(3500)
  fs.writeFileSync(path.join(out, 'widget-settled.png'), (await widget.webContents.capturePage()).toPNG())
  const bankroll = await js(`document.querySelector('.widget-bankroll').textContent`)
  await js('window.desktop.closeWidget()')
  await sleep(2000)
  const mainBankroll = await main.webContents.executeJavaScript(`document.querySelector('.bankroll-amt').textContent`)
  console.log('widget bankroll', bankroll, '→ app bankroll', mainBankroll, 'main visible:', main.isVisible(), 'windows:', BrowserWindow.getAllWindows().length)
  app.quit()
})
