import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { ErrorBoundary } from './components/ErrorBoundary.jsx'

// /?tv=COMPCODE is the pub TV screen: a stand-alone, logged-out ladder page.
const TvView = lazy(() => import('./components/views/TvView.jsx'))
const tvCode = (() => {
  try {
    const code = (new URLSearchParams(window.location.search).get('tv') || '').trim().toUpperCase()
    return /^[A-Z0-9]{4,10}$/.test(code) ? code : null
  } catch (_) { return null }
})()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      {tvCode
        ? <Suspense fallback={<div className="min-h-screen bg-brand-950" />}><TvView code={tvCode} /></Suspense>
        : <App />}
    </ErrorBoundary>
  </React.StrictMode>
)
