// Match quoted text, identifiers and comments before looking for bind parameters.
const SQL_TOKENS = /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]|[a-zA-Z_\u0080-\uFFFF][\w$\u0080-\uFFFF]*|(\?\d*|[@:$][\w$\u0080-\uFFFF]+(?:::[\w$\u0080-\uFFFF]*)*(?:\([^\s)]*\))?)/g

function parameterSlots(query) {
  const slots = []
  const named = new Map()
  for (const [, parameter] of query.matchAll(SQL_TOKENS)) {
    if (!parameter) continue
    if (parameter === '?') {
      slots.push(null)
    } else if (parameter.startsWith('?')) {
      const index = Number(parameter.slice(1)) - 1
      if (!Number.isSafeInteger(index) || index < 0 || index >= 32766) {
        throw new RangeError('Invalid SQLite parameter index')
      }
      if (!Object.hasOwn(slots, index)) slots[index] = null
    } else if (!named.has(parameter)) {
      named.set(parameter, slots.length)
      slots.push(parameter)
    }
  }
  return slots
}

function bind(slots, args) {
  const positional = []
  let named = {}
  for (const arg of args) {
    if (Array.isArray(arg)) positional.push(...arg)
    else if (arg && [Object.prototype, null].includes(Object.getPrototypeOf(arg))) named = arg
    else positional.push(arg)
  }

  let index = 0
  const bindings = Array.from(slots, (slot, offset) => {
    if (!Object.hasOwn(slots, offset)) return null
    if (slot === null) {
      if (index >= positional.length) throw new RangeError('Too few SQLite parameters')
      return positional[index++] ?? null
    }
    const key = Object.hasOwn(named, slot) ? slot : slot.slice(1)
    if (!Object.hasOwn(named, key)) throw new RangeError(`Missing SQLite parameter ${slot}`)
    return named[key] ?? null
  })
  if (index < positional.length) throw new RangeError('Too many SQLite parameters')
  return bindings
}

export function createSqliteAdapter(storage, onQuery = () => {}) {
  const { sql } = storage
  function read(query, bindings, consume) {
    const cursor = sql.exec(query, ...bindings)
    const result = consume(cursor)
    onQuery(cursor.rowsRead, cursor.rowsWritten)
    return result
  }

  return {
    // This prototype's prepared statements take one application query at a time.
    // Call storage.sql.exec() directly for schema and seed scripts.
    prepare(query) {
      const slots = parameterSlots(query)
      const execute = (args, consume) => read(query, bind(slots, args), consume)
      return {
        get(...args) {
          return execute(args, cursor => cursor.next().value)
        },
        all(...args) {
          return execute(args, cursor => cursor.toArray())
        },
        run(...args) {
          const before = sql.exec('SELECT total_changes() AS count').one().count
          execute(args, cursor => {
            for (const _row of cursor) {
              // Step through any RETURNING rows before reading connection metadata.
            }
          })
          const { lastInsertRowid, changes, total } = sql.exec(
            'SELECT last_insert_rowid() AS lastInsertRowid, changes() AS changes, total_changes() AS total'
          ).one()
          return { lastInsertRowid, changes: total === before ? 0 : changes }
        },
      }
    },

    exec(query) {
      read(query, [], cursor => {
        for (const _row of cursor) {
          // Consume the cursor before recording query metrics.
        }
      })
    },

    transaction(callback) {
      const run = function (...args) {
        // Nested transactionSync calls provide separate rollback boundaries.
        return storage.transactionSync(() => {
          const result = callback.apply(this, args)
          if (typeof result?.then === 'function') {
            throw new TypeError('SQLite transaction callbacks must be synchronous')
          }
          return result
        })
      }
      // The object has its own SQLite connection and the callback cannot yield.
      run.immediate = run
      return run
    },
  }
}
