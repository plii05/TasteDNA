import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { drawRoute, routePNG, routeWorks } from '../lib/atlasPrint'
import { byId, path } from '../lib/gallery'
import { islandOf, islandTitle } from '../lib/islands'
import { mark } from '../lib/mark'

const ids = ['r136510', 'f3992', 'g9171126', 'n61000']
function globals(t: TestContext, overrides: Record<string, unknown>) {
  const root = globalThis as Record<string, unknown>
  for (const [key, value] of Object.entries(overrides)) {
    const had = Object.hasOwn(root, key)
    const original = root[key]
    root[key] = value
    t.after(() => {
      if (had) root[key] = original
      else delete root[key]
    })
  }
}

function record(t: TestContext) {
  const copy: string[] = []
  const swatches: string[] = []
  const frames: { x: number; y: number; w: number; h: number; source: string }[] = []
  const noop = () => {}
  globals(t, {
    Path2D: class {
      constructor(p: string) {
        assert.equal(p, mark.path)
      }
    },
  })
  const context = {
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    stroke: noop,
    beginPath: noop,
    arc: noop,
    fill: noop,
    fillStyle: '',
    textAlign: 'left',
    measureText: (s: string) => ({ width: Array.from(s).length * 24 }),
    fillText(s: string, x: number, y: number, w: number) {
      const x0 = x - (this.textAlign === 'right' ? w : this.textAlign === 'center' ? w / 2 : 0)
      assert.ok(x0 >= 0 && x0 + w <= 1200 && y >= 0 && y < 1680 && w > 0)
      copy.push(s)
    },
    fillRect(x: number, y: number, w: number, h: number) {
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1200 && y + h <= 1680)
      if (y === 1590) swatches.push(this.fillStyle)
    },
    drawImage(im: HTMLImageElement, x: number, y: number, w: number, h: number) {
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1200 && y + h <= 1680)
      assert.ok(Math.abs(w / h - im.naturalWidth / im.naturalHeight) < 0.01)
      for (const r of frames)
        assert.ok(x >= r.x + r.w || x + w <= r.x || y >= r.y + r.h || y + h <= r.y)
      frames.push({ x, y, w, h, source: im.src })
    },
  }
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
    toBlob(cb: (b: Blob) => void, type: string) {
      assert.equal(type, 'image/png')
      cb(new Blob(['route'], { type }))
    },
  } as unknown as HTMLCanvasElement
  return { canvas, copy, swatches, frames }
}

for (const zh of [true, false]) {
  test(
    'Atlas card preserves route order, artwork ratios, all credits and colors ' +
      (zh ? 'zh' : 'en'),
    (t) => {
      for (let count = 1; count <= 4; count++) {
        const route = ids.slice(0, count).reverse()
        const works = route.map((id) => byId[id])
        const images = works.map(
          (a) => ({ src: path(a), naturalWidth: a.w, naturalHeight: a.h }) as HTMLImageElement,
        )
        const { canvas, copy, swatches, frames } = record(t)
        drawRoute(canvas, route, images, zh)
        assert.deepEqual([canvas.width, canvas.height], [1200, 1680])
        assert.deepEqual(
          frames.map((r) => r.source),
          works.map(path),
        )
        assert.deepEqual(
          swatches,
          works.flatMap((a) => a.palette),
        )
        assert.deepEqual(
          copy.filter((s) => /^0[1-4]$/.test(s)),
          works.map((_, i) => '0' + (i + 1)),
        )
        const names = works.map((a) => islandTitle(islandOf(a), zh))
        assert.deepEqual(
          copy.filter((s) => names.includes(s)),
          names,
        )
        const credits = works.map((a) => a.credit)
        assert.deepEqual(
          copy.filter((s) => credits.includes(s)),
          credits,
        )
        assert.ok(copy.includes(zh ? '探索路线' : 'Discovery route'))
        assert.doesNotMatch(copy.join(' '), /https:|local-|data:image|NaN|undefined|Infinity/)
        if (!zh && count === 1) assert.ok(copy.includes('1 stop  ·  1 region'))
        if (!zh && count === 4) assert.ok(copy.some((s) => s.endsWith('…')))
        if (zh) assert.ok(copy.some((s) => s.includes('睡莲')))
      }
    },
  )
}

test('Atlas refuses duplicate, private, missing and incomplete routes', async (t) => {
  const { canvas } = record(t)
  for (const bad of [
    [],
    ['local-123'],
    ['__proto__'],
    ['toString'],
    [...ids, ids[0]],
    [ids[0], ids[0]],
  ])
    assert.throws(() => routeWorks(bad))
  assert.throws(() => drawRoute(canvas, ids, [], true), /Incomplete/)
  assert.throws(
    () =>
      drawRoute(
        canvas,
        [ids[0]],
        [{ naturalWidth: 0, naturalHeight: 10 } as HTMLImageElement],
        true,
      ),
    /Incomplete/,
  )
  await assert.rejects(routePNG(['local-secret'], true), /Unknown catalogue/)
})

test('Atlas loads the current hosted or bundled artwork and clears the encoded canvas', async (t) => {
  const { canvas, frames } = record(t)
  const embedded = 'data:image/webp;base64,example'
  globals(t, {
    Image: class {
      naturalWidth = 400
      naturalHeight = 600
      async decode() {}
    },
    document: {
      createElement: (tag: string) => {
        assert.equal(tag, 'canvas')
        return canvas
      },
    },
    tasteImages: { [ids[1]]: embedded },
  })
  const data = await routePNG(ids.slice(0, 2), true)
  assert.equal(data.type, 'image/png')
  assert.deepEqual(
    frames.map((f) => f.source),
    ['art/' + ids[0] + '.webp', embedded],
  )
  assert.equal(canvas.width + canvas.height, 0)
  frames.length = 0
  canvas.toBlob = (f) => f(null)
  await assert.rejects(routePNG([ids[0]], false), /encode/)
  assert.equal(canvas.width + canvas.height, 0)
})

test('Short routes make room for wide lead artwork without reordering stops', (t) => {
  for (const count of [2, 3]) {
    const { canvas, frames } = record(t)
    const sequence = ids.slice(0, count)
    const images = sequence.map(
      (id) =>
        ({
          src: path(byId[id]),
          naturalWidth: byId[id].w,
          naturalHeight: byId[id].h,
        }) as HTMLImageElement,
    )
    drawRoute(canvas, sequence, images, true)
    assert.ok(frames[0].w > 900)
    assert.ok(frames[1].y > frames[0].y + frames[0].h)
    assert.deepEqual(
      frames.map((f) => f.source),
      sequence.map((id) => path(byId[id])),
    )
  }
})
