import { INSTR_LANGS, EXERCISE_NAME_LANGS } from './catalogue-langs.js'
import { shownNameOf } from './exercise-aliases.js'

export { INSTR_LANGS, EXERCISE_NAME_LANGS }
export * from './exercise-aliases.js'

export const LANGS = {
  en: 'English', de: 'Deutsch', 'de-CH': 'Deutsch (Schweiz)', es: 'Español', fr: 'Français',
  it: 'Italiano', pt: 'Português (Portugal)', 'pt-BR': 'Português (Brasil)', pl: 'Polski', cs: 'Čeština', lt: 'Lietuvių',
  tr: 'Türkçe', ru: 'Русский', uk: 'Українська', zh: '简体中文', 'zh-TW': '繁體中文',
  ko: '한국어', hi: 'हिन्दी', bn: 'বাংলা', th: 'ไทย', hu: 'Magyar', sv: 'Svenska', ar: 'العربية',
  id: 'Bahasa Indonesia', vi: 'Tiếng Việt', fa: 'فارسی', da: 'Dansk'
}

export const RTL_LANGS = new Set(['ar', 'fa'])
export const DATE_LOCALES = {
  en: 'en-GB', de: 'de-DE', 'de-CH': 'de-CH', es: 'es-ES', fr: 'fr-FR', it: 'it-IT',
  pt: 'pt-PT', 'pt-BR': 'pt-BR',
  pl: 'pl-PL', tr: 'tr-TR', ru: 'ru-RU', uk: 'uk-UA', zh: 'zh-CN', 'zh-TW': 'zh-TW',
  ko: 'ko-KR', hi: 'hi-IN', bn: 'bn-BD-u-nu-latn', th: 'th-TH', hu: 'hu-HU', sv: 'sv-SE',
  ar: 'ar-u-nu-latn', id: 'id-ID', vi: 'vi-VN', cs: 'cs-CZ', lt: 'lt-LT', da: 'da-DK',
  fa: 'fa-IR-u-ca-gregory-nu-latn'
}

export const DERIVED_LOCALES = {
  'de-CH': { base: 'de', transform: s => s.replace(/ß/g, 'ss') }
}

export const baseLang = l => DERIVED_LOCALES[l]?.base || l

export function derivePack(l, pack) {
  const transform = DERIVED_LOCALES[l]?.transform
  if (!transform || !pack) return pack
  const walk = v =>
    typeof v === 'string' ? transform(v)
      : Array.isArray(v) ? v.map(walk)
        : v && typeof v === 'object'
          ? Object.fromEntries(Object.entries(v).map(([k, inner]) => [k, walk(inner)]))
          : v
  return walk(pack)
}

let lang = 'en'
let dict = {}
let instr = null
let exerciseNames = null
let enInstr = null
let descs = null
let enDescs = null
let detailsLoader = null
let detailsAsked = false
let enParens = true
let enOnly = false
let version = 0

export const getLang = () => lang
export const dateLocale = () => DATE_LOCALES[lang] || 'en-GB'
export const getVersion = () => version

const pluralCategory = n => {
  try { return new Intl.PluralRules(dateLocale()).select(n) }
  catch { return n === 1 ? 'one' : 'other' }
}

export function t(s, ...args) {
  let v = dict[s] || s
  if (v && typeof v === 'object') {
    const forms = v
    v = (typeof args[0] === 'number' && forms[pluralCategory(args[0])]) || forms.other || forms.many || forms.one || s
  }
  for (let i = 0; i < args.length; i++) v = v.replaceAll('{' + i + '}', args[i])
  return v
}

export function tn(one, other, n, ...rest) {
  const forms = dict[other]
  if (forms && typeof forms === 'object') {
    const form = forms[pluralCategory(n)] || forms.other || forms.many || forms.one
    if (form) {
      let v = form
      const args = [n, ...rest]
      for (let i = 0; i < args.length; i++) v = v.replaceAll('{' + i + '}', args[i])
      return v
    }
  }
  return t(n === 1 ? one : other, n, ...rest)
}

