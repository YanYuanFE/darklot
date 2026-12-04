import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Root from './Root.tsx'
import { Wallet } from './chain/wallet.tsx'
import { lang } from './i18n.ts'

document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Wallet>
      <Root />
    </Wallet>
  </StrictMode>,
)
