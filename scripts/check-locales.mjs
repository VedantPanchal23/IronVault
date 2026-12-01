#!/usr/bin/env node
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const localesDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'i18n', 'src', 'locales')
const files = readdirSync(localesDir).filter(f => f.endsWith('.js')).sort()
const italianOnlyKeys = [
  'Some required information is missing.',
  'Could not find that passkey.',
  'This instance is configured with a single shared account. Ask your admin to enable per-profile sign-in.',
  'The server is running out of disk space.',
  'Too many uploads. Try again later.',
  'Too many attempts. Try again later.',
  'The passkey could not be verified. Check that you’re using the right passkey, then try again.',
  'Your training data on the server could not be read. Contact the instance admin.'
]

const locales = new Map()
for (const file of files) {
  const { default: dict } = await import(pathToFileURL(join(localesDir, file)).href)
  locales.set(file.replace(/\.js$/, ''), dict)
}

const seen = new Map()
for (const dict of locales.values()) for (const k of Object.keys(dict)) if (!italianOnlyKeys.includes(k)) seen.set(k, (seen.get(k) || 0) + 1)
const union = [...seen.keys()]
const marks = s => [...String(s).matchAll(/\{\d+\}/g)].map(m => m[0]).sort().join(' ')

let failed = false
for (const [lang, dict] of locales) {
  const keys = new Set(Object.keys(dict))
  const missing = union.filter(k => !keys.has(k))
  const orphans = union.filter(k => keys.has(k) && seen.get(k) === 1)
  const formsOf = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.values(v) : null)
  const blank = Object.entries(dict).filter(([, v]) => {
    const forms = formsOf(v)
    return forms ? (!forms.length || forms.some(f => typeof f !== 'string' || !f.trim())) : (typeof v !== 'string' || !v.trim())
  }).map(([k]) => k)
  const mangled = Object.entries(dict).flatMap(([k, v]) => {
    const forms = formsOf(v)
    if (forms) return forms.filter(f => typeof f === 'string' && marks(f) !== marks(k)).map(f => [k, f])
    return typeof v === 'string' && marks(v) !== marks(k) ? [[k, v]] : []
  })
  if (missing.length || orphans.length || blank.length || mangled.length) {
    failed = true
    console.error(`${lang}.js: missing=${missing.length}, orphan=${orphans.length}, blank=${blank.length}, placeholderMismatch=${mangled.length}`)
  }
}
if (failed) process.exit(1)
console.log(`${locales.size} locales, ${union.length} keys each — in sync.`)
