import { api, deviceId } from './api.js'

const urlBase64ToUint8 = base64String => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const b64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64)
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)))
}

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export async function getWebPushStatus() {
  if (!pushSupported()) return { supported: false, subscribed: false }
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = reg ? await reg.pushManager.getSubscription() : null
  if (!sub) return { supported: true, subscribed: false }
  const st = await api(`/api/push/status?endpoint=${encodeURIComponent(sub.endpoint)}`).catch(() => ({ subscribed: true }))
  return { supported: true, subscribed: !!st.subscribed, endpoint: sub.endpoint }
}

export async function subscribeWebPush() {
  if (!pushSupported()) throw new Error('Web Push is not supported in this browser.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Notification permission denied.')
  const reg = await navigator.serviceWorker.ready
  const { key } = await api('/api/push/public-key')
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8(key),
  })
  await api('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({ subscription: sub.toJSON(), deviceId: deviceId() }),
  })
  return true
}

export async function unsubscribeWebPush() {
  if (!pushSupported()) return
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = reg ? await reg.pushManager.getSubscription() : null
  if (sub) {
    await api('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {})
    await sub.unsubscribe().catch(() => {})
  }
}
