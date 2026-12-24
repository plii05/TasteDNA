'use client'
import type { CSSProperties } from 'react'
import {
  CalendarDays,
  PanelsTopLeft,
  Compass,
  UserRound,
  Newspaper,
  Frame,
  Sprout,
  Blend,
} from 'lucide-react'
import { weekInfo, weekKey } from '../lib/weekly'
import { exhibitionDay, shows } from '../lib/shows'
import './journal.css'

const shortcuts = [
  ['profile', UserRound, '我的主页', 'My page'],
  ['discover', Compass, '发现', 'Discover'],
  ['calendar', CalendarDays, '灵感日历', 'Calendar'],
  ['exhibit', PanelsTopLeft, '智能策展', 'Smart curation'],
] as const
const pages = [
  ['weekly', Newspaper, '灵感周刊', 'Taste Weekly'],
  ['shows', Frame, '主题展厅', 'Theme gallery'],
  ['growth', Sprout, '审美成长', 'Taste growth'],
  ['together', Blend, '双人选图', 'Pick together'],
] as const
export type JournalPage = (typeof pages)[number][0]
export const isJournal = (name: string): name is JournalPage => pages.some(([id]) => id === name)
export default function JournalNav({
  page,
  zh,
  visit,
  now,
}: {
  page?: JournalPage
  zh: boolean
  visit: (route: JournalPage | 'profile' | 'discover' | 'calendar' | 'exhibit') => void
  now: number
}) {
  const issue = weekInfo(weekKey(now), zh),
    room = shows[exhibitionDay(now).featured]
  const hints = {
    calendar: zh ? '一天一张，随手记录' : 'A work a day',
    exhibit: zh ? '用选图讲故事' : 'A story in pictures',
    profile: zh ? '精选与作品集' : 'My portfolios',
    discover: zh ? '挑选下一组灵感' : 'A new selection',
    weekly: now ? issue.title : zh ? '每周一更新' : 'Every Monday',
    shows: now ? room.name[zh ? 0 : 1] : zh ? '每日一展' : 'Today’s room',
    growth: zh ? '练习观察，回看足迹' : 'Train your eye',
    together: zh ? '和好友各选两张' : 'Two picks each',
  }
  const inks = {
    calendar: '#a35a2b',
    exhibit: '#6254a0',
    profile: '#ba593a',
    discover: '#4d7976',
    weekly: issue.ink,
    shows: room.ink,
    growth: '#8c743a',
    together: '#b85e47',
  }
  return (
    <div
      role="navigation"
      aria-label={zh ? '灵感与练习' : 'Inspiration and practice'}
      className={page ? 'wrap journal-tabs' : 'journal-strip'}
    >
      {(page ? pages : [...shortcuts, ...pages]).map(([id, Icon, cn, en]) => (
        <button
          key={id}
          aria-label={zh ? cn : en}
          aria-current={id === page ? 'page' : undefined}
          onClick={() => visit(id)}
        >
          {!page && (
            <i style={{ '--topic': inks[id] } as CSSProperties}>
              <Icon strokeWidth={1.6} />
            </i>
          )}
          <span>
            {zh ? cn : en}
            {!page && <small>{hints[id]}</small>}
          </span>
        </button>
      ))}
    </div>
  )
}
