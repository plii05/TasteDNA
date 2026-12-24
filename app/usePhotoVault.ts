'use client'
import { useEffect, useRef, useState } from 'react'
import {
  loadShelf,
  saveShelf,
  VaultError,
  importPhoto,
  photoLimit,
  shelfBackup,
  restoreShelf,
  type VaultCode,
} from '../lib/photoVault'
import { isDuplicate } from '../lib/photoShelf'
import type { PersonalPhoto, ShelfData } from '../lib/photoTypes'

const issues: Record<VaultCode, [string, string]> = {
  format: [
    '文件损坏或格式不受支持，请选用 JPG、PNG 或 WebP',
    'Damaged or unsupported file. Choose JPG, PNG or WebP.',
  ],
  size: ['单张文件超过 15 MB', 'Larger than 15 MB'],
  dimensions: ['超过 4000 万像素或长边超过 16,384 像素', 'Over 40 MP or 16,384 px per side'],
  empty: ['图片完全透明', 'Fully transparent image'],
  decode: ['图片无法读取', 'Unreadable image'],
  capacity: [
    '图库可保存 120 张照片、24 份混合展览。',
    'This library holds 120 photos and 24 mixed shows.',
  ],
  quota: [
    '浏览器空间不足，未保存本次更改。请先备份，再腾出空间。',
    'Not enough browser storage. Changes were not saved. Back up before freeing space.',
  ],
  storage: [
    '浏览器存储不可用。请检查站点存储权限，或试用样片。',
    'Storage is unavailable. Check site permissions or try the sample collection.',
  ],
  invalid: [
    '无法读取图库数据。请检查文件是否为独立的个人图库备份。',
    'Cannot read the collection. Check that you chose a My photos backup.',
  ],
  conflict: [
    '另一个页面已更改图库。请重新载入后再修改。',
    'Another tab changed the collection. Reload before editing.',
  ],
  backupSize: ['图库备份不能超过 128 MB。', 'Library backups cannot exceed 128 MB.'],
  cancelled: ['已取消，未导入照片。', 'Cancelled. No photos were imported.'],
}
const code = (e: unknown): VaultCode => (e instanceof VaultError ? e.code : 'storage')
export function usePhotoVault(zh: boolean) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [data, set] = useState<ShelfData>()
  const [attempt, refresh] = useState(0)
  const [problem, error] = useState<VaultCode>()
  const [message, say] = useState('')
  const [task, work] = useState<'save' | 'import' | 'restore'>()
  const [progress, count] = useState([0, 0])
  const [pending, preview] = useState<ShelfData>()
  const request = useRef<AbortController | null>(null)
  const lock = useRef(false)
  const live = useRef(0)
  useEffect(() => {
    const key = ++live.current
    set(undefined)
    error(undefined)
    say('')
    loadShelf().then(
      (snapshot) => {
        if (key === live.current) set(snapshot)
      },
      (e) => {
        if (key === live.current) error(code(e))
      },
    )
    return () => {
      live.current++
      request.current?.abort()
    }
  }, [attempt])
  async function run<T>(kind: NonNullable<typeof task>, action: () => Promise<T>) {
    if (lock.current || !data) return
    lock.current = true
    error(undefined)
    say('')
    work(kind)
    try {
      return await action()
    } catch (e) {
      error(code(e))
    } finally {
      lock.current = false
      work(undefined)
      request.current = null
    }
  }
  async function put(next: ShelfData) {
    await saveShelf(next, data!)
    set(next)
    return true
  }
  async function persist(next: ShelfData) {
    return (await run('save', () => put(next))) ?? false
  }
  async function add(files: File[]) {
    if (!files.length || !data) return false
    return await run('import', async () => {
      const controller = new AbortController()
      request.current = controller
      const added: PersonalPhoto[] = []
      const failures = new Map<VaultCode, number>()
      let copies = 0,
        extra = 0
      count([0, files.length])
      for (let i = 0; i < files.length; i++) {
        if (added.length + data.photos.length >= photoLimit) {
          extra = files.length - i
          break
        }
        try {
          const photo = await importPhoto(files[i], controller.signal)
          if (isDuplicate(data.photos, photo) || isDuplicate(added, photo)) copies++
          else added.push(photo)
        } catch (e) {
          if (controller.signal.aborted) throw new VaultError('cancelled')
          const issue = e instanceof VaultError ? e.code : 'decode'
          failures.set(issue, (failures.get(issue) ?? 0) + 1)
        }
        count([i + 1, files.length])
      }
      if (controller.signal.aborted) throw new VaultError('cancelled')
      request.current = null
      if (added.length) await put({ ...data, photos: [...added.reverse(), ...data.photos] })
      say(
        [
          t('已导入 ' + added.length + ' 张', added.length + ' imported'),
          copies ? t('跳过重复 ' + copies + ' 张', copies + ' duplicates skipped') : '',
          extra
            ? t('图库已满，另有 ' + extra + ' 张未导入', 'Library full. ' + extra + ' skipped')
            : '',
          ...Array.from(failures, ([type, n]) => issues[type][zh ? 0 : 1] + ' × ' + n),
        ]
          .filter(Boolean)
          .join(' · '),
      )
      return !!added.length
    })
  }
  function download() {
    if (!data) return
    try {
      const file = shelfBackup(data)
      const url = URL.createObjectURL(file),
        a = document.createElement('a')
      a.href = url
      a.download = 'TasteDNA-Photos-' + new Date().toISOString().slice(0, 10) + '.json'
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) {
      error(code(e))
    }
  }
  return {
    data,
    task,
    progress,
    pending,
    message,
    say,
    problem,
    busy: !!task,
    cancel: () => request.current?.abort(),
    canCancel: !!request.current,
    failure: problem ? issues[problem][zh ? 0 : 1] : '',
    retry: () => refresh((v) => v + 1),
    dismiss: () => {
      say('')
      if (data && problem !== 'conflict') error(undefined)
    },
    persist,
    add,
    download,
    preview,
    inspect: (file: File) =>
      run('restore', async () => {
        preview(undefined)
        preview(await restoreShelf(file))
      }),
  }
}
