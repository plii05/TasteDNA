'use client'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  Check,
  Heart,
  Undo2,
  X,
  History,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  Columns2,
  RefreshCw,
} from 'lucide-react'
import { byId, category, categories, all, path } from '../lib/gallery'
import { type Cat, type Vote, type Art, nextPair } from '../lib/engine'
import {
  photoFrame,
  center,
  zoomScale,
  maxZoom,
  gesture,
  movePhoto,
  swipeChoice,
  type Point,
} from '../lib/quizStage'
import { Spark, Dialog, covers, type Session } from './ui'
import QuizReview from './QuizReview'
import './quizStage.css'

export function Setup({
  preset,
  hasResult,
  replacing,
  zh,
  start,
  close,
}: {
  zh: boolean
  preset?: Cat | ''
  hasResult?: boolean
  replacing?: boolean
  start: (cats: Cat[]) => void
  close: () => void
}) {
  const [cats, set] = useState<Cat[]>(preset ? [preset] : [])
  const t = (cn: string, en: string) => (zh ? cn : en)
  const comprehensive = !cats.length || cats.length === categories.length
  return (
    <Dialog close={close} name="setup qs-setup" title={t('选择测试领域', 'Choose categories')}>
      <div className="qs-duration">
        {t('20 组选择', '20 pairs')}
        <i />
        {t('约 2 分钟', 'About 2 minutes')}
      </div>
      <h2>{t('哪些画面让你心动？', 'What catches your eye?')}</h2>
      <p>
        {t(
          '任选一个或多个领域，留空则体验全部。',
          'Pick one or more categories, or leave all blank to try the full mix.',
        )}
      </p>
      <div className="cats">
        {categories.map((c) => (
          <button
            key={c}
            aria-pressed={cats.includes(c)}
            onClick={() => set(cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c])}
          >
            <img alt="" src={path(byId[covers[c]])} />
            <b>{category(c, zh)}</b>
            <span>{cats.includes(c) && <Check size={16} />}</span>
          </button>
        ))}
      </div>
      {(hasResult || replacing) && (
        <p className="qs-notice">
          {replacing &&
            t('重新开始会替换当前未完成的测试。', 'Restarting replaces your unfinished test. ')}
          {hasResult &&
            t(
              '完成后更新画像，历史快照保留在审美轨迹中。',
              'Completing the test updates your profile and keeps past results in History.',
            )}
        </p>
      )}
      <button className="primary" onClick={() => start(cats)}>
        <Spark />
        {replacing
          ? t('重新开始测试', 'Restart test')
          : comprehensive
            ? t('开始综合测试', 'All categories')
            : t('开始测试', 'Start test')}
      </button>
    </Dialog>
  )
}

