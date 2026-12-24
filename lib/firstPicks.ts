import { all, byId, tags } from './gallery'
import type { Cat } from './engine'

/** One slot per subject. Each row lists its opening choices in shuffle order. */
const featured: Record<Cat, string[]> = {
  photo: ['p7523', 'p21220', 'p1986', 'p50007', 'p11869', 'p11870', 'p18478', 'p9408'],
  architecture: ['a24917', 'a10461', 'a4319', 'a20015', 'a11893', 'a11965', 'a4573', 'a20707'],
  fashion: ['f4316', 'f3992', 'f10552', 'f17611', 'f13795', 'f19780', 'f24743', 'f23676'],
  space: ['s50021', 's50032', 's50054', 's50040', 's50003', 's20161', 's50014', 's50126'],
  design: ['g141149', 'g91100926', 'g91122517', 'g9367027'],
  nature: ['n61000', 'n61021', 'n61026', 'n61005'],
  art: ['r136510', 'r111654', 'r135310', 'r140476'],
  life: ['l24406', 'l6948', 'l10028', 'l7486'],
}
const slots = Object.keys(featured) as Cat[]
const catalog = [...new Set([...Object.values(featured).flat(), ...all.map((a) => a.id)])]

export type FirstRound = { cards: string[]; queue: string[]; selected: string[] }

export function firstRound(hidden: string[], muted: string[]): FirstRound {
  const blocked = new Set(hidden)
  const categories = new Map<Cat, string[]>()
  for (const id of catalog) {
    const art = byId[id]
    if (!art || blocked.has(id) || tags(art).some((tag) => muted.includes(tag))) continue
    if (!categories.has(art.cat)) categories.set(art.cat, [])
    categories.get(art.cat)!.push(id)
  }
  // When a category runs out, fill from those still available.
  const order = new Set([...slots, ...categories.keys()])
  const queue: string[] = []
  while (categories.size) {
    for (const cat of order) {
      const group = categories.get(cat)
      if (!group) continue
      queue.push(group.shift()!)
      if (!group.length) categories.delete(cat)
    }
  }
  return { cards: queue.splice(0, slots.length), queue, selected: [] }
}

export function toggleFirst(round: FirstRound, id: string): FirstRound {
  const { cards, selected } = round
  if (!cards.includes(id)) return round
  if (selected.includes(id)) return { ...round, selected: selected.filter((s) => s !== id) }
  if (selected.length === 3) return round
  return { ...round, selected: [...selected, id] }
}

/** A shuffle pins each chosen work to its slot and prioritizes unseen options. */
export function rotateFirst(round: FirstRound): FirstRound {
  const { cards, selected } = round
  if (!round.queue.length) return round
  const queue = round.queue.concat(cards.filter((id) => !selected.includes(id)))
  const next = cards.map((id) => (selected.includes(id) ? id : queue.shift()!))
  return { cards: next, queue, selected }
}
