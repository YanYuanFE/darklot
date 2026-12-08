import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Root from './Root.tsx'
import { Wallet } from './chain/wallet.tsx'
import { lang } from './i18n.ts'
import { migrateHashRoute } from './routing.ts'

document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
migrateHashRoute()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Wallet>
      <Root />
    </Wallet>
  </StrictMode>,
)
