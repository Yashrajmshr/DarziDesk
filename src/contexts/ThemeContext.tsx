import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

export type ThemeMode = 'light' | 'dark'
export type ThemeLayoutStyle = 'sidebar' | 'floating' | 'topbar'
export type ThemeSurfaceStyle = 'linen' | 'glass' | 'couture' | 'wireframe' | 'ledger'
export type ThemePaletteId =
  | 'spruce'
  | 'indigo'
  | 'burgundy'
  | 'charcoal'
  | 'emerald'
  | 'saffron'
  | 'plum'
  | 'espresso'
  | 'rosewood'
  | 'cobalt'

export interface ThemePaletteOption {
  id: ThemePaletteId
  name: string
  tagline: string
  layoutStyle: ThemeLayoutStyle
  layoutLabel: string
  surfaceStyle: ThemeSurfaceStyle
  displayFontName: string
  displayFontFamily: string
  bodyFontName: string
  bodyFontFamily: string
  cornerStyle: string
  bgImage: string
  lightBg: string
  primaryHex: string
  accentHex: string
  darkBg: string
  darkPrimaryHex: string
}

export const THEME_PALETTES: ThemePaletteOption[] = [
  {
    id: 'spruce',
    name: 'Savile Spruce',
    tagline: 'Linen weave & deep spruce',
    layoutStyle: 'sidebar',
    layoutLabel: 'Classic Sidebar',
    surfaceStyle: 'linen',
    displayFontName: 'Fraunces',
    displayFontFamily: '"Fraunces", ui-serif, Georgia, serif',
    bodyFontName: 'Plus Jakarta Sans',
    bodyFontFamily: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    cornerStyle: 'Tailored Rounded',
    bgImage: '/themes/spruce-bg.jpg',
    lightBg: '#f5f3ee',
    primaryHex: '#0b5d56',
    accentHex: '#a8823c',
    darkBg: '#0c1414',
    darkPrimaryHex: '#2dd4bf',
  },
  {
    id: 'indigo',
    name: 'Royal Indigo',
    tagline: 'Worsted wool & champagne',
    layoutStyle: 'sidebar',
    layoutLabel: 'Classic Sidebar',
    surfaceStyle: 'ledger',
    displayFontName: 'Playfair Display',
    displayFontFamily: '"Playfair Display", ui-serif, Georgia, serif',
    bodyFontName: 'Manrope',
    bodyFontFamily: '"Manrope", ui-sans-serif, system-ui, sans-serif',
    cornerStyle: 'Classic Precision',
    bgImage: '/themes/indigo-bg.jpg',
    lightBg: '#f4f6f9',
    primaryHex: '#1d3b66',
    accentHex: '#b08b46',
    darkBg: '#0c121b',
    darkPrimaryHex: '#60a5fa',
  },
  {
    id: 'burgundy',
    name: 'Heritage Burgundy',
    tagline: 'Silk drapery & oxblood',
    layoutStyle: 'floating',
    layoutLabel: 'Floating Glass',
    surfaceStyle: 'couture',
    displayFontName: 'Cormorant Garamond',
    displayFontFamily: '"Cormorant Garamond", ui-serif, Georgia, serif',
    bodyFontName: 'DM Sans',
    bodyFontFamily: '"DM Sans", ui-sans-serif, system-ui, sans-serif',
    cornerStyle: 'Soft Couture',
    bgImage: '/themes/burgundy-bg.jpg',
    lightBg: '#f7f3f2',
    primaryHex: '#732638',
    accentHex: '#b08844',
    darkBg: '#160e10',
    darkPrimaryHex: '#f08ca0',
  },
  {
    id: 'charcoal',
    name: 'Minimal Charcoal',
    tagline: 'Cutting table & slate',
    layoutStyle: 'topbar',
    layoutLabel: 'Top Command Bar',
    surfaceStyle: 'wireframe',
    displayFontName: 'Space Grotesk',
    displayFontFamily: '"Space Grotesk", ui-sans-serif, system-ui, sans-serif',
    bodyFontName: 'Inter',
    bodyFontFamily: '"Inter", ui-sans-serif, system-ui, sans-serif',
    cornerStyle: 'Sharp Architectural',
    bgImage: '/themes/charcoal-bg.jpg',
    lightBg: '#f4f4f2',
    primaryHex: '#242b33',
    accentHex: '#8d795a',
    darkBg: '#101214',
    darkPrimaryHex: '#e2e6ea',
  },
  {
    id: 'emerald',
    name: 'Zari Emerald',
    tagline: 'Banarasi silk & saffron zari',
    layoutStyle: 'sidebar',
    layoutLabel: 'Classic Sidebar',
    surfaceStyle: 'couture',
    displayFontName: 'Libre Baskerville',
    displayFontFamily: '"Libre Baskerville", ui-serif, Georgia, serif',
    bodyFontName: 'Outfit',
    bodyFontFamily: '"Outfit", ui-sans-serif, system-ui, sans-serif',
    cornerStyle: 'Regal Curved',
    bgImage: '/themes/emerald-bg.jpg',
    lightBg: '#f5f6f1',
    primaryHex: '#115a3f',
    accentHex: '#b88a2e',
    darkBg: '#0b1410',
    darkPrimaryHex: '#34d399',
  },
  {
    id: 'saffron',
    name: 'Saffron Atelier',
    tagline: 'Ivory khadi & festive terracotta',
    layoutStyle: 'floating',
    layoutLabel: 'Floating Glass',
    surfaceStyle: 'glass',
    displayFontName: 'Yeseva One',
    displayFontFamily: '"Yeseva One", ui-serif, Georgia, serif',
    bodyFontName: 'Rubik',
    bodyFontFamily: '"Rubik", ui-sans-serif, system-ui, sans-serif',
    cornerStyle: 'Festive Soft',
    bgImage: '/themes/saffron-bg.jpg',
    lightBg: '#f9f5ee',
    primaryHex: '#9a3f1a',
    accentHex: '#c29132',
    darkBg: '#17100c',
    darkPrimaryHex: '#f59e62',
  },
  {
    id: 'plum',
    name: 'Royal Plum',
    tagline: 'Misty silk & imperial aubergine',
    layoutStyle: 'floating',
    layoutLabel: 'Floating Glass',
    surfaceStyle: 'couture',
    displayFontName: 'Bodoni Moda',
    displayFontFamily: '"Bodoni Moda", ui-serif, Georgia, serif',
    bodyFontName: 'Sora',
    bodyFontFamily: '"Sora", ui-sans-serif, system-ui, sans-serif',
    cornerStyle: 'Editorial Couture',
    bgImage: '/themes/plum-bg.jpg',
    lightBg: '#f6f4f7',
    primaryHex: '#532a5c',
    accentHex: '#b88473',
    darkBg: '#130e16',
    darkPrimaryHex: '#d8a6e8',
  },
  {
    id: 'espresso',
    name: 'Espresso Tweed',
    tagline: 'Oatmeal wool & walnut tweed',
    layoutStyle: 'sidebar',
    layoutLabel: 'Classic Sidebar',
    surfaceStyle: 'ledger',
    displayFontName: 'Merriweather',
    displayFontFamily: '"Merriweather", ui-serif, Georgia, serif',
    bodyFontName: 'Source Sans 3',
    bodyFontFamily: '"Source Sans 3", ui-sans-serif, system-ui, sans-serif',
    cornerStyle: 'Heritage Club',
    bgImage: '/themes/espresso-bg.svg',
    lightBg: '#f6f2ec',
    primaryHex: '#4a3222',
    accentHex: '#b07d44',
    darkBg: '#15100c',
    darkPrimaryHex: '#dfb182',
  },
  {
    id: 'rosewood',
    name: 'Blush Rosewood',
    tagline: 'Organza silk & dusty rosewood',
    layoutStyle: 'floating',
    layoutLabel: 'Floating Glass',
    surfaceStyle: 'glass',
    displayFontName: 'Lora',
    displayFontFamily: '"Lora", ui-serif, Georgia, serif',
    bodyFontName: 'Nunito Sans',
    bodyFontFamily: '"Nunito Sans", ui-sans-serif, system-ui, sans-serif',
    cornerStyle: 'Bridal Soft',
    bgImage: '/themes/rosewood-bg.jpg',
    lightBg: '#faf5f5',
    primaryHex: '#8c3b4a',
    accentHex: '#b89362',
    darkBg: '#181012',
    darkPrimaryHex: '#f2a2b0',
  },
  {
    id: 'cobalt',
    name: 'Aegean Cobalt',
    tagline: 'Giza cotton & sapphire blue',
    layoutStyle: 'topbar',
    layoutLabel: 'Top Command Bar',
    surfaceStyle: 'linen',
    displayFontName: 'Bricolage Grotesque',
    displayFontFamily: '"Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif',
    bodyFontName: 'Work Sans',
    bodyFontFamily: '"Work Sans", ui-sans-serif, system-ui, sans-serif',
    cornerStyle: 'Modern Flagship',
    bgImage: '/themes/cobalt-bg.jpg',
    lightBg: '#f2f6fb',
    primaryHex: '#1b4d96',
    accentHex: '#b88c3e',
    darkBg: '#0b121c',
    darkPrimaryHex: '#60a5fa',
  },
]

