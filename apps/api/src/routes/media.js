import fs from 'node:fs'
import path from 'node:path'
import { createMediaStore, mediaLimits, HASH_RE, MediaError } from '../lib/media.js'
import { json, readBody } from '../http/context.js'

export function registerMediaRoutes(routes, ctx) {
  const { auth, dataDir } = ctx
  const limits = mediaLimits(process.env)
  const store = createMediaStore({ dir: path.join(dataDir, 'uploads'), limits })

  routes['PUT /api/media/{hash}'] = async (req, res, params) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    if (!HASH_RE.test(params.hash)) return json(res, 400, { error: 'invalid hash' })
    try {
      const result = await store.put(user.id, params.hash, req, {
        mime: req.headers['content-type'] || '',
        length: Number(req.headers['content-length'] || 0) || undefined,
      })
      json(res, 200, { ok: true, ...result })
    } catch (e) {
      if (e instanceof MediaError) return json(res, e.status, { error: e.message, code: e.code })
      throw e
    }
  }

  routes['GET /api/media/{hash}'] = async (req, res, params) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    if (!HASH_RE.test(params.hash)) return json(res, 400, { error: 'invalid hash' })
    const hit = store.locate(user.id, params.hash)
    if (!hit) return json(res, 404, { error: 'not found' })
    const stat = fs.statSync(hit.file)
    res.writeHead(200, {
      'Content-Type': hit.mime,
      'Content-Length': stat.size,
      'Cache-Control': 'private, max-age=31536000, immutable',
    })
    fs.createReadStream(hit.file).pipe(res)
  }

  routes['POST /api/media/missing'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const body = await readBody(req)
    const hashes = Array.isArray(body.hashes) ? body.hashes.filter(h => HASH_RE.test(h)) : []
    json(res, 200, { missing: store.missing(user.id, hashes) })
  }
}
