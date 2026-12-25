'use client'
import { useEffect, useState } from 'react'
import { Check, Download, ClipboardList, X } from 'lucide-react'
import { byId, path } from '../lib/gallery'
import { tasks, times, trial, type Answer } from '../lib/acceptance'
import release from '../lib/release.json'

export const exercises = [
  [
    'dna',
    'r119728',
    '选择三张喜欢的作品并确认收藏。查看 DNA，想想它是否说中了你的风格。已有画像可直接查看。',
    'Save three favorites, then check how well your DNA fits. If you already have a profile, review it.',
  ],
  [
    'feed',
    'r169545',
    '从推荐里挑一张愿意收藏的作品。找不到合适的也可以如实记录。',
    'Find a recommendation you would save. Record an incomplete task if none fit.',
  ],
  [
    'explore',
    'l23407',
    '搜索「自然光」或自己感兴趣的词，打开一张符合预期的作品。',
    'Search for “natural light” or another idea. Open a work that matches your intent.',
  ],
  [
    'boards',
    'g141146',
    '新建一块灵感板，命名为「周末」。尝试把喜欢的作品加进去。',
    'Create a board called “Weekend”. Try adding a favorite to it.',
  ],
  [
    'home',
    'g91124664',
    '从首页打开「全部工具」，找到审美社区，选三张图生成选图码。无需发送给别人。',
    'From Home, use All tools to find Community. Select three images and generate a code. Keep it private.',
  ],
] as const

