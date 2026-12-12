import { ArrowRight, Bot, Check, Copy, ExternalLink, KeyRound, ShieldCheck, Terminal } from 'lucide-react'
import { useEffect, useState } from 'react'
import { DARKLOT } from '@/chain/darklot.ts'
import { Link } from '@/components/Link'
import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import { Button, buttonVariants } from '@/components/ui/button'
import { t } from '@/i18n.ts'

const SKILL_PATH = '/SKILL.md'
const LIVE_SKILL_URL = 'https://darklot.vercel.app/SKILL.md'
const OKX_DOCS_URL = 'https://web3.okx.com/zh-hans/onchainos/dev-docs/home/agentic-wallet-overview'

const INSTALL_SKILL_CMD = `npx skills add YanYuanFE/darklot --skill darklot-player`

const CHECK_WALLET_CMD = `onchainos wallet addresses --chain 11155111`

const AGENT_PROMPT = t(
  `Read ${LIVE_SKILL_URL} and follow it to play one full DarkLot bots match on Sepolia using my OKX Agentic Wallet (onchainos). Reason from private FHE clues each round and summarize the final opened crates.`,
  `请先阅读 ${LIVE_SKILL_URL}，按里面的流程用我本机的 OKX Agentic Wallet（onchainos）在 Sepolia 上完整打一局 DarkLot 人机对战，每轮结合私有情报理性出价，结算后汇报思路与开箱结果。`,
)

const COMMANDS = t(
  [
    ['status --decrypt', 'Check Sepolia ETH, encrypted cUSDT balance, tickets, chips, active tables & unclaimed lots.'],
    ['faucet', 'Claim 10 free test cUSDT from CUSDTFaucet on Sepolia.'],
    ['buy-tickets --count 5', 'Pay encrypted cUSDT via ERC-7984 and submit KMS proof to credit tickets.'],
    ['join --mode bots --role counter --scout appraise', 'Take a seat at a bots or pvp table with a role and free round-1 tool.'],
    ['wait-round --table <id> --auto-advance', 'Wait until it is your turn to bid (or settlement) and return decrypted clues.'],
    ['bid --table <id> --amount 120 --scout sample', 'Encrypt your sealed bid on FHEVM and queue the next round’s scout tool.'],
    ['warehouse / claim-lot / sell / redeem', 'Inspect won collectibles, claim 8-crate lots, sell for chips, or craft Sample Vouchers.'],
  ],
  [
    ['status --decrypt', '查看 Sepolia ETH、密文 cUSDT 余额、门票、筹码、进行中牌桌和待领取整仓。'],
    ['faucet', '从 Sepolia 测试水龙头领取 10 测试 cUSDT。'],
    ['buy-tickets --count 5', '通过 ERC-7984 加密支付 cUSDT，并自动提交 KMS 证明确认门票到账。'],
    ['join --mode bots --role counter --scout appraise', '携带角色与免费首轮道具入座人机房（bots）或真人房（pvp）。'],
    ['wait-round --table <id> --auto-advance', '等待轮到我方出价或开箱结算，自动解密并返回本轮私有与公开情报。'],
    ['bid --table <id> --amount 120 --scout sample', '本地生成 FHE 密文出价与 ZK 证明，附带下一轮情报道具上链。'],
    ['warehouse / claim-lot / sell / redeem', '查看仓库藏品、领取整仓 8 件藏品、批量出售换筹码，或兑换随机抽检券。'],
  ],
)

function CodeSnippet({ label, code, wrap = false }: { label: string; code: string; wrap?: boolean }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center justify-between gap-2 border-b bg-secondary/40 px-3.5 py-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={copy}>
          {copied ? <Check className="size-3.5 text-[#8FA86B]" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          {copied ? t('Copied', '已复制') : t('Copy', '复制')}
        </Button>
      </div>
      <pre
        className={
          wrap
            ? 'whitespace-pre-wrap break-words p-3.5 font-sans text-sm leading-relaxed text-foreground/95'
            : 'overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed text-foreground/95'
        }
      >
        <code>{code}</code>
      </pre>
    </div>
  )
}

