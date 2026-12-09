import { createServer } from 'node:http'
import { httpServerHandler } from 'cloudflare:node'
import { DurableObject } from 'cloudflare:workers'
import express from 'express'
import { readSettings } from '../../src/db/settings.js'
import { createSessionsRouter } from '../../src/routes/sessions.js'
import { createSetsRouter } from '../../src/routes/sets.js'
import { createHttpApp } from '../../src/httpApp.js'
import { createSqliteAdapter } from './sqlite.js'
import fixture from './.generated/fixture.json' with { type: 'json' }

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

    const db = createSqliteAdapter(storage)
    const settings = express.Router()
    settings.get('/', (_req, res) => res.json(readSettings(db)))
    const api = createHttpApp({
      security: { origin: env.PROBE_ORIGIN, trustProxy: false },
      routes: [
        ['/api/v1/settings', settings],
        ['/api/v1/sessions', createSessionsRouter(db, () => {})],
        ['/api/v1', createSetsRouter(db)],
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
