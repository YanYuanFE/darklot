import '@rainbow-me/rainbowkit/styles.css'
import { connectorsForWallets, darkTheme, getDefaultConfig, RainbowKitProvider } from '@rainbow-me/rainbowkit'
import { injectedWallet } from '@rainbow-me/rainbowkit/wallets'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { createConfig, http, WagmiProvider } from 'wagmi'
import { lang, t } from '@/i18n.ts'
import { sepolia } from 'wagmi/chains'

export const RPC_URL: string = import.meta.env.VITE_SEPOLIA_RPC_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com'
const projectId: string | undefined = import.meta.env.VITE_WC_PROJECT_ID
const chainConfig = {
  chains: [sepolia] as const,
  transports: { [sepolia.id]: http(RPC_URL) },
}
const appName = 'DarkLot'
export const config = projectId?.trim()
  ? getDefaultConfig({ ...chainConfig, appName, projectId })
  : createConfig({
      ...chainConfig,
      connectors: connectorsForWallets(
        [{ groupName: t('Browser wallets', '浏览器钱包'), wallets: [injectedWallet] }],
        { appName, projectId: '' },
      ),
    })

const queryClient = new QueryClient()

export function Wallet({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider locale={lang === 'zh' ? 'zh-CN' : 'en-US'} theme={darkTheme({ accentColor: '#F2A541', accentColorForeground: '#0E1B24' })}>{children}</RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  )
}
