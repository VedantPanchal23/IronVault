import {
  LANGS,
  RTL_LANGS,
  DATE_LOCALES,
  baseLang,
  derivePack,
  t,
  tn,
  tnf,
  getLang as currentLang,
  dateLocale,
  instrFor,
  descFor,
  exerciseNameFor,
  exerciseNameClass,
  exerciseNameSearchText,
  _setLangState,
  _setDetails,
  _setDetailsLoader,
} from '@ironvault/i18n'

const localeMods = import.meta.glob('../../../../packages/i18n/src/locales/*.js')
const instrMods = import.meta.glob('../../../../packages/i18n/src/instr/*.js')
const nameMods = import.meta.glob('../../../../packages/i18n/src/exercise-names/*.js')
const descMods = import.meta.glob('../../../../packages/i18n/src/exercise-desc/*.js')

function findMod(mods, key) {
  if (!key) return null
  const suffix = `/${key}.js`
  for (const [k, loader] of Object.entries(mods)) {
    if (k.endsWith(suffix)) return loader
  }
  return null
}

async function loadMod(mods, key) {
  const base = baseLang(key)
  const loader = findMod(mods, key) || (base !== key ? findMod(mods, base) : null)
  if (!loader) return null
  const mod = await loader()
  return mod?.default || mod || null
}

const listeners = new Set()
export function subscribeLang(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

const LANG_CODES = Object.keys(LANGS)

export function detectBrowserLang() {
  const nav = typeof navigator !== 'undefined' ? (navigator.language || 'en') : 'en'
  const exact = LANG_CODES.find(code => code.toLowerCase() === nav.toLowerCase())
  if (exact) return exact
  const base = baseLang(nav)
  const match = LANG_CODES.find(code => baseLang(code) === base)
  return match || 'en'
}

export function applyDirAndLang(code) {
  if (typeof document === 'undefined') return
  const de = document.documentElement
  de.lang = code || 'en'
  de.dir = RTL_LANGS.has(baseLang(code)) ? 'rtl' : 'ltr'
}

let loadingId = 0

async function loadExerciseDetails(forLang) {
  const base = baseLang(forLang || currentLang())
  const [enInstr, enDescs, trDescs] = await Promise.all([
    loadMod(instrMods, 'en'),
    loadMod(descMods, 'en'),
    base === 'en' ? Promise.resolve(null) : loadMod(descMods, forLang),
  ])
  _setDetails(enInstr || {}, enDescs || {}, trDescs || {}, forLang)
}

_setDetailsLoader(loadExerciseDetails)

export async function setLanguage(nextLang, { enParens = {}, enOnly = {} } = {}) {
  const code = Object.hasOwn(LANGS, nextLang) ? nextLang : 'en'
  const id = ++loadingId
  const base = baseLang(code)
  const showEn = enParens?.[base] !== false
  const onlyEn = enOnly?.[base] === true

  let dict = {}
  let instr = {}
  let names = {}

  if (base !== 'en') {
    const [d, i, n] = await Promise.all([
      loadMod(localeMods, code),
      loadMod(instrMods, code),
      loadMod(nameMods, code),
    ])
    dict = derivePack(code, d || {})
    instr = i || {}
    names = n || {}
  } else {
    const i = await loadMod(instrMods, 'en')
    instr = i || {}
  }

  if (id !== loadingId) return
  _setLangState(code, dict, instr, names, showEn, onlyEn)
  applyDirAndLang(code)
  for (const fn of listeners) {
    try { fn(code) } catch { /* ignore listener errors */ }
  }
}

export {
  LANGS,
  RTL_LANGS,
  DATE_LOCALES,
  baseLang,
  t,
  tn,
  tnf,
  currentLang,
  dateLocale,
  instrFor,
  descFor,
  exerciseNameFor,
  exerciseNameClass,
  exerciseNameSearchText,
  loadExerciseDetails,
}
