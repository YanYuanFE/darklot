import { lazy, Suspense } from 'react'
import { Landing } from './pages/Landing.tsx'
import { usePathname } from './routing.ts'
import { t } from './i18n.ts'

const App = lazy(() => import('./App.tsx'))
const Agent = lazy(() => import('./pages/Agent.tsx').then(m => ({ default: m.Agent })))
const Docs = lazy(() => import('./pages/Docs.tsx').then(m => ({ default: m.Docs })))
const Leaderboard = lazy(() => import('./pages/Leaderboard.tsx').then(m => ({ default: m.Leaderboard })))
const Warehouse = lazy(() => import('./pages/Warehouse.tsx').then(m => ({ default: m.Warehouse })))

export default function Root() {
  return (
    <Suspense fallback={<div role="status" className="grid min-h-svh place-items-center text-muted-foreground">{t('Loading…', '正在加载…')}</div>}>
      <Page />
    </Suspense>
  )
}

function Page() {
  const pathname = usePathname()
  if (pathname === '/play') return <App />
  if (pathname === '/warehouse') return <Warehouse />
  if (pathname === '/leaderboard') return <Leaderboard />
  if (pathname === '/agent') return <Agent />
  const docs = /^\/docs(?:\/([^/]+))?$/.exec(pathname)
  if (docs) return <Docs section={docs[1]} />
  return <Landing />
}
