'use client'
import { useState } from 'react'
import { Dice5, EyeOff, Check } from 'lucide-react'
import { modes, styleOptions, type DiscoveryMode } from '../lib/discovery'
import { byId, desc, label, path } from '../lib/gallery'
import { Dialog } from './ui'

const copy = {
  personal: [
    '精选',
    'For you',
    '综合你的选择与收藏，兼顾相似画面和不同风格。',
    'A mix of familiar images and new directions, based on your choices and saves.',
  ],
  comfort: [
    '舒适区',
    'Comfort zone',
    '优先展示接近你的八项偏好、与心仪作品相似的画面。',
    'Close to your eight preferences and visually similar to your picks.',
  ],
  explore: [
    '新方向',
    'Explore more',
    '从熟悉的方向出发，优先看你尚未选过的风格标签。',
    'Discover styles that seldom appear among your picks.',
  ],
  surprise: [
    '随机灵感',
    'Surprise me',
    '保留一点偏好，其他交给随机抽取。',
    'A shuffle with a little weight given to your own taste.',
  ],
  gems: [
    '小众风格',
    'Hidden gems',
    '按标签出现的频率，找出图库中较少见的风格组合。',
    'Less common combinations of style tags in this gallery.',
  ],
  opposite: [
    '反向审美',
    'Opposite taste',
    '把八项偏好沿中点翻转，看看另一端的画面。',
    'Each preference is mirrored around its midpoint to show another side of your taste.',
  ],
} as const
export function Discovery({
  zh,
  mode,
  select,
  shuffle,
}: {
  zh: boolean
  mode: DiscoveryMode
  select: (m: DiscoveryMode) => void
  shuffle: () => void
}) {
  return (
    <>
      <div className="discover-types" role="group" aria-label={zh ? '推荐方式' : 'Recommendation mode'}>
        {modes.map((m) => (
          <button type="button" key={m} aria-pressed={mode === m} onClick={() => select(m)}>
            {copy[m][zh ? 0 : 1]}
          </button>
        ))}
      </div>
      <div className="discover-about">
        <p className="muted" aria-live="polite">
          {copy[mode][zh ? 2 : 3]}
        </p>
        {mode === 'surprise' && (
          <button onClick={shuffle} className="textBtn">
            <Dice5 />
            {zh ? '换一组' : 'Shuffle'}
          </button>
        )}
      </div>
    </>
  )
}
export function ManageFeed({
  zh,
  muted,
  hidden,
  apply,
}: {
  zh: boolean
  muted: string[]
  hidden: string[]
  apply: (tags: string[], ids: string[]) => void
}) {
  const [show, toggle] = useState(false)
  const [tags, setTags] = useState(muted)
  const [ids, setIds] = useState(hidden)
  const t = (a: string, b: string) => (zh ? a : b)
  const name = t('管理隐藏', 'Hidden items')
  const count = muted.length + hidden.length
  return (
    <>
      <button
        className="restore"
        onClick={() => {
          setTags(muted)
          setIds(hidden)
          toggle(true)
        }}
      >
        <EyeOff size={16} />
        {name}
        {count ? ' · ' + count : ''}
      </button>
      {show && (
        <Dialog name="manage-feed" close={() => toggle(false)} title={name}>
          <h2>{name}</h2>
          <p className="note">
            {t(
              '选中的风格将从这台设备的推荐中隐藏。图库仍可查看，风格筛选不会改变你的画像。',
              'Selected styles are hidden from recommendations on this device. They stay in the gallery and your profile is unchanged.',
            )}
          </p>
          <div className="tags">
            {styleOptions.map((k) => (
              <button
                key={k}
                aria-pressed={tags.includes(k)}
                onClick={() => setTags(tags.includes(k) ? tags.filter((x) => x !== k) : [...tags, k])}
              >
                {tags.includes(k) && <Check size={14} />}
                {label(k, zh)}
              </button>
            ))}
          </div>
          {!!hidden.length && (
            <>
              <h3>
                {t('不感兴趣的作品', 'Not interested')} · {ids.length}
              </h3>
              <p className="note">
                {t(
                  '点选缩略图取消隐藏。恢复后将重新计算你的偏好。',
                  'Select a thumbnail to restore it. Your profile will update.',
                )}
              </p>
              <div className="hide-works">
                {hidden.map((id) => (
                  <button
                    key={id}
                    aria-pressed={ids.includes(id)}
                    onClick={() => setIds(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id])}
                  >
                    <img src={path(byId[id])} alt={desc(byId[id], zh)} />
                    {ids.includes(id) && <EyeOff size={17} />}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="actions">
            <button
              className="textBtn"
              onClick={() => {
                setTags([])
                setIds([])
              }}
            >
              {t('全部恢复', 'Restore all')}
            </button>
            <button
              className="primary"
              onClick={() => {
                apply(tags, ids)
                toggle(false)
              }}
            >
              {t('应用', 'Apply')}
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
