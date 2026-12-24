'use client'
import { useState, useRef } from 'react'
import {
  Check,
  ArrowLeft,
  Camera,
  Eye,
  Heart,
  Maximize2,
  RefreshCw,
  RotateCcw,
  NotebookPen,
  CheckCircle2,
  Lightbulb,
  Sparkles,
} from 'lucide-react'
import type { Tools } from './ui'
import { lessonCopy, quizFeedback } from '../lib/campCourse'
import { answerIndex } from '../lib/campPlan'
import {
  changeAnswer,
  firstOpen,
  isCorrect,
  noteLimit,
  submit,
  type Round,
} from '../lib/campJournal'
import { byId, path, workTitle } from '../lib/gallery'
import { islandTitle, islandOf } from '../lib/islands'
import { axisNames } from '../lib/photoInsights'
import type { Art } from '../lib/engine'

export function Practice({
  assignment,
  round,
  day,
  tools,
  commit,
  jump,
  reroll,
  archived,
}: {
  assignment?: () => void
  round: Round
  day: number
  tools: Tools
  commit: (r: Round) => void
  jump: (i: number) => void
  reroll: () => void
  archived: boolean
}) {
  const { zh } = tools,
    t = (a: string, b: string) => (zh ? a : b)
  const d = round.plan[day],
    answer = round.answers[day],
    copy = lessonCopy(day, zh)
  const [retry, tryAgain] = useState(false),
    [result, checked] = useState<string>()
  const [hint, explain] = useState(false)
  const target = useRef<HTMLDivElement>(null)
  const picked = answer.pick && byId[answer.pick]
  const inQuiz = !!picked
  const complete = !!answer.answer
  const right = d.quiz[answerIndex(d)]
  const pair = (inQuiz ? d.quiz : d.pick).map((id) => byId[id])
  if (retry) pair.reverse()
  const graded = retry ? !!result : complete
  const answerId = retry ? result : answer.answer
  const correct = answerId === right
  const next = firstOpen(round, day)
  const scores = pair.map((a) => Math.round(a.v[d.axis] * 100))
  function pick(a: Art) {
    if (graded || archived) return
    if (retry) {
      checked(a.id)
      if (a.id === right) commit(changeAnswer(round, day, { reviewed: true }))
    } else commit(submit(round, day, a.id, Date.now()))
    explain(false)
    if (inQuiz) requestAnimationFrame(() => target.current?.scrollIntoView({ block: 'nearest' }))
  }
  const undo = () => {
    explain(false)
    commit(changeAnswer(round, day, { pick: undefined }))
  }
  return (
    <section className="ct-exercise" aria-label={copy.title}>
      <div className="ct-line ct-step">
        <div>
          <span>{t('第 ' + (day + 1) + ' 课', 'Day ' + (day + 1))}</span>
          <i />
          {copy.title}
        </div>
        {!inQuiz ? (
          <button onClick={reroll}>
            <RefreshCw />
            {t('换组图', 'New pair')}
          </button>
        ) : !complete ? (
          <button onClick={undo}>
            <ArrowLeft />
            {t('重新选图', 'Change pick')}
          </button>
        ) : retry ? (
          <button
            onClick={() => {
              tryAgain(false)
              checked(undefined)
            }}
          >
            <ArrowLeft />
            {t('查看初答', 'First answer')}
          </button>
        ) : (
          <span className="ct-date">
            <CheckCircle2 />
            {answer.date}
          </span>
        )}
      </div>
      <h2 aria-live="polite">{inQuiz ? copy.question : copy.pick}</h2>
      <div className="ct-prompt">
        <span className="ct-kind">
          {retry
            ? t('错题复练', 'Retry')
            : inQuiz
              ? t('风格辨析', 'Compare')
              : t('偏好选图', 'Your pick')}
        </span>
        {!inQuiz
          ? t('选更喜欢的一张，无标准答案。', 'Pick the one you prefer. There is no right answer.')
          : retry
            ? t(
                '位置已对调，复练不改变首次成绩。',
                'Sides switched. Your first result stays the same.',
              )
            : copy.lead}
      </div>
      <div className="ct-pair" data-quiz={inQuiz} data-complete={graded}>
        {pair.map((a, i) => {
          const letter = i ? 'B' : 'A',
            selected = answerId === a.id,
            isRight = a.id === right
          const title = workTitle(a, zh)
          const action = graded
            ? t('查看作品 ', 'View image ')
            : inQuiz
              ? t('选择答案 ', 'Choose answer ')
              : t('偏好选图 ', 'Choose image ')
          return (
            <article
              className="ct-option"
              key={a.id}
              data-right={graded && isRight}
              data-wrong={graded && selected && !isRight}
            >
              <div className="ct-frame">
                <button
                  className="ct-image"
                  aria-label={action + letter + ' · ' + title}
                  onClick={() => (graded ? tools.open(a, pair) : pick(a))}
                >
                  <img src={path(a)} alt={title} draggable={false} />
                  <span>{letter}</span>
                  {graded && isRight && (
                    <b>
                      <Check />
                      {t('正确', 'Correct')}
                    </b>
                  )}
                  {graded && selected && !isRight && <b>{t('你的答案', 'Your answer')}</b>}
                </button>
                <button
                  className="ct-full"
                  aria-label={t('放大 ', 'Expand ') + letter + ' · ' + title}
                  onClick={() => tools.open(a, pair)}
                >
                  <Maximize2 />
                </button>
              </div>
              {graded ? (
                <div className="ct-metric">
                  <div>
                    <span>{axisNames(zh)[d.axis]}</span>
                    <strong>{t('第 ' + scores[i] + ' 百分位', 'P' + scores[i])}</strong>
                  </div>
                  <div>
                    <i style={{ width: scores[i] + '%' }} />
                  </div>
                </div>
              ) : (
                <button
                  className="ct-description"
                  onClick={() => pick(a)}
                  aria-label={t('选 ', 'Pick ') + letter}
                >
                  <span>
                    <b>{title}</b>
                    <small>{a.credit}</small>
                  </span>
                  <i>
                    <Check />
                  </i>
                </button>
              )}
            </article>
          )
        })}
      </div>
      {!inQuiz ? (
        <div className="ct-bottom">
          <div className="ct-line">
            <span>
              <Eye />
              {copy.lead}
            </span>
          </div>
          <p>
            {t(
              '选完后会换一组作品，练习辨别画面差异。',
              'A different pair will appear for the comparison exercise.',
            )}
          </p>
        </div>
      ) : !graded ? (
        <div className="ct-bottom">
          <button className="ct-link" aria-expanded={hint} onClick={() => explain(!hint)}>
            <Lightbulb />
            {hint ? t('收起提示', 'Hide hint') : t('看观察提示', 'Show hint')}
          </button>
          {hint && <p>{copy.tip}</p>}
          {!retry && picked && (
            <div className="ct-chosen">
              <img src={path(picked)} alt="" />
              <span>
                {t('刚才选了', 'Your pick')} · {workTitle(picked, zh)}
              </span>
            </div>
          )}
        </div>
      ) : (
        <div ref={target} className="ct-feedback">
          <div className="ct-line">
            <h3 role="status">
              {correct ? (
                <>
                  <CheckCircle2 />
                  {retry ? t('复练答对了', 'Correct on retry') : t('判断正确', 'Correct')}
                </>
              ) : (
                <>
                  <Lightbulb />
                  {t('答案是 ', 'The answer is ') + (pair[0].id === right ? 'A' : 'B')}
                </>
              )}
            </h3>
            <div className="ct-feedback-actions">
              {!archived && !correct && (
                <button
                  className="ct-link"
                  onClick={() => {
                    tryAgain(true)
                    checked(undefined)
                  }}
                >
                  <RotateCcw />
                  {t('再练一次', 'Try again')}
                </button>
              )}
              <button className="primary" onClick={() => jump(next)}>
                {next === 7 ? t('查看结营报告', 'View report') : t('下一课', 'Next lesson')}
              </button>
            </div>
          </div>
          <p>{quizFeedback(pair[0], pair[1], day, zh)}</p>
          <p>{copy.tip}</p>
          {retry && <p>{t('首次作答结果已保留。', 'Your first answer is still on record.')}</p>}
        </div>
      )}
      {graded && picked && (
        <div className="ct-practice">
          <div className="ct-line">
            <h3>
              <Sparkles />
              {t('这次你选了', 'You chose')}
            </h3>
            <button
              className="ct-link"
              aria-pressed={tools.saved.includes(picked.id)}
              onClick={() => tools.toggle(picked)}
            >
              <Heart fill={tools.saved.includes(picked.id) ? 'currentColor' : 'none'} />
              {tools.saved.includes(picked.id) ? t('已收藏', 'Saved') : t('加入收藏', 'Save pick')}
            </button>
          </div>
          <button
            className="ct-selected"
            onClick={() =>
              tools.open(
                picked,
                d.pick.map((id) => byId[id]),
              )
            }
          >
            <img src={path(picked)} alt="" />
            <span>
              {workTitle(picked, zh)}
              <small>
                {islandTitle(islandOf(picked), zh)} · {picked.credit}
              </small>
            </span>
            <Maximize2 />
          </button>
          <h3>
            <Camera />
            {t('随手拍练习', 'Photo exercise')}
          </h3>
          <p>{copy.exercise}</p>
          {!archived && assignment && (
            <button className="outline" onClick={assignment}>
              <Camera />
              {t('提交前后对比作业', 'Compare two shots')}
            </button>
          )}
          <label className="ct-check">
            <input
              type="checkbox"
              checked={!!answer.practice}
              disabled={archived}
              onChange={(e) => commit(changeAnswer(round, day, { practice: e.target.checked }))}
            />
            {t('完成拍摄练习', 'Photo exercise completed')}
          </label>
          <div className="ct-line">
            <h3>
              <NotebookPen />
              {t('观察笔记', 'Observation')}
            </h3>
            <span>
              {answer.note?.length ?? 0} / {noteLimit}
            </span>
          </div>
          <textarea
            aria-label={t('观察笔记', 'Observation')}
            maxLength={noteLimit}
            rows={2}
            readOnly={archived}
            value={answer.note ?? ''}
            onChange={(e) =>
              commit(changeAnswer(round, day, { note: e.target.value.slice(0, noteLimit) }))
            }
            placeholder={
              archived
                ? t('没有笔记', 'No note')
                : t('是什么吸引了你的目光？可选', 'What caught your eye? Optional')
            }
          />
        </div>
      )}
    </section>
  )
}
