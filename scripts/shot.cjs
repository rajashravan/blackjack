// Drives the built app and saves screenshots: `npx electron scripts/shot.cjs <outDir>`
const { app, BrowserWindow } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

const out = process.argv[process.argv.length - 1]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

app.whenReady().then(async () => {
  fs.mkdirSync(out, { recursive: true })
  const win = new BrowserWindow({ width: 1380, height: 900, show: false, backgroundColor: '#07130e', paintWhenInitiallyHidden: true, webPreferences: { partition: 'shot', backgroundThrottling: false } })
  await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  const js = (code) => win.webContents.executeJavaScript(code)
  const snap = async (name) => {
    await sleep(900)
    const img = await win.webContents.capturePage()
    fs.writeFileSync(path.join(out, name + '.png'), img.toPNG())
    console.log('saved', name)
  }
  const click = (sel, text) =>
    js(`(() => { const els=[...document.querySelectorAll(${JSON.stringify(sel)})]; const el=els.find(e=>!${JSON.stringify(text || '')}||e.textContent.includes(${JSON.stringify(text || '')})); if(el){el.click();return true} return false })()`)

  await js('localStorage.clear()')
  await win.reload()
  await sleep(600)
  await click('.chip-25')
  await click('.chip-5')
  await snap('1-betting')

  // Deal until we land on a decision with at least hit/stand/double.
  for (let i = 0; i < 40; i++) {
    await click('.btn-deal')
    await sleep(1400)
    if (await js(`!!document.querySelector('.prompt-text')?.textContent.includes('Ace')`)) await click('.action-btn', 'No thanks'), await sleep(600)
    const n = await js(`document.querySelectorAll('.action-row .action-btn').length`)
    if (n >= 3) break
    await sleep(2500)
  }
  await snap('2-playing-coach')

  // Quiz mode: pick a wrong answer to show the grading.
  const best = await js(`document.querySelector('.action-btn.is-best .action-label')?.firstChild.textContent`)
  await click('.coach-head .switch')
  await sleep(300)
  await snap('3-quiz-prompt')
  const wrong = best === 'Hit' ? 'Stand' : 'Hit'
  await click('.action-btn', wrong)
  await sleep(4500)
  await snap('4-feedback-settled')

  await click('.icon-btn[title="Strategy chart"]')
  await snap('5-chart')
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`)
  await click('.icon-btn[title="Your progress"]')
  await snap('6-stats')
  await js(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`)
  await click('.icon-btn[title="Table rules"]')
  await snap('7-settings')
  app.quit()
})
