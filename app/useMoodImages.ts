import { useEffect, useState } from 'react'
import { loadImages } from '../lib/moodRender'
export function useImages(key: string) {
  const [loaded, set] = useState<{ key: string; images: Map<string, HTMLImageElement> | null }>()
  const [attempt, bump] = useState(0)
  useEffect(() => {
    let live = true
    loadImages(key ? key.split(',') : []).then(
      (images) => {
        if (live) set({ key, images })
      },
      () => {
        if (live) set({ key, images: null })
      },
    )
    return () => {
      live = false
    }
  }, [key, attempt])
  return {
    images: loaded?.key === key ? loaded.images : null,
    failed: loaded?.key === key && !loaded.images,
    retry: () => {
      set(undefined)
      bump(attempt + 1)
    },
  }
}
