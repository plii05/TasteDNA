// Generate a portable, serverless build using exactly the app components.
import { build } from 'esbuild'
import fs from 'node:fs'
const read = (path) => fs.readFileSync(path, 'utf8')
const icon = fs.readFileSync('public/favicon.svg').toString('base64')
const images = Object.fromEntries(
  JSON.parse(read('lib/art.json')).map(({ id }) => [
    id,
    'data:image/webp;base64,' + fs.readFileSync('public/art/' + id + '.webp').toString('base64'),
  ]),
)
for (const { id } of JSON.parse(read('lib/studioAssets.json'))) {
  images[id] =
    'data:image/webp;base64,' + fs.readFileSync('public/studio/' + id + '.webp').toString('base64')
}
const source = [
  "import {createRoot} from 'react-dom/client'",
  "import '@fontsource-variable/dm-sans/wght.css'",
  "import '@fontsource/cormorant-garamond/latin-500.css'",
  "import '@fontsource/cormorant-garamond/latin-500-italic.css'",
  "import './app/globals.css'",
  "import App from './app/page'",
  "createRoot(document.getElementById('root')).render(<App/>)",
].join(';\n')
const { outputFiles } = await build({
  stdin: { contents: source, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true,
  write: false,
  minify: true,
  outdir: 'offline',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.woff': 'dataurl', '.woff2': 'dataurl' },
  legalComments: 'inline',
})
const [js, css] = ['js', 'css'].map(
  (type) => outputFiles.find((f) => f.path.endsWith('.' + type)).text,
)
const licenses = [
  '@fontsource-variable/dm-sans',
  '@fontsource/cormorant-garamond',
  'lucide-react',
  'react',
  'react-dom',
]
  .map((x) => read('node_modules/' + x + '/LICENSE'))
  .join('\n')
const html =
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:image/svg+xml;base64,' +
  icon +
  '"><title>TasteDNA · 审美基因</title><style>' +
  css +
  '</style><body><div id="root"></div><script>globalThis.tasteImages=' +
  JSON.stringify(images) +
  ';</script><script>' +
  js.replaceAll('</script', '<\\/script') +
  '</script><!--' +
  licenses.replaceAll('--', '—') +
  '--></body></html>'
fs.mkdirSync('offline', { recursive: true })
fs.writeFileSync('offline/TasteDNA.html', html)
console.log('Self-contained images:', Object.keys(images).length)
