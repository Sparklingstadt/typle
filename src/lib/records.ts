import { AppError } from "./appError"
import baseFormat from "../messages/ja/format.json"
import { DEFAULT_DEVICE_ID, defaultDevice, isDevice, type PracticeDevice } from "./devices"
import type { SavedWordList } from "./wordLists"
import { sessionResult, TypingSession } from "./typing"
import { MAX_WORD_TEXT } from "./wordDraft"

export type TimeUnit = "hours" | "minutes" | "seconds"

export type PracticeRecord = {
  id: string
  time: number
  date: string
  mistakes: number
  accuracy: number
  device?: PracticeDevice
  wordCount: number
  /** Only runs practised in recall mode or by handwriting carry it; a normal typing run has no `mode` key. */
  mode?: 'recall' | 'writing'
  /** The words that went wrong in the run, most mistakes first; left out when none did (and in runs saved before v2.42.0). */
  missed?: MissedWord[]
}

/**
 * A word that went wrong in a run, by the characters to type (`input`): the list may be edited or reordered later, so
 * the word is matched by its text, not its place. `count` is its mistakes, at least 1 (a revealed or skipped word with no
 * wrong key counts once).
 */
export type MissedWord = { word: string; count: number }

/** The most words a record keeps as missed, so that 10000 records of a list stay small. */
export const MAX_MISSED_WORDS = 20

/** The most words a review of a list's weak words keeps as missed: every word its WEAK_RUNS runs can name (src/lib/dashboard.ts). */
export const MAX_WEAK_REVIEW_MISSED = 200

/**
 * Whether `value` is a record's `missed`: up to `limit` words (MAX_MISSED_WORDS for a record), each a non-empty text no
 * longer than a list's words (MAX_WORD_TEXT) and a count of 1 or more.
 */
export function isMissedWords(value: unknown, limit = MAX_MISSED_WORDS): value is MissedWord[] {
  return Array.isArray(value) && value.length <= limit && value.every(item => item !== null && typeof item === 'object' &&
    Object.keys(item).every(key => key === 'word' || key === 'count') &&
    typeof item.word === 'string' && item.word.length > 0 && item.word.length <= MAX_WORD_TEXT &&
    Number.isSafeInteger(item.count) && item.count >= 1)
}

/** The missed words of a finished run, to save with its record: most mistakes first, at most `limit`. */
export function missedWords(session: TypingSession, words: { input: string }[], limit = MAX_MISSED_WORDS): MissedWord[] {
  const counts = new Map<string, number>()
  for (const mistake of session.wordMistakes ?? []) {
    const word = words[mistake.index]?.input
    if (word) counts.set(word, (counts.get(word) ?? 0) + Math.max(1, mistake.count))
  }
  return [...counts].map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count).slice(0, limit)
}

/**
 * The last finished practice of a list's weak words alone (/play?list=<id>&review=weak): when it finished and the words
 * that went wrong in it, left out when none did. It is kept on the list, not as a record, so it counts for no best,
 * ranking or statistic. The weak words start again from it: a word typed right in it is weak no longer (`weakWords` in
 * src/lib/dashboard.ts).
 */
export type WeakReview = { date: string; missed?: MissedWord[] }

/** Whether `value` is a list's `weakReview`: a date that can be read, and up to MAX_WEAK_REVIEW_MISSED missed words. */
export function isWeakReview(value: unknown): value is WeakReview {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const { date, missed } = value as { date?: unknown; missed?: unknown }
  return Object.keys(value).every(key => key === 'date' || key === 'missed') && typeof date === 'string' && Number.isFinite(Date.parse(date)) &&
    (missed === undefined || isMissedWords(missed, MAX_WEAK_REVIEW_MISSED))
}

