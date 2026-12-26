require('./register.cjs')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { isTimeZone, zonedDay, addDaysTo, lastEndedWeek, weeklyReport } = require('../src/lib/weeklyReport.ts')

// The week a report is about and its figures (src/lib/weeklyReport.ts), in the reader's time zone wherever it runs.
const word = (input, display = input) => ({ display, input, annotation: '' })
const record = (date, extra = {}) => ({ id: `${date}-${JSON.stringify(extra)}`, date, time: 60, wordCount: 2, accuracy: 100, mistakes: 0, ...extra })
const list = (name, records, words = [word('a'), word('b')]) => ({ id: name, name, createdAt: '2026-09-01', words, records })
// Monday 2026-12-21 to Sunday 2026-12-27.
const WEEK = '2026-12-21'
const report = (lists, week = WEEK, timeZone = 'Asia/Tokyo') => weeklyReport(lists, week, timeZone)

test('a time zone is a name Intl knows', () => {
  assert.equal(isTimeZone('Asia/Tokyo'), true)
  assert.equal(isTimeZone('UTC'), true)
  for (const value of ['Mars/Base', '', 5, null, undefined, 'x'.repeat(101)]) assert.equal(isTimeZone(value), false, String(value))
})

test('a moment is the day of its time zone, and days are added by the calendar', () => {
  assert.equal(zonedDay(new Date('2026-12-31T15:00:00Z'), 'Asia/Tokyo'), '2027-01-01')
  assert.equal(zonedDay(new Date('2026-12-31T15:00:00Z'), 'America/New_York'), '2026-12-31')
  assert.equal(addDaysTo('2026-12-28', 7), '2027-01-04')
  assert.equal(addDaysTo('2026-03-02', -7), '2026-02-23')
})

test('the latest week that has ended depends on where the reader is', () => {
  assert.equal(lastEndedWeek(new Date('2026-12-27T22:00:00Z'), 'Asia/Tokyo'), '2026-12-21') // Monday 7:00
  assert.equal(lastEndedWeek(new Date('2026-12-27T22:00:00Z'), 'America/New_York'), '2026-12-14') // still Sunday
  assert.equal(lastEndedWeek(new Date('2026-12-28T22:00:00Z'), 'America/New_York'), '2026-12-21')
  assert.equal(lastEndedWeek(new Date('2027-01-04T12:00:00Z'), 'UTC'), '2026-12-28')
})

test('a record belongs to its own day in the week the clocks change', () => {
  const inWeek = record('2026-03-09T03:30:00Z') // Sunday 23:30 in New York, on the first day of summer time
  const after = record('2026-03-09T04:30:00Z') // Monday 0:30
  const result = report([list('a', [inWeek, after])], '2026-03-02', 'America/New_York')
  assert.equal(result.count, 1)
  assert.deepEqual(result.daySeconds, [0, 0, 0, 0, 0, 0, 60])
})

test('a week over the new year has seven days', () => {
  const result = report([list('a', [record('2026-12-27T15:00:00Z'), record('2027-01-03T14:59:00Z')])], '2026-12-28')
  assert.deepEqual(result.daySeconds, [60, 0, 0, 0, 0, 0, 60])
})

test('a week without practice has no report', () => {
  assert.equal(report([]), null)
  assert.equal(report([list('a', [record('2026-12-20T14:00:00Z')])]), null)
})

test('the totals stand beside those of the whole week before', () => {
  const result = report([list('a', [
    record('2026-12-21T01:00:00Z', { time: 30, accuracy: 90 }), record('2026-12-21T02:00:00Z', { time: 30, accuracy: 100 }), record('2026-12-23T01:00:00Z', { time: 40, accuracy: 95 }),
    record('2026-12-20T14:00:00Z', { time: 25, accuracy: 80 }),
  ])])
  assert.equal(result.week, WEEK)
  assert.deepEqual([result.count, result.seconds, result.days, result.accuracy], [3, 100, 2, 95])
  assert.deepEqual(result.previous, { count: 1, seconds: 25, days: 1, accuracy: 80 })
})

test('there is nothing to compare with when the week before had no practice', () => {
  assert.equal(report([list('a', [record('2026-12-21T01:00:00Z')])]).previous, null)
})

test('recall and handwriting count as practice, but not for the accuracy', () => {
  const others = [record('2026-12-21T01:00:00Z', { mode: 'recall', accuracy: 10 }), record('2026-12-22T01:00:00Z', { mode: 'writing', accuracy: 20 })]
  const alone = report([list('a', others)])
  assert.deepEqual([alone.count, alone.seconds, alone.days, alone.accuracy], [2, 120, 2, null])
  assert.equal(report([list('a', [...others, record('2026-12-21T03:00:00Z', { accuracy: 98 })])]).accuracy, 98)
})

test('the three lists practised most come first, in their order when equal', () => {
  const runs = count => Array.from({ length: count }, (_, n) => record(`2026-12-22T0${n}:00:00Z`))
  assert.deepEqual(report([list('one', runs(1)), list('two', runs(2)), list('four', runs(4)), list('two again', runs(2)), list('none', [])]).lists,
    [{ name: 'four', count: 4 }, { name: 'two', count: 2 }, { name: 'two again', count: 2 }])
})

test('the five words missed most are those still in their list, handwriting left out', () => {
  const missed = (...items) => items.map(([text, count]) => ({ word: text, count }))
  const words = ['a', 'b', 'c', 'd', 'e', 'f'].map(input => word(input))
  const result = report([
    list('one', [
      record('2026-12-21T01:00:00Z', { missed: missed(['a', 1], ['b', 2], ['gone', 9]) }),
      record('2026-12-22T01:00:00Z', { mode: 'recall', missed: missed(['a', 4], ['c', 3], ['d', 1], ['e', 1], ['f', 1]) }),
      record('2026-12-23T01:00:00Z', { mode: 'writing', missed: missed(['f', 50]) }),
      record('2026-12-20T01:00:00Z', { missed: missed(['f', 50]) }),
    ], words),
    list('two', [record('2026-12-21T05:00:00Z', { missed: missed(['a', 2]) })], [word('a', 'first\n  second')]),
  ])
  assert.deepEqual(result.words, [{ text: 'a', count: 5 }, { text: 'c', count: 3 }, { text: 'b', count: 2 }, { text: 'first second', count: 2 }, { text: 'd', count: 1 }])
})
