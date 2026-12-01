let ctx = null

function getCtx() {
  if (typeof window === 'undefined') return null
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return null
  if (!ctx) {
    try { ctx = new AC() } catch { return null }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

export function playTone(kind = 'rest', enabled = true) {
  if (!enabled) return
  const ac = getCtx()
  if (!ac) return
  try {
    const now = ac.currentTime
    const notes = kind === 'pr'
      ? [[587.3, 0, 0.09], [784.0, 0.09, 0.11], [1046.5, 0.2, 0.22]]
      : kind === 'done'
        ? [[659.2, 0, 0.08], [880.0, 0.09, 0.15]]
        : kind === 'tick'
          ? [[520, 0, 0.045]]
          : [[880, 0, 0.11], [880, 0.16, 0.11], [1174.6, 0.32, 0.2]]
    for (const [freq, offset, dur] of notes) {
      const osc = ac.createOscillator()
      const gain = ac.createGain()
      osc.type = kind === 'tick' ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(freq, now + offset)
      gain.gain.setValueAtTime(0.001, now + offset)
      gain.gain.exponentialRampToValueAtTime(kind === 'tick' ? 0.08 : 0.16, now + offset + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur)
      osc.connect(gain)
      gain.connect(ac.destination)
      osc.start(now + offset)
      osc.stop(now + offset + dur + 0.02)
    }
  } catch { /* audio blocked until gesture */ }
}

export function triggerVibrate(pattern = [45], enabled = true) {
  if (!enabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  try { navigator.vibrate(pattern) } catch { /* ignore */ }
}
