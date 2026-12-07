import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/playfair-display/600.css'
import '@fontsource/playfair-display/700.css'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Widget } from './Widget'

const isWidget = window.location.hash === '#widget'
if (isWidget) document.documentElement.classList.add('is-widget')

createRoot(document.getElementById('root')!).render(isWidget ? <Widget /> : <App />)
