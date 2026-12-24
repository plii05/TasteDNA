'use client'

import { useEffect, useState } from 'react'
import type { Art } from '../lib/engine'
import { byId } from '../lib/gallery'
import { api } from '../lib/api'

type QueryResult = { items: { id: string }[]; recommendation_id?: string | null }
type CatalogState = { key: string; items: Art[] | null; logId?: string | null }

// Local results stay usable during a network outage or while the viewer edits a query.
// Tie each response to the exact query and account that requested it.
export function useCatalog(
  path: '/search' | '/recommendations',
  payload: object | null,
  owner?: string,
) {
  const body = payload ? JSON.stringify(payload) : ''
  const key = JSON.stringify([path, owner, body])
  const [value, set] = useState<CatalogState | null>(null)
  useEffect(() => {
    set(null)
    if (!body) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const result = await api<QueryResult>(path, {
          method: 'POST',
          body,
          signal: controller.signal,
          headers: owner ? { 'X-Profile-Owner': owner } : undefined,
        })
        const items = result.items.map((row) => byId[row.id])
        if (items.some((x) => !x?.id)) throw new Error('Unknown gallery ID')
        if (!controller.signal.aborted) set({ key, items, logId: result.recommendation_id })
      } catch {
        if (!controller.signal.aborted) set({ key, items: null })
      }
    }, 220)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [path, body, key, owner])
  return body && value?.key === key ? value : null
}
