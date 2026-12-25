require('./register.cjs')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { initialLists } = require('../src/lib/packs/index.ts')
const languageLists = initialLists.filter(list => list.id.endsWith('-basics'))
const { decodeLists } = require('../src/lib/wordLists.ts')
const { officialPacks, followOfficialPack } = require('../src/lib/packs/catalog.ts')
const { validateLibrary } = require('../src/lib/wordPacks.ts')

test('the six beginner language lists decode and can be followed with all their words intact', () => {
  assert.deepEqual(languageLists.map(list => list.id), ['korean-basics', 'french-basics', 'czech-basics', 'german-basics', 'spanish-basics', 'chinese-basics'])
  assert.deepEqual(decodeLists(JSON.stringify({ version: 1, lists: languageLists })), languageLists)
  assert.equal(new Set(initialLists.map(list => list.id)).size, initialLists.length)
  let library = { packs: [], lists: [] }
  for (const list of languageLists) {
    assert.equal(list.words.length, 80)
    assert.ok(list.words.every(word => word.input_type === 'word'))
    assert.equal(list.category, '語学')
    assert.deepEqual(list.records, [])
    assert.ok(list.words.every(word => word.annotation.startsWith(`${word.input} / `)))
    const entry = officialPacks().find(pack => pack.lists.some(item => item.id === list.id))
    assert.ok(entry, list.id)
    library = followOfficialPack(library, entry.catalogId, { pack: `followed-${list.id}`, lists: [`mine-${list.id}`] })
    const followed = library.lists.find(item => item.origin?.listId === list.id)
    assert.deepEqual(followed.words, list.words)
  }
  validateLibrary(library)
  assert.equal(library.packs.length, 6)
  assert.equal(library.lists.reduce((count, list) => count + list.words.length, 0), 480)
})

test('native spelling, romanization and tone marks remain in the typing targets', () => {
  const word = (id, display) => languageLists.find(list => list.id === id).words.find(item => item.display === display)
  assert.equal(word('korean-basics', '저는 학생이에요.').input, 'jeoneun haksaengieyo.')
  assert.equal(word('french-basics', 'être').input, 'être')
  assert.equal(word('czech-basics', 'děkuji').input, 'děkuji')
  assert.equal(word('german-basics', 'groß').input, 'groß')
  assert.equal(word('spanish-basics', '¿Qué es esto?').input, '¿Qué es esto?')
  assert.equal(word('chinese-basics', '你好').input, 'nǐ hǎo')
})

test('English and Russian each have one pack of basic and intermediate words and syntax', () => {
  const { officialLibrary } = require('../src/lib/packs/index.ts')
  for (const [slug, language] of [['english', '英語'], ['russian', 'ロシア語']]) {
    const pack = officialLibrary.packs.find(item => item.name === `${language}：基礎・中級`)
    assert.ok(pack, language)
    assert.equal(pack.category, '語学')
    assert.deepEqual(pack.tags, [language])
    const lists = officialLibrary.lists.filter(list => list.packId === pack.id)
    assert.deepEqual(lists.map(list => list.id), ['basic-words', 'basic-syntax', 'intermediate-words', 'intermediate-syntax'].map(level => `${slug}-${level}`))
    assert.deepEqual(lists.map(list => list.levels), [['基礎単語'], ['基礎構文'], ['中級単語'], ['中級構文']])
    for (const list of lists) {
      assert.equal(list.words.length, 40, list.id)
      assert.equal(new Set(list.words.map(word => word.input)).size, 40, list.id)
      assert.ok(list.words.every(word => word.input_type === 'word' && word.display === word.input && word.annotation.startsWith(`${word.input} / `)), list.id)
    }
  }
  // Russian is typed in Cyrillic, as written.
  const russian = officialLibrary.lists.find(list => list.id === 'russian-basic-syntax')
  assert.ok(russian.words.every(word => !/[a-z]/i.test(word.input)))
  assert.ok(russian.words.some(word => word.input === 'Меня зовут Кен.'))
})

