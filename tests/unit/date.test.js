import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isoDate, parseUtcTimestamp } from '../../public/js/utils/date.js'
import { localIsoDate, localIsoDateFromTimestamp } from '../../src/services/date.js'

test('isoDate preserves the local day at midnight without UTC conversion', () => {
  assert.equal(isoDate(new Date(2026, 9, 13, 0, 30)), '2026-10-13')
  assert.equal(isoDate(new Date(2026, 0, 1, 0, 30)), '2026-01-01')
  assert.equal(isoDate(new Date(2026, 11, 31, 23, 30)), '2026-12-31')
})

test('SQLite and ISO timestamps preserve the same instant',()=>{
  const expected=Date.parse('2026-10-13T12:30:00Z')
  assert.equal(parseUtcTimestamp('2026-10-13 12:30:00'),expected)
  assert.equal(parseUtcTimestamp('2026-10-13T12:30:00Z'),expected)
  assert.equal(parseUtcTimestamp('2026-10-13T14:30:00+02:00'),expected)
})

test('calendar dates use the host zone or an explicit IANA zone with DST', () => {
  const previousHostZone = process.env.TZ
  const previousAppZone = process.env.WORKOUTBUDDY_TIME_ZONE
  try {
    delete process.env.WORKOUTBUDDY_TIME_ZONE
    process.env.TZ = 'Europe/Paris'
    assert.equal(localIsoDate(new Date('2026-07-12T22:30:00Z')), '2026-07-13')
    process.env.TZ = 'UTC'
    assert.equal(localIsoDate(new Date('2026-07-12T22:30:00Z')), '2026-07-12')

    process.env.WORKOUTBUDDY_TIME_ZONE = 'Europe/Paris'
    assert.equal(localIsoDateFromTimestamp('2026-03-28 23:00:00'), '2026-03-29')
    assert.equal(localIsoDateFromTimestamp('2026-03-29 21:59:59'), '2026-03-29')
    assert.equal(localIsoDateFromTimestamp('2026-03-29 22:00:00'), '2026-03-30')
    assert.equal(localIsoDateFromTimestamp('2026-10-25 22:59:59'), '2026-10-25')
    assert.equal(localIsoDateFromTimestamp('2026-10-26T00:00:00+01:00'), '2026-10-26')
    assert.equal(localIsoDateFromTimestamp('invalid'), null)

    process.env.WORKOUTBUDDY_TIME_ZONE = 'America/New_York'
    assert.equal(localIsoDateFromTimestamp('2026-03-30 02:00:00'), '2026-03-29')
  } finally {
    if (previousHostZone === undefined) delete process.env.TZ
    else process.env.TZ = previousHostZone
    if (previousAppZone === undefined) delete process.env.WORKOUTBUDDY_TIME_ZONE
    else process.env.WORKOUTBUDDY_TIME_ZONE = previousAppZone
  }
})