/** The weak review a finished practice of a list's weak words leaves on the list. */
export function weakReviewOf(session: TypingSession, words: { input: string }[]): WeakReview {
  if (session.finishedAt === null) throw new AppError('practiceIncomplete')
  const missed = missedWords(session, words, MAX_WEAK_REVIEW_MISSED)
  return { date: new Date(session.finishedAt).toISOString(), ...(missed.length ? { missed } : {}) }
}

/** The lists with the weak review of the list `listId`; unchanged when the list is gone. */
export function setWeakReview<T extends { id: string }>(lists: T[], listId: string, review: WeakReview): T[] {
  return lists.map(list => list.id === listId ? { ...list, weakReview: review } : list)
}

/** How a run was practised: normal typing (no `mode`), recall (typed from memory) or writing (Typle Handwriting). */
export type PracticeMode = 'normal' | 'recall' | 'writing'

export const PRACTICE_MODES: readonly PracticeMode[] = ['normal', 'recall', 'writing']

export function recordMode(record: { mode?: string }): PracticeMode {
  return record.mode === 'recall' || record.mode === 'writing' ? record.mode : 'normal'
}

export function recordsOfMode<T extends { mode?: string }>(records: T[], mode: PracticeMode): T[] {
  return records.filter(record => recordMode(record) === mode)
}

export function makeRecord(session: TypingSession, words: { input: string }[], id: string, device?: PracticeDevice, mode: PracticeMode = 'normal'): PracticeRecord {
  if (session.finishedAt === null || session.startedAt === null) throw new AppError('practiceIncomplete')
  const missed = missedWords(session, words)
  return { ...(device ? { device: { ...device } } : {}), ...(mode !== 'normal' ? { mode } : {}), ...sessionResult(session), id, wordCount: words.length,
    date: new Date(session.finishedAt).toISOString(), ...(missed.length ? { missed } : {}) }
}

export const MAX_RECORDS = 10000
export const MAX_RECORD_ID = 100
// The built-in device's name in the app's base language, as the server saves it (the Go backend's defaultDeviceName until v2.46.11);
// screens show it by its id.
const DEFAULT_DEVICE_NAME = baseFormat.defaultDevice

/** A practice run to add, as the app sends it to /api/workspace/records. The device is either given as it was when the run was practised (`device`,
 * which the app sends, so the record keeps that name though the device is renamed or deleted meanwhile) or named by
 * its id (`deviceId`) and saved as it is registered then. */
export type RecordInput = PracticeRecord & { deviceId?: string }

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const integer = (value: unknown, min: number) => finite(value) && Number.isSafeInteger(value) && value >= min

/**
 * Adds a run to a list, as workspace.AddRecord does in Go for the account's workspace (the guest's follows the same
 * rules, see tests/fixtures/records). A run with the id of one the list already has is not added again: that saved
 * record is returned with `added` false, so it can be sent again safely.
 */
