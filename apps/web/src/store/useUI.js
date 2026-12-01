import { create } from 'zustand'
import { REST_MAX } from '@ironvault/core/duration.js'
import { playTone, triggerVibrate } from '../lib/sound.js'
import { api, deviceId } from '../lib/api.js'
import { cancelRestLocalNotification, scheduleRestLocalNotification } from '../lib/mobile.js'
import { useStore } from './useStore.js'
import { t } from '../lib/i18n.js'

export const useUI = create((set, get) => {
  let toastTimer = null
  let toastPaused = false
  let toastAction = null
  let timerInterval = null
  let workInterval = null

  const clearToastTimer = () => {
    if (toastTimer) {
      clearTimeout(toastTimer)
      toastTimer = null
    }
  }

  const armToastDismiss = ms => {
    clearToastTimer()
    toastTimer = setTimeout(() => {
      if (!toastPaused) set({ toastMsg: '', toastAction: null })
    }, ms)
  }

  const bookRemoteRest = (sec, nextLabel = '') => {
    const { user, tourSandbox } = useStore.getState()
    scheduleRestLocalNotification(sec, 'IronVault', nextLabel || t('Rest over'))
    if (user && !tourSandbox) {
      api('/api/push/rest-timer', {
        method: 'POST',
        body: JSON.stringify({ seconds: sec, deviceId: deviceId(), ...(nextLabel ? { next: nextLabel } : {}) }),
      }).catch(() => {})
    }
  }

  const cancelRemoteRest = () => {
    cancelRestLocalNotification()
    const { user, tourSandbox } = useStore.getState()
    if (user && !tourSandbox) {
      api('/api/push/rest-timer/cancel', {
        method: 'POST',
        body: JSON.stringify({ deviceId: deviceId() }),
      }).catch(() => {})
    }
  }

  const ensureRestInterval = () => {
    if (timerInterval) clearInterval(timerInterval)
    timerInterval = setInterval(() => {
      const tm = get().timer
      if (!tm || tm.paused || tm.ready) return
      const left = Math.max(0, Math.ceil((tm.endsAt - Date.now()) / 1000))
      if (left <= 0) {
        clearInterval(timerInterval)
        timerInterval = null
        const { S } = useStore.getState()
        playTone('rest', S.sound !== false)
        triggerVibrate([90, 60, 90], S.vibrate !== false)
        set({ timer: { ...tm, left: 0, ready: true } })
        setTimeout(() => {
          const cur = get().timer
          if (cur && cur.ready) set({ timer: null })
        }, 4500)
      } else if (left !== tm.left) {
        set({ timer: { ...tm, left } })
      }
    }, 250)
  }

  return {
    toastMsg: '',
    toastAction: null,
    sheets: [],
    timer: null,
    work: null,

    showToast: (msg, action = null) => {
      toastAction = action ? { ...action, id: Date.now() } : null
      toastPaused = false
      set({ toastMsg: msg, toastAction })
      armToastDismiss(action ? 5200 : 2800)
    },

    dismissToast: () => {
      clearToastTimer()
      toastAction = null
      set({ toastMsg: '', toastAction: null })
    },

    pauseToast: () => {
      toastPaused = true
      clearToastTimer()
    },

    resumeToast: () => {
      toastPaused = false
      if (get().toastMsg) armToastDismiss(3000)
    },

    runToastAction: () => {
      const act = toastAction
      get().dismissToast()
      if (act?.onAction) act.onAction()
    },

    openSheet: (id, props = {}) => {
      const entry = { id, props, key: id + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6) }
      set(s => ({ sheets: [...s.sheets, entry] }))
    },

    closeSheet: key => {
      set(s => ({
        sheets: key ? s.sheets.filter(sh => sh.key !== key) : s.sheets.slice(0, -1),
      }))
    },

    closeAllSheets: () => set({ sheets: [] }),

    startRest: (sec, meta = {}) => {
      const total = Math.max(5, Math.min(REST_MAX, Math.round(Number(sec) || 90)))
      const endsAt = Date.now() + total * 1000
      if (get().work) get().stopWork()
      set({
        timer: {
          total,
          left: total,
          endsAt,
          paused: false,
          ready: false,
          label: meta.label || '',
          forIdx: meta.forIdx ?? null,
        },
      })
      bookRemoteRest(total, meta.nextLine || '')
      ensureRestInterval()
    },

    addRest: delta => {
      const tm = get().timer
      if (!tm) return
      if (tm.ready) {
        if (delta > 0) get().startRest(delta, { label: tm.label, forIdx: tm.forIdx })
        return
      }
      const nextLeft = Math.max(0, Math.min(REST_MAX, tm.left + delta))
      if (nextLeft <= 0) { get().skipRest(); return }
      const endsAt = tm.paused ? tm.endsAt : Date.now() + nextLeft * 1000
      const total = Math.max(tm.total, nextLeft)
      set({ timer: { ...tm, total, left: nextLeft, endsAt } })
      if (!tm.paused) bookRemoteRest(nextLeft, tm.label)
    },

    pauseRest: () => {
      const tm = get().timer
      if (!tm || tm.paused || tm.ready) return
      cancelRemoteRest()
      set({ timer: { ...tm, paused: true } })
    },

    resumeRest: () => {
      const tm = get().timer
      if (!tm || !tm.paused || tm.ready) return
      const endsAt = Date.now() + tm.left * 1000
      set({ timer: { ...tm, paused: false, endsAt } })
      bookRemoteRest(tm.left, tm.label)
      ensureRestInterval()
    },

    skipRest: () => {
      if (timerInterval) { clearInterval(timerInterval); timerInterval = null }
      cancelRemoteRest()
      set({ timer: null })
    },

    startWork: (sec, { label = '', onFinish } = {}) => {
      if (get().timer) get().skipRest()
      if (workInterval) clearInterval(workInterval)
      const total = Math.max(3, Math.round(Number(sec) || 30))
      const endsAt = Date.now() + total * 1000
      set({ work: { total, left: total, endsAt, paused: false, label, onFinish } })
      workInterval = setInterval(() => {
        const w = get().work
        if (!w || w.paused) return
        const left = Math.max(0, Math.ceil((w.endsAt - Date.now()) / 1000))
        if (left <= 0) {
          clearInterval(workInterval)
          workInterval = null
          const { S } = useStore.getState()
          playTone('done', S.sound !== false)
          triggerVibrate([100, 50, 100], S.vibrate !== false)
          const cb = w.onFinish
          set({ work: null })
          if (cb) cb(w.total)
        } else if (left !== w.left) {
          set({ work: { ...w, left } })
        }
      }, 200)
    },

    stopWork: () => {
      if (workInterval) { clearInterval(workInterval); workInterval = null }
      set({ work: null })
    },
  }
})
