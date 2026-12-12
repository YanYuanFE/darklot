import { Check, Clock3 } from 'lucide-react'
import { ROLE_CARDS } from '@/game/content.ts'
import { ROLES } from '@/game/engine.ts'
import { cn } from '@/lib/utils'

type Bidder = typeof ROLES[number]

export function RolePicker({ role, setRole }: { role: Bidder; setRole: (role: Bidder) => void }) {
  const current = ROLE_CARDS[role]
  return (
    <div className="role-cast overflow-hidden rounded-xl border">
      <div className="role-profile">
        <img key={role} className="role-portrait" src={current.art} alt="" />
        <div aria-live="polite" aria-atomic="true" className="relative self-center py-3 pr-3 sm:py-4 sm:pr-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h3 className="font-display text-2xl leading-tight sm:text-3xl">{current.name}</h3>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary sm:text-sm">
              <Clock3 className="size-3.5" aria-hidden /> {current.when}
            </span>
          </div>
          <p className="mt-1.5 text-sm font-semibold text-pretty sm:text-base">{current.passive}</p>
          <p className="mt-1 text-[13px] leading-snug text-pretty text-muted-foreground sm:text-sm">{current.tip}</p>
          <p className="mt-2 hidden max-w-[68ch] text-sm leading-snug text-pretty text-muted-foreground lg:block">{current.bio}</p>
        </div>
      </div>
      <div role="radiogroup" aria-labelledby="pick-role" className="role-roster">
        {ROLES.map(r => {
          const card = ROLE_CARDS[r]
          const active = r === role
          return (
            <label key={r} className={cn(
              'relative flex min-w-0 cursor-pointer flex-col items-center rounded-lg border transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring',
              active ? 'border-primary bg-primary/15 text-primary' : 'border-transparent hover:bg-secondary',
            )}>
              <input type="radio" name="bidder-role" aria-label={card.name} checked={active} onChange={event => {
                setRole(r)
                event.currentTarget.closest('.role-cast')?.scrollIntoView({ block: 'nearest' })
              }} className="sr-only" />
              <img src={card.thumb} alt="" className="h-12 w-full object-contain object-bottom sm:h-16" />
              <span className="my-1 text-center text-xs font-semibold leading-tight sm:text-sm">{card.name.replace(/^The /, '')}</span>
              {active && <span className="absolute top-1 right-1 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-3" aria-hidden /></span>}
            </label>
          )
        })}
      </div>
    </div>
  )
}
