import { createTranslator } from 'next-intl'
import type { Locale } from '../i18n/config'
import { durationParts } from '../lib/dashboard'
import { roundAccuracy } from '../lib/records'
import { addDaysTo, type WeeklyReport } from '../lib/weeklyReport'
import enFormat from '../messages/en/format.json'
import en from '../messages/en/weeklyReport.json'
import frFormat from '../messages/fr/format.json'
import fr from '../messages/fr/weeklyReport.json'
import jaFormat from '../messages/ja/format.json'
import ja from '../messages/ja/weeklyReport.json'
import ruFormat from '../messages/ru/format.json'
import ru from '../messages/ru/weeklyReport.json'
import zhCNFormat from '../messages/zh-CN/format.json'
import zhCN from '../messages/zh-CN/weeklyReport.json'
import zhTWFormat from '../messages/zh-TW/format.json'
import zhTW from '../messages/zh-TW/weeklyReport.json'
import type { Mail } from './mail'

// The weekly report as a mail, in HTML and in plain text. Mail programs know little CSS: the HTML is tables with inline
// styles, and it loads nothing (no picture, font or tracking). Its texts are in src/messages/<locale>/weeklyReport.json,
// read here directly because no request is there to tell the language.

type Texts = { report: typeof ja, format: typeof jaFormat }
const texts: Record<Locale, Texts> = {
  ja: { report: ja, format: jaFormat }, en: { report: en, format: enFormat }, fr: { report: fr, format: frFormat },
  ru: { report: ru, format: ruFormat }, 'zh-CN': { report: zhCN, format: zhCNFormat }, 'zh-TW': { report: zhTW, format: zhTWFormat },
}

/** The pages the mail leads to: where to practise, the page that stops the mails, and the URL a mail program asks itself. */
export type ReportLinks = { home: string, stop: string, oneClick: string }

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, sign => ESCAPES[sign])
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/** What both forms of the mail say, already in the reader's language. */
type Content = {
  title: string, range: string,
  stats: { label: string, value: string, parts: [string, string][], note: string }[],
  byDay: string, days: { name: string, minutes: number, text: string }[],
  sections: { heading: string, rows: [string, string][] }[],
  practise: string, reason: string, stop: string,
}

function contentOf(report: WeeklyReport, locale: Locale) {
  const t = createTranslator({ locale, messages: { report: texts[locale].report, format: texts[locale].format } })
  // The dates are days, not moments: they are made and shown in UTC.
  const date = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
  const lastDay = addDaysTo(report.week, 6)
  const number = (value: number) => value.toLocaleString(locale)
  const signed = (value: number, show: (size: number) => string) => `${value > 0 ? '+' : value < 0 ? '-' : '±'}${show(Math.abs(value))}`
  const durationOf = (seconds: number) => durationParts(seconds).map(([value, unit]) => [value, t(`format.units.${unit}`)] as [string, string])
  const duration = (seconds: number) => {
    const [[first, firstUnit], second] = durationOf(seconds)
    return second && second[0] !== '0' ? t('format.time.two', { first, firstUnit, second: second[0], secondUnit: second[1] }) : t('format.time.one', { value: first, unit: firstUnit })
  }
  const percent = (value: number) => `${number(roundAccuracy(value))}%`
  const runs = (count: number) => t('report.runs', { count }), dayCount = (count: number) => t('report.dayCount', { count })
  const { previous } = report
  const long = { month: 'long', day: 'numeric', weekday: 'short' } as const, short = { month: 'numeric', day: 'numeric' } as const
  const content: Content = {
    title: t('report.title'),
    range: t('report.range', { start: date(report.week, long), end: date(lastDay, long) }),
    stats: [
      { label: t('report.count'), value: runs(report.count), parts: [[number(report.count), t('report.countUnit', { count: report.count })]],
        note: previous ? t('report.change', { value: signed(report.count - previous.count, runs) }) : '' },
      { label: t('report.time'), value: duration(report.seconds), parts: durationOf(report.seconds),
        note: previous ? t('report.change', { value: signed(Math.round(report.seconds) - Math.round(previous.seconds), duration) }) : '' },
      { label: t('report.days'), value: dayCount(report.days), parts: [[number(report.days), t('report.daysUnit', { count: report.days })]],
        note: previous ? t('report.before', { value: dayCount(previous.days) }) : '' },
      { label: t('report.accuracy'), value: report.accuracy === null ? '―' : percent(report.accuracy),
        parts: [report.accuracy === null ? ['―', ''] : [number(roundAccuracy(report.accuracy)), '%']],
        note: previous && previous.accuracy !== null ? t('report.before', { value: percent(previous.accuracy) }) : '' },
    ],
    byDay: t('report.byDay'),
    days: report.daySeconds.map((seconds, n) => {
      // A day with any practice shows at least a minute.
      const minutes = seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0
      return { name: date(addDaysTo(report.week, n), { weekday: 'short' }), minutes, text: t('format.time.one', { value: number(minutes), unit: t('format.units.minutes') }) }
    }),
    sections: [
      { heading: t('report.lists'), rows: report.lists.map(({ name, count }): [string, string] => [oneLine(name), runs(count)]) },
      { heading: t('report.words'), rows: report.words.map(({ text, count }): [string, string] => [oneLine(text), t('report.mistakes', { count })]) },
    ].filter(({ rows }) => rows.length),
    practise: t('report.practise'), reason: t('report.reason'), stop: t('report.stop'),
  }
  return { subject: t('report.subject', { start: date(report.week, short), end: date(lastDay, short) }), content }
}

