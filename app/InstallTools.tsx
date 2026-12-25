'use client'
import { useEffect, useState } from 'react'
import { inventory, installKit, installed, clearKit } from '../lib/offlineKit'
export default function InstallTools({ zh }: { zh: boolean }) {
  const t = (a: string, b: string) => (zh ? a : b)
  const [status, say] = useState(''),
    [active, set] = useState(''),
    [busy, wait] = useState(false)
  const [pack, plan] = useState<Awaited<ReturnType<typeof inventory>>>()
  const supported =
    typeof window !== 'undefined' &&
    window.location?.protocol !== 'file:' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'caches' in window
  useEffect(() => {
    if (supported)
      installed()
        .then(set)
        .catch(() => {})
  }, [supported])
  if (!supported) return null
  async function act(remove = false) {
    wait(true)
    say('')
    try {
      if (remove) {
        await clearKit()
        set('')
        plan(undefined)
        say(t('离线资源已移除，本机作品仍在。', 'Offline assets removed. Local work is unchanged.'))
      } else if (!pack) plan(await inventory())
      else {
        await installKit(pack, (n) => say(t('正在下载 ', 'Downloading ') + n + '%'))
        set(pack.name)
        plan(undefined)
        say(
          t(
            '离线包已就绪，可用浏览器菜单添加到主屏幕。',
            'Ready offline. Add to Home Screen from your browser menu.',
          ),
        )
      }
    } catch {
      say(
        t(
          '操作未完成，请检查网络、浏览器权限和可用空间。',
          'Not completed. Check connection, permissions and space.',
        ),
      )
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <button disabled={busy} onClick={() => act()}>
        {pack
          ? t('确认下载', 'Download') + ' · ' + Math.ceil(pack.bytes / 1048576) + ' MiB'
          : active
            ? t('更新离线包', 'Refresh offline kit')
            : t('查看离线包大小', 'Check offline size')}
      </button>
      {active && (
        <button disabled={busy} onClick={() => act(true)}>
          {t('移除离线包', 'Remove offline kit')}
        </button>
      )}
      <small role="status">
        {status ||
          (pack
            ? t(
                '仅下载公开程序和图库，不缓存账号或社区内容。',
                'Only public app files and images. No accounts or community data.',
              )
            : active
              ? t('已下载离线包', 'Offline kit installed')
              : '')}
      </small>
    </>
  )
}
