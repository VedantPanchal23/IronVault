#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const list = s => s.split(',').map(x => x.trim()).filter(Boolean)

export const BODY_PARTS = list('back, cardio, chest, lower arms, lower legs, neck, shoulders, upper arms, upper legs, waist, full body')
export const EQUIPMENT = list('body weight, dumbbell, cable, barbell, leverage machine, band, smith machine, kettlebell, weighted, stability ball, ez barbell, assisted, sled machine, medicine ball, rope, roller, massage ball, resistance band, bosu ball, olympic barbell, wheel roller, upper body ergometer, skierg machine, hammer, stationary bike, tire, trap bar, elliptical machine, stepmill machine, suspension trainer, sandbag, landmine, weight plate, clubbell, macebell')
export const TARGETS = list('abs, pectorals, biceps, glutes, front delts, side delts, rear delts, delts, triceps, upper back, lats, calves, quads, forearms, cardiovascular system, hamstrings, spine, traps, adductors, serratus anterior, abductors, levator scapulae, obliques, hip flexors, shins')
export const SECONDARY = list('front delts, side delts, rear delts, shoulders, deltoids, rear deltoids, rotator cuff, chest, upper chest, triceps, biceps, brachialis, forearms, wrists, wrist flexors, wrist extensors, grip muscles, back, upper back, lats, latissimus dorsi, rhomboids, trapezius, traps, lower back, core, abdominals, obliques, lower abs, hip flexors, glutes, quadriceps, hamstrings, adductors, inner thighs, groin, calves, soleus, shins, ankles, ankle stabilizers, feet, hands, sternocleidomastoid')
export const CATEGORIES = list('strength, stretching, mobility, plyometrics, cardio, olympic, calisthenics, pilates, yoga, combat, isometric, rehab')
export const MUSCLES = list('trapezius, front-delts, side-delts, rear-delts, deltoids, chest, lats, upper-back, serratus, biceps, triceps, forearm, abs, obliques, lower-back, gluteal, quadriceps, hamstring, adductors, hip-flexors, calves, tibialis')
export const NEEDS = list('bench, pull-up bar')
export const MACHINE_EQUIPMENT = list('leverage machine, sled machine, smith machine, assisted')
export const MACHINE_KINDS = list('leg-press, hack-squat, squat-machine, belt-squat, leg-extension, leg-curl, calf-raise, hip-thrust, hip-abduction, glute-machine, chest-press, pec-deck, shoulder-press, lateral-raise, triceps-machine, lat-pulldown, seated-row, t-bar-row, biceps-curl, back-extension, smith, assisted-pullup, ab-machine, push-sled, cardio, pilates, other, none')
export const LANGS = list('ar, bn, cs, da, de, es, fa, fr, hi, hu, it, ko, pl, pt, pt-BR, ru, sv, th, tr, uk, zh, zh-TW')
const KEYS = ['id', 'name', 'bodyPart', 'equipment', 'machineKind', 'target', 'secondaryMuscles', 'category', 'hold', 'track', 'needs', 'description', 'instructions', 'muscleMap', 'femaleVariant', 'maleVariant', 'variantOf', 'textSource']
const I18N_KEYS = ['name', 'description', 'instructions']

export function validateCatalogue(dir) {
  const problems = []
  const exercises = []
  const exDir = path.join(dir, 'exercises')
  const say = (file, msg) => problems.push(`${file}: ${msg}`)
  const isText = s => typeof s === 'string' && s.trim() === s && s.length > 0
  for (const f of fs.readdirSync(exDir).sort()) {
    const file = 'catalogue/exercises/' + f
    if (!/^\d{4,5}\.json$/.test(f)) { say(file, 'file name must be the exercise id'); continue }
    let e
    try { e = JSON.parse(fs.readFileSync(path.join(exDir, f), 'utf8')) } catch (err) { say(file, 'not valid JSON: ' + err.message); continue }
    if (e.id !== f.slice(0, -5)) say(file, `"id" must be "${f.slice(0, -5)}"`)
    for (const k of Object.keys(e)) if (!KEYS.includes(k)) say(file, `unknown field "${k}"`)
    exercises.push(e)
    if (e.variantOf) continue
    if (!isText(e.name) || e.name !== e.name.toLowerCase()) say(file, '"name" must be lowercase text')
    if (!BODY_PARTS.includes(e.bodyPart)) say(file, `invalid bodyPart "${e.bodyPart}"`)
    if (!EQUIPMENT.includes(e.equipment)) say(file, `invalid equipment "${e.equipment}"`)
    if (!TARGETS.includes(e.target)) say(file, `invalid target "${e.target}"`)
    if (!Array.isArray(e.secondaryMuscles) || e.secondaryMuscles.some(m => !SECONDARY.includes(m))) say(file, 'invalid secondaryMuscles')
  }
  const i18n = {}
  const i18nDir = path.join(dir, 'i18n')
  for (const f of fs.readdirSync(i18nDir).filter(f => f.endsWith('.json')).sort()) {
    const lang = f.slice(0, -5)
    if (!LANGS.includes(lang)) { say('catalogue/i18n/' + f, `unknown language ${lang}`); continue }
    i18n[lang] = JSON.parse(fs.readFileSync(path.join(i18nDir, f), 'utf8'))
  }
  return { exercises, i18n, problems }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../catalogue')
  const { exercises, problems } = validateCatalogue(dir)
  if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
  console.log(`catalogue OK: ${exercises.length} entries`)
}
