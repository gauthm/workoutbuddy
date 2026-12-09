import process from 'node:process'

let zonedFormatter
let formattedTimeZone

export function localIsoDate(date = new Date()) {
  const timeZone = process.env.WORKOUTBUDDY_TIME_ZONE?.trim()
  if (timeZone) {
    if (timeZone !== formattedTimeZone) {
      zonedFormatter = new Intl.DateTimeFormat('en', {
        timeZone, calendar: 'iso8601', numberingSystem: 'latn',
        year: 'numeric', month: '2-digit', day: '2-digit'
      })
      formattedTimeZone = timeZone
    }
    const parts = zonedFormatter.formatToParts(date)
    const year = parts.find(part => part.type === 'year').value.padStart(4, '0')
    const month = parts.find(part => part.type === 'month').value
    const day = parts.find(part => part.type === 'day').value
    return `${year}-${month}-${day}`
  }
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
}

export function parseUtcTimestamp(value) {
  if (typeof value !== 'string') return NaN
  const normalized = value.replace(' ', 'T')
  return Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized) ? normalized : normalized + 'Z')
}

export function localIsoDateFromTimestamp(value) {
  const instant = parseUtcTimestamp(value)
  return Number.isFinite(instant) ? localIsoDate(new Date(instant)) : null
}
