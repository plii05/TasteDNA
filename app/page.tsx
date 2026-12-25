'use client'
import { useEffect, useState, useRef, useMemo } from 'react'
import { Globe2, UsersRound, Menu, X, Check, Sun, Moon, Cloud, CloudCheck } from 'lucide-react'
import { type Art, type Cat } from '../lib/engine'
import { byId, all } from '../lib/gallery'
import BrandStudio from './BrandStudio'
import { brandKey } from '../lib/brandStore'
import { matchRoute, matchFragment } from '../lib/friends'
import './renew.css'
import Community from './Community'
import Trial from './Trial'
import { coreSection, destinations } from '../lib/coreNav'
import './shell49.css'
import './trial.css'
import Horizon from './Horizon'
import { useHorizon } from './useHorizon'
import { standard } from '../lib/horizonSettings'
import FeedbackPage, { FeedbackEditor, type FeedbackActions } from './Feedback'
import { availableFeedback } from '../lib/feedbackView'
import { useFeedbackMemory } from './useFeedbackMemory'
import Pulse, { useStudyVisits } from './Pulse'
import { stepPulse, readPulse } from '../lib/pulseRecorder'
import { stopStudy, owesWithdrawal } from '../lib/pulseSync'
import { Mark, Dialog, Spark, type Session } from './ui'
import { Home, Editions } from './Edits'
import Scenes from './Scenes'
import Atlas from './Atlas'
import Camp from './Camp'
import { campKey, emptyJournal, readJournal } from '../lib/campJournal'
import { blankAtlas, mapStorage, markVisit, readAtlas } from '../lib/atlasMemory'
import CreativeNav from './CreativeNav'
import Assignments from './Assignments'
import { firstDraftKey } from '../lib/firstPreview'
import { practiceKey } from '../lib/practiceLog'
import type { PersonalPhoto } from '../lib/photoTypes'
import Advisor, { type SessionPhoto } from './Advisor'
import Photos from './Photos'
import { clearShelf } from '../lib/photoVault'
import Space from './Space'
import ViewingRoom from './ViewingRoom'
import { screening, type Screening } from '../lib/viewing'
import { readTune } from '../lib/tuning'
import Curator from './Curator'
import VisualWalk from './VisualWalk'
import { wallBoard, projectName, exhibitBook, type Experience } from '../lib/space'
import { eligible } from '../lib/recipes'
import ShareCard from './ShareCard'
import TasteReport from './TasteReport'
import { sceneFor } from '../lib/scenes'
import DomainTaste from './DomainTaste'
import { Quiz, Setup } from './QuizStage'
import { edition, openRecipe } from '../lib/edits'
import { normalizeHex } from '../lib/colorMatch'
import { shortlistLimit, toggleShortlist } from '../lib/shortlist'
import ColorJourney from './ColorJourney'
import Shortlist from './Shortlist'
import { cleanBoardText } from '../lib/boards'
import { Lightbox, Dna, Explore, Feed, initial } from './Browse'
import Friends from './Friends'
import History from './History'
import Reference from './Reference'
import Studio from './Studio'
import { studioPool } from '../lib/studioGallery'
import CreativeCenter from './CreativeCenter'
import PortraitLab from './PortraitLab'
import { initialLab, type Use } from '../lib/portraitLab'
import MoodStudio from './MoodStudio'
import { learningKey } from '../lib/variantLearning'
import { moodKey, type Seed } from '../lib/moodProject'
import Evaluation from './Evaluation'
import QuizReview from './QuizReview'
import type { Recipe } from '../lib/recipes'
import Transfer from './Transfer'
import Sync from './Sync'
import CloudSync from './CloudSync'
import { serverOptions } from '../lib/api'
import {
  append,
  applyPicks,
  revise,
  boardLimit,
  hiddenAfterBoardChange,
  tasteBoards,
  changed,
  finish,
  portrait,
  snapshot,
  type AppState as State,
} from '../lib/archive'
import { readLocal } from '../lib/transfer'
import Books from './Books'
import { SharedEdition } from './SharedEdition'
import FirstPicks from './FirstPicks'
import { bookPhotos, newBook, reconcileBoard, type Book } from '../lib/book'
import Boards, { type Board } from './Boards'

import Weekly from './Weekly'
import Assistant, { modeFrom, type BriefSession, type Mode as AssistantMode } from './Assistant'
import { issueBoard, type Draft as WeeklyDraft } from '../lib/weekly'
import Growth from './Growth'
import Year from './Year'
import Shows from './Shows'
import PickTogether from './PickTogether'
import JournalNav, { isJournal } from './JournalNav'

import Stream from './Stream'
import Profile, { PersonalNav } from './Profile'
import Portfolio, { PublicFolio, type FolioDraft } from './Portfolio'
import PocketNav from './PocketNav'
import { spaceIndex } from '../lib/space'
import { emptyShowcase, starter, featuredWorks, type Showcase, type Folio } from '../lib/folio'

import Calendar from './Calendar'
import Translate from './Translate'
import Changes from './Changes'
import Exhibit from './Exhibit'
import type { Story } from '../lib/exhibit'
import IdeasNav, { isIdea } from './IdeasNav'

