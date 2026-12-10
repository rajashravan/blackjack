import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/playfair-display/600.css'
import '@fontsource/playfair-display/700.css'
import './styles.css'
import { useCallback, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { desktop } from './state/desktop'
import { openPipWindow, pipSupported } from './state/pip'
import { Widget } from './Widget'

function Root() {
  // Remounting App after the widget closes makes it re-read the bankroll the widget saved.
  const [generation, setGeneration] = useState(0)
  const [floating, setFloating] = useState(false)
  const pipRef = useRef<Window | null>(null)

  const openWebWidget = useCallback(async () => {
    const { win, root } = await openPipWindow(340, 460)
    pipRef.current = win
    const widgetRoot = createRoot(root)
    widgetRoot.render(<Widget win={win} onClose={() => win.close()} />)
    setFloating(true)
    win.addEventListener('pagehide', () => {
      widgetRoot.unmount()
      pipRef.current = null
      setFloating(false)
      setGeneration((g) => g + 1)
    })
  }, [])

  if (floating)
    return (
      <div className="pip-placeholder">
        <span className="brand-mark">♠</span>
        <p>You're playing in the floating widget.</p>
        <button className="btn btn-gold" onClick={() => pipRef.current?.close()}>
          Bring the table back
        </button>
      </div>
    )
  return <App key={generation} onOpenWidget={desktop ? desktop.openWidget : pipSupported ? openWebWidget : undefined} />
}

const isWidget = window.location.hash === '#widget'
if (isWidget) document.documentElement.classList.add('is-widget')
// Scopes the phone layout to the browser build, so the desktop app never picks it up.
else if (!desktop) document.documentElement.classList.add('is-web')

createRoot(document.getElementById('root')!).render(isWidget ? <Widget onClose={desktop?.closeWidget} onResize={desktop?.resizeWidget} /> : <Root />)
