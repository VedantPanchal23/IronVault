// Folders for routines (Q11, Discord "Allow routine grouping into folders", D#858): one optional
// name on the routine, `folder`, and Plan lists them under it in a section that folds away.
// "Archive" (in English or the reader's language) starts folded, for last block's routines.
// No new model: a routine without the key is in no folder, and an older app keeps the key as it
// keeps any other it does not know. Which folders are open is this device's own (localStorage).
import { t } from '@ironvault/i18n'

export const FOLDER_MAX = 40

/** Curated semantic accent chips for routine color tags (v1.4.6+ roadmap feature). */
export const ROUTINE_COLORS = [
  { id: 'lime',   hex: '#a3e635', label: 'Lime' },
  { id: 'sky',    hex: '#0a84ff', label: 'Sky' },
  { id: 'orange', hex: '#ff9f0a', label: 'Orange' },
  { id: 'violet', hex: '#bf5af2', label: 'Violet' },
  { id: 'pink',   hex: '#ff375f', label: 'Pink' },
  { id: 'teal',   hex: '#40c8e0', label: 'Teal' },
]
const ROUTINE_COLOR_MAP = Object.fromEntries(ROUTINE_COLORS.map(c => [c.id, c.hex]))

/** Resolve a routine's color hex (supports named token id or #rrggbb), or null. */
export function routineColorOf(r) {
  const c = r?.color
  if (typeof c !== 'string' || !c) return null
  if (ROUTINE_COLOR_MAP[c]) return ROUTINE_COLOR_MAP[c]
  return /^#[0-9a-f]{6}$/i.test(c) ? c : null
}

/** Whether a routine is archived (explicit flag or living in the Archive folder). */
export function isRoutineArchived(r) {
  return r?.archived === true || isArchive(folderOf(r))
}

/** A typed folder name as it is stored: trimmed, single spaces, at most FOLDER_MAX; '' for none. */
export function cleanFolder(v) {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, FOLDER_MAX)
}

export const folderOf = r => cleanFolder(r?.folder)

/** The folders in use, in the order Plan lists them (where their first routine sits). */
export function foldersOf(routines) {
  const seen = []
  for (const r of routines || []) { const f = folderOf(r); if (f && !seen.some(x => x.toLowerCase() === f.toLowerCase())) seen.push(f) }
  return seen
}

/**
 * The list cut into sections: the routines in no folder first, as one section with `folder: ''`,
 * then each folder with its routines, in the order of S.routines (so reordering in Edit still
 * decides). Folder names match without case: "Push" and "push" are one folder.
 */
export function groupRoutines(routines) {
  const loose = []
  const groups = new Map()
  for (const r of routines || []) {
    const f = folderOf(r)
    if (!f) { loose.push(r); continue }
    const key = f.toLowerCase()
    if (!groups.has(key)) groups.set(key, { folder: f, routines: [] })
    groups.get(key).routines.push(r)
  }
  return [{ folder: '', routines: loose }, ...groups.values()]
}

/** Whether a folder is the archive, which starts folded. */
export const isArchive = name => {
  const n = cleanFolder(name).toLowerCase()
  return !!n && (n === 'archive' || n === String(t('Archive')).toLowerCase())
}

const KEY = 'og_plan_folders'
function readOpen() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {} } catch (e) { return {} }
}
/** Whether a folder shows its routines on this device: as last left, else open (the archive folded). */
export function folderOpen(name, saved = readOpen()) {
  const k = cleanFolder(name).toLowerCase()
  return typeof saved[k] === 'boolean' ? saved[k] : !isArchive(name)
}
export function setFolderOpen(name, open) {
  const saved = readOpen()
  saved[cleanFolder(name).toLowerCase()] = !!open
  try { localStorage.setItem(KEY, JSON.stringify(saved)) } catch (e) { /* not remembered then */ }
}