export function addRecord<T extends { lists: SavedWordList[]; devices: PracticeDevice[] }>(document: T, listId: string, input: RecordInput):
  { document: T; record: StoredRecord; added: boolean } {
  const list = document.lists.find(item => item.id === listId)
  if (!list) throw new AppError('recordListDeleted')
  const date = typeof input.date === 'string' ? new Date(Date.parse(input.date)) : null
  const year = date?.getUTCFullYear() ?? NaN
  if (!finite(input.time) || input.time < 0 || !finite(input.accuracy) || input.accuracy < 0 || input.accuracy > 100 ||
    !(year >= 0 && year <= 9999) || !integer(input.mistakes, 0) || (input.wordCount !== undefined && !integer(input.wordCount, 1)) ||
    (input.mode !== undefined && input.mode !== 'recall' && input.mode !== 'writing') || typeof input.id !== 'string' || input.id.length > MAX_RECORD_ID || !/^[A-Za-z0-9_-]+$/.test(input.id) ||
    (input.missed != null && !isMissedWords(input.missed))) throw new AppError('invalidRecord')
  const saved = list.records.find(item => item.id === input.id)
  if (saved) return { document, record: saved, added: false }
  if (list.records.length >= MAX_RECORDS) throw new AppError('recordLimit')
  let device: PracticeDevice | undefined
  if (input.device !== undefined) {
    if (input.deviceId !== undefined || !isDevice(input.device)) throw new AppError('invalidRecord')
    device = { id: input.device.id, name: input.device.name, layout: input.device.layout }
  } else if (input.deviceId !== undefined) {
    device = input.deviceId === DEFAULT_DEVICE_ID ? defaultDevice(DEFAULT_DEVICE_NAME) : document.devices.find(item => item.id === input.deviceId)
    if (!device) throw new AppError('deviceNotFound')
  }
  const record: PracticeRecord = { id: input.id, time: input.time, date: date!.toISOString(), mistakes: input.mistakes,
    accuracy: input.accuracy, wordCount: input.wordCount ?? list.words.length, ...(input.mode !== undefined ? { mode: input.mode } : {}), ...(device ? { device: { ...device } } : {}),
    // An empty list of missed words is the same as none, and is not kept.
    ...(input.missed?.length ? { missed: input.missed.map(({ word, count }) => ({ word, count })) } : {}) }
  const lists = document.lists.map(item => item === list ? { ...item, records: [...item.records, record] } : item)
  return { document: { ...document, lists }, record, added: true }
}

type StoredRecord = SavedWordList['records'][number]

/**
 * Deletes a run from a list, as workspace.DeleteRecord does in Go for the account's workspace. A run, or a list, that
 * is already gone is not an error: `deleted` is false and nothing changes, so it can be sent again safely.
 */
export function deleteRecord<T extends { lists: SavedWordList[] }>(document: T, listId: string, recordId: string): { document: T; deleted: boolean } {
  const list = document.lists.find(item => item.id === listId)
  if (!recordId || !list?.records.some(item => item.id === recordId)) return { document, deleted: false }
  const lists = document.lists.map(item => item === list ? { ...item, records: item.records.filter(record => record.id !== recordId) } : item)
  return { document: { ...document, lists }, deleted: true }
}

export function recentRecords(lists: SavedWordList[]) {
  return lists.flatMap(list => list.records.map((record, index) => ({ list, record, index })))
    .sort((a, b) => Date.parse(b.record.date) - Date.parse(a.record.date))
}

/** Whether the run just saved is the only record of any list: the reader's first practice. */
export function isFirstRecord(lists: Pick<SavedWordList, 'records'>[], recordId: string | undefined, saved: boolean): boolean {
  if (!saved || !recordId) return false
  const records = lists.flatMap(list => list.records)
  return records.length === 1 && records[0].id === recordId
}

/** The time of the newest of the records, in milliseconds, or null without a record. Dates that do not parse are skipped. */
export function lastPracticedAt(records: Pick<StoredRecord, 'date'>[]): number | null {
  const dates = records.map(record => Date.parse(record.date)).filter(Number.isFinite)
  return dates.length ? Math.max(...dates) : null
}

export function average(values: number[]) { return values.reduce((total, value) => total + value, 0) / values.length }
export function accuracies(records: StoredRecord[]) { return records.flatMap(record => record.accuracy === undefined ? [] : [record.accuracy]) }

// For choosing a list to practise: lists practised most recently first, then the rest in their saved order.
export function byRecentPractice<T extends Pick<SavedWordList, 'records'>>(lists: T[]) {
  return lists.map((list, index) => ({ list, index, last: lastPracticedAt(list.records) ?? -Infinity }))
    .sort((a, b) => (b.last === a.last ? 0 : b.last > a.last ? 1 : -1) || a.index - b.index)
    .map(item => item.list)
}

// accuracy: the higher accuracy wins and time breaks ties (records without accuracy come last). speed: the reverse.
export type RankOrder = 'accuracy' | 'speed'

