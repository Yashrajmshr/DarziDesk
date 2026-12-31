import { Check, Image as ImageIcon, Moon, Palette, Sun } from 'lucide-react'
import { THEME_PALETTES, useTheme } from '@/contexts/ThemeContext'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export function ThemeSwitcher({ showLabel = false }: { showLabel?: boolean }) {
  const { theme, setTheme, palette, setPalette, showBgImage, setShowBgImage } = useTheme()
  const activeOption = THEME_PALETTES.find((p) => p.id === palette) ?? THEME_PALETTES[0]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size={showLabel ? 'sm' : 'icon'}
          aria-label="Choose theme, font and background"
          title={`Theme: ${activeOption.name} · ${activeOption.displayFontName} (${theme})`}
          className={cn(
            'rounded-full border-border bg-card/90 hover:border-primary/45',
            showLabel ? 'h-9 gap-2 px-3' : 'h-9 w-9 relative',
          )}
        >
          <span
            aria-hidden="true"
            className="h-4 w-4 rounded-full border border-black/15 shadow-xs"
            style={{
              background: `linear-gradient(135deg, ${
                theme === 'dark' ? activeOption.darkPrimaryHex : activeOption.primaryHex
              } 55%, ${activeOption.accentHex} 55%)`,
            }}
          />
          {showLabel ? (
            <span className="text-xs font-semibold">{activeOption.name}</span>
          ) : (
            <span className="sr-only">Choose theme</span>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="w-[320px] rounded-2xl border-border/90 p-3 shadow-2xl"
      >
        <div className="mb-2.5 flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <Palette className="h-3.5 w-3.5 text-primary" /> Atelier Themes
          </div>
          <span className="text-[11px] font-medium text-muted-foreground">Art · Fonts · Colors</span>
        </div>

        {/* Light / Dark Mode + Background Toggle */}
        <div className="mb-3 flex gap-1.5">
          <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl border border-border bg-muted/60 p-1">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={cn(
                'flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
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
                'flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                theme === 'dark'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Moon className="h-3.5 w-3.5 text-primary" /> Dark
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowBgImage(!showBgImage)}
            title={showBgImage ? 'Hide background photo' : 'Show background photo'}
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer',
              showBgImage
                ? 'border-primary/40 bg-accent text-primary'
                : 'border-border bg-muted/50 text-muted-foreground',
            )}
          >
            <ImageIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Palette Cards with Background Image Thumbnail + Live Font Sample */}
        <div className="max-h-[58vh] space-y-1.5 overflow-y-auto pr-1">
          {THEME_PALETTES.map((opt) => {
            const active = palette === opt.id
            const swatchPrimary = theme === 'dark' ? opt.darkPrimaryHex : opt.primaryHex
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPalette(opt.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-xl border px-2 py-2 text-left transition-all cursor-pointer',
                  active
                    ? 'border-primary bg-accent/85 shadow-xs'
                    : 'border-transparent hover:border-border hover:bg-muted/60',
                )}
              >
                {/* Live artwork thumbnail with Aa display font badge */}
                <span
                  aria-hidden="true"
                  className="relative flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-black/15 shadow-xs"
                  style={{
                    backgroundImage: `linear-gradient(135deg, ${swatchPrimary}aa, rgba(0,0,0,0.4)), url(${opt.bgImage})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                >
                  <span
                    className="text-base font-bold text-white drop-shadow"
                    style={{ fontFamily: opt.displayFontFamily }}
                  >
                    Aa
                  </span>
                  <span
                    className="absolute bottom-1 right-1 h-2 w-2 rounded-full border border-white/80"
                    style={{ backgroundColor: opt.accentHex }}
                  />
                </span>

                <span className="min-w-0 flex-1">
                  <span
                    className="block truncate text-[14px] font-semibold text-foreground leading-tight"
                    style={{ fontFamily: opt.displayFontFamily }}
                  >
                    {opt.name}
                  </span>
                  <span className="mt-0.5 block truncate text-[10.5px] text-muted-foreground">
                    {opt.layoutLabel} · {opt.displayFontName}
                  </span>
                </span>

                {active && (
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
