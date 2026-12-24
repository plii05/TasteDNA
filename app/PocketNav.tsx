import { Compass, House, LayoutGrid, Sparkles, UserRound } from 'lucide-react'
import './pocketNav.css'

const destinations = [
  ['home', House, '首页', 'Home'],
  ['discover', Compass, '发现', 'Discover'],
  ['assistant', Sparkles, '助手', 'Assistant'],
  ['boards', LayoutGrid, '灵感板', 'Boards'],
  ['profile', UserRound, '我的', 'Me'],
] as const
type Destination = (typeof destinations)[number][0]

const sections: Partial<Record<string, Destination>> = {
  explore: 'discover',
  atlas: 'discover',
  advisor: 'assistant',
  practice: 'discover',
  pulse: 'discover',
  camp: 'discover',
  feed: 'discover',
  edits: 'discover',
  scenes: 'discover',
  colors: 'discover',
  weekly: 'discover',
  shows: 'discover',
  walk: 'discover',
  reference: 'discover',
  studio: 'assistant',
  books: 'boards',
  curate: 'boards',
  space: 'profile',
  sync: 'profile',
  portfolio: 'profile',
  photos: 'profile',
  insights: 'profile',
  stylebook: 'profile',
  evolution: 'profile',
  calendar: 'discover',
  translate: 'assistant',
  changes: 'profile',
  exhibit: 'assistant',
  dna: 'profile',
  report: 'profile',
  history: 'profile',
  friends: 'profile',
  growth: 'profile',
  year: 'profile',
  'evaluation/me': 'profile',
}

export default function PocketNav({
  page,
  zh,
  visit,
  visible,
}: {
  page: string
  zh: boolean
  visit: (dest: Destination) => void
  visible: boolean
}) {
  if (!visible) return null
  const active = sections[page] ?? page
  return (
    <div
      className="pocket-nav"
      role="navigation"
      lang={zh ? 'zh-CN' : 'en'}
      aria-label={zh ? '底部导航' : 'Bottom navigation'}
    >
      {destinations.map(([dest, Icon, cn, en]) => (
        <button
          key={dest}
          type="button"
          aria-current={active === dest ? 'page' : undefined}
          onClick={() => visit(dest)}
        >
          <span aria-hidden="true">
            <Icon />
          </span>
          {zh ? cn : en}
        </button>
      ))}
    </div>
  )
}
