'use client'

import { useEffect, useId, useState } from 'react'
import { Check, Palette, Pipette, X } from 'lucide-react'
import { normalizeHex } from '../lib/colorMatch'
import './colorSearch.css'

const swatches = [
  ['#eee5d3', '米白', 'Ivory'],
  ['#c7a27e', '燕麦', 'Oat'],
  ['#93503d', '陶土', 'Terracotta'],
  ['#b6242f', '樱桃红', 'Cherry'],
  ['#e8b3af', '蔷薇粉', 'Rose'],
  ['#eab142', '琥珀黄', 'Amber'],
  ['#8a9b7c', '鼠尾草绿', 'Sage'],
  ['#276c73', '孔雀青', 'Teal'],
  ['#83abc9', '晴空蓝', 'Sky'],
  ['#2a405f', '深海蓝', 'Marine'],
  ['#a198ba', '雾紫', 'Lilac'],
  ['#252426', '炭黑', 'Charcoal'],
] as const

type Props = { zh: boolean; value: string; onChange: (color: string) => void }

export default function ColorSearch({ zh, value, onChange }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const selected = normalizeHex(value)
  const [open, setOpen] = useState(false)
  const [draft, edit] = useState(selected)
  const [invalid, fail] = useState(false)
  const id = useId()
  useEffect(() => {
    edit(selected)
    fail(false)
  }, [selected])
  function apply(code: string) {
    edit(code)
    fail(false)
    onChange(code)
  }
  const title = t('按颜色找图', 'Find by color')
  const picker = t('自选颜色', 'Custom color')
  return (
    <>
      <span className="color-toggle">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
        >
          {selected ? <i style={{ backgroundColor: selected }} /> : <Palette aria-hidden="true" />}
          {title}
          {selected && <b>{selected.toUpperCase()}</b>}
        </button>
        {selected && (
          <button
            type="button"
            className="color-clear"
            aria-label={t('清除颜色', 'Clear color')}
            title={t('清除颜色', 'Clear color')}
            onClick={() => apply('')}
          >
            <X aria-hidden="true" />
          </button>
        )}
      </span>
      {open && (
        <div className="color-panel" id={id}>
          <div className="color-controls">
            <div className="color-swatches" role="group" aria-label={t('预设颜色', 'Color presets')}>
              {swatches.map(([code, cn, en]) => (
                <button
                  type="button"
                  key={code}
                  title={t(cn, en) + ' · ' + code.toUpperCase()}
                  aria-label={t(cn, en)}
                  aria-pressed={selected === code}
                  onClick={() => apply(code)}
                >
                  <i style={{ backgroundColor: code }}>
                    {selected === code && <Check aria-hidden="true" />}
                  </i>
                </button>
              ))}
            </div>
            <form
              className="color-custom"
              onSubmit={(e) => {
                e.preventDefault()
                const hex = normalizeHex(draft)
                if (!hex) fail(true)
                else apply(hex)
              }}
            >
              <label title={picker}>
                <Pipette aria-hidden="true" />
                <input
                  aria-label={picker}
                  type="color"
                  value={selected || '#276c73'}
                  onChange={(e) => apply(e.target.value.toLowerCase())}
                />
              </label>
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="#276C73"
                aria-label={t('HEX 色值', 'HEX color')}
                aria-invalid={invalid}
                aria-describedby={invalid ? id + '-error' : undefined}
                value={draft}
                onChange={(e) => {
                  edit(e.target.value)
                  fail(false)
                }}
              />
              <button type="submit">{t('应用', 'Apply')}</button>
            </form>
          </div>
          {invalid ? (
            <p id={id + '-error'} role="alert">
              {t(
                '请填写三位或六位 HEX 色值，如 #276C73。',
                'Enter a three- or six-digit hex code, such as #276C73.',
              )}
            </p>
          ) : (
            <p>
              {t(
                '按画面中最常见的五种颜色与所选颜色的接近程度排序。',
                'Ranks photos by how closely their five most common colors match your selection.',
              )}
            </p>
          )}
        </div>
      )}
    </>
  )
}
