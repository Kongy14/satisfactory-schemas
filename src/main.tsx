import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

// a different game link pasted in the address bar: reload on that game
const startHash = location.hash
window.addEventListener('hashchange', () => { if (location.hash !== startHash) location.reload() })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
