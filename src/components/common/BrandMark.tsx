import { cn } from '@/lib/utils'

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={cn('h-9 w-9 shrink-0 shadow-sm rounded-[11px]', className)}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="14" style={{ fill: 'var(--primary)' }} />
      <rect
        x="4.5"
        y="4.5"
        width="55"
        height="55"
        rx="10.5"
        style={{ stroke: 'var(--brass)' }}
        strokeOpacity="0.65"
        strokeWidth="1.4"
        strokeDasharray="3 3"
      />
      <circle cx="22" cy="23" r="5.5" style={{ stroke: 'var(--primary-fg)' }} strokeWidth="3.2" />
      <circle cx="22" cy="41" r="5.5" style={{ stroke: 'var(--primary-fg)' }} strokeWidth="3.2" />
      <path d="M26.5 26.5L46.5 40.5" style={{ stroke: 'var(--primary-fg)' }} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M26.5 37.5L46.5 23.5" style={{ stroke: 'var(--primary-fg)' }} strokeWidth="3.2" strokeLinecap="round" />
      <path
        d="M35.5 32H49"
        style={{ stroke: 'var(--brass)' }}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray="2.5 3.5"
      />
    </svg>
  )
}
