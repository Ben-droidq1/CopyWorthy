/**
 * Copyworthy API server.
 *
 * Step 3 only exposes a health check and the built frontend. The report and
 * leaderboard routes arrive in Step 6, on top of the modules in `src/`.
 */

import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import express from 'express'
import { config } from './config.ts'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const FRONTEND_DIST = resolve(HERE, '../../frontend/dist')

export function createApp(): express.Express {
  const app = express()
  app.disable('x-powered-by')

  app.use((request, response, next) => {
    const origin = request.headers.origin
    const allowed =
      config.server.frontendOrigins.includes('*') ||
      (typeof origin === 'string' && config.server.frontendOrigins.includes(origin))
    if (allowed && origin) {
      response.setHeader('access-control-allow-origin', origin)
      response.setHeader('vary', 'Origin')
      response.setHeader('access-control-allow-methods', 'GET, HEAD, OPTIONS')
      response.setHeader('access-control-allow-headers', 'content-type, accept')
      response.setHeader('access-control-max-age', '86400')
    }
    if (request.method === 'OPTIONS') {
      response.sendStatus(204)
      return
    }
    next()
  })

  app.get('/api/health', (_request, response) => {
    response.json({
      status: 'ok',
      service: 'copyworthy-api',
      time: new Date().toISOString(),
    })
  })

  app.use('/api', (_request, response) => {
    response.status(404).json({ error: 'Not found', code: 'NOT_FOUND' })
  })

  if (existsSync(FRONTEND_DIST)) {
    app.use(express.static(FRONTEND_DIST))
    app.get(/.*/, (request, response) => {
      if (request.path.startsWith('/api/')) {
        response.status(404).json({ error: 'Not found', code: 'NOT_FOUND' })
        return
      }
      response.sendFile(join(FRONTEND_DIST, 'index.html'))
    })
  }

  return app
}

const app = createApp()

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  const announce = () => {
    console.log(`Copyworthy API listening on http://localhost:${config.server.port}`)
  }
  if (config.server.host) {
    app.listen(config.server.port, config.server.host, announce)
  } else {
    app.listen(config.server.port, announce)
  }
}

export default app