// The two panes have a common magnification but independent crop positions.
// No answer controls or model predictions are present while inspecting images.
function Pane({
  art,
  label,
  visible,
  zoom,
  change,
  zh,
}: {
  art: Art
  label: string
  visible: boolean
  zoom: number
  change: (z: number) => void
  zh: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [box, resize] = useState({ w: 0, h: 0 })
  const [position, move] = useState(center)
  const [error, fail] = useState(false)
  const frame = photoFrame(art, box, zoom, position)
  const fingers = useRef(new Map<number, Point>())
  const drag = useRef<{
    first: ReturnType<typeof gesture>
    frame: typeof frame
    zoom: number
  } | null>(null)
  useEffect(() => {
    const area = ref.current
    if (!area || !visible) return
    const update = () => {
      const w = area.clientWidth,
        h = area.clientHeight
      resize((old) => (old.w === w && old.h === h ? old : { w, h }))
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const watcher = new ResizeObserver(update)
    watcher.observe(area)
    return () => watcher.disconnect()
  }, [visible])
  useEffect(() => {
    if (zoom === 1) move(center)
  }, [zoom])
  useEffect(() => {
    fingers.current.clear()
    drag.current = null
  }, [visible, box])
  function locate(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 }
  }
  function begin() {
    drag.current = fingers.current.size
      ? { first: gesture([...fingers.current.values()]), frame, zoom }
      : null
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    if (fingers.current.delete(e.pointerId)) begin()
  }
  const title = (zh ? '对照图 ' : 'Photo ') + label
  return (
    <div
      className="qs-pane"
      ref={ref}
      role="group"
      hidden={!visible}
      tabIndex={zoom > 1 ? 0 : -1}
      aria-label={title}
      data-zoom={zoom > 1}
      onPointerDown={(e) => {
        if (error || e.button !== 0 || fingers.current.size >= 2) return
        e.currentTarget.setPointerCapture(e.pointerId)
        fingers.current.set(e.pointerId, locate(e))
        begin()
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onPointerMove={(e) => {
        const start = drag.current
        if (!start || !fingers.current.has(e.pointerId)) return
        fingers.current.set(e.pointerId, locate(e))
        const result = movePhoto(
          start.frame,
          box,
          start.zoom,
          start.first,
          gesture([...fingers.current.values()]),
        )
        change(result.scale)
        move(result.fraction)
      }}
      onKeyDown={(e) => {
        if (zoom <= 1 || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key))
          return
        e.preventDefault()
        const x = (Number(e.key === 'ArrowLeft') - Number(e.key === 'ArrowRight')) * 40
        const y = (Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown')) * 40
        move(movePhoto(frame, box, zoom, gesture([center]), gesture([{ x, y }])).fraction)
      }}
    >
      {error ? (
        <button className="outline" onClick={() => fail(false)}>
          <RefreshCw />
          {zh ? '重新加载' : 'Retry'}
        </button>
      ) : (
        <img
          alt={title}
          src={path(art)}
          draggable={false}
          onError={() => fail(true)}
          style={{
            transform: 'translate3d(' + frame.x + 'px,' + frame.y + 'px,0) scale(' + zoom + ')',
          }}
        />
      )}
      <span aria-hidden="true">{label}</span>
    </div>
  )
}

export function PairViewer({
  pair,
  zh,
  close,
}: {
  pair: [Art, Art]
  zh: boolean
  close: () => void
}) {
  const [zoom, change] = useState(1)
  const [view, set] = useState<'A' | 'B' | 'both'>('both')
  const t = (cn: string, en: string) => (zh ? cn : en)
  const title = t('放大对照', 'Compare details')
  const lower = t('缩小', 'Zoom out'),
    higher = t('放大', 'Zoom in')
  const reset = t('复位', 'Reset')
  return (
    <Dialog close={close} title={title} name="qs-inspect">
      <div className="qs-view">
        <div className="qs-switch" role="group" aria-label={t('查看方式', 'View mode')}>
          {(['A', 'both', 'B'] as const).map((name) => (
            <button key={name} aria-pressed={view === name} onClick={() => set(name)}>
              {name === 'both' ? (
                <>
                  <Columns2 />
                  {t('双图', 'Both')}
                </>
              ) : (
                name
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="qs-panes" data-double={view === 'both'}>
        {pair.map((art, i) => {
          const label = i ? 'B' : 'A'
          return (
            <Pane
              key={art.id}
              art={art}
              label={label}
              visible={view === 'both' || view === label}
              zoom={zoom}
              change={change}
              zh={zh}
            />
          )
        })}
      </div>
      <div className="qs-foot">
        <div className="qs-scaling">
          <button
            aria-label={lower}
            title={lower}
            disabled={zoom <= 1}
            onClick={() => change(zoomScale(zoom - 0.5))}
          >
            <ZoomOut />
          </button>
          <output>{Math.round(100 * zoom)}%</output>
          <button
            aria-label={higher}
            title={higher}
            disabled={zoom >= maxZoom}
            onClick={() => change(zoomScale(zoom + 0.5))}
          >
            <ZoomIn />
          </button>
          <button aria-label={reset} title={reset} disabled={zoom === 1} onClick={() => change(1)}>
            <RotateCcw />
          </button>
        </div>
        <p>
          {t('双图同步缩放，放大后可单独拖动。', 'Zoom both together. Drag each photo separately.')}
        </p>
        <button className="primary" onClick={close}>
          {t('返回答题', 'Back to test')}
        </button>
      </div>
    </Dialog>
  )
}

type QuizProps = {
  zh: boolean
  session: Session
  previous?: Vote[]
  restart: () => void
  update: (s: Session) => void
  exit: () => void
}

export function Quiz(props: QuizProps) {
  const { votes, cats, seed } = props.session
  const pair = useMemo(
    () => nextPair(all, votes, cats, seed, props.previous),
    [votes, cats, seed, props.previous],
  )
  // A compatibility click following a swipe can arrive after the next pair mounts.
  const swipeAt = useRef(-1000)
  // Reset image readiness, pointer state and open panels when the question changes.
  return <Question {...props} swipeAt={swipeAt} pair={pair} key={pair[0].id + '-' + pair[1].id} />
}

function Question({
  zh,
  session,
  restart,
  update,
  exit,
  pair,
  swipeAt,
}: QuizProps & { pair: [Art, Art]; swipeAt: { current: number } }) {
  const { votes } = session
  const [a, b] = pair
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [images, status] = useState<Record<string, 'ok' | 'error'>>({})
  const [attempt, retry] = useState(0)
  const pending = pair.some((x) => images[x.id] !== 'ok')
  const failed = pair.some((x) => images[x.id] === 'error')
  const [confirm, showConfirm] = useState(false)
  const [review, showReview] = useState(false)
  const [view, showViewer] = useState(false)
  const stage = votes.length < 6 ? 0 : votes.length < 12 ? 1 : votes.length < 16 ? 2 : 3
  const touch = useRef<Point | null>(null)
  const undo = () => update({ ...session, votes: votes.slice(0, -1) })
  function choose(choice: Vote['choice']) {
    if (!pending || choice === 'skip')
      update({ ...session, votes: [...votes, { a: a.id, b: b.id, choice }] })
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (view || review || confirm || document.querySelector('dialog[open]')) return
      if (e.repeat || e.altKey || e.metaKey || e.ctrlKey) return
      if (e.key === 'ArrowLeft' || e.key === '1') choose('a')
      if (e.key === 'ArrowRight' || e.key === '2') choose('b')
      if (e.key === 'Escape') exit()
      if (e.key === 'Backspace' && votes.length) {
        e.preventDefault()
        undo()
      }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  const stageTitle = (
    zh
      ? ['初步探索', '细分偏好', '探索边界', '偏好复核']
      : ['Discover', 'Narrow down', 'Close calls', 'Cross-check']
  )[stage]
  return (
    <main className="quiz qs-stage">
      <div className="qs-rail">
        <button className="textBtn" disabled={!votes.length} onClick={undo}>
          <Undo2 />
          {t('撤销', 'Undo')}
        </button>
        <div className="qs-step" aria-live="polite">
          <b>
            {String(votes.length + 1).padStart(2, '0')} <span>/ 20</span>
          </b>
          <small>{stageTitle}</small>
        </div>
        <button className="textBtn" onClick={exit}>
          {t('稍后继续', 'Resume later')}
          <X />
        </button>
      </div>
      <div
        className="qs-phases"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={20}
        aria-valuenow={votes.length}
        aria-label={t('已完成', 'Answered')}
      >
        {[0, 6, 12, 16].map((n, i) => (
          <div key={n}>
            {Array.from({ length: i < 2 ? 6 : 4 }, (_, k) => (
              <i
                key={k}
                data-state={n + k < votes.length ? 'done' : n + k === votes.length ? 'now' : 'next'}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="qs-heading">
        <div>
          <h2>{t('你更喜欢哪张？', 'Which do you prefer?')}</h2>
          <p>
            {category(a.cat, zh)} · {t('点击任一图片作答', 'Choose a work')}
          </p>
        </div>
        <button
          className="outline"
          disabled={pending}
          onClick={() => showViewer(true)}
          aria-haspopup="dialog"
        >
          <Maximize2 />
          {t('放大对照', 'Compare details')}
        </button>
      </div>
      <div
        className="qs-pair"
        aria-busy={pending && !failed}
        onTouchStart={(e) => {
          touch.current =
            e.touches.length === 1 && !pending
              ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
              : null
        }}
        onTouchCancel={() => {
          touch.current = null
        }}
        onTouchEnd={(e) => {
          const finger = e.changedTouches[0]
          const answer =
            touch.current &&
            finger &&
            swipeChoice(touch.current, { x: finger.clientX, y: finger.clientY })
          touch.current = null
          if (answer) {
            swipeAt.current = performance.now()
            if (e.cancelable) e.preventDefault()
            choose(answer)
          }
        }}
      >
        {pair.map((art, i) => (
          <button
            disabled={pending}
            key={art.id}
            onClick={(e) => {
              if (e.detail === 0 || performance.now() - swipeAt.current > 400) choose(i ? 'b' : 'a')
            }}
            aria-label={zh ? (i ? '右图' : '左图') : i ? 'Right' : 'Left'}
            aria-keyshortcuts={i ? '2 ArrowRight' : '1 ArrowLeft'}
          >
            <img
              key={attempt}
              onLoad={() => status((r) => ({ ...r, [art.id]: 'ok' }))}
              onError={() => status((r) => ({ ...r, [art.id]: 'error' }))}
              src={path(art)}
              draggable={false}
              alt={t('候选照片', 'Photo')}
              style={{ visibility: pending ? 'hidden' : 'visible' }}
            />
            <span>{i ? 'B' : 'A'}</span>
          </button>
        ))}
        {pending && (
          <div role="status" className="qs-loading">
            {failed ? (
              <>
                <span>{t('图片加载失败', 'Image unavailable')}</span>
                <button
                  className="textBtn"
                  onClick={() => {
                    status({})
                    retry((n) => n + 1)
                  }}
                >
                  <RefreshCw />
                  {t('重新加载', 'Retry')}
                </button>
              </>
            ) : (
              t('加载中…', 'Loading…')
            )}
          </div>
        )}
      </div>
      <div className="actions qs-answers">
        <button className="outline" disabled={pending} onClick={() => choose('both')}>
          <Heart />
          {t('都喜欢', 'Both')}
        </button>
        <button className="outline" disabled={pending} onClick={() => choose('none')}>
          {t('都不喜欢', 'Neither')}
        </button>
        <button className="textBtn" onClick={() => choose('skip')}>
          {t('跳过', 'Skip')}
        </button>
      </div>
      <div className="qr-links">
        {votes.length > 0 && (
          <button className="textBtn" onClick={() => showReview(true)} aria-haspopup="dialog">
            <History aria-hidden="true" />
            {t('回看与改选', 'Review answers')}
          </button>
        )}
        <button className="textBtn quiz-restart" onClick={() => showConfirm(true)}>
          {t('重新选择领域', 'Change categories')}
        </button>
      </div>
      {view && <PairViewer pair={pair} zh={zh} close={() => showViewer(false)} />}
      {review && (
        <QuizReview
          zh={zh}
          votes={votes}
          close={() => showReview(false)}
          apply={(next) => {
            showReview(false)
            update({ ...session, votes: next })
          }}
        />
      )}
      {confirm && (
        <Dialog
          close={() => showConfirm(false)}
          title={t('重新选择领域', 'Change categories')}
          name="reset"
        >
          <h2>{t('重新选择领域？', 'Start a new test?')}</h2>
          <p>
            {t(
              '开始新测试后，当前进度会被替换。已完成的档案、收藏和历史不受影响。',
              'Starting a new test will replace this draft. Your completed profile, saves and history will stay.',
            )}
          </p>
          <div className="actions">
            <button className="outline" onClick={() => showConfirm(false)}>
              {t('继续当前测试', 'Continue this test')}
            </button>
            <button
              className="primary"
              onClick={() => {
                showConfirm(false)
                restart()
              }}
            >
              {t('选择领域', 'Choose categories')}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
