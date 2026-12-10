import { createServer } from 'node:http'
import { AsyncLocalStorage } from 'node:async_hooks'
import { httpServerHandler } from 'cloudflare:node'
import { DurableObject } from 'cloudflare:workers'
import express from 'express'
import { createApiRoutes } from '../../src/apiRoutes.js'
import { createHttpApp } from '../../src/httpApp.js'
import { localIsoDate } from '../../src/services/date.js'
import { createSqliteAdapter } from './sqlite.js'
import { createDataOperations, scheduleStoredRestore } from '../cloudflare/storage.js'
import fixture from './.generated/fixture.json' with { type: 'json' }

export class WorkoutTraining extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    const { storage } = ctx
    const { sql } = storage
    this.dataOperations = createDataOperations(storage)
    if (!sql.exec("SELECT 1 FROM sqlite_schema WHERE name = 'prototype_fixture'").toArray().length) {
      storage.transactionSync(() => {
        for (const statement of fixture.schema) sql.exec(statement).toArray()
        for (const [statement, ...parameters] of fixture.rows) sql.exec(statement, ...parameters).toArray()
        sql.exec('CREATE TABLE prototype_fixture (ready INTEGER)').toArray()
      })
    }

    const requestMetrics = new AsyncLocalStorage()
    const db = createSqliteAdapter(storage, (rowsRead, rowsWritten) => {
      const metrics = requestMetrics.getStore()
      if (!metrics) return
      metrics.rowsRead += rowsRead
      metrics.rowsWritten += rowsWritten
    })
    const metrics = express.Router()
    metrics.use((req, res, next) => {
      const counters = { rowsRead: 0, rowsWritten: 0 }
      const json = res.json.bind(res)
      res.json = body => {
        res.set('X-Prototype-Rows-Read', String(counters.rowsRead))
        res.set('X-Prototype-Rows-Written', String(counters.rowsWritten))
        return json(body)
      }
      requestMetrics.run(counters, next)
    })
    const api = createHttpApp({
      security: { origin: env.PROBE_ORIGIN, trustProxy: false },
      routes: [
        ['/api/v1', metrics],
        ...createApiRoutes(db, env.PROBE_NAMED_BACKUPS === '1' ? this.dataOperations : {
          ...this.dataOperations,
          backup: () => {},
          listBackups: () => [],
        }),
      ],
    })
    this.bridge = httpServerHandler(createServer(api))
  }

  fetch(request) {
    const { pathname, searchParams } = new URL(request.url)
    if (pathname === '/api/probe/calendar-date' && request.method === 'GET') {
      const date = new Date(searchParams.get('instant') || NaN)
      if (!Number.isFinite(date.getTime())) return Response.json({ error: 'INVALID_DATE' }, { status: 400 })
      return Response.json({ date: localIsoDate(date) }, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (pathname === '/api/probe/bookmark' && request.method === 'GET') {
      return this.ctx.storage.getCurrentBookmark()
        .then(bookmark => Response.json({ bookmark }, { headers: { 'Cache-Control': 'no-store' } }))
    }
    if (pathname === '/api/probe/restore' && request.method === 'POST') {
      return this.restore(request)
    }
    return this.bridge.fetch(request)
  }

  async restore(request) {
    if (request.headers.get('origin') !== this.env.PROBE_ORIGIN) {
      return Response.json({ error: 'CROSS_ORIGIN_FORBIDDEN' }, { status: 403 })
    }
    const { bookmark, name } = await request.json()
    if (this.env.PROBE_NAMED_BACKUPS === '1' && typeof name === 'string') {
      if (!await scheduleStoredRestore(this.ctx.storage, this.dataOperations, name)) {
        return Response.json({ error: 'BACKUP_NOT_FOUND' }, { status: 404 })
      }
      this.ctx.abort()
    }
    if (typeof bookmark !== 'string' || !/^[a-f0-9-]{20,128}$/.test(bookmark)) {
      return Response.json({ error: 'INVALID_BOOKMARK' }, { status: 400 })
    }
    await this.ctx.storage.onNextSessionRestoreBookmark(bookmark)
    // Aborting intentionally disconnects this request. A fresh request observes
    // the restored state after the object restarts.
    this.ctx.abort()
  }
}

export default {
  fetch(request, env) {
    if (!env.PROBE_KEY || request.headers.get('authorization') !== `Bearer ${env.PROBE_KEY}`) {
      return Response.json({ error: 'NOT_FOUND' }, { status: 404 })
    }
    return env.TRAINING.getByName('synthetic-workout').fetch(request)
  },
}
