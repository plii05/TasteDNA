'use client'
import { useEffect, useState } from 'react'
import type { Book } from '../lib/book'
import { openEdition, readerHash, type Edition } from '../lib/bookShare'
import BookReader from './BookReader'

// Receiving a link never opens a local editor or writes to a board. Only the
// explicit "Save a copy" action enters the normal new-project workflow.
export function SharedEdition({
  hash,
  zh,
  close,
  create,
  full,
}: {
  hash: string
  zh: boolean
  close: () => void
  create: (book: Book) => boolean | undefined
  full: boolean
}) {
  const [entry, load] = useState<Edition | null>()
  useEffect(() => {
    let current = true
    void openEdition(hash).then((data) => {
      if (current) load(data)
    })
    return () => {
      current = false
    }
  }, [hash])
  if (!entry)
    return (
      <main className="empty">
        {entry === undefined ? (
          <p role="status">{zh ? '正在打开画册…' : 'Opening book…'}</p>
        ) : (
          <>
            <h1>{zh ? '无法打开这本画册' : 'This link is unavailable'}</h1>
            <p>
              {zh
                ? '请检查链接是否完整，或请对方重新分享。'
                : 'Check the full link or ask for a new one.'}
            </p>
            <button className="primary" onClick={close}>
              {zh ? '返回书架' : 'Back to shelf'}
            </button>
          </>
        )}
      </main>
    )
  return (
    <BookReader
      book={entry.book}
      zh={entry.zh}
      initial={entry.index}
      close={close}
      edition={entry.key}
      saveCopy={full ? null : () => create(entry.book)}
      positionChanged={(index) => {
        const next = readerHash(entry.key, index, entry.zh)
        if (window.location.hash !== next && window.location.hash.startsWith('#read/'))
          window.history.replaceState(window.history.state, '', next)
      }}
    />
  )
}
