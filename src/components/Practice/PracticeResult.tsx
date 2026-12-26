"use client"
import Link from 'next/link'
import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowRight, Brain, CircleCheck, Keyboard, ListRestart, PenLine, RotateCcw, Share2, TrendingDown, Trophy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorAlert } from '@/components/ui/alert'
import Kbd from '@/components/Practice/Kbd'
import MissedWords from '@/components/Practice/MissedWords'
import NextSteps from '@/components/Practice/NextSteps'
import type { PracticeDevice } from '@/lib/devices'
import type { WordMistake } from '@/lib/typing'
import { compareRun, isFirstRecord, type PracticeMode, type PracticeRecord, roundAccuracy } from '@/lib/records'
import { sharedName, toSharedQuery, xIntentUrl } from '@/lib/sharedResult'
import type { SavedWordList } from '@/lib/wordLists'
import { cn } from '@/lib/utils'
import { useFormat } from '@/i18n/useFormat'
import type { SaveState } from '@/hooks/useRecordSaving'

export default function PracticeResult({ listName, words, mistakes = [], review = false, weakReview = false, result, correct, speed, device, record, records, allLists, guest, mode = 'normal', saveState, onRestart, onReview, onRetry, onChooseList }: {
  listName: string
  // The words of the run, and the ones that went wrong. A review (only the words missed last time) is not recorded.
  words: SavedWordList['words']
  mistakes?: WordMistake[]
  review?: boolean
  // The review was of the list's weak words, typed: the words typed right in it are weak no longer.
  weakReview?: boolean
  result: { time: number; mistakes: number; accuracy: number }
  correct: number
  speed: number | null
  device?: PracticeDevice
  record: PracticeRecord | null
  records: SavedWordList['records']
  // Every list of the workspace, to tell the reader's first practice; and whether it is saved only in this browser.
  allLists: SavedWordList[]
  guest: boolean
  mode?: PracticeMode
  saveState: SaveState
  onRestart: () => void
  // Practises the given words of the run again, as a review.
  onReview: (words: SavedWordList['words']) => void
  onRetry: () => void
  onChooseList: () => void
}) {
  const again = useRef<HTMLButtonElement>(null)
  useEffect(() => { again.current?.focus({ preventScroll: true }) }, [])
  const t = useTranslations('practice.result')
  const practice = useTranslations('practice')
  const recall = useTranslations('practice.recall')
  const writing = mode === 'writing'
  const format = useFormat()
  const wordCount = words.length
  const missed = mistakes.filter(mistake => words[mistake.index]).map(mistake => words[mistake.index])
  const compared = compareRun(record, records, wordCount, saveState === 'saved', mode)
  const { rank } = compared
  const first = !review && isFirstRecord(allLists, record?.id, saveState === 'saved')
  const best = !review && compared.kind === 'best'
  const faster = best && compared.kind === 'best' && compared.difference < 0
  // A review is compared with nothing; the line under the tiles says it is not recorded.
  const note = review ? '' : compared.kind === 'behind'
    ? compared.previous.accuracy === undefined ? t('behindNoAccuracy', { time: compared.previous.time.toFixed(2) })
      : t('behind', { time: compared.previous.time.toFixed(2), accuracy: roundAccuracy(compared.previous.accuracy) })
    : compared.kind === 'best' ? (compared.difference < 0 ? t('faster', { seconds: (-compared.difference).toFixed(2) }) : t('bestByAccuracy'))
    : compared.kind === 'firstAtCount' ? t('firstAtCount', { count: wordCount }) : t('firstForList')
  const tiles = [
    { term: t('time'), value: result.time.toFixed(2), unit: t('seconds'), note, good: best, icon: faster },
    { term: t('accuracy'), value: String(roundAccuracy(result.accuracy)), unit: '%', note: t(writing ? 'mistakesWords' : 'mistakes', { count: result.mistakes }) },
    { term: t('speed'), value: speed === null ? '—' : String(speed), unit: t(writing ? 'wordSpeedUnit' : 'speedUnit'), note: t(writing ? 'correctWords' : 'correct', { count: correct }) },
    { term: t('missed.tile'), value: String(missed.length), unit: t('missed.of', { count: wordCount }), note: format.device(device), device: true },
  ]
  // The result screen only renders in the browser, after a run, so the page's own origin is at hand.
  const shared = toSharedQuery({ name: listName, time: result.time, accuracy: result.accuracy, speed, words: wordCount, mode })
  const shareText = `${t('shareText', { name: sharedName(listName), time: result.time.toFixed(2), accuracy: roundAccuracy(result.accuracy) })} #Typle`
  const shareHref = typeof window === 'undefined' ? undefined : xIntentUrl(shareText, `${window.location.origin}/result?${shared}`)
  return <section aria-label={t('label')} className="flex flex-1 flex-col gap-4 px-4 pt-5 pb-5 sm:gap-5 sm:px-6 sm:pt-7 sm:pb-6">
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="text-[22px] font-bold sm:text-[26px]">{t('title')}</h2>
      {mode === 'writing' && <span className="inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[13px] font-medium"><PenLine className="size-3.5" aria-hidden="true" />{practice('modeWriting')}</span>}
      {mode === 'recall' && <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-primary/10 px-2.5 text-[13px] font-bold text-primary"><Brain className="size-3.5" aria-hidden="true" />{recall('resultHeading')}</span>}
      {best && <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-amber-100 px-2.5 text-[13px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300"><Trophy className="size-3.5" aria-hidden="true" />{t('newBest')}</span>}
    </div>
    <p className="sr-only">{t('completed', { name: listName })}</p>
    <dl className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4">
      {tiles.map(tile => <div key={tile.term} className="grid min-w-0 content-start gap-0.5 rounded-xl border px-3 py-3 sm:px-4 sm:py-3.5">
        <dt className="text-xs text-muted-foreground">{tile.term}</dt>
        <dd className="text-2xl font-medium tabular-nums sm:text-[28px]">{tile.value}<span className="ml-0.5 text-sm font-normal text-muted-foreground">{tile.unit}</span></dd>
        <dd className={cn('flex min-w-0 items-center gap-1 text-xs text-muted-foreground [overflow-wrap:anywhere]', tile.good && 'font-medium text-green-700 dark:text-green-400')}>
          {tile.icon && <TrendingDown className="size-3 shrink-0" aria-hidden="true" />}
          {tile.device && <Keyboard className="size-3 shrink-0" aria-hidden="true" />}
          <span className="min-w-0">{tile.note}</span>
        </dd>
      </div>)}
    </dl>
    {review ? <p role="status" className="text-[13px] text-muted-foreground">{t(weakReview ? 'reviewNoteWeak' : 'reviewNote')}</p>
    : saveState === 'failed'
      ? <ErrorAlert action={<Button variant="outline" size="lg" onClick={onRetry}>{t('retry')}</Button>}>{t('saveFailed')}</ErrorAlert>
      : <p role="status" className={cn('flex items-center gap-2 text-[13px]', saveState === 'saved' ? 'text-green-700 dark:text-green-400' : 'text-muted-foreground')}>
        {saveState === 'saved' && <CircleCheck className="size-3.5" aria-hidden="true" />}
        {saveState === 'saved' ? t('saved', { rank }) : t('saving')}
      </p>}
    <div className="flex flex-wrap gap-2">
      <Button ref={again} className="grow sm:grow-0" onClick={onRestart} aria-keyshortcuts="Enter"><RotateCcw aria-hidden="true" />{t('again')}<Kbd>Enter</Kbd></Button>
      {missed.length > 0 && <Button variant="outline" className="grow sm:grow-0" onClick={() => onReview(missed)}><ListRestart aria-hidden="true" />{t('missed.review', { count: missed.length })}</Button>}
      <Button variant="outline" className="grow sm:grow-0" onClick={onChooseList}>{t('chooseList')}</Button>
      {/* The next steps have their own link to the records. */}
      {!first && <Button variant="ghost" asChild><Link href="/records">{t('viewRecords')}<ArrowRight aria-hidden="true" /></Link></Button>}
      {shareHref && !review && <Button variant="ghost" asChild><a href={shareHref} target="_blank" rel="noopener noreferrer"><Share2 aria-hidden="true" />{t('shareOnX')}</a></Button>}
    </div>
    {first && <NextSteps guest={guest} />}
    <MissedWords words={words} mistakes={mistakes} writing={writing} />
  </section>
}
