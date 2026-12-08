import { useSyncExternalStore } from 'react'

const navigation = new EventTarget()
const legacyRoute = /^#(\/(?:play\/?|warehouse\/?|leaderboard\/?|docs(?:\/[a-z0-9-]+)?\/?)?)(\?.*)?$/

export function migrateHashRoute() {
  if (location.pathname !== '/') return
  const match = legacyRoute.exec(location.hash)
  if (match) history.replaceState(history.state, '', match[1] + (match[2] ?? location.search))
}

function subscribe(onChange: () => void) {
  function onHistoryChange() {
    migrateHashRoute()
    onChange()
  }

  window.addEventListener('popstate', onHistoryChange)
  navigation.addEventListener('change', onChange)
  return () => {
    window.removeEventListener('popstate', onHistoryChange)
    navigation.removeEventListener('change', onChange)
  }
}

function readPathname() {
  return location.pathname.replace(/\/+$/, '') || '/'
}

export function usePathname() {
  return useSyncExternalStore(subscribe, readPathname)
}

export function navigate(href: string) {
  if (href === location.href) return
  history.pushState(null, '', href)
  window.scrollTo(0, 0)
  navigation.dispatchEvent(new Event('change'))
}
