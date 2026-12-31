import type { DiagramKey } from '@/lib/customerTypes'
import { cn } from '@/lib/utils'

interface RegionGuide {
  key: string
  label: string
  element: 'line' | 'path' | 'ellipse'
  props: Record<string, string | number>
  labelX: number
  labelY: number
}

const UPPER_GUIDES: RegionGuide[] = [
  { key: 'neck', label: 'Neck', element: 'ellipse', props: { cx: 100, cy: 52, rx: 14, ry: 5 }, labelX: 100, labelY: 39 },
  { key: 'shoulder', label: 'Shoulder', element: 'line', props: { x1: 58, y1: 68, x2: 142, y2: 68 }, labelX: 100, labelY: 63 },
  { key: 'chest', label: 'Chest / Bust', element: 'line', props: { x1: 66, y1: 105, x2: 134, y2: 105 }, labelX: 100, labelY: 99 },
  { key: 'waist', label: 'Waist', element: 'line', props: { x1: 72, y1: 142, x2: 128, y2: 142 }, labelX: 100, labelY: 136 },
  { key: 'hip', label: 'Hip / Seat', element: 'line', props: { x1: 66, y1: 174, x2: 134, y2: 174 }, labelX: 100, labelY: 168 },
  { key: 'sleeve', label: 'Sleeve', element: 'line', props: { x1: 142, y1: 68, x2: 168, y2: 165 }, labelX: 170, labelY: 112 },
  { key: 'bicep', label: 'Bicep / Arm', element: 'line', props: { x1: 142, y1: 105, x2: 160, y2: 100 }, labelX: 166, labelY: 90 },
  { key: 'cuff', label: 'Cuff / Wrist', element: 'line', props: { x1: 158, y1: 162, x2: 174, y2: 157 }, labelX: 168, labelY: 176 },
  { key: 'length_upper', label: 'Length', element: 'line', props: { x1: 42, y1: 66, x2: 42, y2: 178 }, labelX: 25, labelY: 124 },
]

const LOWER_GUIDES: RegionGuide[] = [
  { key: 'waist', label: 'Waist', element: 'line', props: { x1: 68, y1: 45, x2: 132, y2: 45 }, labelX: 100, labelY: 36 },
  { key: 'hip', label: 'Hip', element: 'line', props: { x1: 60, y1: 82, x2: 140, y2: 82 }, labelX: 100, labelY: 75 },
  { key: 'rise', label: 'Rise / Asan', element: 'line', props: { x1: 100, y1: 45, x2: 100, y2: 112 }, labelX: 118, labelY: 100 },
  { key: 'thigh', label: 'Thigh', element: 'line', props: { x1: 61, y1: 128, x2: 96, y2: 128 }, labelX: 40, labelY: 128 },
  { key: 'knee', label: 'Knee', element: 'line', props: { x1: 64, y1: 185, x2: 94, y2: 185 }, labelX: 42, labelY: 185 },
  { key: 'ankle', label: 'Bottom / Mohri', element: 'line', props: { x1: 68, y1: 248, x2: 92, y2: 248 }, labelX: 46, labelY: 252 },
  { key: 'outseam', label: 'Outseam', element: 'line', props: { x1: 152, y1: 45, x2: 152, y2: 250 }, labelX: 170, labelY: 148 },
  { key: 'inseam', label: 'Inseam', element: 'line', props: { x1: 104, y1: 112, x2: 104, y2: 248 }, labelX: 124, labelY: 196 },
]

const FULL_GUIDES: RegionGuide[] = [
  ...UPPER_GUIDES.filter((g) => g.key !== 'length_upper'),
  { key: 'length_full', label: 'Full Length', element: 'line', props: { x1: 30, y1: 66, x2: 30, y2: 268 }, labelX: 28, labelY: 284 },
  { key: 'outseam', label: 'Lower Length', element: 'line', props: { x1: 172, y1: 142, x2: 172, y2: 285 }, labelX: 162, labelY: 294 },
]

