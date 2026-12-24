const items = [
  ['calendar', '灵感日历', 'Calendar'],
  ['changes', '审美变化', 'Taste shifts'],
  ['translate', '风格迁移', 'Style transfer'],
  ['exhibit', '智能策展', 'Smart curation'],
] as const
type IdeaPage = (typeof items)[number][0]
export const isIdea = (page: string): page is IdeaPage => items.some(([id]) => page === id)
export default function IdeasNav({
  page,
  zh,
  visit,
}: {
  page: IdeaPage
  zh: boolean
  visit: (id: IdeaPage) => void
}) {
  return (
    <div className="wrap">
      <div
        role="navigation"
        aria-label={zh ? '灵感与创作' : 'Explore and create'}
        className="dc-tabs"
      >
        {items.map(([id, cn, en]) => (
          <button
            key={id}
            aria-current={page === id ? 'page' : undefined}
            onClick={() => visit(id)}
          >
            {zh ? cn : en}
          </button>
        ))}
      </div>
    </div>
  )
}
