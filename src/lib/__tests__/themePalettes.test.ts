import { describe, expect, it } from 'vitest'
import { THEME_PALETTES } from '@/contexts/ThemeContext'

describe('THEME_PALETTES', () => {
  it('provides 10 distinct curated atelier themes with valid hex colors, fonts, and images', () => {
    expect(THEME_PALETTES).toHaveLength(10)
    const ids = new Set(THEME_PALETTES.map((p) => p.id))
    const displayFonts = new Set(THEME_PALETTES.map((p) => p.displayFontName))
    const bodyFonts = new Set(THEME_PALETTES.map((p) => p.bodyFontName))
    expect(ids.size).toBe(10)
    expect(displayFonts.size).toBe(10)
    expect(bodyFonts.size).toBe(10)
    const hexRegex = /^#[0-9a-fA-F]{6}$/
    for (const p of THEME_PALETTES) {
      expect(p.name.length).toBeGreaterThan(2)
      expect(p.tagline.length).toBeGreaterThan(2)
      expect(p.bgImage).toMatch(/^\/themes\/[a-z]+-bg\.(jpg|svg)$/)
      expect(p.lightBg).toMatch(hexRegex)
      expect(p.primaryHex).toMatch(hexRegex)
      expect(p.accentHex).toMatch(hexRegex)
      expect(p.darkBg).toMatch(hexRegex)
      expect(p.darkPrimaryHex).toMatch(hexRegex)
    }
  })

  it('includes Savile Spruce as the default first palette and covers all 3 layout styles', () => {
    expect(THEME_PALETTES[0]?.id).toBe('spruce')
    const layouts = new Set(THEME_PALETTES.map((p) => p.layoutStyle))
    expect(layouts).toEqual(new Set(['sidebar', 'floating', 'topbar']))
  })
})
