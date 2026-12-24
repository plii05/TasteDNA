'use client'
import { useState, useEffect, useRef } from 'react'
import { Fingerprint, RotateCcw, Trash2 } from 'lucide-react'
import { Dialog } from './ui'
import {
  readLearning,
  learningKey,
  learnChoice,
  forgetChoice,
  type Memory,
} from '../lib/variantLearning'
import type { Mix, Trio } from '../lib/variantTypes'
function snapshot() {
  try {
    const raw = localStorage.getItem(learningKey)
    return { raw, data: readLearning(raw), failed: false }
  } catch {
    return { raw: null, data: { enabled: false, choices: [] } as Memory, failed: true }
  }
}

export function useVariantMemory() {
  const [latest, set] = useState(snapshot)
  const current = useRef(latest)
  function sync() {
    const next = snapshot()
    current.current = next
    set(next)
  }
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (!e.key || e.key === learningKey) sync()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  function update(fn: (value: Memory) => Memory, repair = false) {
    const old = current.current
    try {
      if (!repair && (old.failed || localStorage.getItem(learningKey) !== old.raw)) {
        sync()
        return false
      }
      const data = fn(old.data)
      if (!repair && data === old.data) return false
      const raw = JSON.stringify(data)
      localStorage.setItem(learningKey, raw)
      current.current = { raw, data, failed: false }
      set(current.current)
      return true
    } catch {
      current.current = { raw: old.raw, data: { ...old.data, enabled: false }, failed: true }
      set(current.current)
      return false
    }
  }
  return {
    data: latest.data,
    error: latest.failed,
    toggle: () => update((d) => ({ ...d, enabled: !d.enabled })),
    clear: () => update((d) => ({ enabled: d.enabled, choices: [] }), latest.failed),
    undo: () => update(forgetChoice),
    record: (docs: Trio, mix: Mix) => {
      if (latest.failed) return 'failed'
      if (!latest.data.enabled) return 'skipped'
      let changed = true
      const saved = update((d) => {
        const next = learnChoice(d, docs, mix)
        changed = next !== d
        return next
      })
      return saved ? 'recorded' : changed ? 'failed' : 'skipped'
    },
  }
}
export function VariantMemory({
  memory,
  traits,
  reason,
  zh,
  close,
}: {
  memory: ReturnType<typeof useVariantMemory>
  traits: string[]
  reason: string
  zh: boolean
  close: () => void
}) {
  const [confirm, ask] = useState(false)
  const t = (cn: string, en: string) => (zh ? cn : en)
  const count = memory.data.choices.length
  return (
    <Dialog name="tv37-settings" close={close} title={t('设计偏好', 'Design preferences')}>
      <h2>
        <Fingerprint />
        {t('设计偏好', 'Design preferences')}
      </h2>
      <label className="tv37-setting">
        {t('学习我采用的方案', 'Learn from saved designs')}
        <input
          aria-label={t('学习我采用的方案', 'Learn from saved designs')}
          type="checkbox"
          role="switch"
          checked={memory.data.enabled}
          disabled={memory.error}
          onChange={() => memory.toggle()}
        />
      </label>
      <p>
        {t(
          '只有点「存入工作台」才会记录选择。浏览、混搭和导出都不会计入。关闭后保留已有记录，暂停学习和推荐。',
          'Only Save to studio counts. Previewing, mixing or exporting does not. Switching this off keeps your history and pauses learning and recommendations.',
        )}
      </p>
      <div className="tv37-facts">
        <strong>
          {t('近期采用', 'Recent choices')} · {count} / 24
        </strong>
        {traits.length > 0 && <div>{traits.join(' · ')}</div>}
        <p>{reason}</p>
      </div>
      <p>
        {t(
          '本机只保存产生差异的选图特征、构图、配色和排字统计，不保存指令、图片编号或文字内容。清空偏好不会删除画布或修改审美画像。',
          'Stored on this browser as visual statistics only. No prompts, artwork IDs or text. Clearing these preferences leaves your drafts and taste profile intact.',
        )}
      </p>
      {memory.error && (
        <p role="alert">
          {t(
            '偏好读写失败。本页已暂停学习，重新打开时可能恢复原设置。',
            'Preferences unavailable. Learning paused on this page. Reopening may restore the previous setting.',
          )}
        </p>
      )}
      <div className="tv37-row">
        {!confirm ? (
          <>
            <button
              className="tv37-line"
              disabled={!count || memory.error}
              onClick={() => memory.undo()}
            >
              <RotateCcw />
              {t('撤回上次记录', 'Undo last')}
            </button>
            <button
              className="tv37-line"
              disabled={!count && !memory.error}
              onClick={() => ask(true)}
            >
              <Trash2 />
              {t('清空偏好', 'Clear preferences')}
            </button>
          </>
        ) : (
          <>
            <button className="tv37-line" onClick={() => ask(false)}>
              {t('取消', 'Cancel')}
            </button>
            <button
              className="tv37-solid"
              onClick={() => {
                memory.clear()
                ask(false)
              }}
            >
              {t('确认清空设计偏好', 'Confirm clearing')}
            </button>
          </>
        )}
      </div>
    </Dialog>
  )
}
