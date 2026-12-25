import { destinations, coreSection, type Destination } from '../lib/coreNav'
import './pocketNav.css'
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
  const active = coreSection(page)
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
