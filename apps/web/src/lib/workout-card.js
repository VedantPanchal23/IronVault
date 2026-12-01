import { EXIDX, fmtDate, fmtDur, fmtVol, fmtNum, isWarmupRow } from '@ironvault/core'
import { workoutVolume, workoutDuration, workoutDay, doneUnits } from '@ironvault/core/history.js'
import { t, exerciseNameFor } from './i18n.js'

export function buildWorkoutSummaryText(w, unit = 'kg') {
  if (!w) return ''
  const day = workoutDay(w)
  const dur = workoutDuration(w)
  const vol = workoutVolume(w)
  const lines = [
    `${w.name || t('Workout')}${day ? ' · ' + fmtDate(day, true, true) : ''}`,
    `${fmtVol(vol, unit)}${dur >= 60000 ? ' · ' + fmtDur(dur) : ''}`,
    '',
  ]
  for (const en of w.entries || []) {
    const ex = EXIDX[en.id]
    const name = ex ? exerciseNameFor(ex) : (en.name || en.id)
    const sets = (en.sets || []).filter(s => s.done && !isWarmupRow(s))
    if (!sets.length) continue
    const summary = sets.map(s => s.sec ? `${s.sec}s` : s.min ? `${s.min}m` : `${s.w || 0}${unit}×${s.r || 0}`).join(', ')
    lines.push(`• ${name}: ${summary}`)
  }
  if ((w.prs || []).length) {
    lines.push('', `🏆 PRs: ${w.prs.map(id => (EXIDX[id] ? exerciseNameFor(EXIDX[id]) : id)).join(', ')}`)
  }
  return lines.join('\n')
}

export async function renderWorkoutCardPng(w, { unit = 'kg', accent = '#a3e635' } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = '#09090b'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const grad = ctx.createRadialGradient(880, 180, 40, 880, 180, 720)
  grad.addColorStop(0, accent + '30')
  grad.addColorStop(1, 'transparent')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.fillStyle = accent
  ctx.font = '700 28px -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.fillText('IRONVAULT', 72, 92)

  ctx.fillStyle = '#f5f5f7'
  ctx.font = '800 58px -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.fillText(String(w?.name || t('Workout')).slice(0, 26), 72, 185)

  const day = workoutDay(w)
  ctx.fillStyle = '#a1a1aa'
  ctx.font = '600 28px -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.fillText(day ? fmtDate(day, true, true) : '', 72, 232)

  const vol = fmtVol(workoutVolume(w), unit)
  const dur = workoutDuration(w) >= 60000 ? fmtDur(workoutDuration(w)) : '—'
  const setsCount = (w?.entries || []).reduce((sum, e) => sum + (e.sets || []).reduce((m, s) => m + (isWarmupRow(s) ? 0 : doneUnits(s)), 0), 0)
  const prsCount = (w?.prs || []).length

  const stats = [
    [t('Volume'), vol],
    [t('Duration'), dur],
    [t('Sets'), fmtNum(setsCount)],
    [t('PRs'), prsCount ? fmtNum(prsCount) : '—'],
  ]

  stats.forEach(([label, val], i) => {
    const x = 72 + (i % 2) * 476
    const y = 300 + Math.floor(i / 2) * 165
    ctx.fillStyle = '#141418'
    ctx.beginPath()
    ctx.roundRect(x, y, 452, 140, 22)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.1)'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = '#a1a1aa'
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.fillText(label, x + 28, y + 48)
    ctx.fillStyle = label === t('PRs') && prsCount ? accent : '#f5f5f7'
    ctx.font = '800 48px -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.fillText(String(val), x + 28, y + 108)
  })

  let y = 690
  ctx.fillStyle = '#a1a1aa'
  ctx.font = '700 24px -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.fillText(t('Exercises'), 72, y)
  y += 46

  for (const en of (w?.entries || []).slice(0, 7)) {
    const ex = EXIDX[en.id]
    const name = ex ? exerciseNameFor(ex) : (en.name || en.id)
    const isPr = (w?.prs || []).includes(en.id)
    ctx.fillStyle = isPr ? accent : '#f5f5f7'
    ctx.font = '700 28px -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.fillText((isPr ? '★ ' : '• ') + name.slice(0, 34), 72, y)
    y += 52
  }

  ctx.fillStyle = '#71717a'
  ctx.font = '600 22px -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.fillText('app.ironvault.gym', 72, 1278)

  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
}