const pages = [
  'home',
  'trial',
  'community',
  'explore',
  'feed',
  'feed/picks',
  'studio',
  'boards',
  'moodboard',
  'designer',
  'creative',
  'variants',
  'brand',
  'dna',
  'report',
  'space',
  'profile',
  'portfolio',
  'photos',
  'insights',
  'stylebook',
  'evolution',
  'atlas',
  'camp',
  'advisor',
  'practice',
  'calendar',
  'translate',
  'changes',
  'exhibit',
  'discover',
  'folio',
  'assistant',
  'weekly',
  'growth',
  'year',
  'shows',
  'together',
  'curate',
  'walk',
  'scenes',
  'test',
  'reference',
  'friends',
  'history',
  'pulse',
  'feedback',
  'evaluation/feedback',
  'evaluation/horizon',
  'evaluation/retrieval',
  'horizon',
  'sync',
  'evaluation',
  'evaluation/me',
  'colors',
  'edits',
  'books',
  'read',
] as const
type Page = (typeof pages)[number]
const clean: State = {
  zh: true,
  night: false,
  draft: null,
  done: null,
  boards: [{ id: 'main', name: '', ids: [] }],
  hidden: [],
  history: [],
}
const key = 'tastedna.v1'
function getPage() {
  if (location.hash.startsWith('#folio/')) return 'folio'
  if (location.hash.startsWith('#assistant/')) return 'assistant'
  if (location.hash.startsWith('#together/')) return 'together'
  if (location.hash === '#feed/tune') return 'feed'
  if (location.hash.startsWith('#scenes/')) return 'scenes'
  if (location.hash.startsWith('#read/')) return 'read'
  if (location.hash.startsWith('#books/')) return 'books'
  if (location.hash.startsWith('#edits/')) return 'edits'
  if (location.hash.startsWith('#colors/')) return 'colors'
  return pages.find((p) => p === location.hash.slice(1)) ?? 'home'
}
export default function App() {
  const [state, setState] = useState<State>(clean)
  const [loaded, mount] = useState(false),
    [local, persist] = useState(true)
  const [page, setPage] = useState<Page>('home')
  useStudyVisits(loaded, page)
  const pulseSave = useRef<{ id: string; save: () => void } | undefined>(undefined)
  const [studyError, studyWarn] = useState(false)
  const [assistantMode, setAssistantMode] = useState<AssistantMode>('find')
  const [brief, setBrief] = useState<BriefSession>({})
  const [calendarDay, selectDay] = useState('')
  const [sourceWork, chooseSource] = useState('')
  const [storySeeds, setStorySeeds] = useState<string[]>([])
  const [storyDraft, rememberStory] = useState<Story[]>([])
  const [today, setToday] = useState(0)
  const exploration = useHorizon()
  const feedbackStore = useFeedbackMemory()
  const [rating, rate] = useState<Art | null>(null)
  const [feedbackError, warnFeedback] = useState(false)
  const [draftWeek, rememberWeek] = useState<WeeklyDraft>()
  const [roundHash, setRoundHash] = useState('')
  const [roundSeed, setRoundSeed] = useState<string[]>([])
  const [roundId, nextRound] = useState(0)
  const [sharedHash, setShared] = useState('')
  const [bookId, setBookId] = useState('')
  const shortlist = state.shortlist ?? []
  function shelve(input: string[] | ((old: string[]) => string[])) {
    setState((prev) => {
      const next = typeof input === 'function' ? input(prev.shortlist ?? []) : input
      return { ...prev, shortlist: next.length ? next : undefined }
    })
  }
  const [creation, setCreation] = useState<{ from: Page; seeds: string[] }>({
    from: 'home',
    seeds: [],
  })
  const [card, showCard] = useState<boolean | 'persona'>(false)
  const [room, screen] = useState<Screening | 'featured' | null>(null)
  const [tuning, setTuning] = useState(() => readTune(null))
  const [tuneJump, setTuneJump] = useState(0)
  const [sceneId, selectScene] = useState('')
  const confirmedDeparture = useRef<string>('')
  function mayLeavePhotos() {
    if (!document.querySelector('.mx[data-unsaved="true"]')) return true
    return window.confirm(
      document.documentElement.lang.startsWith('zh')
        ? '离开将放弃混合展览中尚未保存的修改。确认离开？'
        : 'Leave and discard the unsaved edits in this mixed show?',
    )
  }
  const sceneOrigin = useRef<Page>('home')
  const [slug, edit] = useState('')
  const [journey, ink] = useState('')
  const [deck, setDeck] = useState<Art[]>([])
  const [folioHash, setFolioHash] = useState('')
  const [writing, write] = useState<FolioDraft>()
  const [replaceFolio, replaceWith] = useState<FolioDraft>()
  const [guest, setGuest] = useState('')
  const [startLook, prepareLook] = useState<{ ids: string[]; recipe?: Recipe }>({ ids: [] })
  const [review, askReview] = useState(false)
  // A shortlist can start another analysis or studio session without changing routes.
  const [sessionId, newSession] = useState(0)
  const [profileLab, changeLab] = useState(initialLab)
  const [creativeProfile, sendProfile] = useState<{ values: number[]; use: Use }>()
  const [centerKey, inspectProject] = useState<string>()
  const [openBrand, chooseBrand] = useState<string>()
  useEffect(() => {
    if (page !== 'creative') {
      inspectProject(undefined)
      sendProfile(undefined)
    }
    if (page !== 'brand') chooseBrand(undefined)
  }, [page])
  const [brandRefs, referenceBrand] = useState<string[]>()
  useEffect(() => {
    if (page !== 'brand') referenceBrand(undefined)
  }, [page])
  const [moodSeed, launchMood] = useState<Seed>()
  useEffect(() => {
    if (page !== 'moodboard') launchMood(undefined)
  }, [page])
  const [seedPhotos, seedReference] = useState<Art[]>([])
  const [campData, setCampData] = useState(emptyJournal)
  const [campState, setCampState] = useState<'local' | 'blocked' | 'conflict'>('local')
  const [homework, setHomework] = useState<{ day?: number; photo?: PersonalPhoto }>({})
  const [consult, reviewPhoto] = useState<SessionPhoto>({})
  useEffect(() => {
    if (page !== 'advisor' && page !== 'camp') reviewPhoto({})
    if (page !== 'practice') setHomework({})
  }, [page])
  const campRaw = useRef<string | null>(null)
  const [atlasData, routeMap] = useState(blankAtlas)
  const [routeLocal, localMap] = useState(true)
  const [routeTouched, touchMap] = useState(false)
  const [opened, remember] = useState<string[]>([])
  const [sync, showSync] = useState(false)
  const [server, setServer] = useState<ReturnType<typeof serverOptions>>()
  const [account, setAccount] = useState<{
    name: string
    owner: string
    revision: number | null
    point: State | null
  } | null>(null)
  const restoredPoint = useRef<State | null>(null)
  const point = account?.point
  const synced =
    account?.revision &&
    point &&
    state.calendar === point.calendar &&
    state.showcase === point.showcase &&
    state.boards === point.boards &&
    state.shortlist === point.shortlist &&
    state.history === point.history &&
    state.hidden === point.hidden &&
    state.done === point.done &&
    state.draft === point.draft
      ? { owner: account.owner, revision: account.revision }
      : undefined
  const [transfer, showTransfer] = useState(false)
  const [openBoard, focusBoard] = useState('')
  const [emptyTest, showEmpty] = useState(false)
  const afterTest = useRef<Page>('dna')
  const storageBlocked = useRef(false)
  const lastProfile = useRef<string | null>(null)
  const [staleProfile, setStaleProfile] = useState(false)
  const [preset, setPreset] = useState<Cat | ''>('')
  const [setup, ask] = useState(false),
    [menu, showMenu] = useState(false),
    [detail, open] = useState<Art | null>(null)
  const [filter, setFilter] = useState(initial),
    [notice, setNotice] = useState(''),
    [confirm, reset] = useState(false)
  const [includeLibrary, includePhotos] = useState(true)
  const [purging, purge] = useState(false)
  const [purgeError, warnPurge] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { zh: z, night, boards, hidden, draft, done } = state
  const t = (cn: string, en: string) => (z ? cn : en)
  const patch = (s: Partial<State>) => setState((prev) => ({ ...prev, ...s }))
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key)
      lastProfile.current = raw
      if (raw) setState(readLocal(raw))
    } catch {
      storageBlocked.current = true
      persist(false)
    }
    try {
      routeMap(readAtlas(localStorage.getItem(mapStorage)))
    } catch {
      localMap(false)
    }
    try {
      campRaw.current = localStorage.getItem(campKey)
      if (campRaw.current) setCampData(readJournal(campRaw.current))
    } catch {
      setCampState('blocked')
    }
    setServer(serverOptions())
    mount(true)
    const tick = () => {
      const now = Date.now()
      setToday((prev) =>
        new Date(prev).toDateString() === new Date(now).toDateString() ? prev : now,
      )
    }
    tick()
    const clock = setInterval(tick, 60000)
    document.addEventListener('visibilitychange', tick)
    function route() {
      const approved = confirmedDeparture.current === location.hash && !!location.hash
      confirmedDeparture.current = ''
      if (getPage() !== 'photos' && !approved && !mayLeavePhotos()) {
        history.replaceState(history.state, '', '#photos')
        return
      }
      replaceWith(undefined)
      setFolioHash(getPage() === 'folio' ? location.hash : '')
      if (getPage() === 'assistant') setAssistantMode(modeFrom(location.hash))
      setRoundHash(getPage() === 'together' ? location.hash : '')
      if (getPage() !== 'together') setRoundSeed([])
      const invitation = matchRoute(location.hash)
      setGuest(invitation?.code ?? '')
      setShared(getPage() === 'read' ? location.hash : '')
      setBookId(location.hash.startsWith('#books/') ? location.hash.slice(7) : '')
      showCard(false)
      screen(location.hash === '#immersive' ? 'featured' : null)
      setTuneJump(location.hash === '#feed/tune' ? 1 : 0)
      if (getPage() === 'scenes') selectScene(sceneFor(location.hash.slice(8)).slug)
      if (getPage() === 'edits') edit(location.hash.slice(7))
      if (getPage() === 'colors') ink(normalizeHex(location.hash.slice(8)))
      if (getPage() !== 'reference') seedReference([])
      rate(null)
      setPage(invitation?.page ?? getPage())
      if (invitation) afterTest.current = 'friends'
      showMenu(false)
      open(null)
      ask(false)
      askReview(false)
      showTransfer(false)
      showSync(false)
      reset(false)
      window.scrollTo(0, 0)
    }
    route()
    const checkTab = (e: StorageEvent) => {
      if (e.key !== key && e.key !== null) return
      try {
        setStaleProfile(lastProfile.current !== localStorage.getItem(key))
      } catch {
        persist(false)
      }
    }
    addEventListener('storage', checkTab)
    addEventListener('hashchange', route)
    return () => {
      removeEventListener('storage', checkTab)
      removeEventListener('hashchange', route)
      clearInterval(clock)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  useEffect(() => {
    if (loaded) {
      document.documentElement.lang = z ? 'zh-CN' : 'en'
      document.documentElement.dataset.theme = night ? 'night' : 'day'
      if (storageBlocked.current) return
      try {
        // A different tab may have restored a cloud copy. Do not let an older
        // tab resurrect the pre-restore state when it next changes a setting.
        if (localStorage.getItem(key) !== lastProfile.current) {
          setStaleProfile(true)
          return
        }
        const raw = JSON.stringify(state)
        if (raw !== lastProfile.current) localStorage.setItem(key, raw)
        lastProfile.current = raw
        persist(true)
      } catch {
        persist(false)
      }
    }
  }, [state, loaded])
  useEffect(() => {
    if (!loaded) return
    const item = destinations.find(([id]) => id === coreSection(page))
    const title = page === 'community' ? (z ? '审美社区' : 'Community') : item?.[z ? 2 : 3]
    document.title = title ? 'TasteDNA · ' + title : 'TasteDNA · 审美基因'
  }, [loaded, page, z])
  useEffect(() => {
    if (!loaded || !routeTouched) return
    try {
      if (!atlasData.route.length && !atlasData.visits.length) localStorage.removeItem(mapStorage)
      else localStorage.setItem(mapStorage, JSON.stringify(atlasData))
      localMap(true)
    } catch {
      localMap(false)
    }
  }, [atlasData, loaded, routeTouched])
  useEffect(() => {
    // A newly confirmed vote can be later than the clock at initial page load.
    setToday(Date.now())
  }, [state.history])
  function go(p: Page, carry = false, suffix = '', leavingApproved = false) {
    if (p !== 'photos' && !leavingApproved && !mayLeavePhotos()) return
    if (p !== 'boards') focusBoard('')
    const fragment = matchFragment(p, carry ? guest : '') + suffix
    if (location.hash !== '#' + fragment) {
      confirmedDeparture.current = '#' + fragment
      window.location.hash = fragment
    }
    if (!carry) setGuest('')
    setPage(p)
    open(null)
    showMenu(false)
    ask(false)
    window.scrollTo({ top: 0 })
  }
  function updateBrief(value: BriefSession) {
    setBrief((prev) => ({ ...prev, ...value }))
  }
  function assist(mode: AssistantMode = 'find', value?: BriefSession) {
    if (value) updateBrief(value)
    setAssistantMode(mode)
    go('assistant', false, mode === 'find' ? '' : '/' + mode)
  }
  function askAssistant(q: string) {
    const query = q.trim().slice(0, 180)
    assist('find', query ? { query } : undefined)
  }
  function invite(ids: string[] = []) {
    setRoundSeed(ids.slice(0, 6))
    nextRound((n) => n + 1)
    setRoundHash('#together')
    go('together')
  }
  function toast(s: string) {
    if (timer.current) clearTimeout(timer.current)
    setNotice(s)
    timer.current = setTimeout(() => setNotice(''), 1850)
  }
  function change(list: Board[]) {
    if (list.length > boardLimit) {
      toast(t('灵感板已达上限，请先删除一个。', 'Board limit reached. Delete a board first.'))
      return false
    }
    const prev = new Map(boards.map((b) => [b.id, b]))
    for (const b of list) {
      const original = prev.get(b.id)
      if (!original?.book || b.ids === original.ids) continue
      if (
        bookPhotos(original.book).some((id) => !b.ids.includes(id)) &&
        !window.confirm(
          b.ids.length
            ? t(
                '画册也在用这张照片。移除后会同步调整画册，并删除对应图注。继续移除？',
                'This photo is used in your book. Remove it and its caption from the book too?',
              )
            : t(
                '移除最后一张照片将同时删除这本画册和封面。继续移除？',
                'Removing the final photo will also delete its book and cover. Continue?',
              ),
        )
      )
        return false
    }
    if (
      page === 'feed' &&
      detail &&
      pulseSave.current?.id === detail.id &&
      !saved.includes(detail.id) &&
      list.some((b) => b.id === 'main' && b.ids.includes(detail.id))
    )
      pulseSave.current.save()
    patch({
      boards: list.map((b) => (prev.get(b.id) === b ? b : reconcileBoard(b))),
      hidden: hiddenAfterBoardChange(boards, list, hidden),
    })
    return true
  }
  const saved = boards.find((b) => b.id === 'main')!.ids
  const votes = done?.votes ?? []
  const current = snapshot(state, 'manual', Date.now())
  const { ids, target } = current ?? portrait(state)
  const positive = ids.map((id) => byId[id])
  const canSave = !!current && changed(state.history.at(-1), current)
  function saveHistory() {
    const history = append(state.history, snapshot(state, 'manual', Date.now()))
    if (history !== state.history) {
      patch({ history })
      toast(t('已保存当前偏好', 'Snapshot saved'))
    }
  }
  function mood(ids: string[], name?: string) {
    const safe = eligible(
      [...new Set(ids)].filter((id) => Object.hasOwn(byId, id)).map((id) => byId[id]),
      hidden,
      state.muted ?? [],
    )
    if (!safe.length) {
      toast(t('没有可用的作品', 'No eligible works'))
      return
    }
    launchMood({ ids: safe.slice(0, 12).map((a) => a.id), name })
    go('moodboard')
  }
  function studio(ids: string[] = [], recipe?: Recipe) {
    newSession((id) => id + 1)
    prepareLook({ ids, recipe })
    go('studio')
  }
  function books(id = '') {
    setBookId(id)
    go('books', false, id ? '/' + id : '')
  }
  function makeBoard(
    ids: string[],
    source = 'match',
    theme?: string,
    recipe?: Recipe,
    book?: Book,
    note?: string,
  ) {
    const base =
      theme ??
      (source === 'reference'
        ? t('参考图灵感', 'Photo inspiration')
        : t('双人灵感板', 'Shared picks'))
    const name = projectName(base, t('灵感', 'Inspiration'), boards)
    const prefix = recipe
      ? 'lab-'
      : source === 'reference'
        ? 'ref-'
        : source === 'match'
          ? 'duo-'
          : 'set-'
    let now = Date.now()
    while (boards.some((b) => b.id === prefix + now)) now++
    const id = prefix + now
    if (
      !change([
        ...boards,
        {
          id,
          name,
          ids,
          ...(book ? { book, projectOnly: true } : {}),
          ...(source === 'project' ? { projectOnly: true } : {}),
          ...(note ? { note: cleanBoardText(note.slice(0, 280)) } : {}),
          ...(recipe ? { recipe } : {}),
        },
      ])
    )
      return
    if (book) books(id)
    else {
      focusBoard(id)
      go('boards')
    }
    toast(t('已创建「' + name + '」', 'Created ' + name))
    return true
  }
  function begin(dest: Experience, seeds: string[] = []) {
    const from: Page =
      page === 'curate' || page === 'walk'
        ? creation.from
        : page === 'test' || page === 'read' || page === 'edits' || page === 'colors'
          ? 'home'
          : page
    setCreation({ from, seeds })
    newSession((n) => n + 1)
    go(dest)
  }
  function saveExhibition(ids: string[], title: string, intro: string, book: boolean) {
    const works = eligible(
      [...new Set(ids)].filter((id) => Object.hasOwn(byId, id)).map((id) => byId[id]),
      hidden,
      state.muted ?? [],
    ).map((a) => a.id)
    if (!works.length) return
    if (book) saveBook(exhibitBook(works, title, intro))
    else makeBoard(works, 'project', title, undefined, undefined, intro)
  }
  function saveBook(book: Book) {
    return makeBoard(
      bookPhotos(book),
      'set',
      book.cover.title.trim() || t('新画册', 'New book'),
      undefined,
      book,
    )
  }
  function inspectArt(a: Art, list: Art[] = []) {
    pulseSave.current = undefined
    setDeck(list)

    visitPrint(a.id)
    open(a)
  }
  function visitPrint(id: string) {
    if (page === 'atlas' || (page === 'explore' && filter.mode === 'map')) {
      touchMap(true)
      routeMap((old) => markVisit(old, id))
    }
    remember((old) => (old.at(-1) === id ? old : [...old.filter((key) => key !== id), id]))
  }
  function closeRoom() {
    screen(null)
    if (location.hash === '#immersive') window.history.replaceState(null, '', '#home')
  }
  function fineTune(reference?: Art) {
    if (reference) setTuning((old) => ({ ...old, anchor: reference.id }))
    if (page === 'feed') {
      open(null)
      setTuneJump((n) => n + 1)
    } else go('feed', false, '/tune')
  }
  const mapSeen = [
    ...new Set([
      ...opened,
      ...votes.flatMap((v) => [v.a, v.b]),
      ...(draft?.votes ?? []).flatMap((v) => [v.a, v.b]),
      ...hidden,
    ]),
  ]
  function filterFeed(muted: string[], next: string[]) {
    patch({
      muted,
      ...(next.length === hidden.length && next.every((id, i) => id === hidden[i])
        ? {}
        : { hidden: next }),
    })
  }
  function viewScene(slug?: string) {
    if (page !== 'scenes') sceneOrigin.current = page === 'test' || page === 'read' ? 'home' : page
    const id = sceneFor(slug).slug
    selectScene(id)
    go('scenes', false, '/' + id)
  }
  function showEdit(id = '') {
    edit(id)
    go('edits', false, id ? '/' + id : '')
  }
  function colors(hex = '') {
    const normalized = normalizeHex(hex)
    ink(normalized)
    go('colors', false, normalized ? '/' + normalized.slice(1) : '')
  }
  const experiment = (ids: string[]) =>
    studio(ids, ids.length ? openRecipe(ids, hidden, state.muted ?? []) : undefined)
  const tools = {
    immerse: (list?: Art[], first?: Art, title?: string) => {
      screen(screening(list, first, hidden, state.muted ?? [], title))
      open(null)
      showMenu(false)
    },
    shortlist,
    pick: (a: Art) => {
      const full = !shortlist.includes(a.id) && shortlist.length >= shortlistLimit
      if (full) {
        toast(t('灵感夹已满，请先移除一张', 'Shortlist full. Remove a photo first.'))
        return
      }
      shelve((q) => toggleShortlist(q, a.id))
    },
    colors,
    server,
    synced,
    zh: z,
    open: inspectArt,
    saved,
    toggle: (a: Art, afterSave?: () => void, afterRemove?: () => void) => {
      const ok = change(
        boards.map((b) =>
          b.id !== 'main'
            ? b
            : {
                ...b,
                ids: saved.includes(a.id) ? saved.filter((i) => i !== a.id) : [a.id, ...saved],
              },
        ),
      )
      if (ok && !saved.includes(a.id)) afterSave?.()
      if (ok && saved.includes(a.id)) afterRemove?.()
      if (ok && !detail)
        toast(
          saved.includes(a.id)
            ? t('已移出我的收藏', 'Removed from Saved')
            : t('已加入我的收藏', 'Added to Saved'),
        )
    },
  }
  const personal = { tools, positive, target }
  const available = useMemo(
    () => availableFeedback(feedbackStore.memory, hidden, state.muted ?? [], Date.now()),
    [feedbackStore.memory, hidden.join(','), (state.muted ?? []).join(','), today],
  )
  const feedback: FeedbackActions = {
    store: feedbackStore,
    available,
    edit: (a) => {
      open(null)
      rate(a)
    },
    manage: () => go('feedback'),
    notify: toast,
  }
  const hasLearnedFeed = feedbackStore.memory.enabled && available.length > 0
  const seriesProps = {
    ...personal,
    hidden,
    muted: state.muted ?? [],
    save: saveExhibition,
    invite,
    now: today,
  }
  const profile = state.showcase ?? emptyShowcase
  const index = spaceIndex({ boards, shortlist, opened, votes, hidden, muted: state.muted ?? [] })
  function saveProfile(data: Showcase) {
    if (writing?.id && !data.folios.some((s) => s.id === writing.id)) write(undefined)
    patch({ showcase: data })
  }
  function beginFolio(draft: FolioDraft) {
    replaceWith(undefined)
    write(draft)
    go('portfolio')
  }
  function compose(seed: string[] = [], edit?: string, value?: Folio, preview = false) {
    const start = featuredWorks(index, profile, z)
    const next = {
      id: edit,
      value:
        value ??
        (seed.length
          ? starter(index, profile, z, seed)
          : {
              ...starter(index, profile, z),
              sections: [{ title: z ? '初见' : 'First sight', ids: [] }],
            }),
      signed: !!(value?.name || value?.bio),
      preview,
      example: !value && start.example && !!seed.length && seed.join() === start.ids.join(),
    }
    if (writing?.dirty) return replaceWith(next)
    beginFolio(next)
  }
  function transferStyle(id: string) {
    chooseSource(index.visible([id])[0] ?? '')
    go('translate')
  }
  function smartCurate(ids: string[]) {
    rememberStory([])
    setStorySeeds(index.visible(ids).slice(0, 18))
    go('exhibit')
  }
  function clearIdeas() {
    selectDay('')
    chooseSource('')
    setStorySeeds([])
    rememberStory([])
  }
  const ideaProps = { ...personal, hidden, muted: state.muted ?? [], index, curate: smartCurate }
  const editStory = (value: Folio) => compose([], undefined, value)
  const profileProps = { tools, index, profile, compose, save: saveProfile }
  const currentTune = readTune(tuning, hidden, state.muted)
  useEffect(() => {
    if (tuning.anchor && !currentTune.anchor) setTuning((prev) => ({ ...prev, anchor: '' }))
  }, [tuning.anchor, currentTune.anchor])
  function startDomain(cat: Cat) {
    afterTest.current = 'dna'
    if (draft?.cats.length === 1 && draft.cats[0] === cat) return go('test')
    setPreset(cat)
    ask(true)
  }
  function start() {
    setPreset('')
    afterTest.current = guest
      ? 'friends'
      : page === 'friends' ||
          page === 'history' ||
          page === 'changes' ||
          page === 'insights' ||
          page === 'evaluation/me'
        ? page
        : 'dna'
    if (draft) go('test', !!guest)
    else ask(true)
  }
  function update(s: Session) {
    if (s.votes.length >= 20) {
      stepPulse('complete')
      const next = finish(state, s, Date.now())
      const valid = next.done === s
      setState(next)
      go(guest ? 'friends' : valid ? afterTest.current : 'dna', !!guest)
      showEmpty(!valid)
      afterTest.current = 'dna'
    } else patch({ draft: s })
  }
  function analyze(arts: Art[] = []) {
    newSession((id) => id + 1)
    seedReference(arts)
    go('reference')
  }
  const browse = (cat: Cat | '' = '', q = '', refId = '') => {
    setFilter({ ...initial, cat, q, refId })
    go('explore')
  }
  const status = draft
    ? t('继续测试', 'Resume test') + ' · ' + draft.votes.length + '/20'
    : done
      ? t('重新测试', 'Retake test')
      : t('开始审美测试', 'Discover my DNA')
  const testing = page === 'test' && !!draft
  const hasDNA = !!current || positive.length > 0
  const feedReady = positive.length > 0
  const needsProfile = page === 'history' || page === 'friends'
  const isProfile = needsProfile || page === 'dna' || page === 'report'
  const syncLabel = t('账号与同步', 'Account & sync')
  function manageAccount() {
    if (!server?.available) return go('sync')
    restoredPoint.current = null
    showMenu(false)
    showSync(true)
  }
  function restore(restored: State, cloud = false) {
    restored = { ...restored, muted: state.muted }
    try {
      if (localStorage.getItem(key) !== lastProfile.current) {
        setStaleProfile(true)
        return false
      }
      const raw = JSON.stringify(restored)
      localStorage.setItem(key, raw)
      lastProfile.current = raw
    } catch {
      return false
    }
    storageBlocked.current = false
    restoredPoint.current = cloud ? restored : null
    setCreation({ from: 'home', seeds: [] })
    prepareLook({ ids: [] })
    remember([])
    setDeck([])
    setTuning(readTune(null))
    rememberWeek(undefined)
    setRoundSeed([])
    setBrief({})
    write(undefined)
    replaceWith(undefined)
    clearIdeas()
    changeLab(initialLab())
    sendProfile(undefined)
    setState(restored)
    showTransfer(false)
    showSync(false)
    setFilter(initial)
    go(guest ? 'friends' : 'home', !!guest)
    toast(
      cloud ? t('已从服务端恢复', 'Restored from server') : t('已恢复本地备份', 'Backup restored'),
    )
    return true
  }
  const extras = {
    tools,
    hidden,
    muted: state.muted ?? [],
    showEdit,
    createBook: (title: string, ids: string[], intro: string) =>
      saveBook({ ...newBook(title, ids), intro }),
    analyze,
    colors,
    studio: experiment,
    save: (ids: string[], name: string) => makeBoard(ids, 'set', name),
  }
  const workshop = {
    tools,
    positive,
    hidden,
    muted: state.muted ?? [],
    seeds: creation.seeds,
    cancel: () => go(creation.from),
    save: saveExhibition,
  }
  return (
    <>
      <button
        className="skip49"
        onClick={() => {
          const main =
            document.querySelector<HTMLElement>('main') ?? document.getElementById('content49')
          if (main) {
            main.tabIndex = -1
            main.focus()
            main.scrollIntoView()
          }
        }}
      >
        {t('跳到主要内容', 'Skip to main content')}
      </button>
      <header className="shell49">
        <div className="bar">
          <button className="brand" aria-label="TasteDNA" onClick={() => go('home')}>
            <Mark />
            TasteDNA
          </button>
          <nav aria-label={t('主导航', 'Main navigation')}>
            {destinations.map(([dest, Icon, cn, en]) => (
              <button
                key={dest}
                aria-current={coreSection(page) === dest ? 'page' : undefined}
                onClick={() => (dest === 'explore' ? browse() : go(dest))}
              >
                <Icon aria-hidden="true" />
                {z ? cn : en}
              </button>
            ))}
          </nav>
          <div className="utils">
            <button
              className="icon theme"
              onClick={() => patch({ night: !night })}
              aria-label={night ? t('浅色', 'Light') : t('深色', 'Dark')}
            >
              {night ? <Sun /> : <Moon />}
            </button>
            <button className="lang" onClick={() => patch({ zh: !z })}>
              <Globe2 />
              {z ? 'EN' : '中文'}
            </button>
            {loaded && (
              <button
                className="icon account-desktop"
                aria-label={syncLabel}
                title={syncLabel}
                onClick={manageAccount}
              >
                {synced ? <CloudCheck /> : <Cloud />}
              </button>
            )}
            <button
              className="circle49"
              aria-label={t('审美社区', 'Community')}
              title={t('审美社区', 'Community')}
              onClick={() => go('community')}
            >
              <UsersRound />
              <span>{t('社区', 'Community')}</span>
            </button>
            <button
              aria-label={menu ? t('收起菜单', 'Close menu') : t('打开菜单', 'Open menu')}
              aria-expanded={menu}
              className="tools49 icon"
              aria-haspopup="dialog"
              onClick={() => showMenu(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      {menu && (
        <CreativeNav
          page={page}
          zh={z}
          close={() => showMenu(false)}
          account={manageAccount}
          visit={(dest) => {
            if (dest === 'curate' || dest === 'walk') begin(dest)
            else if (dest === 'immersive') tools.immerse()
            else if (dest === 'studio') studio()
            else if (dest === 'colors') colors()
            else if (dest === 'assistant') assist()
            else if (dest === 'together') invite()
            else if (dest === 'explore') browse()
            else if (dest === 'books') books()
            else if (dest === 'scenes') viewScene()
            else go(dest)
          }}
        />
      )}
      <div id="content49" tabIndex={-1} />
      <Trial page={page} zh={z} go={go} />

      {staleProfile && (
        <div className="warning" role="alert">
          {t(
            '另一标签页已更新档案。此页已暂停保存，请先备份需要保留的修改。',
            'Another tab changed this profile. Saving is paused. Back up any changes before reloading.',
          )}
          <button onClick={() => showTransfer(true)}>{t('备份', 'Back up')}</button>
          <button onClick={() => location.reload()}>{t('重新载入', 'Reload')}</button>
        </div>
      )}
      {!local && (
        <div className="warning">
          {t(
            '无法读写本地记录。请在刷新前通过页脚下载备份。',
            'Local storage unavailable. Download a backup before refreshing.',
          )}
        </div>
      )}
      {page === 'home' && guest && (
        <div className="pending-match" role="status">
          <button onClick={() => go('friends', true)}>
            {t('已保留好友邀请，继续匹配', 'Return to your pending match')}
          </button>
          <button aria-label={t('取消好友邀请', 'Dismiss invitation')} onClick={() => go('home')}>
            <X size={17} />
          </button>
        </div>
      )}
      {isJournal(page) && <JournalNav page={page} zh={z} now={today} visit={(dest) => go(dest)} />}
      {[
        'profile',
        'discover',
        'portfolio',
        'photos',
        'insights',
        'stylebook',
        'evolution',
        'year',
      ].includes(page) && <PersonalNav page={page} zh={z} visit={(p) => go(p)} />}
      {isIdea(page) && <IdeasNav page={page} zh={z} visit={(dest) => go(dest)} />}
      {page === 'trial' ? null : page === 'photos' || page === 'insights' || page === 'stylebook' || page === 'evolution' ? (
        <Photos
          zh={z}
          index={index}
          color={colors}
          advisor={(id) => {
            reviewPhoto({ id })
            go('advisor')
          }}
          report={page !== 'photos'}
          tools={tools}
          stylebook={page === 'stylebook'}
          evolution={page === 'evolution'}
          visit={(p) => (p === 'test' ? start() : go(p))}
        />
      ) : page === 'year' ? (
        <Year
          tools={tools}
          state={state}
          now={today}
          visit={(dest) => (dest === 'test' ? start() : go(dest))}
          portfolio={editStory}
        />
      ) : page === 'calendar' ? (
        <Calendar
          {...ideaProps}
          now={today}
          selected={calendarDay}
          select={selectDay}
          entries={state.calendar ?? []}
          save={(entries) => patch({ calendar: entries.length ? entries : undefined })}
          transfer={transferStyle}
          portfolio={editStory}
        />
      ) : page === 'changes' ? (
        <Changes
          {...ideaProps}
          history={state.history}
          current={current}
          canSave={canSave}
          save={saveHistory}
          start={start}
          translate={transferStyle}
        />
      ) : page === 'translate' ? (
        <Translate
          key={sourceWork}
          {...ideaProps}
          anchor={sourceWork}
          portfolio={(ids) => compose(ids)}
        />
      ) : page === 'exhibit' ? (
        <Exhibit
          key={storySeeds.join(',')}
          {...ideaProps}
          seeds={storySeeds}
          remembered={storyDraft}
          remember={rememberStory}
          portfolio={editStory}
        />
      ) : page === 'profile' ? (
        <Profile {...profileProps} visit={(p) => go(p)} />
      ) : page === 'discover' ? (
        <Stream
          {...seriesProps}
          opened={mapSeen}
          portfolio={(ids) => compose(ids)}
          pair={(a) => assist('pair', { anchor: a.id })}
          start={start}
        />
      ) : page === 'portfolio' ? (
        <Portfolio
          {...profileProps}
          draft={writing}
          set={write}
          open={(code) => {
            setFolioHash('#folio/' + code)
            go('folio', false, '/' + code)
          }}
          home={() => go('profile')}
        />
      ) : page === 'folio' ? (
        <PublicFolio
          key={folioHash}
          tools={tools}
          source={folioHash}
          index={index}
          back={() => go('portfolio')}
          copy={(value) => compose([], undefined, value)}
        />
      ) : page === 'community' ? (
        loaded && (
          <Community
            zh={z}
            pool={eligible(all, hidden, state.muted ?? [])}
            saved={saved}
            owner={account?.owner}
            server={!!server?.available}
            login={manageAccount}
            target={feedReady ? target : undefined}
            save={(ids, title) => makeBoard(ids, 'project', title)}
            match={(code) => {
              if (code) {
                setGuest(code)
                location.hash = 'taste=' + code
              } else go('friends')
            }}
            together={invite}
          />
        )
      ) : page === 'home' ? (
        <Home
          assistant={askAssistant}
          now={today}
          {...extras}
          start={start}
          status={status}
          view={browse}
          scene={viewScene}
          report={feedReady ? () => go('report') : undefined}
          visit={(p) => go(p === 'feed' && !feedReady && hasLearnedFeed ? 'feed/picks' : p)}
          create={begin}
          space={() => go('space')}
          resume={!!done && !draft}
          target={feedReady ? target : undefined}
          positive={positive}
          seen={votes.flatMap((v) => [v.a, v.b])}
        />
      ) : page === 'assistant' ? (
        <Assistant
          mood={mood}
          evaluate={() => go('evaluation/retrieval')}
          {...personal}
          mode={assistantMode}
          session={brief}
          patch={updateBrief}
          visit={assist}
          state={state}
          save={saveExhibition}
          create={saveBook}
          start={start}
        />
      ) : page === 'weekly' ? (
        <Weekly
          {...seriesProps}
          boards={boards}
          previous={draftWeek}
          remember={rememberWeek}
          archive={(key, ids) => {
            const b = issueBoard(key, ids, boards, z, Date.now())
            if (!b || !change([...boards, b])) return
            toast(t('周刊已存入灵感板', 'Issue saved as a board'))
            return b.id
          }}
          board={(id) => {
            focusBoard(id)
            go('boards')
          }}
          book={(ids, title, intro) => saveExhibition(ids, title, intro, true)}
          explore={() => browse()}
        />
      ) : page === 'shows' ? (
        <Shows {...seriesProps} />
      ) : page === 'growth' ? (
        <Growth
          state={state}
          tools={tools}
          now={today}
          start={start}
          explore={browse}
          invite={invite}
          visit={(dest) => go(dest)}
        />
      ) : page === 'together' ? (
        <PickTogether
          {...seriesProps}
          seed={roundSeed}
          fragment={roundHash}
          key={roundHash + '|' + roundSeed.join(',') + '|' + roundId}
          reset={() => invite()}
          visit={(dest) => go(dest)}
        />
      ) : page === 'space' ? (
        <Space
          portfolio={(ids) => compose(ids)}
          invite={invite}
          tools={tools}
          boards={boards}
          votes={votes}
          profile={feedReady}
          hidden={hidden}
          muted={state.muted ?? []}
          opened={opened}
          visit={(dest) => go(dest)}
          begin={begin}
          board={(id, book) => {
            if (book) books(id)
            else {
              focusBoard(id)
              go('boards')
            }
          }}
          save={(draft) => {
            const board = wallBoard(draft, boards, z, Date.now())
            if (!board || !change([...boards, board])) return
            toast(t('已保存为新展墙', 'Saved as a new wall'))
            return board.id
          }}
          makeBook={(ids, title) => saveExhibition(ids, title, '', true)}
        />
      ) : page === 'curate' ? (
        <Curator key={sessionId} {...workshop} target={feedReady ? target : undefined} />
      ) : page === 'walk' ? (
        <VisualWalk key={sessionId} {...workshop} />
      ) : page === 'scenes' ? (
        <Scenes
          tools={tools}
          positive={positive}
          target={feedReady ? target : undefined}
          hidden={hidden}
          muted={state.muted ?? []}
          save={extras.save}
          studio={experiment}
          initial={sceneId}
          onScene={viewScene}
          back={() => go(sceneOrigin.current)}
        />
      ) : page === 'report' && feedReady ? (
        <TasteReport
          {...personal}
          hidden={hidden}
          muted={state.muted ?? []}
          votes={votes}
          history={state.history}
          back={() => go('dna')}
          scene={viewScene}
          share={() => showCard(true)}
          timeline={() => go('history')}
        />
      ) : page === 'edits' ? (
        <Editions key={slug} {...extras} entry={edition(slug)} />
      ) : page === 'colors' ? (
        <ColorJourney
          key={journey}
          initial={journey}
          zh={z}
          tools={tools}
          save={extras.save}
          hidden={hidden}
          muted={state.muted ?? []}
          analyze={analyze}
          explore={(color) => {
            setFilter({ ...initial, color })
            go('explore')
          }}
        />
      ) : testing ? (
        <Quiz
          restart={() => {
            setPreset('')
            ask(true)
          }}
          session={draft}
          previous={done?.votes}
          zh={z}
          update={update}
          exit={() => go('home', !!guest)}
        />
      ) : page === 'sync' ? (
        <CloudSync
          state={state}
          account={server?.available ? manageAccount : undefined}
          visit={go}
        />
      ) : page === 'horizon' ? (
        <Horizon
          zh={z}
          settings={exploration}
          actions={feedback}
          positive={positive}
          target={target}
          hidden={hidden}
          muted={state.muted ?? []}
          seen={votes.flatMap((v) => [v.a, v.b])}
          history={state.history}
          recentIds={opened}
          visits={atlasData.visits}
          feed={() => go('feed')}
          inspect={inspectArt}
          evaluate={() => go('evaluation/horizon')}
        />
      ) : page === 'feedback' ? (
        <FeedbackPage
          zh={z}
          actions={feedback}
          positive={positive}
          target={target}
          hidden={hidden}
          muted={state.muted ?? []}
          seen={votes.flatMap((v) => [v.a, v.b])}
          history={state.history}
          recentIds={opened}
          feed={() => go('feed')}
          inspect={inspectArt}
          evaluate={() => go('evaluation/feedback')}
        />
      ) : page === 'pulse' ? (
        <Pulse
          zh={z}
          registered={!!server?.available}
          feed={() => go('feed')}
          practice={() => go('practice')}
          test={start}
          evaluate={() => go('evaluation')}
        />
      ) : page === 'evaluation' ||
        page === 'evaluation/me' ||
        page === 'evaluation/feedback' ||
        page === 'evaluation/horizon' ||
        page === 'evaluation/retrieval' ? (
        <Evaluation
          retrieval={page === 'evaluation/retrieval'}
          selectRetrieval={(active) => go(active ? 'evaluation/retrieval' : 'evaluation')}
          visitSearch={(query) => assist('find', { query, likes: false, handoff: undefined })}
          horizon={page === 'evaluation/horizon'}
          selectHorizon={(active) => go(active ? 'evaluation/horizon' : 'evaluation')}
          visitHorizon={() => go('horizon')}
          feedback={page === 'evaluation/feedback'}
          selectFeedback={(active) => go(active ? 'evaluation/feedback' : 'evaluation')}
          visitFeedback={feedback.manage}
          study={() => go('pulse')}
          zh={z}
          votes={votes}
          target={target}
          positive={positive}
          hidden={hidden}
          muted={state.muted ?? []}
          mine={page === 'evaluation/me'}
          chooseMine={(value) => go(value ? 'evaluation/me' : 'evaluation')}
          open={inspectArt}
          start={start}
          status={status}
          activity={
            server?.activity && account?.owner && account.revision
              ? { owner: account.owner, revision: account.revision }
              : undefined
          }
        />
      ) : page === 'studio' ? (
        <Studio
          key={sessionId}
          zh={z}
          target={feedReady ? target : undefined}
          hidden={hidden}
          muted={state.muted ?? []}
          start={startLook}
          open={inspectArt}
          save={(name, recipe) => makeBoard(recipe.ids, 'studio', name, recipe)}
        />
      ) : page === 'read' ? (
        <SharedEdition
          key={sharedHash}
          hash={sharedHash}
          zh={z}
          close={() => books()}
          create={saveBook}
          full={boards.length >= boardLimit}
        />
      ) : page === 'books' ? (
        <Books
          automatic={() => assist('book', { handoff: undefined })}
          key={bookId}
          id={bookId}
          zh={z}
          local={local}
          boards={boards}
          select={books}
          showBoard={(id) => {
            focusBoard(id)
            go('boards')
          }}
          update={(id, book) => change(boards.map((b) => (b.id === id ? { ...b, book } : b)))}
          create={saveBook}
          shortlist={shortlist}
          explore={() => browse()}
        />
      ) : page === 'creative' ? (
        loaded && (
          <CreativeCenter
            name={account?.name}
            server={server?.available}
            profile={creativeProfile?.values}
            use={creativeProfile?.use}
            provider={server?.vision}
            owner={account?.owner}
            login={manageAccount}
            zh={z}
            pool={studioPool(hidden, state.muted ?? [])}
            key={JSON.stringify([hidden, state.muted])}
            boards={boards}
            saved={saved}
            toggle={tools.toggle}
            toast={toast}
            initial={centerKey}
            visit={(p) => go(p)}
            brand={(id) => {
              chooseBrand(id)
              go('brand')
            }}
          />
        )
      ) : page === 'brand' ? (
        loaded && (
          <BrandStudio
            initialId={openBrand}
            key={JSON.stringify([hidden, state.muted])}
            zh={z}
            pool={eligible(all, hidden, state.muted ?? [])}
            positive={positive}
            target={feedReady ? target : undefined}
            reference={brandRefs}
            toast={toast}
            toCanvas={(project) => {
              launchMood({
                ids: project.ids,
                name: project.copy.title || project.kit.name,
                brand: project.kit,
                caption: [project.copy.subtitle, project.copy.author].filter(Boolean).join('  ·  '),
                portrait: project.scene === 'poster' || project.scene === 'wallpaper',
              })
              go('moodboard')
            }}
          />
        )
      ) : page === 'moodboard' || page === 'designer' || page === 'variants' ? (
        loaded && (
          <MoodStudio
            center={(key) => {
              inspectProject(key)
              go('creative')
            }}
            brand={(ids) => {
              referenceBrand(ids.slice(0, 4))
              go('brand')
            }}
            designing={page === 'designer'}
            comparing={page === 'variants'}
            visit={(route) => go(route)}
            positive={positive}
            target={feedReady ? target : undefined}
            zh={z}
            hidden={hidden}
            muted={state.muted ?? []}
            boards={boards}
            seed={moodSeed}
            key={JSON.stringify([hidden, state.muted])}
            saveSet={(ids, name) => makeBoard(ids, 'project', name)}
            toast={toast}
          />
        )
      ) : page === 'boards' ? (
        <Boards
          mood={mood}
          portfolio={(ids) => compose(ids)}
          books={books}
          local={local}
          hidden={hidden}
          muted={state.muted ?? []}
          studio={studio}
          initialBoard={openBoard}
          key={openBoard}
          boards={boards}
          change={change}
          zh={z}
          open={inspectArt}
          explore={() => browse()}
        />
      ) : page === 'practice' ? (
        <Assignments
          zh={z}
          visible={index.groups.catalog}
          journal={campData}
          initial={homework}
          coach={(photo) => {
            reviewPhoto({ id: photo.id, temp: photo })
            go('advisor')
          }}
          lesson={(day) => {
            reviewPhoto({ lesson: day })
            go('camp')
          }}
        />
      ) : page === 'advisor' ? (
        <Advisor
          findWorks={() => assist()}
          practice={(photo, day) => {
            setHomework({ day, photo: photo.id.startsWith('local-sample-') ? undefined : photo })
            go('practice')
          }}
          tools={tools}
          items={index.groups.catalog.map((id) => byId[id])}
          likes={ids}
          target={feedReady ? target : undefined}
          history={state.history}
          journal={campData}
          session={consult}
          update={reviewPhoto}
          visit={(p) => go(p)}
          cloud={server?.advisor}
          vision={server?.vision}
          owner={account?.owner}
          login={manageAccount}
          save={saveExhibition}
        />
      ) : page === 'camp' ? (
        <Camp
          lesson={consult.lesson}
          assignment={(day) => {
            setHomework({ day })
            go('practice')
          }}
          advisor={() => go('advisor')}
          tools={tools}
          items={index.groups.catalog.map((id) => byId[id])}
          likes={ids}
          seen={[...mapSeen, ...atlasData.visits]}
          today={today}
          journal={campData}
          status={campState}
          replace={(next) => {
            setCampData(next)
            if (campState !== 'local') return
            try {
              if (localStorage.getItem(campKey) !== campRaw.current) {
                setCampState('conflict')
                return
              }
              const raw = JSON.stringify(next)
              localStorage.setItem(campKey, raw)
              campRaw.current = raw
            } catch {
              setCampState('blocked')
            }
          }}
          save={saveExhibition}
          atlas={() => go('atlas')}
        />
      ) : page === 'atlas' ? (
        <Atlas
          camp={() => go('camp')}
          tools={tools}
          items={index.groups.catalog.map((id) => byId[id])}
          likes={ids}
          seen={mapSeen}
          memory={atlasData}
          local={routeLocal}
          update={(edit) => {
            touchMap(true)
            routeMap(edit)
          }}
          save={saveExhibition}
          browse={() => browse()}
          classic={() => {
            setFilter({ ...initial, mode: 'map' })
            go('explore')
          }}
        />
      ) : page === 'explore' ? (
        <Explore
          mood={(ids) => mood(ids)}
          atlas={() => go('atlas')}
          visibleMap={index.groups.catalog}
          assistant={askAssistant}
          likes={ids}
          seen={filter.mode === 'map' ? [...mapSeen, ...atlasData.visits] : mapSeen}
          tools={tools}
          filter={filter}
          set={setFilter}
          reference={() => analyze()}
        />
      ) : page === 'reference' ? (
        <Reference
          key={sessionId}
          initialPhotos={seedPhotos}
          onColor={(color) => {
            setFilter({ ...initial, color })
            go('explore')
          }}
          target={feedReady ? target : undefined}
          hidden={hidden}
          onBoard={(ids, theme) => makeBoard(ids, 'reference', theme)}
          tools={tools}
          onBack={() => go('explore')}
        />
      ) : page === 'history' && state.history.length > 0 ? (
        <History
          tools={tools}
          history={state.history}
          canSave={canSave}
          hasProfile={hasDNA}
          save={saveHistory}
          remove={(i) => {
            patch({ history: state.history.filter((_, idx) => i !== idx) })
            toast(t('已删除这条记录', 'Record deleted'))
          }}
          retake={start}
          resume={!!draft}
          onBack={() => go('dna')}
          explore={() => browse()}
        />
      ) : page === 'friends' && hasDNA ? (
        <Friends
          together={() => invite()}
          key={guest}
          invite={guest}
          clearInvite={() => go('friends')}
          target={target}
          tools={tools}
          hidden={hidden}
          onBack={() => go('dna')}
          onCreate={makeBoard}
          muted={state.muted ?? []}
          onExhibit={(ids, title, book) => saveExhibition(ids, title, '', book)}
        />
      ) : page === 'history' && canSave ? (
        <main className="empty">
          <Mark size={66} />
          <h1>{t('审美轨迹', 'Taste history')}</h1>
          <p>
            {t(
              '这里还没有记录。保存一份当前偏好，作为下次对比的起点。',
              'Save your current taste to start tracking changes.',
            )}
          </p>
          <div className="actions">
            <button className="primary" onClick={saveHistory}>
              {t('保存当前偏好', 'Save current taste')}
            </button>
            <button className="outline" onClick={() => go('dna')}>
              {t('我的 DNA', 'My DNA')}
            </button>
          </div>
        </main>
      ) : ((page === 'feed' && !hasLearnedFeed) ||
          page === 'feed/picks' ||
          page === 'friends' ||
          page === 'dna') &&
        !feedReady ? (
        <FirstPicks
          exploreMix={page === 'feed' || page === 'feed/picks' ? () => go('horizon') : undefined}
          feedback={page === 'feed' || page === 'feed/picks' ? feedback.manage : undefined}
          key={page + guest}
          persona={page === 'dna'}
          matching={page === 'friends' ? (guest ? 'guest' : 'new') : undefined}
          dismiss={guest ? () => go('home') : undefined}
          zh={z}
          hidden={hidden}
          muted={state.muted ?? []}
          status={status}
          start={start}
          explore={() => browse()}
          evaluate={() => go('evaluation')}
          restore={() => patch({ hidden: [], muted: [] })}
          apply={(ids) => {
            stepPulse('quick')
            setState((prev) => applyPicks(prev, ids, []))
            if (page === 'feed/picks') go('feed')
            window.scrollTo(0, 0)
          }}
        />
      ) : page === 'feed' || page === 'feed/picks' ? (
        <Feed
          pickThree={() => go('feed/picks')}
          {...personal}
          feedback={feedback}
          exploration={{
            prefs: exploration.prefs,
            visits: atlasData.visits,
            manage: () => go('horizon'),
          }}
          recentIds={opened}
          study={() => go('pulse')}
          trackDetail={(id, save) => {
            pulseSave.current = { id, save }
          }}
          tuning={currentTune}
          tune={setTuning}
          tuneJump={tuneJump}
          scene={() => viewScene()}
          report={feedReady ? () => go('report') : undefined}
          refineTaste={done ? undefined : start}
          testLabel={status}
          history={state.history}
          hidden={hidden}
          seen={votes.flatMap((v) => [v.a, v.b])}
          muted={state.muted ?? []}
          evaluate={() => go('evaluation')}
          manage={filterFeed}
          apply={(add, skip) => {
            setState((state) => applyPicks(state, add, skip))
            toast(
              t(
                '已收藏 ' + add.length + ' 张，隐藏 ' + skip.length + ' 张',
                'Saved ' + add.length + ' · Hidden ' + skip.length,
              ),
            )
          }}
        />
      ) : page === 'dna' && hasDNA ? (
        <Dna
          diagnose={() => assist('lens', { picks: [] })}
          growth={() => go('growth')}
          report={() => go('report')}
          card={() => showCard(true)}
          personaCard={() => showCard('persona')}
          tune={() => fineTune()}
          domains={
            <>
              <PortraitLab
                state={state}
                opened={opened}
                lab={profileLab}
                set={changeLab}
                open={(a, list) => {
                  pulseSave.current = undefined
                  setDeck(list)
                  open(a)
                }}
                apply={(values) => {
                  setTuning({ axes: values.map((v) => Math.round(v * 100)), anchor: '' })
                  fineTune()
                }}
                create={(values, use) => {
                  sendProfile({ values, use })
                  inspectProject(undefined)
                  go('creative')
                }}
              />
              <DomainTaste state={state} explore={browse} open={inspectArt} start={startDomain} />
            </>
          }
          evaluate={() => go('evaluation/me')}
          studio={() => studio()}
          review={() => askReview(true)}
          hidden={hidden}
          muted={state.muted ?? []}
          {...personal}
          votes={votes}
          history={() => go('history')}
          friends={() => go('friends')}
          start={start}
          feed={() => go('feed')}
          find={(q) => browse('', q)}
        />
      ) : (
        <main className="empty">
          <Mark size={66} />
          <h1>
            {page === 'history'
              ? t('审美轨迹', 'Taste history')
              : page === 'report'
                ? t('我的审美报告', 'My taste report')
                : t('我的审美档案', 'My TasteDNA')}
          </h1>
          <p>
            {done
              ? t(
                  '还没有有效的测试结果。请重新测试，至少选中一张未隐藏的照片。',
                  'Retake the test and choose at least one photo you haven’t hidden.',
                )
              : page === 'history'
                ? t(
                    '第一次完成测试后，这里会留下你的第一份记录。',
                    'Your first completed test will start your history.',
                  )
                : t(
                    '完成 20 组选择，或先收藏喜欢的作品，就能查看色卡、对比不同领域的审美偏好。',
                    'Choose from 20 pairs or save works to see your palette and compare tastes across categories.',
                  )}
          </p>
          <div className="actions">
            <button className="primary" onClick={start}>
              <Spark />
              {status}
            </button>
            {(page === 'report' || page === 'dna') && (
              <button className="outline" onClick={() => go('feed')}>
                {t('选 3 张看推荐', 'Pick 3 images')}
              </button>
            )}
            <button className="outline" onClick={() => browse()}>
              {t('探索图库', 'Explore')}
            </button>
            {isProfile && state.history.length > 0 && (
              <button className="textBtn" onClick={() => go('history')}>
                {t('审美轨迹', 'Taste history')}
              </button>
            )}
            {hidden.length > 0 && (
              <button className="textBtn" onClick={() => patch({ hidden: [] })}>
                {t('恢复已隐藏', 'Restore hidden')} ({hidden.length})
              </button>
            )}
          </div>
        </main>
      )}
      <PocketNav
        page={page}
        zh={z}
        visible={
          !testing &&
          !room &&
          !detail &&
          !transfer &&
          !sync &&
          !['books', 'read', 'folio'].includes(page)
        }
        visit={(p) => (p === 'explore' ? browse() : go(p))}
      />
      {replaceFolio && (
        <Dialog
          name="pf-modal"
          title={t('保留当前编辑？', 'Keep editing?')}
          close={() => replaceWith(undefined)}
        >
          <h2>{t('有尚未保存的修改', 'Unsaved changes')}</h2>
          <p>
            {t(
              '继续会放弃作品集编辑器里未保存的内容。',
              'Continuing discards unsaved portfolio edits.',
            )}
          </p>
          <div className="pf-end">
            <button className="outline" onClick={() => replaceWith(undefined)}>
              {t('取消', 'Cancel')}
            </button>
            <button className="primary" onClick={() => beginFolio(replaceFolio)}>
              {t('放弃修改并继续', 'Discard and continue')}
            </button>
          </div>
        </Dialog>
      )}
      {!testing && (
        <footer className="wrap">
          <div>
            <Mark size={23} /> TasteDNA
          </div>
          {server?.available ? (
            <>
              <span>
                {synced
                  ? t('上次同步 · 版本 ', 'Last sync · v') + synced.revision
                  : t('本机记录 · 手动同步', 'Local records · Manual sync')}
              </span>
              <button onClick={manageAccount}>{syncLabel}</button>
            </>
          ) : (
            <button onClick={manageAccount}>{syncLabel}</button>
          )}
          {server?.available && (
            <button onClick={() => go('sync')}>{t('跨设备备份', 'Transfer records')}</button>
          )}
          <button onClick={() => go('community')}>{t('审美社区', 'Community')}</button>
          <button onClick={() => go('evaluation')}>{t('推荐评测', 'Evaluation')}</button>
          <button onClick={() => assist()}>{t('图文找图', 'Visual search')}</button>
          <button onClick={() => go('creative')}>{t('创作中心', 'Creative studio')}</button>
          <button onClick={() => go('brand')}>{t('个人视觉品牌', 'Visual identity')}</button>
          <button onClick={() => go('variants')}>{t('多方案设计', 'Design variations')}</button>
          <button onClick={() => go('designer')}>{t('设计助手', 'Design assistant')}</button>
          <button onClick={() => go('moodboard')}>{t('灵感工作台', 'Moodboard studio')}</button>
          <button onClick={() => go('horizon')}>{t('审美探索', 'Explore your taste')}</button>
          <button onClick={feedback.manage}>{t('审美反馈', 'Taste feedback')}</button>
          <button onClick={() => go('pulse')}>{t('推荐表现', 'Recommendation insights')}</button>
          <button onClick={() => showTransfer(true)}>{t('备份与恢复', 'Backup & restore')}</button>
          <button
            onClick={() => {
              includePhotos(true)
              warnPurge(false)
              warnFeedback(false)
              reset(true)
            }}
          >
            {t('清除本地数据', 'Clear local data')}
          </button>
        </footer>
      )}
      {room && (
        <ViewingRoom
          show={
            room === 'featured' ? screening(undefined, undefined, hidden, state.muted ?? []) : room
          }
          tools={tools}
          close={closeRoom}
          visit={visitPrint}
        />
      )}
      {card && feedReady && (
        <ShareCard
          personaFirst={card === 'persona'}
          zh={z}
          target={target}
          positive={positive}
          close={() => showCard(false)}
        />
      )}
      {setup && (
        <Setup
          preset={preset}
          hasResult={!!done}
          replacing={!!draft}
          zh={z}
          close={() => ask(false)}
          start={(cats) => {
            stepPulse('start')
            patch({ draft: { cats, votes: [], seed: Math.floor(Math.random() * 1e8) } })
            go('test', !!guest)
          }}
        />
      )}
      {rating && <FeedbackEditor zh={z} art={rating} actions={feedback} close={() => rate(null)} />}
      {detail && (
        <Lightbox
          feedback={
            eligible([detail], hidden, state.muted ?? []).length
              ? () => feedback.edit(detail)
              : undefined
          }
          rated={feedbackStore.memory.entries.some((row) => row.id === detail.id)}
          transferStyle={
            index.visible([detail.id]).length ? () => transferStyle(detail.id) : undefined
          }
          pair={
            eligible([detail], hidden, state.muted ?? []).length
              ? () => assist('pair', { anchor: detail.id })
              : undefined
          }
          item={detail}
          deck={deck}
          tools={tools}
          tune={
            feedReady && eligible([detail], hidden, state.muted ?? []).length
              ? () => fineTune(detail)
              : undefined
          }
          boards={boards}
          change={change}
          close={() => open(null)}
          hide={() => {
            const id = detail.id,
              ignored = hidden.includes(id)
            patch({ hidden: ignored ? hidden.filter((x) => x !== id) : [...hidden, id] })
            open(null)
            toast(
              ignored
                ? t('已恢复', 'Restored')
                : t('已从推荐中隐藏', 'Hidden from recommendations'),
            )
          }}
          ignored={hidden.includes(detail.id)}
          studio={
            page === 'studio' || page === 'reference' || hidden.includes(detail.id)
              ? undefined
              : () => studio([detail.id])
          }
          analyze={page === 'reference' ? undefined : () => analyze([detail])}
          similar={() => browse('', '', detail.id)}
          find={(q) => browse('', q)}
          target={feedReady ? target : undefined}
        />
      )}
      {review && done && page === 'dna' && (
        <QuizReview
          zh={z}
          votes={votes}
          prior={{ likes: [...new Set(tasteBoards(boards).flatMap((b) => b.ids))], hidden }}
          close={() => askReview(false)}
          apply={(answers) => {
            const next = revise(state, answers, Date.now())
            if (next !== state) {
              setState(next)
              askReview(false)
              toast(
                t(
                  '已更新画像，原记录保留在审美轨迹中',
                  'DNA updated. Previous snapshot kept in history.',
                ),
              )
            }
          }}
        />
      )}
      {emptyTest && (
        <Dialog close={() => showEmpty(false)} title={t('没有选中作品', 'No picks')} name="reset">
          <h2>{t('这次没有选中作品', 'No picks this time')}</h2>
          <p>
            {t(
              '至少选中一张未隐藏的照片才能生成档案。本次未新增记录，以前的数据均已保留。',
              'Pick at least one visible image to create a profile. No new record was saved. Your previous data is intact.',
            )}
          </p>
          <div className="actions">
            <button
              className="primary"
              onClick={() => {
                showEmpty(false)
                start()
              }}
            >
              {t('重新测试', 'Retake test')}
            </button>
            <button className="outline" onClick={() => showEmpty(false)}>
              {t('知道了', 'Got it')}
            </button>
          </div>
        </Dialog>
      )}
      {sync && server?.available && (
        <Sync
          state={state}
          close={() => showSync(false)}
          onRestore={(value) => restore(value, true)}
          onSynced={(name, revision, owner) => {
            if ((account?.owner ?? '') !== (owner ?? '')) {
              changeLab(initialLab())
              sendProfile(undefined)
            }
            setAccount(
              name && owner
                ? {
                    name,
                    owner,
                    revision,
                    point: revision ? (restoredPoint.current ?? state) : null,
                  }
                : null,
            )
          }}
        />
      )}
      {transfer && <Transfer state={state} close={() => showTransfer(false)} onRestore={restore} />}
      {confirm && (
        <Dialog
          close={() => {
            if (!purging) reset(false)
          }}
          title={t('清除数据', 'Reset')}
          name="reset"
        >
          <h2>{t('清除本地数据？', 'Clear local data?')}</h2>
          <p>
            {t(
              '你在此浏览器内的测试、档案、历史记录、收藏、灵感夹、地图足迹与路线、探索设置、训练营记录、拍摄作业与成长报告、审美反馈、推荐行为记录、主页资料、日历记录、作品集、画册、画布草稿、设计偏好、个人视觉品牌和灵感板都将被清除，无法撤销。',
              'Your test, profile, history, saved photos, shortlist, map visits and route, exploration settings, training records, photo assignments, progress reports, taste feedback, recommendation activity, books, calendar entries, portfolios, canvas drafts, design preferences, visual identities and boards in this browser will be removed permanently.',
            )}
          </p>
          <p>
            {t(
              '清除本机数据不会删除账号中的云端档案。',
              'Clearing this browser leaves your cloud copies intact.',
            )}
          </p>
          {(readPulse()?.share || owesWithdrawal()) && (
            <p>
              {t(
                '这也会撤回本浏览器已分享的研究数据。',
                'This will also withdraw the study data shared from this browser.',
              )}
            </p>
          )}
          {feedbackError && (
            <p role="alert">
              {t(
                '未能清除本机审美反馈或探索设置，请允许本机存储后再试。',
                'Could not erase taste feedback or exploration settings. Enable browser storage and try again.',
              )}
            </p>
          )}
          {studyError && (
            <p role="alert">
              {t(
                '无法完成研究数据撤回，请联网后重试。本机记录已保留。',
                'Could not withdraw study data. Your local records remain. Reconnect and retry.',
              )}
            </p>
          )}
          <label className="pg-reset">
            <input
              type="checkbox"
              checked={includeLibrary}
              disabled={purging}
              onChange={(e) => {
                includePhotos(e.target.checked)
                warnPurge(false)
              }}
            />
            {t(
              '同时永久删除个人图库、混合展览、历史风格档案与探索计划',
              'Also delete my photo library, mixed shows, saved styles and practice plans permanently',
            )}
          </label>
          {purgeError && (
            <p role="alert">
              {t(
                '无法清空个人图库，其他数据尚未删除。请关闭其他标签页后重试，或取消勾选以保留图库。',
                'Could not clear photos. Your other data has not been deleted. Close other tabs and retry or uncheck to keep photos.',
              )}
            </p>
          )}
          <div className="actions">
            <button className="outline" disabled={purging} onClick={() => reset(false)}>
              {t('取消', 'Cancel')}
            </button>
            <button
              className="primary"
              disabled={purging}
              onClick={async () => {
                if (!mayLeavePhotos()) return
                studyWarn(false)
                if (readPulse() || owesWithdrawal()) {
                  purge(true)
                  const ok = await stopStudy('clear')
                  purge(false)
                  if (!ok) {
                    studyWarn(true)
                    return
                  }
                }
                if (includeLibrary) {
                  purge(true)
                  try {
                    await clearShelf()
                  } catch {
                    warnPurge(true)
                    return
                  } finally {
                    purge(false)
                  }
                }
                if (!exploration.apply(standard)) {
                  warnFeedback(true)
                  return
                }
                if (!feedbackStore.clear()) {
                  warnFeedback(true)
                  return
                }
                storageBlocked.current = false
                try {
                  lastProfile.current = localStorage.getItem(key)
                } catch {
                  persist(false)
                }
                setStaleProfile(false)
                setAccount(null)
                setCreation({ from: 'home', seeds: [] })
                prepareLook({ ids: [] })
                remember([])
                reviewPhoto({})
                setHomework({})
                setCampData(emptyJournal())
                try {
                  sessionStorage.removeItem(firstDraftKey)
                } catch {}
                try {
                  localStorage.removeItem(moodKey)
                  localStorage.removeItem(learningKey)
                  localStorage.removeItem(brandKey)
                  localStorage.removeItem(practiceKey)
                  localStorage.removeItem(campKey)
                  campRaw.current = null
                  setCampState('local')
                } catch {
                  setCampState('blocked')
                }
                routeMap(blankAtlas())
                touchMap(true)
                setDeck([])
                setGuest('')
                restoredPoint.current = null
                setTuning(readTune(null))
                rememberWeek(undefined)
                setRoundSeed([])
                setBrief({})
                launchMood(undefined)
                write(undefined)
                replaceWith(undefined)
                clearIdeas()
                changeLab(initialLab())
                sendProfile(undefined)
                remember([])
                setState({ ...clean, zh: z, night })
                reset(false)
                setFilter(initial)
                go('home', false, '', true)
              }}
            >
              {purging ? t('清除中…', 'Clearing…') : t('确认清除', 'Confirm reset')}
            </button>
          </div>
        </Dialog>
      )}
      {!testing &&
        ![
          'books',
          'read',
          'folio',
          'portfolio',
          'photos',
          'insights',
          'stylebook',
          'evolution',
          'camp',
          'advisor',
          'practice',
          'pulse',
        ].includes(page) && (
          <Shortlist
            zh={z}
            ids={shortlist}
            change={shelve}
            begin={begin}
            makeBook={(ids) => saveBook(newBook(t('灵感选集', 'Selected works'), ids))}
            save={(ids, name) => {
              if (makeBoard(ids, 'shortlist', name)) shelve([])
            }}
            analyze={analyze}
            studio={experiment}
            more={() => browse()}
            target={feedReady ? target : undefined}
          />
        )}
      {notice && (
        <div className="toast" role="status">
          <Check />
          {notice}
        </div>
      )}
    </>
  )
}
