import App from './App.tsx'
import { Agent } from './pages/Agent.tsx'
import { Docs } from './pages/Docs.tsx'
import { Landing } from './pages/Landing.tsx'
import { Leaderboard } from './pages/Leaderboard.tsx'
import { Warehouse } from './pages/Warehouse.tsx'
import { usePathname } from './routing.ts'

export default function Root() {
  const pathname = usePathname()
  if (pathname === '/play') return <App />
  if (pathname === '/warehouse') return <Warehouse />
  if (pathname === '/leaderboard') return <Leaderboard />
  if (pathname === '/agent') return <Agent />
  const docs = /^\/docs(?:\/([^/]+))?$/.exec(pathname)
  if (docs) return <Docs section={docs[1]} />
  return <Landing />
}
