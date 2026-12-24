'use client'
import { useEffect, useRef, useState } from 'react'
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
  ChevronDown,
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
  ['creative', LayoutDashboard, '创作中心', 'Creative studio'],
  ['brand', SwatchBook, '个人视觉品牌', 'Visual identity'],
  ['variants', PanelsTopLeft, '多方案设计', 'Design variations'],
  ['designer', Sparkles, '设计助手', 'Design assistant'],
  ['moodboard', PanelsRightBottom, '灵感工作台', 'Moodboard studio'],
  ['profile', UserRound, '我的主页', 'My page'],
  ['discover', Compass, '发现', 'Discover'],
  ['advisor', ScanEye, 'AI 审美顾问', 'AI photo advisor'],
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
}: {
  page: string
  zh: boolean
  visit: (key: (typeof options)[number][0]) => void
}) {
  const [open, toggle] = useState(false)
  const region = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => {
      if (e.target instanceof Node && !region.current?.contains(e.target)) toggle(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        toggle(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div className="creative-nav" ref={region}>
      <button
        ref={trigger}
        className="creative-toggle"
        aria-expanded={open}
        aria-current={options.some(([id]) => id === page) ? 'true' : undefined}
        onClick={() => toggle(!open)}
      >
        {zh ? '创作工具' : 'Create'}
        <ChevronDown />
      </button>
      <div className="creative-options" data-open={open}>
        {options.map(([id, Icon, cn, en]) => (
          <button
            key={id}
            aria-current={id === page ? 'page' : undefined}
            onClick={() => {
              toggle(false)
              visit(id)
            }}
          >
            <Icon />
            {zh ? cn : en}
          </button>
        ))}
      </div>
    </div>
  )
}
