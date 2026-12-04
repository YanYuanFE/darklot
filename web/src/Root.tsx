// Hash routes: #/ home, #/play the table, #/docs/<section> the rules, #/leaderboard the season ranking.
import { useEffect, useState } from 'react'
import App from './App.tsx'
import { Docs } from './pages/Docs.tsx'
import { Landing } from './pages/Landing.tsx'
import { Leaderboard } from './pages/Leaderboard.tsx'

function useHash() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return hash
}

export default function Root() {
  const hash = useHash()
  if (hash.startsWith('#/play')) return <App />
  if (hash.startsWith('#/leaderboard')) return <Leaderboard />
  if (hash.startsWith('#/docs')) return <Docs section={hash.split('/')[2]} />
  return <Landing />
}
