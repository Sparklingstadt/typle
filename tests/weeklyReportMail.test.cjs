require('./register.cjs')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { locales } = require('../src/i18n/config.ts')
const { weeklyReportMail } = require('../src/server/weeklyReportMail.ts')

// The weekly report as a mail (src/server/weeklyReportMail.ts): the same facts in HTML and in plain text.
const links = { home: 'https://typle.example/home', stop: 'https://typle.example/unsubscribe#token=t-1', oneClick: 'https://typle.example/api/unsubscribe?token=t-1' }
const report = {
  week: '2026-12-21', count: 18, seconds: 4320, days: 5, accuracy: 94.26,
  previous: { count: 13, seconds: 3120, days: 4, accuracy: 91 },
  daySeconds: [840, 0, 1320, 540, 0, 1020, 600],
  lists: [{ name: 'Git basics', count: 8 }, { name: 'English words', count: 6 }],
  words: [{ text: 'git rebase --interactive', count: 7 }, { text: 'necessary', count: 4 }],
}
const make = (changes = {}, locale = 'ja') => weeklyReportMail({ ...report, ...changes }, locale, links)

test('the Japanese mail names the week and tells the figures beside those before', () => {
  const { subject, html, text } = make()
  assert.equal(subject, 'Typle: 先週の練習（12/21〜12/27）')
  for (const part of [html, text]) {
    for (const fact of ['先週の練習', '12月21日', '12月27日', '前の週より +5回', '前の週より +20分', '前の週は 4日', '前の週は 91%', '14分', '続きを練習する', '配信を止める']) {
      assert.ok(part.includes(fact), fact)
    }
  }
  assert.match(text, /練習: 18回/)
  assert.match(text, /時間: 1時間12分/)
  assert.match(text, /平均正確率: 94\.3%/)
})

test('every language has the figures, the names and the links in both forms', () => {
  const subjects = new Set()
  for (const locale of locales) {
    const { subject, html, text } = make({}, locale)
    subjects.add(subject)
    assert.ok(html.includes(`<html lang="${locale}">`), locale)
    for (const part of [html, text]) {
      for (const fact of ['18', 'Git basics', 'git rebase --interactive', links.home, links.stop]) assert.ok(part.includes(fact), `${locale} ${fact}`)
    }
    assert.doesNotMatch(`${subject}${text}${html}`, /[{}]|undefined|NaN|weeklyReport\./, locale)
  }
  assert.equal(subjects.size, locales.length)
})

test('names and words are text, never markup', () => {
  const name = '<img src=x onerror=alert(1)>&"\'\nnext'
  const { html, text } = make({ lists: [{ name, count: 1 }], words: [{ text: '<b>&amp;</b>', count: 1 }] })
  assert.doesNotMatch(html, /<img|<b>/)
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;&amp;&quot;&#39; next'))
  assert.ok(html.includes('&lt;b&gt;&amp;amp;&lt;/b&gt;'))
  assert.ok(text.includes('<img src=x onerror=alert(1)>&"\' next'))
})

test('what is not known is left out', () => {
  const first = make({ previous: null })
  assert.doesNotMatch(first.html + first.text, /前の週/)
  const noAccuracy = make({ accuracy: null })
  assert.match(noAccuracy.text, /平均正確率: ―/)
  assert.doesNotMatch(noAccuracy.html, /null/)
  assert.doesNotMatch(make({ previous: { ...report.previous, accuracy: null } }).text, /91%|null/)
  const noWords = make({ words: [] })
  assert.doesNotMatch(noWords.html + noWords.text, /間違いが多かった単語/)
})

test('a change carries its sign', () => {
  assert.ok(make({ previous: { ...report.previous, count: 23, seconds: 5520 } }).text.includes('前の週より -5回'))
  assert.ok(make({ previous: { ...report.previous, count: 23, seconds: 5520 } }).text.includes('前の週より -20分'))
  const same = make({ previous: { ...report.previous, count: 18, seconds: 4320 } }).text
  assert.ok(same.includes('前の週より ±0回') && same.includes('前の週より ±0秒'))
})

test('the mail program can stop the mails by itself', () => {
  assert.deepEqual(make().headers, { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' })
})

test('no picture, font or script is loaded', () => {
  assert.doesNotMatch(make().html, /<img|<script|<link|@import|url\(/)
})
