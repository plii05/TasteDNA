'use client'
import { useEffect, useState } from 'react'
import {
  horizonKey,
  standard,
  readHorizon,
  exploring,
  type HorizonPrefs,
} from '../lib/horizonSettings'

export function useHorizon() {
  const [prefs, set] = useState(standard)
  const [temporary, warn] = useState(false)
  useEffect(() => {
    function load(e?: StorageEvent) {
      if (e && e.key !== null && e.key !== horizonKey) return
      try {
        set(readHorizon(localStorage.getItem(horizonKey)))
        warn(false)
      } catch {
        warn(true)
      }
    }
    load()
    window.addEventListener('storage', load)
    return () => window.removeEventListener('storage', load)
  }, [])
  function apply(next: HorizonPrefs) {
    set(next)
    try {
      if (exploring(next)) localStorage.setItem(horizonKey, JSON.stringify(next))
      else localStorage.removeItem(horizonKey)
      warn(false)
      return true
    } catch {
      warn(true)
      return false
    }
  }
  return { prefs, temporary, apply }
}