test('Czech intermediate and Chinese HSK 5 and 6 packs each hold two lists of 40 words, the HSK lists marked for handwriting', () => {
  const { officialLibrary } = require('../src/lib/packs/index.ts')
  for (const [name, tag, ids, levels, writing] of [
    ['チェコ語：中級', 'チェコ語', ['czech-intermediate-words', 'czech-intermediate-syntax'], ['中級単語', '中級構文'], undefined],
    ['中国語：HSK5級レベル単語', '中国語', ['chinese-hsk5-words-1', 'chinese-hsk5-words-2'], ['単語1', '単語2'], { language: 'zh-Hans' }],
    ['中国語：HSK6級レベル単語', '中国語', ['chinese-hsk6-words-1', 'chinese-hsk6-words-2'], ['単語1', '単語2'], { language: 'zh-Hans' }],
  ]) {
    const pack = officialLibrary.packs.find(item => item.name === name)
    assert.ok(pack, name)
    assert.equal(pack.category, '語学')
    assert.deepEqual(pack.tags, [tag])
    const lists = officialLibrary.lists.filter(list => list.packId === pack.id)
    assert.deepEqual(lists.map(list => list.id), ids)
    assert.deepEqual(lists.map(list => list.levels), levels.map(level => [level]))
    for (const list of lists) {
      // The HSK word lists can be practised by typing or by handwriting; their runs are kept apart by mode.
      assert.deepEqual(list.writing, writing, list.id)
      assert.equal(list.words.length, 40, list.id)
      assert.equal(new Set(list.words.map(word => word.input)).size, 40, list.id)
      assert.ok(list.words.every(word => word.input_type === 'word' && word.annotation.startsWith(`${word.input} / `)), list.id)
    }
  }
  // Chinese words show the characters and are typed in pinyin with tone marks; no word is in both HSK packs.
  const hsk = officialLibrary.lists.filter(list => list.id.startsWith('chinese-hsk'))
  const words = hsk.flatMap(list => list.words)
  assert.equal(new Set(words.map(word => word.display)).size, 2410)
  assert.ok(words.every(word => /^\p{Script=Han}+$/u.test(word.display) && /^[\p{Script=Latin} ]+$/u.test(word.input)))
  assert.equal(words.find(word => word.display === '规律').input, 'guīlǜ')
  assert.equal(officialLibrary.lists.find(list => list.id === 'czech-intermediate-words').words[0].input, 'zkušenost')
})

test('the twenty-five HSK 6 handwriting packs each hold six lists of 15 words, marked for handwriting in simplified Chinese', () => {
  const { officialLibrary } = require('../src/lib/packs/index.ts')
  for (let pack = 1; pack <= 25; pack++) {
    const found = officialLibrary.packs.find(item => item.name === `中国語：HSK6級 手書き単語${pack}`)
    assert.ok(found, String(pack))
    assert.equal(found.category, '語学')
    assert.deepEqual(found.tags, ['中国語'])
    const lists = officialLibrary.lists.filter(list => list.packId === found.id)
    assert.deepEqual(lists.map(list => list.id), [1, 2, 3, 4, 5, 6].map(n => `chinese-hsk6-handwriting-${pack}-words-${n}`))
    assert.deepEqual(lists.map(list => list.name), [1, 2, 3, 4, 5, 6].map(n => `中国語HSK6級 手書き${pack}（単語${n}）`))
    assert.deepEqual(lists.map(list => list.levels), [1, 2, 3, 4, 5, 6].map(n => [`単語${n}`]))
    for (const list of lists) {
      assert.deepEqual(list.writing, { language: 'zh-Hans' }, list.id)
      assert.equal(list.words.length, 15, list.id)
      assert.ok(list.words.every(word => word.input_type === 'word' && word.annotation.startsWith(`${word.input} / `)), list.id)
    }
  }
  // Besides these 150, only the 30 Korean handwriting lists and the 4 HSK 5 and 6 word lists are marked for handwriting.
  assert.equal(officialLibrary.lists.filter(list => list.writing).length, 184)
})

test('the Korean beginner handwriting pack holds six themed lists of 15 words, marked for handwriting in Korean', () => {
  const { officialLibrary } = require('../src/lib/packs/index.ts')
  const found = officialLibrary.packs.find(item => item.name === '韓国語：手書き初級単語')
  assert.ok(found)
  assert.equal(found.category, '語学')
  assert.deepEqual(found.tags, ['韓国語'])
  const levels = ['家族・人', '食べ物・飲み物', '場所・建物', '時間・暦', '動詞', '形容詞']
  const lists = officialLibrary.lists.filter(list => list.packId === found.id)
  assert.deepEqual(lists.map(list => list.id), [1, 2, 3, 4, 5, 6].map(n => `korean-handwriting-beginner-words-${n}`))
  assert.deepEqual(lists.map(list => list.name), levels.map(level => `韓国語 手書き初級（${level}）`))
  assert.deepEqual(lists.map(list => list.levels), levels.map(level => [level]))
  for (const list of lists) {
    assert.deepEqual(list.writing, { language: 'ko' }, list.id)
    assert.equal(list.words.length, 15, list.id)
    // Hangul is shown and written, the romanization is typed and repeated in the annotation before the Japanese.
    assert.ok(list.words.every(word => word.input_type === 'word' && /^\p{Script=Hangul}+$/u.test(word.display) &&
      /^[a-z]+$/.test(word.input) && word.annotation.startsWith(`${word.input} / `)), list.id)
  }
  // No word is written twice, nor is any in the beginner Korean list.
  const words = lists.flatMap(list => list.words.map(word => word.display))
  assert.equal(new Set(words).size, 90)
  const basics = new Set(officialLibrary.lists.find(list => list.id === 'korean-basics').words.map(word => word.display))
  assert.ok(words.every(word => !basics.has(word)))
})

