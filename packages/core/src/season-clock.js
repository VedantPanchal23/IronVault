const HOOK = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV)
  || (typeof __SEASON_CLOCK__ !== 'undefined' && __SEASON_CLOCK__ === true)

export function seasonNow() {
  if (HOOK) {
    try {
      const KEY = 'iv_season_clock'
      const q = new URLSearchParams(globalThis.location?.search || '').get('season-date')
      if (q === 'off') globalThis.localStorage?.removeItem(KEY)
      else if (q) globalThis.localStorage?.setItem(KEY, q)
      const v = globalThis.localStorage?.getItem(KEY)
      const m = v && /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(v)
      if (m) {
        const real = new Date()
        const d = new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : real.getHours(), m[5] ? +m[5] : real.getMinutes(), real.getSeconds())
        if (!Number.isNaN(d.getTime())) return d
      }
    } catch { /* no browser storage */ }
  }
  return new Date()
}
