import { newBook, type Book } from './book'

type Pair = [string, string]
type Sample = {
  slug: string
  title: Pair
  intro: Pair
  layout: Book['cover']['layout']
  theme: Book['theme']
  paper: string
  photos: [string, string, string][]
}
const samples: Sample[] = [
  {
    slug: 'low-tide',
    title: ['退潮以后', 'Low tide'],
    intro: [
      '沿海边走一段，看看同一片蓝在不同的距离里变成什么样。先从高处看潮水，再回到岸边，等最后一抹光从海面上退去。',
      'A short walk along the water, following one blue across different distances. First look down from above, then return to the shore and wait for the last light to go.',
    ],
    theme: 'paper',
    layout: 'poster',
    paper: '#f9f5e9',
    photos: [
      ['p7523', '潮水在岸边留下一道白线。', 'The tide draws a white line along the shore.'],
      ['p3422', '再走近一点，蓝色分出了深浅。', 'A little closer, the blue splits into shades.'],
      ['f22312', '黑裙在风里停了一拍。', 'A black dress pauses in the wind.'],
      ['p870', '浪头卷起，天和水的边界消失了。', 'The waves lift and the horizon disappears.'],
      ['p19970', '海面接住了橙色的天空。', 'The water catches the orange sky.'],
      ['p4309', '最后一个人还没有上岸。', 'One last swimmer stays behind.'],
    ],
  },
  {
    slug: 'into-the-green',
    title: ['林间来信', 'Into the green'],
    intro: [
      '从山路到木屋，从树林到窗台。树影慢慢变小，最后，一片叶子也装得下一整座森林。',
      'From a mountain road to a cabin, from the trees to the sill. The shadows shrink until the whole forest fits inside a leaf.',
    ],
    theme: 'linen',
    layout: 'album',
    paper: '#ede7d9',
    photos: [
      ['f24743', '从一件蓝白夏裙开始。', 'Begin with a blue and white summer dress.'],
      ['p21220', '把路收进一条细线里。', 'The road narrows to a thread.'],
      ['p3438', '再往里走，雾把树干隔开。', 'Deeper in, mist separates the trees.'],
      ['a10254', '屋顶与树梢有一样的角度。', 'A roof pitched like a treetop.'],
      ['s50014', '窗户替森林取了一个景。', 'A window frames the woods.'],
      ['s50021', '一小片阳光落在叶子上。', 'A patch of sunlight finds a leaf.'],
    ],
  },
  {
    slug: 'last-train',
    title: ['末班车之前', 'Before the last train'],
    intro: [
      '一组关于城市夜色的练习。把灯牌放在画面一角，去看它在雾气、窗玻璃和路人身上留下的颜色。',
      'A study of city light. Keep the neon at the frame’s edge and follow its reflection through mist, glass and the passing crowd.',
    ],
    theme: 'night',
    layout: 'poster',
    paper: '#142633',
    photos: [
      ['a11893', '下班的人流穿过灯牌下的路口。', 'The evening crowd crosses beneath the signs.'],
      ['f10552', '有人在灯下多停了一会儿。', 'Someone lingers under the lights.'],
      ['p4572', '雾把灯光揉成一团。', 'Mist softens the edges of the lights.'],
      ['a14802', '另一座城，也下着雨。', 'Another city, the same rain.'],
      ['p20712', '灯牌还亮着。', 'The sign is still on.'],
      ['s50006', '最后一页留给安静的角落。', 'The last page belongs to a quiet corner.'],
    ],
  },
]
export function sampleBooks(zh: boolean): Book[] {
  const lang = zh ? 0 : 1
  return samples.map((s, i) => {
    const b = newBook(
      s.title[lang],
      s.photos.map((r) => r[0]),
    )
    return {
      ...b,
      theme: s.theme,
      intro: s.intro[lang],
      captions: Object.fromEntries(s.photos.map(([id, cn, en]) => [id, zh ? cn : en])),
      cover: {
        ...b.cover,
        layout: s.layout,
        paper: s.paper,
        ids: i === 1 ? [b.order[0], b.order[1], b.order[3]] : [b.order[0]],
        subtitle: zh ? s.title[1] : ['Coast', 'Woodland', 'City lights'][i],
        align: i === 2 ? 'right' : 'left',
      },
    }
  })
}

export const sampleSlugs = samples.map((s) => s.slug)
