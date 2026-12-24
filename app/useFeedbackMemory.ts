'use client'
import { useState, useSyncExternalStore } from 'react'
import {
  decodeFeedback,
  emptyFeedback,
  encodeFeedback,
  feedbackKey,
  type FeedbackMemory,
} from '../lib/feedbackMemory'

type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type State = {
  memory: FeedbackMemory
  writable: boolean
  canUndo: boolean
  update: (next: FeedbackMemory) => boolean
  undo: () => boolean
  clear: () => boolean
}

// One controller per mounted app. The initial snapshot is also the server
// snapshot; storage is only touched after hydration, never on the server.
export function createFeedbackController(storage: () => StoragePort) {
  const listeners = new Set<() => void>()
  let raw: string | null | undefined
  let previous: FeedbackMemory | undefined
  let content = encodeFeedback(emptyFeedback())
  let current = snapshot(emptyFeedback(), true)
  const initial = current

  function snapshot(memory: FeedbackMemory, writable: boolean): State {
    const state: State = {
      memory,
      writable,
      canUndo: !!previous,
      update: (next) => write(state, next, false),
      undo: () => !!previous && write(state, previous, true),
      clear,
    }
    return state
  }

  function emit(memory: FeedbackMemory, writable: boolean) {
    current = snapshot(memory, writable)
    for (const listener of listeners) listener()
  }

  function read() {
    try {
      return storage().getItem(feedbackKey)
    } catch {
      return undefined
    }
  }

  function refresh() {
    const latest = read()
    if (latest === undefined) {
      if (current.writable) emit(current.memory, false)
      return
    }
    if (latest === raw) return
    if (raw === undefined && latest === null) {
      // If storage was blocked on entry, an empty store becoming readable
      // should not discard the edits made in this tab.
      raw = null
      return
    }
    const data = latest === null ? emptyFeedback() : decodeFeedback(latest)
    // A malformed copy must only be removed by an explicit reset. Do not
    // silently replace it with a blank or a temporary session.
    raw = latest
    previous = undefined
    const memory = data ?? emptyFeedback()
    content = encodeFeedback(memory)
    emit(memory, !!data)
  }

  function write(expected: State, next: FeedbackMemory, undo: boolean) {
    if (expected !== current) return false
    let encoded: string
    try {
      encoded = encodeFeedback(next)
    } catch {
      return false
    }
    const copy = decodeFeedback(encoded)
    if (!copy) return false
    // The latest event might still be queued. Check the actual bytes rather
    // than trusting event order or allowing an old async callback to win.
    const latest = read()
    if (latest === null && raw === undefined) raw = null
    if (latest !== undefined && latest !== raw) {
      refresh()
      return false
    }
    if (encoded === content) return true
    let persisted = false
    if (latest !== undefined && (latest === null || decodeFeedback(latest))) {
      try {
        storage().setItem(feedbackKey, encoded)
        raw = encoded
        persisted = true
      } catch {
        // Keep this change and its undo in memory on quota/security errors.
      }
    }
    content = encoded
    previous = undo ? undefined : current.memory
    emit(copy, persisted)
    return true
  }

  function clear() {
    previous = undefined
    content = encodeFeedback(emptyFeedback())
    try {
      storage().removeItem(feedbackKey)
      raw = null
      emit(emptyFeedback(), true)
      return true
    } catch {
      emit(emptyFeedback(), false)
      return false
    }
  }

  function external(event: StorageEvent) {
    if (event.key === feedbackKey || event.key === null) refresh()
  }
  function subscribe(listener: () => void) {
    listeners.add(listener)
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', external)
      window.addEventListener('pageshow', refresh)
      window.addEventListener('focus', refresh)
    }
    refresh()
    return () => {
      listeners.delete(listener)
      if (!listeners.size && typeof window !== 'undefined') {
        window.removeEventListener('storage', external)
        window.removeEventListener('pageshow', refresh)
        window.removeEventListener('focus', refresh)
      }
    }
  }
  return { subscribe, getSnapshot: () => current, getServerSnapshot: () => initial, refresh }
}

export function useFeedbackMemory() {
  const [store] = useState(() => createFeedbackController(() => window.localStorage))
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot)
}
export type FeedbackStore = ReturnType<typeof useFeedbackMemory>
