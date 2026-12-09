import { test } from 'node:test'
import assert from 'node:assert/strict'
import french from '../../src/locales/fr.json' with { type: 'json' }
import english from '../../src/locales/en.json' with { type: 'json' }
import { message } from '../../src/utils/messages.js'

const placeholders = text => [...text.matchAll(/\{\{(\w+)\}\}/g)].map(match => match[1]).sort()

test('backend dictionaries cover the same messages and interpolation parameters', () => {
  assert.deepEqual(Object.keys(english).sort(), Object.keys(french).sort())
  for (const key of Object.keys(french)) {
    assert.deepEqual(placeholders(english[key]), placeholders(french[key]), key)
  }
})

test('backend messages preserve French by default and support explicit English', () => {
  assert.equal(message('import.unknown_excluded_exercise'), 'Exercice exclu inconnu.')
  assert.equal(message('import.unknown_excluded_exercise', {}, 'en'), 'Unknown excluded exercise.')
  assert.equal(message('import.unknown_excluded_exercise', {}, 'unsupported'), 'Exercice exclu inconnu.')
})

test('message interpolation preserves zero, false, and literal replacement characters', () => {
  const key = 'session.already_started'
  assert.equal(message(key, { sessionId: 0 }), 'Séance 0 déjà en cours.')
  assert.equal(message(key, { sessionId: false }), 'Séance false déjà en cours.')
  assert.equal(message(key, { sessionId: '$&' }, 'en'), 'Session $& already in progress.')
  assert.equal(message(key), 'Séance {{sessionId}} déjà en cours.')
  assert.equal(message('unknown_message'), 'unknown_message')
})