test('the Korean beginner handwriting packs 2 and 3 hold six themed lists of 15 words, and share no word with the other Korean lists', () => {
  const { officialLibrary } = require('../src/lib/packs/index.ts')
  const packs = [
    [2, ['体', '衣服・持ち物', '動物', '数・色', '動詞', '形容詞']],
    [3, ['家・家具', '趣味・スポーツ', '町・乗り物', '食事・料理', '動詞', '形容詞']],
  ]
  const ids = new Set()
  const words = []
  for (const [pack, themes] of packs) {
    const found = officialLibrary.packs.find(item => item.name === `韓国語：手書き初級単語${pack}`)
    assert.ok(found, String(pack))
    assert.equal(found.category, '語学')
    assert.deepEqual(found.tags, ['韓国語'])
    const lists = officialLibrary.lists.filter(list => list.packId === found.id)
    assert.deepEqual(lists.map(list => list.id), [1, 2, 3, 4, 5, 6].map(n => `korean-handwriting-beginner-${pack}-words-${n}`))
    assert.deepEqual(lists.map(list => list.name), themes.map(theme => `韓国語 手書き初級${pack}（${theme}）`))
    assert.deepEqual(lists.map(list => list.levels), themes.map(theme => [theme]))
    for (const list of lists) {
      ids.add(list.id)
      assert.deepEqual(list.writing, { language: 'ko' }, list.id)
      assert.equal(list.words.length, 15, list.id)
      assert.ok(list.words.every(word => word.input_type === 'word' && /^\p{Script=Hangul}+$/u.test(word.display) &&
        /^[a-z]+$/.test(word.input) && word.annotation.startsWith(`${word.input} / `)), list.id)
      words.push(...list.words.map(word => word.display))
    }
  }
  assert.equal(new Set(words).size, 180)
  const others = new Set(officialLibrary.lists.filter(list => list.id.startsWith('korean-') && !ids.has(list.id))
    .flatMap(list => list.words.map(word => word.display)))
  assert.ok(words.every(word => !others.has(word)))
})

test('the Korean intermediate and advanced handwriting packs hold six themed lists of 15 words, and share no word with the other Korean lists', () => {
  const { officialLibrary } = require('../src/lib/packs/index.ts')
  const packs = [
    ['intermediate', '中級', ['体・健康', '交通・旅行', '自然・天気', '仕事・学校', '動詞', '形容詞']],
    ['advanced', '上級', ['社会・政治', '経済・産業', '科学・環境', '文化・歴史', '動詞', '形容詞']],
  ]
  const words = []
  for (const [key, level, themes] of packs) {
    const found = officialLibrary.packs.find(item => item.name === `韓国語：手書き${level}単語`)
    assert.ok(found)
    assert.equal(found.category, '語学')
    assert.deepEqual(found.tags, ['韓国語'])
    const lists = officialLibrary.lists.filter(list => list.packId === found.id)
    assert.deepEqual(lists.map(list => list.id), [1, 2, 3, 4, 5, 6].map(n => `korean-handwriting-${key}-words-${n}`))
    assert.deepEqual(lists.map(list => list.name), themes.map(theme => `韓国語 手書き${level}（${theme}）`))
    assert.deepEqual(lists.map(list => list.levels), themes.map(theme => [theme]))
    for (const list of lists) {
      assert.deepEqual(list.writing, { language: 'ko' }, list.id)
      assert.equal(list.words.length, 15, list.id)
      assert.ok(list.words.every(word => word.input_type === 'word' && /^\p{Script=Hangul}+$/u.test(word.display) &&
        /^[a-z]+$/.test(word.input) && word.annotation.startsWith(`${word.input} / `)), list.id)
      words.push(...list.words.map(word => word.display))
    }
  }
  assert.equal(new Set(words).size, 180)
  const others = new Set(officialLibrary.lists.filter(list => list.id === 'korean-basics' || list.id.startsWith('korean-handwriting-beginner-'))
    .flatMap(list => list.words.map(word => word.display)))
  assert.ok(words.every(word => !others.has(word)))
})

