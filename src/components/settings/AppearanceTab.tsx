import { Check, Image as ImageIcon, Moon, Palette, Sun, Type } from 'lucide-react'
import { THEME_PALETTES, useTheme } from '@/contexts/ThemeContext'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'

export function AppearanceTab() {
  const { theme, setTheme, palette, setPalette, showBgImage, setShowBgImage } = useTheme()

  return (
    <Card>
      <CardHeader className="flex flex-col gap-4 border-b border-border/60 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Palette className="h-4 w-4 text-primary" /> Themes, Fonts &amp; Background Artwork
          </CardTitle>
          <CardDescription>
            Each theme switches the bespoke background photo, display &amp; body font pairing, corner geometry, and color palette across both Light and Dark modes.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Background artwork toggle */}
          <label className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-3 py-2 cursor-pointer">
            <ImageIcon className="h-4 w-4 text-primary" />
            <Label htmlFor="bg-artwork-toggle" className="text-xs font-semibold cursor-pointer">
              Background Art
            </Label>
            <Switch
              id="bg-artwork-toggle"
              checked={showBgImage}
              onCheckedChange={setShowBgImage}
            />
          </label>

          {/* Mode Segmented Toggle */}
          <div className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-border bg-muted/60 p-1">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={cn(
                'flex h-8.5 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-all cursor-pointer',
                theme === 'light'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Sun className="h-3.5 w-3.5 text-amber-600" /> Light
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={cn(
                'flex h-8.5 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-all cursor-pointer',
                theme === 'dark'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Moon className="h-3.5 w-3.5 text-primary" /> Dark
            </button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-6">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {THEME_PALETTES.map((opt) => {
            const active = palette === opt.id
            const primary = theme === 'dark' ? opt.darkPrimaryHex : opt.primaryHex
            const scrim = theme === 'dark' ? 'rgba(10,14,18,0.52)' : 'rgba(255,255,255,0.28)'

            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPalette(opt.id)}
                className={cn(
                  'group relative flex flex-col overflow-hidden rounded-2xl border text-left transition-all duration-200 cursor-pointer',
                  active
                    ? 'border-primary bg-accent/55 ring-2 ring-primary/25 shadow-md'
                    : 'border-border bg-card hover:border-primary/45 hover:shadow-sm',
                )}
              >
                {/* Live Background Artwork Banner + Font Specimen */}
                <div
                  className="relative flex h-36 w-full flex-col justify-between overflow-hidden border-b border-black/10 p-4"
                  style={{
                    backgroundImage: `linear-gradient(160deg, ${scrim}, ${primary}cc), url(${opt.bgImage})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-sm"
                      style={{ backgroundColor: 'rgba(0,0,0,0.42)' }}
                    >
                      {opt.layoutLabel}
                    </span>
                    {active && (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-slate-900 shadow-sm">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>

                  <div className="flex items-end justify-between gap-2">
                    <div
                      className="text-4xl font-bold leading-none text-white drop-shadow-md"
                      style={{ fontFamily: opt.displayFontFamily }}
                    >
                      Aa Bb
                    </div>
                    <div className="flex items-center gap-1 rounded-full bg-black/30 p-1 backdrop-blur-sm">
                      <span className="h-3.5 w-3.5 rounded-full border border-white/60" style={{ backgroundColor: primary }} />
                      <span className="h-3.5 w-3.5 rounded-full border border-white/60" style={{ backgroundColor: opt.accentHex }} />
                      <span className="h-3.5 w-3.5 rounded-full border border-white/60" style={{ backgroundColor: theme === 'dark' ? opt.darkBg : opt.lightBg }} />
                    </div>
                  </div>
                </div>

                {/* Theme Details */}
                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div>
                    <div
                      className="text-lg font-semibold leading-tight text-foreground"
                      style={{ fontFamily: opt.displayFontFamily }}
                    >
                      {opt.name}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground" style={{ fontFamily: opt.bodyFontFamily }}>
                      {opt.tagline} — bespoke tailoring desk
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground">
                    <Type className="h-3.5 w-3.5 text-primary" />
                    <span className="font-semibold text-foreground">{opt.displayFontName}</span>
                    <span>+</span>
                    <span>{opt.bodyFontName}</span>
                    {active && (
                      <Badge variant="default" className="ml-auto text-[10px]">
                        Active
                      </Badge>
                    )}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
