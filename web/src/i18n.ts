// UI language. Switching reloads the page, so module-level copy can call t() directly.
export type Lang = 'en' | 'zh'
const KEY = 'darklot:lang'

const stored = globalThis.localStorage?.getItem(KEY) // undefined under Node (game/sim.ts)
export const lang: Lang =
  stored === 'en' || stored === 'zh' ? stored : globalThis.navigator?.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'

export const t = <T>(en: T, zh: T): T => (lang === 'zh' ? zh : en)

export function setLang(l: Lang) {
  localStorage.setItem(KEY, l)
  location.reload()
}