export function BodyDiagram({
  diagramKey,
  activeRegion,
  onSelectRegion,
  className,
}: {
  diagramKey: DiagramKey
  activeRegion: string | null
  onSelectRegion?: (regionKey: string) => void
  className?: string
}) {
  const isLower = diagramKey === 'lower'
  const isFull = diagramKey === 'full_male' || diagramKey === 'full_female'
  const isFemale = diagramKey === 'upper_female' || diagramKey === 'full_female'

  const guides = isLower ? LOWER_GUIDES : isFull ? FULL_GUIDES : UPPER_GUIDES
  const activeGuide = guides.find((g) => g.key === activeRegion) ?? null

  return (
    <div className={cn('flex flex-col items-center rounded-xl border border-border bg-card p-3', className)}>
      <div className="mb-1 text-xs font-medium text-muted-foreground">
        {activeGuide ? (
          <span>
            Measure: <strong className="text-primary">{activeGuide.label}</strong>
          </span>
        ) : (
          'Tap a field or line to highlight'
        )}
      </div>

      <svg
        viewBox={isFull ? '0 0 200 305' : isLower ? '0 0 200 270' : '0 0 200 205'}
        className="w-full max-w-[230px] select-none"
        role="img"
        aria-label={`Body measurement diagram (${diagramKey})`}
      >
        {/* Silhouette */}
        <g className="stroke-slate-300 dark:stroke-slate-600 fill-slate-50 dark:fill-slate-800/50" strokeWidth="1.6" strokeLinejoin="round">
          {!isLower && (
            <>
              {/* Head */}
              <circle cx="100" cy="24" r="14" />
              {/* Torso */}
              {isFemale ? (
                <path d="M88 42 L88 52 L58 68 L36 160 L50 165 L68 92 L66 108 L74 142 L60 178 L140 178 L126 142 L134 108 L132 92 L150 165 L164 160 L142 68 L112 52 L112 42 Z" />
              ) : (
                <path d="M87 40 L87 52 L56 68 L32 162 L48 166 L66 94 L66 112 L72 144 L66 178 L134 178 L128 144 L134 112 L134 94 L152 166 L168 162 L144 68 L113 52 L113 40 Z" />
              )}
            </>
          )}

          {isLower && (
            <path d="M68 45 L132 45 L140 85 L132 250 L108 250 L100 115 L92 250 L68 250 L60 85 Z" />
          )}

          {isFull && (
            isFemale ? (
              <path d="M74 142 L44 282 L156 282 L126 142 Z" opacity="0.7" />
            ) : (
              <path d="M66 178 L62 282 L94 282 L100 202 L106 282 L138 282 L134 178 Z" />
            )
          )}
        </g>

        {/* Measurement guides */}
        {guides.map((g) => {
          const isActive = g.key === activeRegion
          const commonProps = {
            stroke: isActive ? 'var(--primary)' : '#94a3b8',
            strokeWidth: isActive ? 3.5 : 1.5,
            strokeDasharray: isActive ? undefined : '3 3',
            strokeLinecap: 'round' as const,
            fill: 'none',
            className: cn('transition-all duration-150', onSelectRegion && 'cursor-pointer'),
            onClick: () => onSelectRegion?.(g.key),
          }

          return (
            <g key={g.key}>
              {g.element === 'line' && (
                <>
                  {/* Invisible wider hit target */}
                  <line
                    {...(g.props as { x1: number; y1: number; x2: number; y2: number })}
                    stroke="transparent"
                    strokeWidth="12"
                    className={onSelectRegion ? 'cursor-pointer' : undefined}
                    onClick={() => onSelectRegion?.(g.key)}
                  />
                  <line
                    {...(g.props as { x1: number; y1: number; x2: number; y2: number })}
                    {...commonProps}
                  />
                </>
              )}
              {g.element === 'ellipse' && (
                <ellipse
                  {...(g.props as { cx: number; cy: number; rx: number; ry: number })}
                  {...commonProps}
                />
              )}
              {isActive && (
                <g>
                  <rect
                    x={Math.max(4, Math.min(126, g.labelX - 34))}
                    y={g.labelY - 10}
                    width="68"
                    height="16"
                    rx="8"
                    fill="var(--primary)"
                  />
                  <text
                    x={Math.max(38, Math.min(160, g.labelX))}
                    y={g.labelY + 1.5}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontWeight="700"
                    fill="var(--primary-fg)"
                  >
                    {g.label}
                  </text>
                </g>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
