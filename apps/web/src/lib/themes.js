import { accentValue, applyAccent } from '@ironvault/core/accent.js'

export function resolveTheme(theme) {
  if (theme === 'light' || theme === 'dark') return theme
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  }
  return 'dark'
}

export function applyThemeAndAccent(S) {
  if (typeof document === 'undefined') return
  const resolved = resolveTheme(S?.theme)
  const de = document.documentElement
  de.dataset.theme = resolved
  const acc = accentValue(S)
  applyAccent(de, acc, resolved)
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = resolved === 'light' ? '#f2f2f7' : '#000000'
}
