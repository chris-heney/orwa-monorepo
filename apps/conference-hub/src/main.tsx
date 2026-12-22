import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import { resolveConferenceInUrl } from './helpers/resolvedConference'

// Point the URL at this event's current-year conference row first. App is
// imported afterwards because helpers/API.ts reads conference_id and the year
// once, at module load.
void resolveConferenceInUrl({
  endpoint: import.meta.env.VITE_API_ENDPOINT,
  apiKey: import.meta.env.VITE_API_KEY,
  defaultSlug: '/fall-conference/',
}).finally(async () => {
  const { default: App } = await import('./App')
  ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
})
