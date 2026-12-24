'use client'

import { useState } from 'react'
import { Check, CodeXml, Download, Pipette, RotateCcw, Search } from 'lucide-react'
import { normalizeHex } from '../lib/colorMatch'
import {
  lettering,
  paletteCss,
  paletteSvg,
  setShare,
  startMix,
  swapBase,
  type Scene,
} from '../lib/paletteEdit'
import { Dialog } from './ui'
import './paletteEdit.css'

type Props = {
  visible: boolean
  colors: string[]
  hasUploads: boolean
  zh: boolean
  close: () => void
  onColor: (hex: string) => void
}

function download(text: string, type: 'svg' | 'css') {
  const file = new Blob([text], { type: type === 'svg' ? 'image/svg+xml' : 'text/css' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = 'TasteDNA-palette.' + type
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

export default function PaletteEdit({ visible, colors, zh, close, onColor, hasUploads }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [mix, setMix] = useState(() => startMix(colors))
  const [slot, select] = useState(0)
  const [draft, edit] = useState(mix.colors[0])
  const [scene, preview] = useState<Scene>('poster')
  const [leaving, confirmExit] = useState(false)
  // Keep the proportions at the start of each slider interaction to prevent rounding drift.
  const [base, setBase] = useState(mix.shares)
  if (!visible) return null
  const current = mix.colors[slot]
  const valid = normalizeHex(draft) !== ''
  const title = t('调配色卡', 'Edit palette')
  const role = (i: number) => (i === 0 ? t('底色', 'Base') : t('配色 ', 'Color ') + (i + 1))
  function switchTo(index: number) {
    setBase(mix.shares)
    select(index)
    edit(mix.colors[index])
    confirmExit(false)
  }
  function input(text: string) {
    edit(text)
    confirmExit(false)
    const color = normalizeHex(text)
    if (color) setMix({ ...mix, colors: mix.colors.map((c, i) => (i === slot ? color : c)) })
  }
  function reset() {
    const start = startMix(colors)
    setMix(start)
    select(0)
    setBase(start.shares)
    edit(start.colors[0])
    confirmExit(false)
  }
  function leave() {
    confirmExit(false)
    onColor(current)
  }
  return (
    <Dialog
      name="pe-dialog"
      title={title}
      close={() => {
        edit(current)
        confirmExit(false)
        close()
      }}
    >
      <div className="pe-title">
        <h2>{title}</h2>
        <button className="textBtn" onClick={reset}>
          <RotateCcw aria-hidden />
          {t('重置', 'Reset')}
        </button>
      </div>
      <div className="pe-body">
        <div className="pe-preview">
          <div className="pe-scenes" role="group" aria-label={t('预览场景', 'Preview layout')}>
            {(['poster', 'web'] as const).map((s) => (
              <button key={s} aria-pressed={scene === s} onClick={() => preview(s)}>
                {s === 'poster' ? t('艺术海报', 'Art poster') : t('杂志网页', 'Magazine site')}
              </button>
            ))}
          </div>
          <img
            src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(paletteSvg(mix, scene, false))}
            alt={
              scene === 'poster'
                ? t('静物海报配色预览', 'Still life poster preview')
                : t('杂志首页配色预览', 'Journal homepage preview')
            }
          />
          <p>
            {t(
              '底部色带展示你设置的用色比例。文字按底色自动切换黑白。',
              'The strip shows your planned proportions. Lettering switches between black and white for contrast.',
            )}
          </p>
        </div>
        <div className="pe-tools">
          <div
            className="pe-colors"
            role="group"
            aria-label={t('选择要编辑的颜色', 'Select a color to edit')}
          >
            {mix.colors.map((hex, i) => (
              <button
                key={i}
                aria-pressed={i === slot}
                aria-label={role(i) + ' · ' + hex.toUpperCase() + ' · ' + mix.shares[i] + '%'}
                onClick={() => switchTo(i)}
              >
                <span style={{ background: hex, color: lettering(hex) }}>
                  {i === slot && <Check aria-hidden />}
                </span>
                {mix.shares[i]}%
              </button>
            ))}
          </div>
          <div className="pe-line">
            <strong>{role(slot)}</strong>
            {slot !== 0 && (
              <button
                className="textBtn"
                disabled={!valid}
                onClick={() => {
                  setMix({ ...mix, colors: swapBase(mix.colors, slot) })
                  setBase(mix.shares)
                  select(0)
                  edit(current)
                  confirmExit(false)
                }}
              >
                {t('与底色互换', 'Swap with base')}
              </button>
            )}
          </div>
          <div className="pe-fields">
            <label style={{ background: current, color: lettering(current) }}>
              <Pipette aria-hidden />
              <input
                type="color"
                aria-label={t('取色器', 'Pick a color')}
                value={current}
                onChange={(e) => input(e.target.value)}
              />
            </label>
            <input
              type="text"
              autoComplete="off"
              spellCheck={false}
              aria-label={t('编辑 HEX 色值', 'Edit hex code')}
              value={draft}
              aria-invalid={!valid}
              onChange={(e) => input(e.target.value)}
              onBlur={() => {
                if (valid) edit(current)
              }}
            />
            <button
              className="outline"
              disabled={!valid}
              onClick={() => (hasUploads ? confirmExit(true) : leave())}
            >
              <Search aria-hidden /> {t('用此色找图', 'Find matches')}
            </button>
          </div>
          {!valid && (
            <p role="alert">
              {t(
                '请填写三位或六位 HEX 色值，如 #7092AF。',
                'Enter a three- or six-digit hex code like #7092AF.',
              )}
            </p>
          )}
          {leaving && (
            <div className="pe-confirm" role="alert">
              <p>
                {t(
                  '跳转后将清除本次上传的照片和调色结果。可先导出色卡。',
                  'Leaving clears your uploads and edits. You can export your palette first.',
                )}
              </p>
              <div className="pe-line">
                <button className="textBtn" onClick={() => confirmExit(false)}>
                  {t('留在这里', 'Stay here')}
                </button>
                <button className="textBtn" onClick={leave}>
                  {t('继续找图', 'Continue search')}
                </button>
              </div>
            </div>
          )}
          {mix.colors.length > 1 && (
            <label className="pe-ratio">
              <span className="pe-line">
                {t('计划用色比例', 'Planned share')}
                <strong>{mix.shares[slot]}%</strong>
              </span>
              <input
                type="range"
                aria-label={t('计划用色比例', 'Planned share')}
                aria-valuetext={mix.shares[slot] + '%'}
                min={1}
                max={101 - mix.colors.length}
                value={mix.shares[slot]}
                onChange={(e) =>
                  setMix({ ...mix, shares: setShare(base, slot, Number(e.target.value)) })
                }
              />
            </label>
          )}
          <p>
            {t(
              '调整只用于预览和导出，不会修改原图、搜索结果或个人档案。',
              'Edits affect only the preview and exports. Your photos, matches and profile stay as they are.',
            )}
          </p>
        </div>
      </div>
      <div className="pe-actions">
        <button
          className="primary"
          disabled={!valid}
          onClick={() => download(paletteSvg(mix, scene), 'svg')}
        >
          <Download aria-hidden />
          {t('下载 SVG 色卡', 'Save SVG palette')}
        </button>
        <button className="outline" disabled={!valid} onClick={() => download(paletteCss(mix), 'css')}>
          <CodeXml aria-hidden />
          {t('导出 CSS 变量', 'Export CSS')}
        </button>
      </div>
    </Dialog>
  )
}
