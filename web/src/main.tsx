import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from 'sonner'
import './index.css'
import Root from './Root.tsx'
import { Wallet } from './chain/wallet.tsx'
import { lang, t } from './i18n.ts'
import { migrateHashRoute } from './routing.ts'

document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
migrateHashRoute()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Wallet>
      <Root />
      <Toaster
        theme="dark"
        position="top-right"
        richColors
        closeButton
        offset={{ top: 76, right: 16 }}
        mobileOffset={{ top: 64, left: 12, right: 12 }}
        containerAriaLabel={t('Notifications', '通知')}
        toastOptions={{ className: 'font-sans', closeButtonAriaLabel: t('Close notification', '关闭通知') }}
      />
    </Wallet>
  </StrictMode>,
)