export function rankRecords(records: StoredRecord[], order: RankOrder = 'accuracy') {
  return [...records].sort(order === 'accuracy'
    ? (a, b) => (b.accuracy ?? -1) - (a.accuracy ?? -1) || a.time - b.time
    : (a, b) => a.time - b.time || (b.accuracy ?? -1) - (a.accuracy ?? -1))
}

export function bestRecords(records: StoredRecord[], limit = 5, order: RankOrder = 'accuracy') {
  return rankRecords(records, order).slice(0, limit)
}

export type RunComparison = { rank: number } & ({ kind: 'firstAtCount' | 'firstForList' } | { kind: 'best'; difference: number } | { kind: 'behind'; previous: StoredRecord })

/**
 * How a finished run compares with the list's other runs, for the practice result. Ranks use the same order as the best
 * records (accuracy first, then time), so only rank 1 is shown as an improvement. Like ベスト記録, only runs at this
 * word count are compared: a run from before the list was edited is a different task. Only runs of the practised mode
 * are compared, so a recall or handwriting run is never measured against normal runs. The run has a rank only once it
 * is saved.
 */
export function compareRun(record: PracticeRecord | null, allRecords: StoredRecord[], wordCount: number, saved: boolean, mode: PracticeMode): RunComparison {
  const records = recordsOfMode(allRecords, mode)
  const ranked = bestRecords(records.filter(item => item.wordCount === wordCount), Infinity)
  const rank = record && saved ? ranked.findIndex(item => item.id === record.id) + 1 : 0
  const previous = ranked.find(item => item.id !== record?.id)
  if (!previous) return { rank, kind: records.some(item => item.id !== record?.id) ? 'firstAtCount' : 'firstForList' }
  if (rank === 1 && record) return { rank, kind: 'best', difference: record.time - previous.time }
  return { rank, kind: 'behind', previous }
}

// Editing a list changes the task, so only runs at its current word count are compared. Records without a word
// count predate that field and cannot be matched. With no matching run, every record is compared instead. Only
// records of the given mode are compared: normal, recall and writing runs are never ranked together.
export function comparableRecords(list: Pick<SavedWordList, 'words' | 'records'>, records: StoredRecord[] = list.records, mode: PracticeMode = 'normal') {
  const ofMode = recordsOfMode(records, mode)
  const same = ofMode.filter(record => record.wordCount === list.words.length)
  return same.length ? same : ofMode
}

// The record every screen shows as a list's best: ベスト記録, the practice result, 練習記録 and the home dashboard.
export function listBest(list: Pick<SavedWordList, 'words' | 'records'>, mode: PracticeMode = 'normal') {
  return bestRecords(comparableRecords(list, list.records, mode), 1)[0]
}

export function removeRecord(lists: SavedWordList[], listId: string, record: StoredRecord) {
  return lists.map(list => list.id !== listId ? list : {
    ...list, records: list.records.filter(item => record.id
      ? item.id !== record.id : !(item.date === record.date && item.time === record.time)),
  })
}

// Seconds keep two decimals so close runs stay distinguishable; a minute or more is split into minutes and seconds.
// Units are names, not text: useFormat turns them into the reader's language.
export function recordTimeParts(seconds: number): [string, TimeUnit][] {
  // Round first so 59.999 becomes 1 min 00.00 s rather than 60.00 s.
  const hundredths = Math.round(seconds * 100)
  if (hundredths < 6000) return [[(hundredths / 100).toFixed(2), 'seconds']]
  return [[String(Math.floor(hundredths / 6000)), 'minutes'], [(hundredths % 6000 / 100).toFixed(2).padStart(5, '0'), 'seconds']]
}

export function secondsPerWord(record: StoredRecord) {
  return record.wordCount ? record.time / record.wordCount : null
}

/** Accuracy as every screen shows it: one decimal place. Records keep two. */
export function roundAccuracy(accuracy: number) { return Math.round(accuracy * 10) / 10 }

export function formatAccuracy(accuracy: number | undefined) {
  return accuracy === undefined ? '—' : `${roundAccuracy(accuracy)}%`
}
