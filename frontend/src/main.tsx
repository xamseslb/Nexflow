// React-inngang og eksplisitt CSS-rekkefølge. Senere stilark overstyrer tidligere.
// Service worker registreres bare i produksjonsbygget; se scripts/build-sw.mjs.

import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
// The cascade builds on the base styles; later workspace and report rules refine them.
import './index.css'
import './design.css'
import './workspace.css'
import './console.css'
import './nexflow.css'
import './reporting.css'
import './theme.css'
import './components/crm-customer-polish.css'
import './components/crm-activity-polish.css'
import './components/commerce/crm-commerce-polish.css'
import './crm-system.css'

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* Online app remains available when installation is unsupported. */
    })
  })
}
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
