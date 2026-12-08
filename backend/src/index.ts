/**
 * Copyworthy API server.
 *
 * Routes:
 *   GET /api/health
 *   GET /api/report/:address
 *   GET /api/leaderboard?sort=score|pnl
 *   GET /api/examples
 *
 * Errors always come back as `{ error, code }`. Invalid addresses are 400,
 * unknown wallets 404, and upstream failures 502.
 */

import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import express, { type NextFunction, type Request, type Response } from 'express'
import { config } from './config.ts'
import { isSolanaAddress, normalizeSolanaAddress, SOLANA_ADDRESS_HINT } from './lib/solana.ts'
import { SqliteCache } from './lib/sqlite-cache.ts'
import { WalletNotFoundError } from './report.ts'
import { ReportService } from './service.ts'
import { VelocityClient, VelocityError } from './velocity/client.ts'
import type { CacheStore } from './lib/cache.ts'
import type { SortKey } from './types.ts'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const FRONTEND_DIST = resolve(HERE, '../../frontend/dist')

export interface AppOptions {
  client?: VelocityClient
  cache?: CacheStore
  service?: ReportService
  now?: () => Date
}

function sendError(
  response: Response,
  status: number,
  error: string,
  code: string,
): void {
  response.status(status).json({ error, code })
}

export function createApp(options: AppOptions = {}): express.Express {
  const cache = options.cache ?? new SqliteCache(config.cache.dbPath)
  const client = options.client ?? new VelocityClient({ cache })
  const service =
    options.service ??
    new ReportService(client, cache, { now: options.now })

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

  app.get('/api/report/:address', async (request, response) => {
    const address = normalizeSolanaAddress(request.params.address ?? '')
    if (!isSolanaAddress(address)) {
      sendError(response, 400, `Invalid Solana address. ${SOLANA_ADDRESS_HINT}`, 'INVALID_ADDRESS')
      return
    }

    const report = await service.getReport(address)
    response.setHeader('cache-control', 'public, max-age=60')
    response.json(report)
  })

  app.get('/api/leaderboard', async (request, response) => {
    const raw = request.query.sort
    const sort: SortKey = raw === 'pnl' ? 'pnl' : 'score'
    if (raw !== undefined && raw !== 'score' && raw !== 'pnl') {
      sendError(response, 400, 'sort must be "score" or "pnl"', 'INVALID_SORT')
      return
    }

    const leaderboard = await service.getLeaderboard(sort)
    response.setHeader('cache-control', 'public, max-age=60')
    response.json(leaderboard)
  })

  app.get('/api/examples', async (_request, response) => {
    const examples = await service.getExamples()
    response.setHeader('cache-control', 'public, max-age=300')
    response.json(examples)
  })

  app.use('/api', (_request, response) => {
    sendError(response, 404, 'Not found', 'NOT_FOUND')
  })

  app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    if (response.headersSent) return

    if (error instanceof WalletNotFoundError) {
      sendError(response, 404, 'No Velocity account was found for that wallet.', 'WALLET_NOT_FOUND')
      return
    }
    if (error instanceof VelocityError && error.status === 404) {
      sendError(response, 404, 'No Velocity account was found for that wallet.', 'WALLET_NOT_FOUND')
      return
    }
    if (error instanceof VelocityError) {
      sendError(
        response,
        502,
        'Velocity could not be reached. Try again shortly.',
        'UPSTREAM_ERROR',
      )
      return
    }

    console.error(error)
    sendError(response, 502, 'The request could not be completed.', 'UPSTREAM_ERROR')
  })

  if (existsSync(FRONTEND_DIST)) {
    app.use(express.static(FRONTEND_DIST))
    app.get(/.*/, (request, response) => {
      if (request.path.startsWith('/api/')) {
        sendError(response, 404, 'Not found', 'NOT_FOUND')
        return
      }
      response.sendFile(join(FRONTEND_DIST, 'index.html'))
    })
  }

  return app
}

const isMain =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  const app = createApp()
  const announce = () => {
    console.log(`Copyworthy API listening on http://localhost:${config.server.port}`)
  }
  if (config.server.host) {
    app.listen(config.server.port, config.server.host, announce)
  } else {
    app.listen(config.server.port, announce)
  }
}

export default createApp
