import type { ComponentPropsWithoutRef } from 'react'
import { navigate } from '@/routing'

export function Link({ onClick, ...props }: ComponentPropsWithoutRef<'a'> & { href: string }) {
  return (
    <a
      {...props}
      onClick={(event) => {
        onClick?.(event)
        const anchor = event.currentTarget
        if (
          event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
          event.shiftKey || event.altKey || (anchor.target && anchor.target !== '_self') ||
          anchor.hasAttribute('download') || anchor.origin !== location.origin
        ) return

        event.preventDefault()
        navigate(anchor.href)
      }}
    />
  )
}
