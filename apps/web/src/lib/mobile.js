export const MOBILE = import.meta.env.MODE === 'mobile' || import.meta.env.VITE_MOBILE === '1'

const STATE_FILE = 'ironvault-state.json'
const REMOTE_FILE = 'ironvault-remote.json'

export async function nativePlatform() {
  if (!MOBILE) return null
  try {
    const { Capacitor } = await import('@capacitor/core')
    const p = Capacitor.getPlatform()
    return p === 'android' || p === 'ios' ? p : null
  } catch {
    return null
  }
}

export async function nativeLoadState() {
  if (!MOBILE) return null
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    const res = await Filesystem.readFile({ path: STATE_FILE, directory: Directory.Data, encoding: Encoding.UTF8 })
    return JSON.parse(res.data)
  } catch {
    return null
  }
}

export async function nativeSaveState(jsonString) {
  if (!MOBILE) return
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    await Filesystem.writeFile({ path: STATE_FILE, directory: Directory.Data, data: jsonString, encoding: Encoding.UTF8 })
  } catch { /* fallback to IDB/localStorage */ }
}

export async function saveRemoteConfig(cfg) {
  try {
    if (cfg) localStorage.setItem(REMOTE_FILE, JSON.stringify(cfg))
    else localStorage.removeItem(REMOTE_FILE)
  } catch { /* ignore */ }
  if (!MOBILE) return
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    if (cfg) await Filesystem.writeFile({ path: REMOTE_FILE, directory: Directory.Data, data: JSON.stringify(cfg), encoding: Encoding.UTF8 })
    else await Filesystem.deleteFile({ path: REMOTE_FILE, directory: Directory.Data }).catch(() => {})
  } catch { /* ignore */ }
}

export async function loadRemoteConfig() {
  if (MOBILE) {
    try {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
      const res = await Filesystem.readFile({ path: REMOTE_FILE, directory: Directory.Data, encoding: Encoding.UTF8 })
      return JSON.parse(res.data)
    } catch { /* try localStorage */ }
  }
  try {
    const raw = localStorage.getItem(REMOTE_FILE)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export async function scheduleRestLocalNotification(sec, title = 'IronVault', body = 'Rest time over') {
  if (!MOBILE || !(sec > 0)) return
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const perm = await LocalNotifications.checkPermissions()
    if (perm.display !== 'granted') await LocalNotifications.requestPermissions()
    await LocalNotifications.cancel({ notifications: [{ id: 101 }] }).catch(() => {})
    await LocalNotifications.schedule({
      notifications: [{
        id: 101,
        title,
        body,
        schedule: { at: new Date(Date.now() + sec * 1000), allowWhileIdle: true },
      }],
    })
  } catch { /* ignore */ }
}

export async function cancelRestLocalNotification() {
  if (!MOBILE) return
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    await LocalNotifications.cancel({ notifications: [{ id: 101 }] })
  } catch { /* ignore */ }
}

export async function shareTextOrUrl({ title, text, url }) {
  if (MOBILE) {
    try {
      const { Share } = await import('@capacitor/share')
      await Share.share({ title, text, url })
      return true
    } catch { /* fallback below */ }
  }
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ title, text, url })
      return true
    } catch { /* user cancelled or unsupported */ }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText && text) {
    await navigator.clipboard.writeText(text)
    return true
  }
  return false
}
