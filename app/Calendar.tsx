'use client'
import { useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  Bookmark,
  BookmarkCheck,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  GalleryHorizontal,
  Images,
  Layers,
  Maximize,
  Pencil,
  RotateCcw,
  Shuffle,
  Trash2,
  SwatchBook,
} from 'lucide-react'
import type { Art } from '../lib/engine'
import { byId, category, desc, label, path, tags, workTitle } from '../lib/gallery'
import { type CollectionIndex, type Folio, folioIds } from '../lib/folio'
import {
  type DayEntry,
  calendarLimit,
  dayNoteLength,
  putDay,
  calendarPlan,
  resolveMonth,
  alternatives,
  stepMonth,
  monthLabel,
  dayLabel,
  calendarFolio,
  dateKey,
} from '../lib/calendar'
import { Dialog, type Tools } from './ui'
import WorkPicker from './WorkPicker'
import './calendar.css'

type Props = {
  tools: Tools
  now: number
  index: CollectionIndex
  positive: Art[]
  target: number[]
  hidden: string[]
  muted: string[]
  entries: DayEntry[]
  save: (entries: DayEntry[]) => void
  transfer: (id: string) => void
  curate: (ids: string[]) => void
  portfolio: (value: Folio) => void
  selected: string
  select: (day: string) => void
}
const prompts = [
  [
    '先看最亮的地方，再找一处同色的暗部。',
    'Find the brightest area, then a darker shade of the same color.',
  ],
  ['只留一种颜色，你会保留哪一种？', 'If you could keep one color, which would it be?'],
  ['从画面边缘向里看，视线会停在哪里？', 'Start at the edge. Where does your gaze come to rest?'],
  ['试着裁掉画面的一半，哪部分值得留下？', 'Crop the scene in half. Which part would you keep?'],
  ['想象换一个季节，这里的光线会怎样变化？', 'How might the light change in a different season?'],
  ['找出重复的轮廓，它们之间隔了多远？', 'Look for repeated shapes. How far apart are they?'],
  ['如果这张图有声音，你会先听见什么？', 'If this image made a sound, what would you hear first?'],
  ['找一处留白，看看它让什么显得更突出。', 'Find a quiet area. What does it bring into focus?'],
  ['把画面想象成黑白，什么细节还在？', 'Picture this in black and white. What still stands out?'],
  ['把目光移向角落，那里藏着什么细节？', 'What do you discover in the corners?'],
  ['如果要给这张图起个新名字，你会选哪三个字？', 'Give this image a new title in three words.'],
  ['跟着一条线走，看看它把你带到哪里。', 'Trace a single line and see where it leads.'],
  ['这张作品里，什么触感最容易想象？', 'Which texture is easiest to imagine touching?'],
  ['选一种颜色，试着在今天的日常里找到它。', 'Choose one color to look for in your day.'],
]
export default function Calendar(p: Props) {
  const { tools, entries, index, now } = p,
    z = tools.zh,
    t = (cn: string, en: string) => (z ? cn : en)
  // Keep the editor and its temporary selection on the same civil date across midnight.
  const [dialog, setDialog] = useState<{
    day: string
    panel: 'entry' | 'remove' | 'archive' | 'pick' | 'folio'
  }>()
  const [swap, change] = useState<{ day: string; id: string }>()
  const today = dateKey(now || Date.now()),
    day = dialog?.day || swap?.day || p.selected || today,
    month = day.slice(0, 7)
  const panel = dialog?.panel
  function show(panel: NonNullable<typeof dialog>['panel']) {
    setDialog({ panel, day })
  }
  const [note, write] = useState(''),
    [query, search] = useState(''),
    [limit, more] = useState(24)
  const [error, fail] = useState(false),
    [message, say] = useState(''),
    [savedOnly, only] = useState(false)
  const calendar = useRef<HTMLDivElement>(null)
  const plan = useMemo(
    () => calendarPlan(month, p),
    [
      month,
      p.target.join(','),
      p.positive.map((a) => a.id).join(),
      p.hidden.join(),
      p.muted.join(),
    ],
  )
  const recorded = resolveMonth(plan, entries)
  const original = recorded.find((r) => r.day === day)!
  const changed =
    swap?.day === day && !!index.visible([swap.id]).length && swap.id !== original.art?.id
  const tiles = changed ? resolveMonth(plan, entries, { [day]: swap!.id }) : recorded
  const tile = tiles.find((r) => r.day === day)!,
    art = tile.art,
    entry = entries.find((r) => r.day === day)
  const others = alternatives(plan, tiles, day)
  const works = Array.from(new Set(tiles.flatMap((t) => (t.art ? [t.art] : []))))
  const monthTitle = monthLabel(day, z),
    date = dayLabel(day, z)
  const counts = recorded.filter((r) => r.recorded).length
  const visibleRecords = recorded.some((r) => r.recorded && r.art)
  const prompt =
    prompts[(Number(day.replaceAll('-', '')) + Number(month.slice(-2)) * 3) % prompts.length][
      z ? 0 : 1
    ]
  const notice = changed
    ? t('临时选图', 'Preview')
    : entry
      ? t('已记录', 'Recorded')
      : day === today
        ? t('今天', 'Today')
        : day > today
          ? t('预览', 'Preview')
          : t('推荐', 'Suggestion')
  const openRecord = () => {
    write(original.filtered ? '' : (entry?.note ?? ''))
    fail(false)
    show('entry')
  }
  function close() {
    setDialog(undefined)
  }
  function select(next: string) {
    p.select(next === today ? '' : next)
    if (next !== day || panel === 'archive') {
      say('')
      change(undefined)
    }
    close()
  }
  function replace(id: string) {
    change({ id, day })
    say('')
    close()
  }
  function record() {
    if (!art) return
    try {
      p.save(putDay(entries, { day, id: art.id, note: note.trim() }))
      change(undefined)
      say(t('日历记录已保存', 'Entry saved'))
      close()
    } catch {
      fail(true)
    }
  }
  function remove() {
    p.save(entries.filter((r) => r.day !== day))
    change(undefined)
    say(t('记录已删除，恢复为当日推荐', 'Entry removed. Showing the daily suggestion.'))
    close()
  }
  function shift(delta: number) {
    select(stepMonth(day, delta))
  }
  function advance(i: number) {
    const next = tiles[i]
    if (!next) return
    select(next.day)
    const button = calendar.current?.querySelectorAll('button')[i]
    button?.focus()
  }
  const available = new Set(index.groups.catalog)
  const results =
    panel === 'archive'
      ? [...entries]
          .sort((a, b) => b.day.localeCompare(a.day))
          .filter((r) => {
            const q = query.toLowerCase().trim()
            return (
              r.day.includes(q) ||
              (available.has(r.id) &&
                [r.note, desc(byId[r.id], z)].join(' ').toLowerCase().includes(q))
            )
          })
      : []
  const folio = panel === 'folio' ? calendarFolio(savedOnly ? recorded : tiles, z, savedOnly) : null
  const picker = t('自选图片', 'Pick a work')
  const useMonth = t('月历成册', 'Make portfolio')
  const journal = t('我的记录', 'My entries')
  const edit = t('编辑记录', 'Edit entry'),
    add = t('记录这天', 'Save day')
  const previous = stepMonth(day, -1) !== day,
    next = stepMonth(day, 1) !== day
  return (
    <main className="wrap dc-page">
      <div className="dc-head">
        <div>
          <h1>{t('灵感日历', 'Inspiration calendar')}</h1>
          <p>
            {plan.personal
              ? t('根据你的测试和收藏，每天选一张。', 'A daily work based on your picks and saves.')
              : t('每天一张作品，留下一句观察。', 'One image a day. Keep a thought alongside it.')}
          </p>
        </div>
        <div className="dc-actions">
          <button
            className="textBtn"
            onClick={() => {
              search('')
              more(24)
              show('archive')
            }}
          >
            <Bookmark />
            {journal} · {entries.length}
          </button>
          <button
            className="outline"
            disabled={!works.length}
            onClick={() => {
              only(visibleRecords)
              show('folio')
            }}
          >
            <BookOpen />
            {useMonth}
          </button>
        </div>
      </div>
      <div className="dc-desk">
        <section className="dc-month">
          <div className="dc-title">
            <h2>{monthTitle}</h2>
            <div className="dc-nav">
              <button className="dc-today" onClick={() => select(today)}>
                {t('今天', 'Today')}
              </button>
              <button
                aria-label={t('上个月', 'Previous month')}
                disabled={!previous}
                onClick={() => shift(-1)}
              >
                <ChevronLeft />
              </button>
              <button
                aria-label={t('下个月', 'Next month')}
                disabled={!next}
                onClick={() => shift(1)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
          <div className="dc-week" aria-hidden>
            {(z ? '一 二 三 四 五 六 日' : 'Mon Tue Wed Thu Fri Sat Sun').split(' ').map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div ref={calendar} role="group" aria-label={monthTitle} className="dc-grid">
            {tiles.map(({ day: key, art: a, recorded: fixed, filtered }, i) => (
              <button
                key={key}
                style={i === 0 ? { gridColumnStart: plan.offset + 1 } : undefined}
                aria-label={[
                  dayLabel(key, z),
                  key === today ? t('今天', 'Today') : '',
                  fixed ? t('已记录', 'Recorded') : '',
                  a ? workTitle(a, z) : filtered ? t('已隐藏', 'Hidden') : t('暂无图片', 'Empty'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                aria-current={key === today ? 'date' : undefined}
                aria-pressed={key === day}
                onClick={() => select(key)}
                onKeyDown={(e) => {
                  const delta = (
                    {
                      ArrowLeft: -1,
                      ArrowRight: 1,
                      ArrowUp: -7,
                      ArrowDown: 7,
                      Home: -i,
                      End: tiles.length - i - 1,
                    } as Record<string, number>
                  )[e.key]
                  if (delta !== undefined) {
                    e.preventDefault()
                    advance(i + delta)
                  }
                }}
              >
                {a && (
                  <img
                    src={path(a)}
                    alt=""
                    style={{ objectPosition: a.cat === 'fashion' ? '50% 25%' : 'center' }}
                  />
                )}
                <span>{i + 1}</span>
                {fixed && <BookmarkCheck className="dc-marker" aria-hidden />}
              </button>
            ))}
          </div>
          <div className="dc-foot">
            <span>
              <BookmarkCheck />
              {z ? '本月记录 ' + counts + ' 天' : counts + ' recorded this month'}
            </span>
            {tools.immerse && works.length > 0 && (
              <button className="textBtn" onClick={() => tools.immerse?.(works, art, monthTitle)}>
                <GalleryHorizontal />
                {t('看整月', 'View month')}
              </button>
            )}
          </div>
          <p className="dc-tip">
            {t(
              '点击日期查看作品。未记录的日期会随偏好更新。',
              'Choose a day to view it. Unsaved picks can change as your taste changes.',
            )}
          </p>
        </section>
        <section className="dc-focus" aria-label={t('当日作品', 'Daily work')}>
          <div className="dc-date">
            <h2>{date}</h2>
            <span>{notice}</span>
            {others.some((a) => a.id !== art?.id) && (
              <button
                className="textBtn"
                onClick={() => {
                  const pos = others.findIndex((a) => a.id === art?.id)
                  replace(others[(pos + 1) % others.length].id)
                }}
              >
                <Shuffle />
                {t('换一张', 'Shuffle')}
              </button>
            )}
          </div>
          {art ? (
            <>
              <button
                className="dc-hero"
                onClick={() => tools.open(art, works)}
                aria-label={t('放大查看 ', 'View ') + desc(art, z)}
              >
                <img
                  key={art.id}
                  src={path(art)}
                  alt={desc(art, z)}
                  style={{ objectPosition: art.cat === 'fashion' ? '50% 25%' : 'center' }}
                />
                <Maximize />
              </button>
              <div className="dc-colors">
                {art.palette.slice(0, 5).map((hex, i) => (
                  <button
                    key={i}
                    title={hex}
                    aria-label={t('探索颜色 ', 'Explore ') + hex}
                    style={{ backgroundColor: hex }}
                    onClick={() => tools.colors?.(hex)}
                  />
                ))}
              </div>
              <div className="dc-meta">
                <h3>{workTitle(art, z)}</h3>
                <span>
                  {[
                    ...(art.title ? [category(art.cat, z)] : []),
                    ...tags(art)
                      .slice(0, 2)
                      .map((k) => label(k, z)),
                  ].join(' · ')}
                </span>
              </div>
              <p className="dc-prompt">
                {!changed && entry?.note ? (
                  <>
                    <Pencil />
                    {entry.note}
                  </>
                ) : (
                  prompt
                )}
              </p>
            </>
          ) : (
            <div className="dc-null">
              <CalendarDays />
              <p>
                {tile.filtered
                  ? t(
                      '这天记录的图片已被隐藏。你可以另选一张。',
                      'This recorded work is hidden. Pick another to replace it.',
                    )
                  : t(
                      '暂无可用作品。请更改过滤设置或自选图片。',
                      'No work available. Change your filters or choose a work.',
                    )}
              </p>
            </div>
          )}
          <div className="dc-actions">
            {art && (
              <button className="primary" onClick={openRecord}>
                {entry && !changed ? <Pencil /> : <Bookmark />}
                {entry && !changed ? edit : entry ? t('替换记录', 'Replace entry') : add}
              </button>
            )}
            {plan.pool.length > 0 && (
              <button className="textBtn" onClick={() => show('pick')}>
                <Images />
                {picker}
              </button>
            )}
            {changed && (
              <button
                className="textBtn"
                onClick={() => {
                  change(undefined)
                  say('')
                }}
              >
                <RotateCcw />
                {t('还原', 'Undo')}
              </button>
            )}
            {!changed && entry && (
              <button
                className="dc-trash"
                aria-label={t('删除记录', 'Remove entry')}
                onClick={() => show('remove')}
              >
                <Trash2 />
              </button>
            )}
          </div>
          {changed && (
            <p className="dc-tip">
              {t('切换日期前请先保存选图。', 'Save your pick before changing dates.')}
            </p>
          )}
          <div role="status" className="dc-tip">
            {message}
          </div>
          {art && (
            <div className="dc-actions dc-more">
              <button className="textBtn" onClick={() => p.transfer(art.id)}>
                <SwatchBook />
                {t('风格迁移', 'Style transfer')}
              </button>
              <button className="textBtn" onClick={() => p.curate([art.id])}>
                <Layers />
                {t('智能策展', 'Smart curation')}
              </button>
            </div>
          )}
        </section>
      </div>
      {panel === 'pick' && (
        <WorkPicker
          single
          initial={art ? [art.id] : []}
          index={index}
          zh={z}
          apply={(ids) => replace(ids[0])}
          close={close}
        />
      )}
      {panel === 'entry' && art && (
        <Dialog name="dc-dialog" title={entry ? edit : add} close={close}>
          <h2>{entry ? edit : add}</h2>
          <div className="dc-selected">
            <img src={path(art)} alt="" />
            <div>
              {day}
              <h3>{workTitle(art, z)}</h3>
            </div>
          </div>
          {entry && changed && (
            <p>{t('保存后会替换原来的图片。', 'Saving will replace the previous image.')}</p>
          )}
          <label>
            {t('随笔（选填）', 'Note (optional)')}
            <input
              value={note}
              maxLength={dayNoteLength}
              onChange={(e) => {
                fail(false)
                write(e.target.value)
              }}
              placeholder={t('这张作品让你想起什么？', 'What does this remind you of?')}
            />
          </label>
          <small>
            {t(
              '随笔会进入个人备份，不会写入作品集。',
              'Notes stay in your private backup and are omitted from portfolios.',
            )}
          </small>
          {error && (
            <p role="alert">
              {!entry && entries.length >= calendarLimit
                ? t('日历已满，请先删除旧记录。', 'Calendar full. Remove an older entry first.')
                : t('请移除特殊控制字符。', 'Please remove unsupported characters.')}
            </p>
          )}
          <div className="dc-actions">
            <button className="outline" onClick={close}>
              {t('取消', 'Cancel')}
            </button>
            <button className="primary" onClick={record}>
              <Check />
              {t('保存记录', 'Save entry')}
            </button>
          </div>
        </Dialog>
      )}
      {panel === 'remove' && (
        <Dialog name="dc-dialog" title={t('删除记录', 'Remove entry')} close={close}>
          <h2>{t('删除这天的记录？', 'Remove this entry?')}</h2>
          <p>
            {day} ·{' '}
            {t(
              '选图与随笔将从日历移除，收藏不会改变。',
              'The pick and note will be removed. Your saved works stay intact.',
            )}
          </p>
          <div className="dc-actions">
            <button className="outline" onClick={close}>
              {t('取消', 'Cancel')}
            </button>
            <button className="primary" onClick={remove}>
              {t('确认删除', 'Delete entry')}
            </button>
          </div>
        </Dialog>
      )}
      {panel === 'archive' && (
        <Dialog name="dc-dialog" title={journal} close={close}>
          <h2>{journal}</h2>
          {entries.length > 0 ? (
            <>
              <input
                type="search"
                aria-label={t('搜索记录', 'Search entries')}
                value={query}
                onChange={(e) => {
                  search(e.target.value)
                  more(24)
                }}
                placeholder={t('日期、作品或随笔', 'Date, work or note')}
              />
              <div className="dc-results">
                {results.slice(0, limit).map((r) => (
                  <button key={r.day} className="dc-selected" onClick={() => select(r.day)}>
                    {available.has(r.id) ? <img src={path(byId[r.id])} alt="" /> : <Bookmark />}
                    <div>
                      <small>{r.day}</small>
                      <h3>
                        {available.has(r.id)
                          ? workTitle(byId[r.id], z)
                          : t('作品已隐藏', 'Work hidden')}
                      </h3>
                      {available.has(r.id) && r.note && <p>{r.note}</p>}
                    </div>
                  </button>
                ))}
                {!results.length && <p>{t('没有匹配的记录。', 'No matching entries.')}</p>}
                {results.length > limit && (
                  <button className="outline" onClick={() => more(limit + 24)}>
                    {t('加载更多', 'Show more')}
                  </button>
                )}
              </div>
            </>
          ) : (
            <p>
              {t(
                '还没有记录。先选一天，点「记录这天」保存你喜欢的图片。',
                'No entries yet. Select a date and choose Save day.',
              )}
            </p>
          )}
        </Dialog>
      )}
      {panel === 'folio' && (
        <Dialog name="dc-dialog dc-collection" title={useMonth} close={close}>
          <h2>{useMonth}</h2>
          <div className="dc-choice">
            <button disabled={!visibleRecords} aria-pressed={savedOnly} onClick={() => only(true)}>
              {t('只用记录', 'Recorded only')}
            </button>
            <button aria-pressed={!savedOnly} onClick={() => only(false)}>
              {t('整月精选', 'Monthly highlights')}
            </button>
          </div>
          <p>
            {savedOnly
              ? t('按日期选取已记录的作品，最多 18 张。', 'Up to 18 recorded works, in date order.')
              : t(
                  '从整月的推荐与记录中等间隔选取最多 12 张。',
                  'Up to 12 evenly spaced picks from the full month, including suggestions.',
                )}
          </p>
          {folio && (
            <>
              <div className="dc-contact">
                {folioIds(folio).map((id) => (
                  <img key={id} src={path(byId[id])} alt={workTitle(byId[id], z)} />
                ))}
              </div>
              <small>
                {folioIds(folio).length}{' '}
                {t(
                  '张 · 自动去重，随笔和署名不会带入。',
                  'works · Duplicates, notes and bylines excluded.',
                )}
              </small>
              <div className="dc-actions">
                <button
                  className="outline"
                  onClick={() => {
                    close()
                    p.curate(folioIds(folio))
                  }}
                >
                  <Layers />
                  {t('智能策展', 'Smart curation')}
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    close()
                    p.portfolio(folio)
                  }}
                >
                  <BookOpen />
                  {t('编辑作品集', 'Edit portfolio')}
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </main>
  )
}
