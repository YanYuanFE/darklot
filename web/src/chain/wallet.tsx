import '@rainbow-me/rainbowkit/styles.css'
import { darkTheme, getDefaultConfig, RainbowKitProvider } from '@rainbow-me/rainbowkit'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { http, WagmiProvider } from 'wagmi'
import { lang } from '@/i18n.ts'
import { sepolia } from 'wagmi/chains'

export const RPC_URL: string = import.meta.env.VITE_SEPOLIA_RPC_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com'
const projectId: string | undefined = import.meta.env.VITE_WC_PROJECT_ID
if (!projectId) throw new Error('VITE_WC_PROJECT_ID is not set (free WalletConnect project id from cloud.reown.com)')

export const config = getDefaultConfig({
  appName: 'DarkLot',
  projectId,
  chains: [sepolia],
  transports: { [sepolia.id]: http(RPC_URL) },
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