function textOf({ title, range, stats, byDay, days, sections, practise, reason, stop }: Content, links: ReportLinks) {
  return [
    `${title}\n${range}`,
    stats.map(({ label, value, note }) => `${label}: ${value}${note && ` (${note})`}`).join('\n'),
    `${byDay}\n${days.map(({ name, text }) => `${name}: ${text}`).join('\n')}`,
    ...sections.map(({ heading, rows }) => `${heading}\n${rows.map(([name, count]) => `- ${name}: ${count}`).join('\n')}`),
    `${practise}: ${links.home}`,
    `${reason}\n${stop}: ${links.stop}`,
  ].join('\n\n') + '\n'
}

// The colors of the app's light theme (src/app/globals.css), as the hex values mail programs understand.
const BLUE = '#1f62b5', INK = '#171717', MUTED = '#6b6b6b', LINE = '#e5e5e5', PAGE = '#f5f5f5'
const FONTS: Record<Locale, string> = {
  ja: "'Hiragino Sans','Yu Gothic UI',Meiryo,", 'zh-CN': "'PingFang SC','Microsoft YaHei',", 'zh-TW': "'PingFang TC','Microsoft JhengHei',", en: '', fr: '', ru: '',
}
const BAR_HEIGHT = 72

function htmlOf(content: Content, subject: string, locale: Locale, links: ReportLinks) {
  const font = `font-family:-apple-system,'Segoe UI',${FONTS[locale]}sans-serif`
  const text = escapeHtml
  const table = (style: string, rows: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${style}">${rows}</table>`
  const heading = (value: string) => `<h2 style="margin:28px 0 6px;${font};font-size:16px;font-weight:700;color:${INK}">${text(value)}</h2>`

  const stats = content.stats.map(({ label, parts, note }) => `<td width="50%" valign="top" style="padding:6px">${table(`border:1px solid ${LINE};border-radius:12px`,
    `<tr><td style="padding:14px 16px;${font}"><div style="font-size:13px;color:${MUTED}">${text(label)}</div><div style="font-size:26px;font-weight:700;color:${INK};line-height:36px">${
      parts.map(([value, unit]) => `${text(value)}<span style="font-size:14px;font-weight:400"> ${text(unit)}</span>`).join(' ')}</div><div style="font-size:13px;color:${MUTED}">${
      note ? text(note) : '&nbsp;'}</div></td></tr>`)}</td>`)
  const most = Math.max(...content.days.map(({ minutes }) => minutes))
  const bars = content.days.map(({ minutes, text: label }) => {
    const height = minutes ? Math.max(4, Math.round(minutes / most * BAR_HEIGHT)) : 2
    return `<td align="center" valign="bottom" style="padding:0 4px;${font};font-size:12px;color:${MUTED}"><div style="line-height:18px">${minutes ? text(label) : ''}</div>`
      + `<div style="height:${height}px;width:100%;max-width:44px;background:${minutes ? BLUE : LINE};border-radius:4px 4px 0 0;font-size:0;line-height:0">&nbsp;</div></td>`
  })
  const names = content.days.map(({ name }) => `<td align="center" style="border-top:1px solid ${LINE};padding-top:6px;${font};font-size:12px;color:${MUTED}">${text(name)}</td>`)
  const section = ({ heading: title, rows }: Content['sections'][number]) => heading(title) + table('', rows.map(([name, count], n) => {
    const line = n < rows.length - 1 ? `border-bottom:1px solid ${LINE};` : ''
    return `<tr><td style="padding:10px 0;${line}${font};font-size:15px;color:${INK};word-break:break-word;overflow-wrap:anywhere">${text(name)}</td>`
      + `<td align="right" style="padding:10px 0 10px 12px;${line}${font};font-size:14px;color:${MUTED};white-space:nowrap">${text(count)}</td></tr>`
  }).join(''))

  const card = [
    `<div style="${font};font-size:15px;font-weight:700;color:${BLUE}">Typle</div>`,
    `<h1 style="margin:8px 0 2px;${font};font-size:22px;color:${INK}">${text(content.title)}</h1>`,
    `<div style="margin-bottom:16px;${font};font-size:14px;color:${MUTED}">${text(content.range)}</div>`,
    table('', `<tr>${stats.slice(0, 2).join('')}</tr><tr>${stats.slice(2).join('')}</tr>`),
    heading(content.byDay),
    table('table-layout:fixed', `<tr>${bars.join('')}</tr><tr>${names.join('')}</tr>`),
    ...content.sections.map(section),
    `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:28px auto 4px"><tr><td style="background:${BLUE};border-radius:10px"><a href="${text(links.home)}" style="display:inline-block;padding:13px 28px;${font};font-size:15px;font-weight:700;color:#ffffff;text-decoration:none">${text(content.practise)}</a></td></tr></table>`,
  ].join('\n')
  return `<!DOCTYPE html>
<html lang="${locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${text(subject)}</title></head>
<body style="margin:0;padding:0;background:${PAGE}">
${table(`background:${PAGE}`, `<tr><td align="center" style="padding:24px 12px">
${table('max-width:560px;background:#ffffff;border-radius:16px', `<tr><td align="left" style="padding:28px 24px">
${card}
</td></tr>`)}
<div style="max-width:560px;padding:16px 12px;${font};font-size:12px;line-height:20px;color:${MUTED}">${text(content.reason)}<br><a href="${text(links.stop)}" style="color:${MUTED}">${text(content.stop)}</a></div>
</td></tr>`)}
</body>
</html>
`
}

/** The mail of report in the reader's language. Names and words come from the reader's lists, so all text is escaped. */
export function weeklyReportMail(report: WeeklyReport, locale: Locale, links: ReportLinks): Mail {
  const { subject, content } = contentOf(report, locale)
  return {
    subject,
    text: textOf(content, links),
    html: htmlOf(content, subject, locale, links),
    // RFC 8058: the mail program's own "unsubscribe" posts to this URL, without the reader opening a page.
    headers: { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  }
}