const VALID_PALETTES = new Set<string>(THEME_PALETTES.map((p) => p.id))

interface ThemeContextValue {
  theme: ThemeMode
  toggleTheme: () => void
  setTheme: (theme: ThemeMode) => void
  palette: ThemePaletteId
  setPalette: (palette: ThemePaletteId) => void
  activePalette: ThemePaletteOption
  showBgImage: boolean
  setShowBgImage: (show: boolean) => void
}

const THEME_STORAGE_KEY = 'darzidesk-theme'
const PALETTE_STORAGE_KEY = 'darzidesk-palette'
const BG_IMAGE_STORAGE_KEY = 'darzidesk-bg-image'

const ThemeContext = createContext<ThemeContextValue | null>(null)

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light'
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
  if (stored === 'light' || stored === 'dark') return stored
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function getInitialPalette(): ThemePaletteId {
  if (typeof window === 'undefined') return 'spruce'
  const stored = window.localStorage.getItem(PALETTE_STORAGE_KEY)
  if (stored && VALID_PALETTES.has(stored)) return stored as ThemePaletteId
  return 'spruce'
}

function getInitialShowBgImage(): boolean {
  if (typeof window === 'undefined') return true
  const stored = window.localStorage.getItem(BG_IMAGE_STORAGE_KEY)
  if (stored === 'false') return false
  return true
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(getInitialTheme)
  const [palette, setPaletteState] = useState<ThemePaletteId>(getInitialPalette)
  const [showBgImage, setShowBgImageState] = useState<boolean>(getInitialShowBgImage)

  const activePalette = THEME_PALETTES.find((p) => p.id === palette) ?? THEME_PALETTES[0]

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
  }, [theme])

  useEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-theme', palette)
    root.setAttribute('data-layout', activePalette.layoutStyle)
    root.setAttribute('data-surface', activePalette.surfaceStyle)
    root.setAttribute('data-bg-image', showBgImage ? 'on' : 'off')
    window.localStorage.setItem(PALETTE_STORAGE_KEY, palette)
    window.localStorage.setItem(BG_IMAGE_STORAGE_KEY, showBgImage ? 'true' : 'false')
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? activePalette.darkBg : activePalette.primaryHex)
    }
  }, [palette, theme, showBgImage, activePalette])

  const value: ThemeContextValue = {
    theme,
    setTheme: setThemeState,
    toggleTheme: () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark')),
    palette,
    setPalette: setPaletteState,
    activePalette,
    showBgImage,
    setShowBgImage: setShowBgImageState,
  }

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider')
  return ctx
}