test('the Japanese romaji pack has three lists of kana words, each typed by following its romaji guide', () => {
  const { newSession, typeInput } = require('../src/lib/typing.ts')
  const { romajiGuide } = require('../src/lib/romaji.ts')
  const lists = initialLists.filter(list => list.group === '日本語：ローマ字入力の基礎')
  assert.deepEqual(lists.map(list => [list.id, list.levels, list.words.length]), [
    ['japanese-romaji-beginner', ['初級'], 40], ['japanese-romaji-intermediate', ['中級'], 40], ['japanese-romaji-advanced', ['上級'], 40],
  ])
  const entry = officialPacks().find(pack => pack.catalogId === 'pack-japanese-romaji-beginner')
  assert.equal(entry.pack.name, '日本語：ローマ字入力の基礎')
  assert.equal(entry.pack.category, '語学')
  assert.deepEqual(entry.pack.tags, ['日本語', 'ローマ字'])
  for (const list of lists) {
    for (const word of list.words) {
      assert.equal(word.input_type, 'word')
      assert.ok(word.annotation.trim(), word.input)
      const { rest } = romajiGuide(word.input, 0, '', '')
      assert.match(rest, /^[a-z'-]+$/, word.input)
      let session = newSession()
      for (const key of rest) session = typeInput(session, [word], session.input + key, 100)
      assert.equal(session.finishedAt, 100, word.input)
      assert.equal(session.mistakes, 0, word.input)
    }
  }
})

test('the Eiken Pre-2 and Grade 2 packs each hold ten lists of 40 English words, sharing no word with each other or the other English lists', () => {
  const { officialLibrary } = require('../src/lib/packs/index.ts')
  const eiken = []
  for (const [slug, label] of [['pre2', '英検準2級'], ['2', '英検2級']]) {
    const pack = officialLibrary.packs.find(item => item.name === `英語：${label}レベル単語`)
    assert.ok(pack, label)
    assert.equal(pack.category, '語学')
    assert.deepEqual(pack.tags, ['英語'])
    const lists = officialLibrary.lists.filter(list => list.packId === pack.id)
    assert.deepEqual(lists.map(list => list.id), Array.from({ length: 10 }, (_, i) => `english-eiken-${slug}-words-${i + 1}`))
    assert.deepEqual(lists.map(list => list.levels), Array.from({ length: 10 }, (_, i) => [`単語${i + 1}`]))
    const words = lists.flatMap(list => list.words)
    assert.ok(lists.every(list => list.words.length === 40), label)
    // Each pack runs in alphabetical order, typed as shown, with a Japanese meaning after the word.
    assert.deepEqual(words.map(word => word.input), words.map(word => word.input).sort(), label)
    assert.ok(words.every(word => word.input_type === 'word' && /^[a-z]+$/.test(word.input) && word.display === word.input && /^[a-z]+ \/ \S/.test(word.annotation)), label)
    eiken.push(...words)
  }
  assert.equal(new Set(eiken.map(word => word.input)).size, 800)
  const others = officialLibrary.lists.filter(list => /^english-(basic|intermediate)-words$/.test(list.id)).flatMap(list => list.words.map(word => word.input))
  assert.ok(others.length > 0 && others.every(input => !eiken.some(word => word.input === input)))
})

test('the Eiken Pre-2 and Grade 2 idiom packs each hold five lists of 40 English idioms, sharing none with each other', () => {
  const { officialLibrary } = require('../src/lib/packs/index.ts')
  const idioms = []
  for (const [slug, label] of [['pre2', '英検準2級'], ['2', '英検2級']]) {
    const pack = officialLibrary.packs.find(item => item.name === `英語：${label}レベル熟語`)
    assert.ok(pack, label)
    assert.equal(pack.category, '語学')
    assert.deepEqual(pack.tags, ['英語'])
    const lists = officialLibrary.lists.filter(list => list.packId === pack.id)
    assert.deepEqual(lists.map(list => list.id), Array.from({ length: 5 }, (_, i) => `english-eiken-${slug}-idioms-${i + 1}`))
    assert.deepEqual(lists.map(list => list.levels), Array.from({ length: 5 }, (_, i) => [`熟語${i + 1}`]))
    assert.ok(lists.every(list => list.words.length === 40), label)
    const words = lists.flatMap(list => list.words)
    // Each idiom is lowercase words with single spaces, in alphabetical order, typed as shown with its Japanese meaning.
    assert.deepEqual(words.map(word => word.input), words.map(word => word.input).sort(), label)
    assert.ok(words.every(word => word.input_type === 'word' && /^[a-z]+( [a-z]+)+$/.test(word.input) && word.display === word.input && word.annotation.startsWith(`${word.input} / `)), label)
    idioms.push(...words)
  }
  assert.equal(new Set(idioms.map(word => word.input)).size, 400)
})

test('the yojijukugo pack has five lists of 40 four-character idioms, each typed in romaji from its reading', () => {
  const { newSession, typeInput } = require('../src/lib/typing.ts')
  const { romajiGuide } = require('../src/lib/romaji.ts')
  const entry = officialPacks().find(pack => pack.catalogId === 'pack-japanese-yojijukugo-1')
  assert.equal(entry.pack.name, '日本語：四字熟語')
  assert.equal(entry.pack.category, '語学')
  assert.deepEqual(entry.pack.tags, ['日本語'])
  const lists = initialLists.filter(list => list.group === '日本語：四字熟語')
  assert.deepEqual(lists.map(list => [list.id, list.levels, list.words.length]), Array.from({ length: 5 }, (_, i) => [`japanese-yojijukugo-${i + 1}`, [`その${i + 1}`], 40]))
  const words = lists.flatMap(list => list.words)
  assert.equal(new Set(words.map(word => word.display)).size, 200)
  // The lists run from the shortest reading to the longest.
  assert.deepEqual(words.map(word => word.input.length), words.map(word => word.input.length).sort((a, b) => a - b))
  for (const word of words) {
    assert.equal(word.input_type, 'word')
    assert.equal(Array.from(word.display).length, 4, word.display)
    assert.match(word.input, /^\p{Script=Hiragana}+$/u, word.display)
    assert.ok(word.annotation.startsWith(`${word.input} / `) && word.annotation.length > word.input.length + 3, word.display)
    const { rest } = romajiGuide(word.input, 0, '', '')
    let session = newSession()
    for (const key of rest) session = typeInput(session, [word], session.input + key, 100)
    assert.equal(session.finishedAt, 100, word.input)
    assert.equal(session.mistakes, 0, word.input)
  }
})

test('the proverb, kanyouku, everyday sentence and customer service packs are typed in romaji from their kana', () => {
  const { newSession, typeInput } = require('../src/lib/typing.ts')
  const { romajiGuide } = require('../src/lib/romaji.ts')
  for (const [catalogId, name, ids, levels] of [
    ['pack-japanese-kotowaza-1', '日本語：ことわざ', [1, 2, 3, 4, 5].map(n => `japanese-kotowaza-${n}`), [1, 2, 3, 4, 5].map(n => `その${n}`)],
    ['pack-japanese-kanyouku-1', '日本語：慣用句', [1, 2, 3, 4, 5].map(n => `japanese-kanyouku-${n}`), [1, 2, 3, 4, 5].map(n => `その${n}`)],
    ['pack-japanese-sentences-beginner', '日本語：日常の短い文', ['beginner', 'intermediate', 'advanced'].map(level => `japanese-sentences-${level}`), ['初級', '中級', '上級']],
    ['pack-japanese-service-beginner', '日本語：バイトの接客用語', ['beginner', 'intermediate', 'advanced'].map(level => `japanese-service-${level}`), ['初級', '中級', '上級']],
  ]) {
    const entry = officialPacks().find(pack => pack.catalogId === catalogId)
    assert.equal(entry.pack.name, name)
    assert.equal(entry.pack.category, '語学')
    assert.deepEqual(entry.pack.tags, ['日本語'])
    const lists = initialLists.filter(list => list.group === name)
    assert.deepEqual(lists.map(list => [list.id, list.levels, list.words.length]), ids.map((id, index) => [id, [levels[index]], 40]))
    const words = lists.flatMap(list => list.words)
    assert.equal(new Set(words.map(word => word.display)).size, words.length, name)
    // Each pack runs from the shortest kana to the longest; the note gives the kana and the meaning or scene.
    assert.deepEqual(words.map(word => word.input.length), words.map(word => word.input.length).sort((a, b) => a - b), name)
    for (const word of words) {
      assert.equal(word.input_type, 'word')
      assert.match(word.input, /^[\p{Script=Hiragana}ー、。？！]+$/u, word.display)
      assert.ok(word.annotation.startsWith(`${word.input} / `) && word.annotation.length > word.input.length + 3, word.display)
      const { rest } = romajiGuide(word.input, 0, '', '')
      let session = newSession()
      for (const key of rest) session = typeInput(session, [word], session.input + key, 100)
      assert.equal(session.finishedAt, 100, word.input)
      assert.equal(session.mistakes, 0, word.input)
    }
  }
})
