'use client'

import { useCallback, useState } from 'react'
import { createPulseLedger } from '../lib/pulseRecorder'
import type { Mode } from '../lib/pulseTypes'

const noop = () => {}

// A threshold crossing alone is not an impression. Require a decoded image,
// a visible document, and a full uninterrupted second outside a modal.
export function observePulseGrid(grid: HTMLElement, expose: (id: string) => void) {
  if (typeof IntersectionObserver === 'undefined') return noop
  const visible = new Set<HTMLImageElement>()
  const pending = new Map<HTMLImageElement, ReturnType<typeof setTimeout>>()
  const doc = grid.ownerDocument
  const blocked = () =>
    doc.visibilityState !== 'visible' || !!doc.querySelector('dialog[open],[aria-modal="true"]')
  let suspended = blocked()
  let disposed = false
  const idOf = (img: HTMLImageElement) =>
    img.closest<HTMLElement>('[data-pulse-id]')?.dataset.pulseId
  const cancel = (img: HTMLImageElement) => {
    clearTimeout(pending.get(img))
    pending.delete(img)
  }
  function begin(img: HTMLImageElement) {
    if (
      disposed ||
      suspended ||
      pending.has(img) ||
      !visible.has(img) ||
      !img.complete ||
      !img.naturalWidth
    )
      return
    const id = idOf(img)
    if (!id) return
    const timer = setTimeout(() => {
      pending.delete(img)
      if (
        disposed ||
        blocked() ||
        !grid.contains(img) ||
        !visible.has(img) ||
        !img.complete ||
        !img.naturalWidth ||
        idOf(img) !== id
      )
        return
      expose(id)
    }, 1000)
    pending.set(img, timer)
  }
  function onVisibility() {
    const next = blocked()
    if (next === suspended) return
    suspended = next
    visible.forEach(next ? cancel : begin)
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (disposed) return
      for (const entry of entries) {
        const img = entry.target as HTMLImageElement
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5 && grid.contains(img)) {
          visible.add(img)
          begin(img)
        } else {
          visible.delete(img)
          cancel(img)
        }
      }
    },
    { threshold: [0.5] },
  )
  function onImage(event: Event) {
    const img = event.target as HTMLImageElement
    if (!visible.has(img)) return
    cancel(img)
    if (event.type === 'load') begin(img)
  }

  // React may keep a keyed tile when a favorite reorders the list. Retain
  // the original dwell timer for surviving entries, and unobserve removed ones.
  let watched = new Set<HTMLImageElement>()
  function reconcile() {
    const next = new Set(grid.querySelectorAll<HTMLImageElement>('[data-pulse-id] img'))
    for (const img of watched) {
      if (next.has(img)) continue
      observer.unobserve(img)
      visible.delete(img)
      cancel(img)
    }
    for (const img of next) if (!watched.has(img)) observer.observe(img)
    watched = next
  }
  const tiles = new MutationObserver(reconcile)
  const modals = new MutationObserver(onVisibility)
  tiles.observe(grid, { childList: true, subtree: true, attributeFilter: ['data-pulse-id'] })
  modals.observe(doc.body, {
    childList: true,
    subtree: true,
    attributeFilter: ['open', 'aria-modal'],
  })
  grid.addEventListener('load', onImage, true)
  grid.addEventListener('error', onImage, true)
  doc.addEventListener('visibilitychange', onVisibility)
  reconcile()
  return () => {
    disposed = true
    tiles.disconnect()
    modals.disconnect()
    observer.disconnect()
    visible.forEach(cancel)
    visible.clear()
    grid.removeEventListener('load', onImage, true)
    grid.removeEventListener('error', onImage, true)
    doc.removeEventListener('visibilitychange', onVisibility)
  }
}

export function usePulseGrid(mode: Mode, eligible: boolean, signature: string, enabled: boolean) {
  const [record] = useState(createPulseLedger)
  const observe = useCallback(
    (grid: HTMLElement) =>
      enabled
        ? observePulseGrid(grid, (id) => record(mode, eligible, signature, id, 'view'))
        : noop,
    [record, mode, eligible, signature, enabled],
  )
  const act = useCallback(
    (id: string, kind: 'open' | 'save') => {
      if (enabled) record(mode, eligible, signature, id, kind)
    },
    [record, mode, eligible, signature, enabled],
  )
  return { observe, act }
}
