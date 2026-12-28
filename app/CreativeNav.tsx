'use client'
import { useState } from 'react'
import { Dialog } from './ui'
import InstallTools from './InstallTools'
import ReleaseDesk from './ReleaseDesk'
import TrialReport from './TrialReport'
import {
  LayoutDashboard,
  Camera,
  ScanEye,
  NotebookPen,
  Map as MapIcon,
  Gauge,
  ChartLine,
  Fingerprint,
  CalendarDays,
  ChartNoAxesColumn,
  Images,
  BookMarked,
  ChartSpline,
  SwatchBook,
  PanelsTopLeft,
  UserRound,
  Compass,
  BookOpen,
  Search,
  Sparkles,
  Newspaper,
  Frame,
  Sprout,
  Blend,
  GalleryHorizontal,
  GalleryHorizontalEnd,
  Library,
  PanelsRightBottom,
  Palette,
  SlidersHorizontal,
  UsersRound,
} from 'lucide-react'

const options = [
  ['explore', Compass, '探索图库', 'Explore gallery'],
  ['dna', Fingerprint, '我的 DNA', 'My DNA'],
  ['community', UsersRound, '审美社区', 'Community'],
  ['feed', Sparkles, '为你推荐', 'For you'],
  ['boards', Images, '灵感板', 'Moodboards'],
  ['books', BookOpen, '灵感画册', 'Books'],
  ['scenes', GalleryHorizontal, '场景推荐', 'Scene picks'],
  ['space', UserRound, '我的空间', 'My space'],
  ['creative', LayoutDashboard, '创作中心', 'Creative studio'],
  ['brand', SwatchBook, '个人视觉品牌', 'Visual identity'],
  ['variants', PanelsTopLeft, '多方案设计', 'Design variations'],
  ['designer', Sparkles, '设计助手', 'Design assistant'],
  ['moodboard', PanelsRightBottom, '灵感工作台', 'Moodboard studio'],
  ['profile', UserRound, '我的主页', 'My page'],
  ['discover', Compass, '发现', 'Discover'],
  ['advisor', ScanEye, 'AI 审美顾问', 'AI photo advisor'],
  ['trial', NotebookPen, '五步体验与评分', 'Five-step trial'],
  ['pulse', Gauge, '推荐表现', 'Recommendation insights'],
  ['practice', Camera, '拍摄作业', 'Photo assignments'],
  ['camp', NotebookPen, '审美训练营', '7-day practice'],
  ['atlas', MapIcon, '审美探索地图', 'Taste atlas'],
  ['photos', Images, '个人图库', 'My photos'],
  ['insights', ChartNoAxesColumn, '个人审美洞察', 'Photo insights'],
  ['stylebook', Fingerprint, '个人风格档案', 'Style profile'],
  ['evolution', ChartLine, '风格演变', 'Style evolution'],
  ['portfolio', BookOpen, '作品集', 'Portfolio'],
  ['assistant', Sparkles, '审美助手', 'Taste assistant'],
  ['calendar', CalendarDays, '灵感日历', 'Calendar'],
  ['changes', ChartSpline, '审美变化', 'Taste shifts'],
  ['translate', SwatchBook, '风格迁移', 'Style transfer'],
  ['exhibit', PanelsTopLeft, '智能策展', 'Smart curation'],
  ['weekly', Newspaper, '灵感周刊', 'Taste Weekly'],
  ['shows', Frame, '主题展厅', 'Theme gallery'],
  ['year', BookMarked, '年度审美报告', 'Year in review'],
  ['growth', Sprout, '审美成长', 'Taste growth'],
  ['together', Blend, '双人选图', 'Pick together'],
  ['immersive', GalleryHorizontal, '沉浸看展', 'Immersive gallery'],
  ['curate', Library, '灵感策展', 'Curate a show'],
  ['walk', GalleryHorizontalEnd, '灵感漫游', 'Visual walk'],
  ['friends', UsersRound, '好友匹配', 'Taste match'],
  ['studio', SlidersHorizontal, '风格实验室', 'Style studio'],
  ['colors', Palette, '色彩漫游', 'Color journeys'],
] as const
export default function CreativeNav({
  page,
  zh,
  visit,
  close,
  account,
}: {
  page: string
  zh: boolean
  close: () => void
  account: () => void
  visit: (key: (typeof options)[number][0]) => void
}) {
  const [query, search] = useState('')
  const title = zh ? '全部工具' : 'All tools'
  const matches = options.filter(([id, , cn, en]) =>
    [id, cn, en].join(' ').toLowerCase().includes(query.toLowerCase().trim()),
  )
  return (
    <Dialog title={title} name="all49" close={close}>
      <h2>{title}</h2>
      <label className="find49">
        <Search />
        <input
          autoFocus
          type="search"
          placeholder={zh ? '搜索工具，例如「画册」' : 'Find a tool, e.g. books'}
          aria-label={zh ? '搜索工具' : 'Find a tool'}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="links49">
        {matches.map(([id, Icon, cn, en]) => (
          <button
            key={id}
            aria-current={page === id ? 'page' : undefined}
            onClick={() => {
              close()
              visit(id)
            }}
          >
            <Icon />
            {zh ? cn : en}
          </button>
        ))}
      </div>
      {!matches.length && (
        <p role="status">
          {zh ? '未找到工具，请换个关键词。' : 'No tools matched. Try another word.'}
        </p>
      )}
      <div className="prefs49">
        <button
          onClick={() => {
            close()
            account()
          }}
        >
          {zh ? '账号与备份' : 'Account & backup'}
        </button>
        <InstallTools zh={zh} />
        <ReleaseDesk zh={zh} />
        <TrialReport zh={zh} />
      </div>
    </Dialog>
  )
}