export function tnf(one, other, n, shown, ...rest) {
  const forms = dict[other]
  let v = forms && typeof forms === 'object' ? (forms[pluralCategory(n)] || forms.other || forms.many || forms.one) : null
  if (!v) v = (n === 1 ? dict[one] : (typeof forms === 'string' ? forms : null)) || (n === 1 ? one : other)
  const args = [shown, ...rest]
  for (let i = 0; i < args.length; i++) v = v.replaceAll('{' + i + '}', args[i])
  return v
}

const askDetails = () => {
  if (detailsAsked || !detailsLoader) return
  detailsAsked = true
  detailsLoader()
}

let retryTimer = null
let onOnline = null
function clearRetry() {
  clearTimeout(retryTimer)
  retryTimer = null
  if (onOnline && typeof globalThis.removeEventListener === 'function') globalThis.removeEventListener('online', onOnline)
  onOnline = null
}

export function _detailsFailed(retryMs = 20000) {
  clearRetry()
  retryTimer = setTimeout(() => { clearRetry(); detailsAsked = false }, retryMs)
  if (typeof globalThis.addEventListener === 'function') {
    onOnline = () => { clearRetry(); detailsAsked = false; askDetails() }
    globalThis.addEventListener('online', onOnline)
  }
}

export const instrFor = ex => {
  const own = instr && instr[ex.id]
  if (own) return own
  if (!enInstr) askDetails()
  return (enInstr && enInstr[ex.id]) || ex.st || []
}

export const instrTranslated = ex => !!(instr && ex && instr[ex.id])

export const descFor = ex => {
  if (!ex) return ''
  const own = descs && descs[ex.id]
  if (own) return own
  if (!enDescs) askDetails()
  return (enDescs && enDescs[ex.id]) || ex.desc || ''
}

export function _setDetailsLoader(fn) { detailsLoader = fn; detailsAsked = false; clearRetry() }

export function _setDetails(newEnInstr, newEnDescs, newDescs, forLang = lang) {
  enInstr = newEnInstr || enInstr
  enDescs = newEnDescs || enDescs
  if (enInstr && enDescs) clearRetry()
  const current = forLang === lang
  if (current) descs = lang === 'en' ? null : (newDescs || null)
  version++
  return current
}

export const exerciseNameFor = ex => shownNameOf(ex) || exerciseOwnName(ex)

const englishInParens = n => (RTL_LANGS.has(baseLang(lang)) ? `\u2068(${n})\u2069` : `(${n})`)

export const exerciseOwnName = ex => {
  if (enOnly) return ex?.n || ''
  const translated = exerciseNames && ex && exerciseNames[ex.id]
  if (!translated) return ex?.n || ''
  return translated.toLocaleLowerCase(lang) === ex.n.toLocaleLowerCase('en') || !enParens
    ? translated
    : `${translated} ${englishInParens(ex.n)}`
}

export const CASED_NAME_LANGS = ['de', 'cs']

let isOwnExercise = ex => ex?.custom === true
export const bindOwnExercise = fn => { isOwnExercise = fn }
export const exerciseOwnNameClass = ex => (isOwnExercise(ex) ? '' : !enOnly && exerciseNames && ex && exerciseNames[ex.id]
  && CASED_NAME_LANGS.includes(baseLang(lang)) ? '' : 'capitalize')
export const exerciseNameClass = ex => (shownNameOf(ex) ? '' : exerciseOwnNameClass(ex))
export const exerciseAsTypedClass = ex => (exerciseNameClass(ex) ? '' : 'nocap')

export const exerciseNameSearchText = ex => {
  const translated = exerciseNames && ex && exerciseNames[ex.id]
  return translated ? `${translated} ${ex.n}` : (ex?.n || '')
}

export function _setLangState(newLang, newDict, newInstr, newExerciseNames, showEn = true, enOnlyFlag = false) {
  const was = lang
  lang = LANGS[newLang] ? newLang : 'en'
  if (lang !== was) descs = null
  dict = lang === 'en' ? {} : (newDict || {})
  instr = lang === 'en' || !INSTR_LANGS.includes(baseLang(lang)) ? null : (newInstr || null)
  exerciseNames = lang === 'en' || !EXERCISE_NAME_LANGS.includes(baseLang(lang))
    ? null
    : (newExerciseNames || null)
  enParens = !!showEn
  enOnly = !!enOnlyFlag
  version++
  return version
}