type Destination = (typeof exercises)[number][0] | 'trial'
const empty = () => tasks.map(() => ({ rating: 0, duration: '' }))
const complete = (a: Answer) => a.rating > 0 && a.duration !== ''
export default function Trial({
  page,
  zh,
  go,
}: {
  page: string
  zh: boolean
  go: (dest: Destination) => void
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [answers, update] = useState<Answer[]>(empty)
  const [step, select] = useState(0)
  const [started, start] = useState<number | null>(null)
  const [agree, consent] = useState(false)
  const [returning, returned] = useState(false)
  const [notice, notify] = useState('')
  const [id, identify] = useState('')
  const done = answers.filter(complete).length
  const visible = page === 'trial'
  const a = answers[step]
  const [dest, picture, cn, en] = exercises[step]
  function set(change: Partial<Answer>) {
    update((old) => old.map((value, i) => (i === step ? { ...value, ...change } : value)))
    notify('')
  }
  useEffect(() => {
    if (visible && started !== null) {
      const elapsed = Date.now() - started
      update((old) =>
        old.map((v, i) =>
          i !== step
            ? v
            : {
                ...v,
                duration: elapsed < 120000 ? times[0] : elapsed <= 300000 ? times[1] : times[2],
              },
        ),
      )
      start(null)
    }
  }, [visible, started, step])
  if (!visible) {
    return started !== null ? (
      <div className="return50">
        <span>
          <ClipboardList size={18} />
          {t('试用', 'Trial')} {step + 1}/5
        </span>
        <button onClick={() => go('trial')}>{t('返回评分', 'Return to rate')}</button>
        <button aria-label={t('停止计时', 'Stop timer')} onClick={() => start(null)}>
          <X size={18} />
        </button>
      </div>
    ) : null
  }
  function save() {
    try {
      const key =
        id ||
        Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
          v.toString(16).padStart(2, '0'),
        ).join('')
      const result = trial(key, answers, returning, agree)
      identify(key)
      const link = document.createElement('a')
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(result)], { type: 'application/json' }),
      )
      link.href = url
      link.download = 'TasteDNA-trial-' + key.slice(0, 8) + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      notify(
        t(
          '已请求下载。请检查下载目录，自愿将 JSON 文件交给邀请你的人。',
          'Check downloads. Share the JSON file with your host only if you wish.',
        ),
      )
    } catch {
      notify(t('下载失败，请检查下载权限。', 'Download failed. Check your browser permissions.'))
    }
  }
  function change(i: number) {
    select(i)
    notify('')
    window.scrollTo(0, 0)
  }
  return (
    <main className="trial50">
      <div className="t50-lead">
        <div>
          <small>TASTEDNA &nbsp; / &nbsp; {release.version}</small>
          <h1>{t('五步体验你的审美 DNA', 'Explore your taste in five steps')}</h1>
          <p>
            {t(
              '约 10 分钟 · 无需登录。每项体验后回到页面顶部，点「返回评分」。评分只在本页暂存，刷新会清空。',
              'About 10 minutes. No sign-in. After each task, use Return to rate at the top. Refreshing clears these ratings.',
            )}
          </p>
        </div>
        <strong aria-live="polite">
          {done} / 5 <span>{t('已评分', 'rated')}</span>
        </strong>
      </div>
      <div role="navigation" className="t50-steps" aria-label={t('试用任务', 'Trial tasks')}>
        {tasks.map(([key], i) => (
          <button
            key={key}
            aria-current={step === i ? 'step' : undefined}
            onClick={() => change(i)}
          >
            {complete(answers[i]) ? <Check size={16} /> : String(i + 1).padStart(2, '0')}
            <span>
              {
                (zh
                  ? ['画像', '推荐', '搜索', '创作', '导航']
                  : ['DNA', 'Picks', 'Find', 'Make', 'Tools'])[i]
              }
            </span>
          </button>
        ))}
      </div>
      <section className="t50-card">
        <img key={picture} alt="" src={path(byId[picture])} />
        <div className="t50-body">
          <h2>{tasks[step][zh ? 1 : 2]}</h2>
          <p>{t(cn, en)}</p>
          <button
            className="t50-action"
            onClick={() => {
              start(Date.now())
              go(dest)
            }}
          >
            {complete(a) ? t('重新体验', 'Try again') : t('开始体验', 'Start task')}
          </button>
          <div className="t50-rate">
            <strong>{t('体验评分', 'Your rating')}</strong>
            <small>{t('1 很差 · 5 很好', '1 Poor · 5 Great')}</small>
          </div>
          <div className="t50-scores" role="group" aria-label={t('评分', 'Rating')}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} aria-pressed={a.rating === n} onClick={() => set({ rating: n })}>
                {n}
              </button>
            ))}
          </div>
          <div className="t50-bottom">
            <label>
              {t('用时', 'Time')}{' '}
              <select value={a.duration} onChange={(e) => set({ duration: e.target.value })}>
                <option value="">{t('请选择', 'Choose')}</option>
                {times.map((s, i) => (
                  <option key={s} value={s}>
                    {
                      (zh
                        ? ['少于 2 分钟', '2–5 分钟', '超过 5 分钟', '未完成']
                        : ['Under 2 min', '2–5 min', 'Over 5 min', 'Incomplete'])[i]
                    }
                  </option>
                ))}
              </select>
            </label>
            {done < 5 ? (
              <button
                className="t50-next"
                disabled={!complete(a)}
                onClick={() => change(answers.findIndex((v) => !complete(v)))}
              >
                {t('下一项', 'Next task')}
              </button>
            ) : (
              <a
                href="#trial"
                onClick={(e) => {
                  e.preventDefault()
                  document.getElementById('trial-export')?.focus()
                }}
              >
                {t('查看反馈', 'Review')}
              </a>
            )}
          </div>
        </div>
      </section>
      {done === 5 ? (
        <section className="t50-export" id="trial-export" tabIndex={-1}>
          <h2>{t('已完成五项评分', 'All five tasks rated')}</h2>
          <p>
            {t(
              '只导出评分、用时档位、回访选择、版本和随机编号。不会自动上传。请只分享最后一份。',
              'The file contains ratings, time bands, return choice, version and a random ID. No automatic upload. Share only the final copy.',
            )}
          </p>
          <label>
            <input
              type="checkbox"
              checked={returning}
              onChange={(e) => returned(e.target.checked)}
            />
            {t(
              '过去七天我在其他日期使用过本应用',
              'I used this app on another day in the last week',
            )}
          </label>
          <label>
            <input type="checkbox" checked={agree} onChange={(e) => consent(e.target.checked)} />
            {t(
              '同意导出到本机，是否分享由我决定',
              'I agree to a local export. I choose whether to share.',
            )}
          </label>
          <button className="t50-action" disabled={!agree} onClick={save}>
            <Download size={18} />
            {t('导出反馈 JSON', 'Export feedback JSON')}
          </button>
          <p role="status">{notice}</p>
        </section>
      ) : (
        <p className="t50-note">
          {t(
            '返回时会估算用时，可手动调整。遇到困难请选择「未完成」并打分。完成五项后可自愿导出反馈。',
            'On return, adjust the time estimate if needed. If stuck, choose Incomplete and rate the task. You can export feedback after all five.',
          )}
        </p>
      )}
    </main>
  )
}
