// A repeatable studio pattern collection. Render only these internal drawing commands.
import sharp from 'sharp'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const schemes = [
  ['柿红', 'Persimmon', 'f6e7c8', 'de492f', '182e36', 'efaf39', '749a93'],
  ['松石', 'Lagoon', 'eae8d9', '0f716b', '162e42', '98c8ab', 'e3814c'],
  ['暮光', 'Dusk', '262441', 'ffae88', 'e4d6eb', 'bc594e', '8b78b7'],
  ['钴蓝', 'Cobalt', 'f3eee0', '224da1', '1c2430', 'eec23e', '8ec3d3'],
  ['苔原', 'Moss', 'ede4c9', '435943', '202d25', 'b9bb65', 'cca47b'],
  ['玫瑰', 'Rose', 'fae6de', 'bb3d55', '481e38', 'f49c82', 'aa9ac2'],
]
const motifs = [
  ['潮汐', 'Tides'],
  ['拱廊', 'Arcades'],
  ['日蚀', 'Eclipse'],
  ['折纸', 'Fold'],
  ['花窗', 'Petals'],
  ['经纬', 'Weave'],
  ['山脊', 'Ridges'],
  ['星轨', 'Orbits'],
]
const seq = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
export function pattern(f, s) {
  const [, , bg, a, b, c, d] = schemes[s],
    inks = [a, b, c, d],
    pick = (i) => inks[(i + s) % 4]
  const disc = (x, y, r, color) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#${color}"/>`
  const draw = (v, color) => `<path fill="#${color}" d="${v}"/>`
  const line = (v, color, w) =>
    `<path fill="none" stroke="#${color}" stroke-width="${w}" d="${v}"/>`
  const n = 3 + (s % 4),
    u = 960 / n
  const grid = (fn) =>
    seq(
      n * n,
      (i) =>
        `<g transform="translate(${(i % n) * u} ${Math.floor(i / n) * u}) scale(${u / 100}) rotate(${((i * i + Math.floor(i / n) * 3 + s * i) % 4) * 90} 50 50)">${fn(i)}</g>`,
    )
  const body = [
    () =>
      disc(220 + s * 90, 290, 130 + s * 8, a) +
      seq(30, (i) =>
        line(
          'M -40 ' + (420 + i * 21) + ' q 220 ' + (-230 + s * 30) + ' 500 0 t 560 0',
          i % 5 ? b : c,
          9,
        ),
      ),
    () =>
      grid((i) =>
        seq(5, (j) =>
          line(
            `M${6 + 10 * j} 101 V50 a${44 - 10 * j} ${44 - 10 * j} 0 0 1 ${88 - 20 * j} 0 V101`,
            pick(i + j),
            8,
          ),
        ),
      ),
    () =>
      seq(9, (i) =>
        disc(480 + (i % 2 ? 1 : -1) * (30 + s * 9), 480, 420 - i * 45, i % 2 ? bg : pick(i / 2)),
      ) + disc(478, 478, 38, c),
    () =>
      grid(
        (i) =>
          draw('M0 0H100L0 100Z', pick(i)) +
          draw('M50 50H100V100Z', pick(i + 1)) +
          draw('M0 0L50 50H0Z', pick(i + 2)),
      ),
    () =>
      grid(
        (i) =>
          seq(
            4,
            (j) =>
              `<g transform="rotate(${j * 90} 50 50)">${draw('M50 50Q-2 49 2 2Q51 0 50 50', pick(i + j))}</g>`,
          ) + disc(50, 50, 10, bg),
      ),
    () =>
      grid(
        (i) =>
          seq(5, (j) => line(`M0 ${10 + j * 20}H100`, pick(i), 10)) +
          seq(3, (j) => line(`M${15 + j * 35} 0V100`, pick(i + 1), 16)) +
          line('M0 50H100', pick(i), 10),
      ),
    () =>
      disc(680 - 75 * s, 250, 105, c) +
      seq(7, (i) =>
        draw(
          'M-10 980 ' +
            seq(
              9,
              (j) =>
                `L${j * 125} ${430 + i * 89 + Math.round(114 * Math.sin(j * 1.5 + i * 0.7 + s))}`,
            ) +
            ' V980Z',
          [d, bg, a, bg, b, d, b][i],
        ),
      ),
    () =>
      seq(
        9 + s,
        (i) =>
          `<g transform="rotate(${(i * 180) / (9 + s)} 480 480)"><ellipse cx="480" cy="480" rx="${125 + 13 * s}" ry="426" fill="none" stroke="#${pick(i)}" stroke-width="6"/>${disc(480, 54, 9 + i * 1.6, pick(i + 1))}</g>`,
      ) + disc(480, 480, 61, a),
  ][f]()
  return Buffer.from(
    `<svg width="960" height="960" xmlns="http://www.w3.org/2000/svg"><rect width="960" height="960" fill="#${bg}"/>${body}</svg>`,
  )
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2]) {
  const dir = process.argv[2]
  await fs.mkdir(dir, { recursive: true })
  const rows = []
  for (let f = 0; f < motifs.length; f++)
    for (let s = 0; s < schemes.length; s++) {
      const filename = 'pattern-' + f + '-' + s + '.png'
      await sharp(pattern(f, s)).png().toFile(path.join(dir, filename))
      rows.push({
        file: filename,
        cat: 'design',
        zh: motifs[f][0] + ' · ' + schemes[s][0],
        title: motifs[f][1] + ' · ' + schemes[s][1],
        credit: 'TasteDNA',
        source: 'TasteDNA Patterns 01',
        url: 'scripts/patterns.mjs#' + f + '-' + s,
        license: 'TasteDNA studio patterns · reuse with credit',
        tags: ['geometric', 'modern', ...([1, 3, 4, 5].includes(f) ? ['textured'] : ['minimal'])],
      })
    }
  await fs.writeFile(path.join(dir, 'batch.json'), JSON.stringify(rows, null, 2), { flag: 'wx' })
}
