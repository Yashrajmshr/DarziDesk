import type * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.01em] transition-colors whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'border-primary/20 bg-accent text-accent-foreground',
        secondary: 'border-border bg-secondary/90 text-secondary-foreground',
        destructive: 'border-red-200/90 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300',
        success: 'border-emerald-200/90 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300',
        warning: 'border-amber-300/80 bg-amber-50/90 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/45 dark:text-amber-300',
        outline: 'border-border bg-card/60 text-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
