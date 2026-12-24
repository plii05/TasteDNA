'use client'
import { useEffect, useRef, useState } from 'react'
import { moodKey, readShelf, type StudioShelf } from '../lib/moodProject'

function snapshot() {
  try {
    const raw = localStorage.getItem(moodKey)
    return { raw, shelf: readShelf(raw), error: '' }
  } catch {
    return { raw: null, shelf: readShelf(null), error: 'blocked' }
  }
}
export function useCreativeShelf(zh: boolean) {
  const [data, set] = useState(snapshot)
  const [error, warn] = useState(data.error)
  const latest = useRef(data)
  useEffect(() => {
    function changed(e: StorageEvent) {
      if (!e.key || e.key === moodKey) warn('changed')
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  function save(value: StudioShelf) {
    try {
      if (error || data.error) return false
      if (latest.current !== data || data.raw !== localStorage.getItem(moodKey)) {
        warn('changed')
        return false
      }
      const raw = JSON.stringify(value)
      const shelf = readShelf(raw)
      localStorage.setItem(moodKey, raw)
      latest.current = { raw, shelf, error: '' }
      set(latest.current)
      return true
    } catch {
      warn('blocked')
      return false
    }
  }
  function reload() {
    const s = snapshot()
    latest.current = s
    set(s)
    warn(s.error)
  }
  const message =
    error === 'blocked'
      ? zh
        ? '无法读取或保存本机作品，请先导出工程。'
        : 'Local storage unavailable. Export before leaving.'
      : error
        ? zh
          ? '其他页面已修改作品，请重新载入。'
          : 'Your work changed elsewhere. Reload to continue.'
        : ''
  return { shelf: data.shelf, save, reload, message }
}
