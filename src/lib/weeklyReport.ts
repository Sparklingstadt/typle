import { accuracies, average, recordMode, recordsOfMode } from './records'
import type { SavedWordList } from './wordLists'

// The figures of the weekly report mail. The server works them out for readers anywhere, so a day here is a date text
// (YYYY-MM-DD) of the reader's time zone, never a moment of the server's clock (as in dates.ts): a week is seven dates,
// whatever the clocks do in it, and is named by its Monday.

type StoredRecord = SavedWordList['records'][number]

const MAX_TIME_ZONE = 100
const TOP_LISTS = 3
const TOP_WORDS = 5

/** Building a formatter is costly and a report asks for the day of thousands of records, so each zone's is made once. */
const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(timeZone: string) {
  let format = formatters.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, calendar: 'gregory', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit' })
    formatters.set(timeZone, format)
  }
  return format
}

/** Whether value names a time zone that Intl knows. */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > MAX_TIME_ZONE) return false
  try { formatter(value); return true } catch { return false }
}

/** The date at that moment in timeZone, as YYYY-MM-DD. */
export function zonedDay(at: Date, timeZone: string): string {
  const parts = Object.fromEntries(formatter(timeZone).formatToParts(at).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

/** The date days after day (before it when negative). */
export function addDaysTo(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** The Monday of the latest week that is over in timeZone. */
export function lastEndedWeek(now: Date, timeZone: string): string {
  const today = zonedDay(now, timeZone)
  const sinceMonday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
  return addDaysTo(today, -sinceMonday - 7)
}

/** accuracy is the average of the normal typing runs, as on the home screen; null when there were none. */
export type WeekTotals = { count: number, seconds: number, days: number, accuracy: number | null }

export type WeeklyReport = WeekTotals & {
  /** The Monday the week starts on. */
  week: string,
  /** The week before, whole; null when nothing was practised in it. */
  previous: WeekTotals | null,
  /** The seconds practised on each day, Monday first. */
  daySeconds: number[],
  /** The lists with the most runs. */
  lists: { name: string, count: number }[],
  /** The words with the most mistakes. */
  words: { text: string, count: number }[],
}

const secondsOf = (records: StoredRecord[]) => records.reduce((total, record) => total + record.time, 0)

function totals(days: StoredRecord[][]): WeekTotals {
  const records = days.flat()
  const values = accuracies(recordsOfMode(records, 'normal'))
  return { count: records.length, seconds: secondsOf(records), days: days.filter(day => day.length).length, accuracy: values.length ? average(values) : null }
}

/** The mistakes of the week in the words list still has, by their text on one line. Handwriting has none to count. */
function missedIn(list: SavedWordList, records: StoredRecord[]) {
  const counts = new Map<string, number>()
  for (const record of records) {
    if (recordMode(record) === 'writing') continue
    for (const { word, count } of record.missed ?? []) counts.set(word, (counts.get(word) ?? 0) + count)
  }
  return [...counts].flatMap(([input, count]) => {
    const word = list.words.find(item => item.input === input)
    return word ? [{ text: word.display.replace(/\s*\n\s*/g, ' ').trim(), count }] : []
  })
}

/** The report of the week that starts on the Monday week, or null when nothing was practised in it. */
export function weeklyReport(lists: SavedWordList[], week: string, timeZone: string): WeeklyReport | null {
  const dayOf = new Map(lists.flatMap(list => list.records).map(record => [record, zonedDay(new Date(record.date), timeZone)]))
  const daysFrom = (monday: string) => Array.from({ length: 7 }, (_, n) => addDaysTo(monday, n))
  const split = (monday: string) => daysFrom(monday).map(day => [...dayOf].flatMap(([record, on]) => on === day ? [record] : []))
  const days = split(week)
  if (!days.some(day => day.length)) return null
  const previous = totals(split(addDaysTo(week, -7)))
  const inWeek = new Set(days.flat())
  const practised = lists.map(list => ({ list, records: list.records.filter(record => inWeek.has(record)) })).filter(({ records }) => records.length)
  const most = (a: { count: number }, b: { count: number }) => b.count - a.count
  return {
    ...totals(days),
    week,
    previous: previous.count ? previous : null,
    daySeconds: days.map(secondsOf),
    lists: practised.map(({ list, records }) => ({ name: list.name, count: records.length })).sort(most).slice(0, TOP_LISTS),
    words: practised.flatMap(({ list, records }) => missedIn(list, records)).sort(most).slice(0, TOP_WORDS),
  }
}