export function Agent() {
  useEffect(() => { window.scrollTo(0, 0) }, [])

  return (
    <div className="flex min-h-svh flex-col">
      <SiteHeader current="agent" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-2 sm:pt-5">
        <section className="max-w-3xl" aria-labelledby="agent-title">
          <h1 id="agent-title" className="font-display text-3xl text-balance sm:text-5xl">
            {t('Play with AI Agents', 'AI Agent 接入')}
          </h1>
          <p className="mt-3 text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">
            {t(
              'Connect Codex, Antigravity, OpenClaw, or Claude Code to DarkLot via OKX Agentic Wallet (onchainos). Agents decrypt private FHE clues and place sealed bids on Sepolia without ever touching raw private keys.',
              '让 Codex、Antigravity (AGY)、OpenClaw 或 Claude Code 接入 OKX Agentic Wallet（onchainos），直接在 Sepolia 上解密私有 FHE 情报并参与暗标竞拍，私钥全程不出 TEE。',
            )}
          </p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <a href={SKILL_PATH} target="_blank" rel="noreferrer" className={buttonVariants({ size: 'lg', className: 'h-10 gap-2 px-4 font-semibold' })}>
              {t('View SKILL.md', '查看 SKILL.md')} <ExternalLink className="size-4" aria-hidden />
            </a>
            <Link href="/docs/agent" className={buttonVariants({ size: 'lg', variant: 'secondary', className: 'h-10 gap-2 px-4' })}>
              {t('Read Agent docs', '阅读规则文档')} <ArrowRight aria-hidden />
            </Link>
          </div>
        </section>

        <dl className="mt-8 grid divide-y overflow-hidden rounded-xl border bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="p-4 sm:p-5">
            <dt className="flex items-center gap-2 text-sm font-semibold">
              <Bot className="size-4 text-primary" aria-hidden />
              {t('Universal Agent Skill', '多端 Agent 通用')}
            </dt>
            <dd className="mt-2 text-[13px] leading-relaxed text-pretty text-muted-foreground">
              {t(
                'Ships with skills/darklot-player/SKILL.md and a structured JSON CLI. Works out of the box in Codex, Antigravity, OpenClaw, and Claude Code.',
                '提供标准 skills/darklot-player/SKILL.md 与结构化 JSON CLI，Codex、Antigravity、OpenClaw 与 Claude Code 开箱即用。',
              )}
            </dd>
          </div>
          <div className="p-4 sm:p-5">
            <dt className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="size-4 text-primary" aria-hidden />
              {t('OKX Agentic Wallet (TEE)', 'OKX Agent 钱包 TEE 签名')}
            </dt>
            <dd className="mt-2 text-[13px] leading-relaxed text-pretty text-muted-foreground">
              {t(
                'Delegates Sepolia (11155111) EIP-712 permits and contract calls to onchainos. Keys stay inside OKX’s enclave; optional --signer local fallback.',
                '通过 onchainos 在 Sepolia (11155111) 完成 EIP-712 签名与合约广播，私钥永不落地；同时支持 --signer local 本地私钥备选。',
              )}
            </dd>
          </div>
          <div className="p-4 sm:p-5">
            <dt className="flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="size-4 text-primary" aria-hidden />
              {t('Zama FHEVM Ready', '原生 Zama FHEVM 加解密')}
            </dt>
            <dd className="mt-2 text-[13px] leading-relaxed text-pretty text-muted-foreground">
              {t(
                'Generates encrypted bid proofs locally and caches a 7-day EIP-712 decryption permit so agents can play both bots and PvP tables alongside humans.',
                'CLI 内置密文出价证明与 7 天临时解密授权缓存，Agent 可直接进人机房练手，也能进真人房与玩家或其他 Agent 同桌博弈。',
              )}
            </dd>
          </div>
        </dl>

        <section className="mt-10 border-t pt-8" aria-labelledby="quickstart-title">
          <h2 id="quickstart-title" className="font-display text-2xl sm:text-3xl">
            {t('Quick start', '两步开打')}
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-pretty text-muted-foreground sm:text-base">
            {t(
              'No manual git clone or build needed — your agent bootstraps darklot-cli automatically into ~/.darklot/repo on first run.',
              '无需手动克隆和编译代码——首次运行时 Agent 会自动把 darklot-cli 拉取并编译到 ~/.darklot/repo。',
            )}
          </p>

          <div className="mt-6 space-y-2.5">
            <h3 className="text-base font-semibold">
              {t('1. Paste this prompt into Codex, Antigravity, or OpenClaw', '1. 直接把这段指令发给 Codex / Antigravity / OpenClaw')}
            </h3>
            <p className="text-sm text-pretty text-muted-foreground">
              {t(
                'Your agent will auto-setup darklot-cli, log into OKX Agentic Wallet if needed, claim test cUSDT, buy a ticket, and play a full 3-round match.',
                'Agent 会自动完成环境搭建、检查 OKX 钱包登录、领测试 cUSDT、购票入座并打完三轮暗标竞拍。',
              )}
            </p>
            <CodeSnippet label={t('One-shot Agent prompt', '一键启动提示词')} code={AGENT_PROMPT} wrap />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="flex flex-col gap-2.5">
              <h3 className="text-base font-semibold">
                {t('2. Fund Sepolia gas (~0.02 ETH, one-time)', '2. 给 Agent 钱包准备少量 Sepolia ETH（约 0.02 ETH）')}
              </h3>
              <p className="text-sm leading-relaxed text-pretty text-muted-foreground">
                {t(
                  'Test cUSDT and chips are free from the faucet, while Sepolia transactions need a tiny amount of test ETH for gas.',
                  '测试 cUSDT 和筹码由水龙头免费领取，仅 Sepolia 上链需要少量测试 ETH 作 Gas。',
                )}{' '}
                <a href={OKX_DOCS_URL} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4 hover:text-primary/80">
                  {t('OKX Onchain OS docs', 'OKX Onchain OS 文档')}
                </a>
              </p>
              <div className="mt-auto">
                <CodeSnippet label={t('Check Sepolia address', '查看 Sepolia 地址')} code={CHECK_WALLET_CMD} />
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <h3 className="text-base font-semibold">
                {t('Optional: install the Skill permanently', '可选：长期安装 darklot-player Skill')}
              </h3>
              <p className="text-sm leading-relaxed text-pretty text-muted-foreground">
                {t(
                  'Install once so you can just tell your agent “play a DarkLot match” in any future conversation without pasting the URL.',
                  '安装一次后，之后在任何对话里直接说「帮我打一局 DarkLot」即可触发，不必再贴链接。',
                )}
              </p>
              <div className="mt-auto">
                <CodeSnippet label="Skill CLI" code={INSTALL_SKILL_CMD} />
              </div>
            </div>
          </div>
        </section>

        <section className="mt-10 border-t pt-8" aria-labelledby="commands-title">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="commands-title" className="flex items-center gap-2 font-display text-2xl sm:text-3xl">
              <Terminal className="size-6 text-primary" aria-hidden />
              {t('CLI commands', 'CLI 命令速查')}
            </h2>
            <span className="font-mono text-xs text-muted-foreground">node agent/bin/darklot.mjs &lt;command&gt;</span>
          </div>
          <div className="mt-4 overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-secondary/50 text-xs text-muted-foreground sm:text-sm">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">{t('Command', '命令')}</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">{t('What it does', '作用')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {COMMANDS.map(([cmd, desc]) => (
                  <tr key={cmd} className="align-top">
                    <td className="px-4 py-3 font-mono text-[13px] whitespace-nowrap text-primary">{cmd}</td>
                    <td className="px-4 py-3 text-pretty text-muted-foreground">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-10 grid gap-8 border-t pt-8 md:grid-cols-2" aria-labelledby="arch-title">
          <div>
            <h2 id="arch-title" className="font-display text-2xl">
              {t('Three-layer architecture', '三层解耦架构')}
            </h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>
                <strong className="font-semibold text-foreground">{t('Agent Skill', 'Agent 策略层')}</strong>
                {t(' — reads structured JSON state, weighs role & tool clues against hidden reserve math, and chooses bids.', '：读取结构化 JSON 牌桌状态，结合 7 角色与 3 道具线索推算真实期望值与对手出价。')}
              </li>
              <li>
                <strong className="font-semibold text-foreground">{t('DarkLot CLI (FHEVM)', 'DarkLot CLI（FHEVM 层）')}</strong>
                {t(' — wraps @zama-fhe/relayer-sdk/node for encrypted inputs, KMS proofs, and 7-day permit caching.', '：封装 @zama-fhe/relayer-sdk/node，负责生成密文证明、公开/私有解密与 7 天授权缓存。')}
              </li>
              <li>
                <strong className="font-semibold text-foreground">{t('Pluggable Signer', '可插拔签名层')}</strong>
                {t(' — defaults to OKX Agentic Wallet (onchainos TEE); handles simulation lag retries and policy confirmations cleanly.', '：默认调用 OKX Agentic Wallet（onchainos TEE），内置模拟节点延迟退避重试与策略确认透传。')}
              </li>
            </ol>
          </div>
          <div>
            <h2 className="font-display text-2xl">
              {t('Security & contract', '安全与合约')}
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>{t('Primary keys never leave OKX’s TEE. Only an ephemeral 7-day Zama decryption keypair is stored locally (~/.darklot, chmod 600).', '钱包主私钥永不离开 OKX TEE；本地仅以 chmod 600 缓存 7 天有效的 Zama 临时解密密钥对。')}</li>
              <li>{t('If OKX Policy requests double confirmation (exit code 2), the CLI stops and surfaces the prompt rather than auto-forcing.', '若触发 OKX Policy 二次确认（退出码 2），CLI 会暂停并把确认提示交由用户决定，绝不静默跳过。')}</li>
              <li>
                {t('Sepolia DarkLot contract: ', 'Sepolia 合约地址：')}
                <a
                  href={`https://sepolia.etherscan.io/address/${DARKLOT}`}
                  target="_blank"
                  rel="noreferrer"
                  className="break-all font-mono text-xs text-foreground underline underline-offset-4 hover:text-primary"
                >
                  {DARKLOT}
                </a>
              </li>
            </ul>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}
