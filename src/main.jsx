import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import CrashGuard from './components/CrashGuard.jsx'
import { watchForCrashes } from './services/crashReport.js'

watchForCrashes()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <CrashGuard wholeApp>
      <App />
    </CrashGuard>
  </StrictMode>,
)
