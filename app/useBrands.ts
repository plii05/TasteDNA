'use client'
import { useEffect, useState, useRef } from 'react'
import { blankShelf, brandKey, readBrand, type Shelf } from '../lib/brandStore'

function load() {
  try {
    const raw = localStorage.getItem(brandKey)
    return { raw, shelf: readBrand(raw), error: false }
  } catch {
    return { raw: null, shelf: blankShelf(), error: true }
  }
}

export function useBrands() {
  const [snapshot, set] = useState(load)
  const latest = useRef(snapshot)
  const [conflict, flag] = useState(false)
  useEffect(() => {
    function changed(e: StorageEvent) {
      if (e.key === brandKey || e.key === null) {
        latest.current = load()
        set(latest.current)
        flag(true)
      }
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  function save(shelf: Shelf) {
    try {
      if (
        latest.current.error ||
        latest.current !== snapshot ||
        localStorage.getItem(brandKey) !== snapshot.raw
      ) {
        latest.current = load()
        set(latest.current)
        flag(true)
        return false
      }
      const raw = JSON.stringify(shelf)
      const checked = readBrand(raw)
      localStorage.setItem(brandKey, raw)
      latest.current = { shelf: checked, raw, error: false }
      set(latest.current)
      flag(false)
      return true
    } catch {
      return false
    }
  }
  return { shelf: snapshot.shelf, error: snapshot.error, conflict, save }
}
