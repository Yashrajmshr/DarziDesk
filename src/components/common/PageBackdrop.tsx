import { useLocation } from 'react-router-dom'

type PageMotif =
  | 'overview'
  | 'intake'
  | 'billing'
  | 'orders'
  | 'customers'
  | 'inventory'
  | 'reports'
  | 'settings'

function resolveMotif(pathname: string): PageMotif {
  if (pathname.startsWith('/intake')) return 'intake'
  if (pathname.startsWith('/billing') || pathname.startsWith('/invoices')) return 'billing'
  if (pathname.startsWith('/orders') || pathname.startsWith('/my-jobs')) return 'orders'
  if (pathname.startsWith('/customers')) return 'customers'
  if (pathname.startsWith('/inventory')) return 'inventory'
  if (pathname.startsWith('/reports')) return 'reports'
  if (pathname.startsWith('/settings')) return 'settings'
  return 'overview'
}

/**
 * Subtle, page-relatable vector architectural overlay sitting behind UI cards.
 * Adapts automatically to the active route AND active theme variables (--primary, --brass).
 * Hidden in @media print so printed documents remain spotless.
 */
export function PageBackdrop() {
  const { pathname } = useLocation()
  const motif = resolveMotif(pathname)

  return (
    <div
      aria-hidden="true"
      className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Top-right soft theme glow orb */}
      <div
        className="absolute -right-28 -top-28 h-[420px] w-[420px] rounded-full opacity-[0.16] blur-3xl transition-colors duration-500"
        style={{ background: 'radial-gradient(circle, var(--primary) 0%, transparent 70%)' }}
      />
      {/* Bottom-left warm brass accent glow */}
      <div
        className="absolute -bottom-32 -left-20 h-[360px] w-[360px] rounded-full opacity-[0.14] blur-3xl transition-colors duration-500"
        style={{ background: 'radial-gradient(circle, var(--brass) 0%, transparent 70%)' }}
      />

      {/* Route-specific tailoring watermark motif */}
      {motif === 'intake' && (
        <svg
          className="absolute bottom-4 right-6 h-[290px] w-[290px] opacity-[0.11]"
          viewBox="0 0 240 240"
          fill="none"
        >
          {/* Tailor measuring tape arc & ticks */}
          <path
            d="M25 190 C60 110, 140 70, 220 95"
            stroke="var(--primary)"
            strokeWidth="2.4"
            strokeDasharray="6 6"
          />
          {Array.from({ length: 18 }).map((_, i) => (
            <line
              key={i}
              x1={28 + i * 10.5}
              y1={196 - i * 4.5}
              x2={33 + i * 10.5}
              y2={208 - i * 4.5}
              stroke="var(--brass)"
              strokeWidth={i % 4 === 0 ? '2' : '1'}
            />
          ))}
          <ellipse cx="145" cy="68" rx="28" ry="11" stroke="var(--primary)" strokeWidth="1.4" />
          <path d="M117 68 L108 160 M173 68 L182 160" stroke="var(--primary)" strokeWidth="1.2" strokeDasharray="4 4" />
        </svg>
      )}

      {motif === 'billing' && (
        <svg
          className="absolute bottom-6 right-8 h-[280px] w-[280px] opacity-[0.1]"
          viewBox="0 0 240 240"
          fill="none"
        >
          {/* Ledger lines & heritage seal */}
          {Array.from({ length: 8 }).map((_, i) => (
            <line
              key={i}
              x1="20"
              y1={50 + i * 24}
              x2="220"
              y2={50 + i * 24}
              stroke="var(--primary)"
              strokeWidth="1"
            />
          ))}
          <line x1="65" y1="30" x2="65" y2="225" stroke="var(--brass)" strokeWidth="1.4" />
          <circle cx="170" cy="175" r="38" stroke="var(--brass)" strokeWidth="1.8" strokeDasharray="4 4" />
          <circle cx="170" cy="175" r="28" stroke="var(--primary)" strokeWidth="1.2" />
          <text
            x="170"
            y="186"
            textAnchor="middle"
            fontSize="32"
            fontWeight="600"
            fill="var(--primary)"
            style={{ fontFamily: 'var(--theme-font-display)' }}
          >
            ₹
          </text>
        </svg>
      )}

      {motif === 'orders' && (
        <svg
          className="absolute bottom-4 right-6 h-[290px] w-[320px] opacity-[0.1]"
          viewBox="0 0 280 220"
          fill="none"
        >
          {/* Stitched garment seam paths + hanger curve */}
          <path
            d="M15 190 Q100 40 265 110"
            stroke="var(--brass)"
            strokeWidth="2"
            strokeDasharray="8 7"
          />
          <path
            d="M35 205 Q130 95 255 170"
            stroke="var(--primary)"
            strokeWidth="1.5"
            strokeDasharray="5 6"
          />
          <path
            d="M140 50 C140 34, 162 34, 162 48 C162 58, 150 62, 150 72 L222 118 L78 118 L150 72"
            stroke="var(--primary)"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {motif === 'customers' && (
        <svg
          className="absolute bottom-4 right-8 h-[280px] w-[260px] opacity-[0.1]"
          viewBox="0 0 220 260"
          fill="none"
        >
          {/* Dressmaker pattern curves / French curve */}
          <path
            d="M30 230 C30 120, 95 40, 185 35 C155 110, 155 175, 195 230 Z"
            stroke="var(--primary)"
            strokeWidth="1.6"
          />
          <path
            d="M65 215 C65 135, 108 75, 165 68"
            stroke="var(--brass)"
            strokeWidth="1.6"
            strokeDasharray="5 5"
          />
          <circle cx="110" cy="115" r="24" stroke="var(--brass)" strokeWidth="1" />
        </svg>
      )}

      {motif === 'inventory' && (
        <svg
          className="absolute bottom-0 right-0 h-[300px] w-[300px] opacity-[0.1]"
          viewBox="0 0 240 240"
          fill="none"
        >
          {/* Woven textile warp & weft + fabric bolt circle */}
          {Array.from({ length: 10 }).map((_, i) => (
            <line key={`h${i}`} x1="20" y1={24 * i} x2="240" y2={24 * i} stroke="var(--primary)" strokeWidth="0.9" />
          ))}
          {Array.from({ length: 10 }).map((_, i) => (
            <line key={`v${i}`} x1={24 * i} y1="20" x2={24 * i} y2="240" stroke="var(--brass)" strokeWidth="0.9" />
          ))}
          <circle cx="185" cy="185" r="38" stroke="var(--primary)" strokeWidth="2.2" />
          <circle cx="185" cy="185" r="14" stroke="var(--brass)" strokeWidth="1.8" />
        </svg>
      )}

      {motif === 'reports' && (
        <svg
          className="absolute bottom-6 right-8 h-[240px] w-[320px] opacity-[0.1]"
          viewBox="0 0 300 200"
          fill="none"
        >
          {/* Refined atelier chart grid + trend curve */}
          {[40, 80, 120, 160].map((y) => (
            <line key={y} x1="20" y1={y} x2="285" y2={y} stroke="var(--primary)" strokeWidth="0.9" strokeDasharray="3 5" />
          ))}
          <path d="M25 165 L85 130 L140 142 L205 78 L275 42" stroke="var(--brass)" strokeWidth="2.4" strokeLinecap="round" />
          {[
            [85, 130], [140, 142], [205, 78], [275, 42],
          ].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="5" fill="var(--primary)" />
          ))}
        </svg>
      )}

      {(motif === 'overview' || motif === 'settings') && (
        <svg
          className="absolute bottom-4 right-6 h-[300px] w-[300px] opacity-[0.095]"
          viewBox="0 0 260 260"
          fill="none"
        >
          {/* Compass & tailor medallion */}
          <circle cx="140" cy="140" r="102" stroke="var(--brass)" strokeWidth="1.3" strokeDasharray="5 7" />
          <circle cx="140" cy="140" r="76" stroke="var(--primary)" strokeWidth="1.2" />
          <circle cx="140" cy="140" r="42" stroke="var(--brass)" strokeWidth="1" strokeDasharray="2 4" />
          <path d="M140 24 V256 M24 140 H256" stroke="var(--primary)" strokeWidth="0.9" strokeDasharray="3 5" />
        </svg>
      )}
    </div>
  )
}
