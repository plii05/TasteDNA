import test from 'node:test'
import assert from 'node:assert/strict'
import { designCommand } from '../lib/designCommand'
const cn = (s: string) => designCommand(s, true)
const en = (s: string) => designCommand(s, false)

test('a moodboard is not a single image and unrecognized themes reach catalog search', () => {
  assert.deepEqual(cn('帮我制作一张清冷、复古的旅行灵感板'), { query: '清冷 复古 旅行' })
  assert.deepEqual(en('Make a cool vintage travel mood board'), { query: 'cool vintage travel' })
  assert.deepEqual(cn('清冷，未来感，不要人物'), { query: '清冷 未来感 不要人物' })
  assert.deepEqual(cn('用 1 张图，山野夜景'), { query: '山野夜景', count: 1 })
  assert.deepEqual(cn('珐琅宇宙'), { query: '珐琅宇宙' })
})
test('compound board creation requests support bilingual layout, count, aspect ratio and exclusions', () => {
  assert.deepEqual(cn('请用六张海岸照片，3：4 竖版杂志风，不要人物'), {
    query: '海岸照片 不要人物',
    count: 6,
    paper: 'portrait',
    layout: 'editorial',
  })
  assert.deepEqual(en('Create a square grid with twelve images of the sea, no people'), {
    query: 'sea no people',
    paper: 'square',
    layout: 'grid',
    count: 12,
  })
  assert.deepEqual(cn('保持选图不变，切换成 4:3 横版拼贴，重新排版'), {
    query: '',
    paper: 'landscape',
    layout: 'collage',
    preserve: true,
    reflow: true,
  })
  assert.deepEqual(cn('保留图片，仅改版式为拼贴'), { query: '', layout: 'collage', preserve: true })
})
test('quoted captions are literal, even for design keywords, indices and punctuation', () => {
  assert.deepEqual(cn('把标题改成「网格 #2，清晨！」，副标题写“再暖一点”'), {
    query: '',
    title: '网格 #2，清晨！',
    subtitle: '再暖一点',
  })
  assert.deepEqual(cn('标题改成：月光，去掉副标题'), { query: '', title: '月光', subtitle: '' })
  assert.deepEqual(cn('去掉主标题和副标题'), { query: '', title: '', subtitle: '' })
  assert.deepEqual(en('Set the title to "No. 3, Grid" and remove the subtitle'), {
    query: '',
    title: 'No. 3, Grid',
    subtitle: '',
  })
  assert.deepEqual(en('change title to Night Walk, subtitle to Dusk'), {
    query: '',
    title: 'Night Walk',
    subtitle: 'Dusk',
  })
})
test('one-based pins and swaps are not counts, colors or new search terms', () => {
  assert.deepEqual(cn('保留第 1 张和第 3 张，其他都换掉'), {
    query: '',
    keep: [1, 3],
    reroll: true,
  })
  assert.deepEqual(cn('把第十二张换成海边'), { query: '海边', swap: 12 })
  assert.deepEqual(cn('换掉第 ２ 张，别动其他的'), { query: '', swap: 2 })
  assert.deepEqual(en('Keep photo #1 and shuffle the rest'), { query: '', keep: [1], reroll: true })
  assert.deepEqual(en('keep first and third images, replace #2 with the beach'), {
    query: 'beach',
    keep: [1, 3],
    swap: 2,
  })
})
test('relative adjustments affect color mood, not raw search terms', () => {
  for (const [raw, tone] of Object.entries({
    再暖一点: 'warm',
    冷一点: 'cool',
    更明亮一些: 'light',
    再暗一点: 'dark',
    降低饱和度: 'muted',
    更饱和一点: 'vivid',
    一键配色: 'auto',
    'make it cooler': 'cool',
    'more saturated': 'vivid',
    'less saturated': 'muted',
  }))
    assert.deepEqual(cn(raw), { query: '', tone })
  assert.deepEqual(cn('背景改成 #aCF，去掉色条'), { query: '', strip: false, bg: '#aaccff' })
  assert.deepEqual(cn('米白色背景，加上色条'), { query: '', strip: true, bg: '#f7f3e9' })
  assert.deepEqual(en('Navy background, remove the color strip'), {
    query: '',
    strip: false,
    bg: '#142944',
  })
})
test('ambiguity, invalid ranges and conflicts return an issue', () => {
  for (const phrase of [
    '',
    '-1张',
    '12.5 张',
    '13张',
    '改成 4 张，5 张',
    '换第0张',
    '第十三张换掉',
    '换2张图片',
    '保留第一张，换第1张',
    '替换第 1 张和第 2 张',
    '网格拼贴',
    '横版 3:4',
    '16:9',
    '不要换图，换一组',
    '亮一点再暗一点',
    '背景 #xyz',
    '标题改成「雨',
    '标题改成“' + '雨'.repeat(53) + '”',
    'X'.repeat(481),
    'replace #2 and #3',
  ])
    assert.ok(cn(phrase).issue, phrase)
  assert.match(en('13 images').issue ?? '', /12/)
})
test('history controls require a stand-alone request', () => {
  assert.deepEqual(cn('撤销'), { query: '', undo: true })
  assert.deepEqual(cn('重做'), { query: '', redo: true })
  assert.deepEqual(en('Start over'), { query: '', reset: true })
  assert.deepEqual(en('Title "Undo"'), { query: '', title: 'Undo' })
})
test('automatic titles and image recoloring limits are distinct from custom labels and paper tones', () => {
  for (const text of [
    '换个标题',
    '帮我取一个标题',
    '自动起名',
    '重新拟标题',
    'suggest a new title',
    'rewrite the title',
  ])
    assert.deepEqual(cn(text), { query: '', autoTitle: true })
  for (const text of ['让图片更暖一点', '把照片调暗', 'make the photos brighter'])
    assert.match(cn(text).issue ?? '', /底色/)
  assert.deepEqual(cn('换成暖色调'), { query: '', tone: 'warm' })
  assert.deepEqual(cn('让背景更暖一点'), { query: '', tone: 'warm' })
  assert.deepEqual(cn('标题改成“换个标题，去掉副标题”'), {
    query: '',
    title: '换个标题，去掉副标题',
  })
  assert.deepEqual(cn('换个标题，再暖一点'), { query: '', autoTitle: true, tone: 'warm' })
})

test('photo requests preserve the medium and a trailing one in eleven is not a board', () => {
  assert.deepEqual(cn('帮我制作一张低饱和雨夜城市灵感板，选择5张照片'), {
    query: '照片 低饱和雨夜城市',
    count: 5,
  })
  assert.deepEqual(cn('十一张海岸灵感板'), { query: '海岸', count: 11 })
  assert.deepEqual(cn('保留照片改成网格'), { query: '', preserve: true, layout: 'grid' })
})

test('short controls and count-only follow-ups leave no accidental search words', () => {
  assert.deepEqual(cn('补回色条'), { query: '', strip: true })
  assert.deepEqual(cn('减少到3张'), { query: '', count: 3 })
  assert.deepEqual(cn('手机竖屏'), { query: '', paper: 'portrait' })
  assert.deepEqual(cn('保留第1张，其他换一组'), { query: '', keep: [1], reroll: true })
  assert.deepEqual(en('New title'), { query: '', autoTitle: true })
  assert.ok(cn('把照片改亮点').issue)
})
