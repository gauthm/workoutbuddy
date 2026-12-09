import { createServer } from 'node:http'
import { AsyncLocalStorage } from 'node:async_hooks'
import { httpServerHandler } from 'cloudflare:node'
import { DurableObject } from 'cloudflare:workers'
import express from 'express'
import { readSettings } from '../../src/db/settings.js'
import mergeAliasesSql from '../../src/db/mergeCatalogueAliases.sql'
import { createDataRouter } from '../../src/routes/exportImport.js'
import { createProgramsRouter } from '../../src/routes/programs.js'
import { createSessionsRouter } from '../../src/routes/sessions.js'
import { createSetsRouter } from '../../src/routes/sets.js'
import { createHttpApp } from '../../src/httpApp.js'
import { createSqliteAdapter } from './sqlite.js'
import fixture from './.generated/fixture.json' with { type: 'json' }

// Durable Objects reject TEMP tables. Both scratch tables are created and
// dropped inside the import transaction.
const mergeAliases = mergeAliasesSql.replaceAll('CREATE TEMP TABLE', 'CREATE TABLE')
  .split(/;\s*(?=\n|$)/).filter(statement => statement.trim())

export class WorkoutTraining extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    const { storage } = ctx
    const { sql } = storage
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
    const settings = express.Router()
    settings.get('/', (_req, res) => res.json(readSettings(db)))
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
        ['/api/v1/settings', settings],
        ['/api/v1/programs', createProgramsRouter(db)],
        ['/api/v1/sessions', createSessionsRouter(db, () => {})],
        ['/api/v1', createSetsRouter(db)],
        ['/api/v1', createDataRouter(db, {
          backup: () => {},
          listBackups: () => [],
          mergeAliases: database => {
            for (const statement of mergeAliases) database.exec(statement)
          },
        })],
      ],
    })
    this.bridge = httpServerHandler(createServer(api))
  }

  fetch(request) {
    return this.bridge.fetch(request)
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
