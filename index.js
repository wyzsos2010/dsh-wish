import * as core from './core.js'
import * as store from './store.js'
import { WISH_SKILL } from './skill.js'

export const name = 'wish'
export const inject = ['tools', 'userQuestions', 'systemPrompt']

const guidance = '许愿式实现：用户表达愿望时，先用 wish 工具 open（一句话目标、1-5 个候选做法、具体场景选择题），让用户在看得见的结果里挑，不拿技术问题问用户；工具会自动弹一张卡并按风险×分歧排题，用户自己写的补充优先于选项。选择只定需求、不是开工许可：只有用户明确说“开始做”才 wish authorize。动工前用 skill 加载 wish-flow 读完整打法（规格→纵向切片→先写失败的检查→最小实现→wish evidence 记真实输出）。愿望单存在项目 .wish/ 下，续做先 wish status。不向用户复述编号和内部字段。'
const feedbackLimit = 500
const LATER = '暂时拿不准，先按你的建议'

// 只读事件元数据，不把消息内容抄进提示。注入的 user/message（来源不是 user）不算用户发言。
function latestTurn(session) {
  try {
    const events = session?.snapshotEvents?.()
    for (let i = (events?.length ?? 0) - 1; i >= 0; i--) {
      const e = events[i]
      if (e.type !== 'user/message') continue
      const kind = (e.data?.source ?? e.payload?.source)?.kind
      if (kind && kind !== 'user') continue
      const turn = e.seq ?? e.id
      if ((typeof turn === 'number' && Number.isSafeInteger(turn)) || (typeof turn === 'string' && turn.length > 0)) return turn
      return undefined
    }
  } catch { /* 有些宿主不暴露会话日志 */ }
}

const parameters = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['open', 'next', 'draft', 'ready', 'authorize', 'tickets', 'evidence', 'status', 'close'], description: '要做的动作。' },
    id: { type: 'string', description: '愿望编号。open 新建时可省略，从返回值取；其余动作必填。' },
    title: { type: 'string', description: 'open：一句话标题。' },
    wish: { type: 'string', description: 'open：用户原话，尽量照抄。' },
    goal: { type: 'string', description: 'open：你复述的目标，一句话。' },
    nonGoals: { type: 'array', items: { type: 'string' }, description: 'open：明确不做什么。' },
    plans: {
      type: 'array',
      description: 'open：1-5 个合理的候选做法。',
      items: { type: 'object', properties: { name: { type: 'string' }, summary: { type: 'string' } }, required: ['name'] },
    },
    cases: {
      type: 'array',
      description: 'open：最多 8 个具体场景选择题。options[0] 是你的推荐；risk 0 小事/1 一般/2 重大。',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '小写字母开头的英文/数字/下划线，如 billing。' },
          question: { type: 'string', description: '具体的人遇到具体的事，要哪种结果。' },
          risk: { type: 'integer', minimum: 0, maximum: 2 },
          options: {
            type: 'array',
            items: { type: 'object', properties: { label: { type: 'string' }, rule: { type: 'string', description: '选它意味着什么规则。' }, preview: { type: 'string', description: '可选：140 字内的样稿或实际效果。' } }, required: ['label', 'rule'] },
          },
          outcomes: { type: 'array', items: { type: 'integer' }, description: '每个候选方案各会选到哪个选项下标。' },
        },
        required: ['id', 'question', 'options', 'outcomes'],
      },
    },
    tickets: {
      type: 'array',
      description: 'tickets：纵向切片，每片独立可验收。已有的同 id 切片保留进度。',
      items: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, check: { type: 'string', description: '能跑的验收命令或能看到的信号。' } }, required: ['id', 'title', 'check'] },
    },
    ticketId: { type: 'string', description: 'evidence：对应的切片编号。' },
    check: { type: 'string', description: 'evidence：实际跑的命令或检查。' },
    observed: { type: 'string', description: 'evidence：实际看到的输出或结果，不要编。' },
    pass: { type: 'boolean', description: 'evidence：是否通过。' },
  },
  required: ['action'],
  additionalProperties: false,
}

export function apply(ctx, config = {}) {
  const busy = new WeakSet()
  if (config.guide !== false && ctx.systemPrompt) {
    ctx.systemPrompt.context({ name: 'wish:guide', order: 450, text: guidance })
  }
  ctx.get?.('skills')?.register({
    name: 'wish-flow',
    description: '许愿式实现的完整打法：把确认过的愿望单落成规格与纵向切片，逐片先写失败的检查再最小实现，用真实证据收尾。',
    whenToUse: '用户确认愿望单、准备开始实现，或继续 .wish 里的在建愿望时。',
    content: WISH_SKILL,
  })

  const workdir = (session) => ctx.get?.('workingDirectory')?.get?.(session) || process.cwd()
  const stamp = () => new Date().toISOString()

  // 弹当前最该问的一题并记下答案。一轮只问一题，由模型决定要不要 next。
  async function askNext(cwd, record, exec) {
    const c = core.topCase(record)
    if (!c) {
      return {
        id: record.id, phase: record.phase, status: 'clear', remaining: 0,
        next: record.phase === 'clarify' || record.phase === 'draft'
          ? '所有场景都定了。调用 wish {action:"ready", id} 生成愿望单给用户确认；想先给草稿就 draft。'
          : '没有未定场景。',
      }
    }
    const base = { id: record.id, phase: record.phase, pending: c.id, question: c.question, remaining: core.remaining(record).length }
    const session = exec.agent?.session
    if (exec.signal?.aborted) return { ...base, status: 'unanswered', reason: '已取消' }
    if (!exec.agent) return { ...base, status: 'no_user_channel', reason: '当前没有可提问的用户通道' }
    if (busy.has(session)) return { ...base, status: 'busy', reason: '同一会话已有一张卡在等回答' }
    const turn = latestTurn(session)
    if (turn === undefined) return { ...base, status: 'no_user_channel', reason: '无法确认当前用户消息，先不弹卡' }

    const options = c.options.map(o => (o.preview ? { label: o.label, description: o.preview } : { label: o.label }))
    options.push({ label: LATER })
    busy.add(session)
    let answers
    try {
      const res = await ctx.userQuestions.ask({
        agent: exec.agent, signal: exec.signal,
        questions: [{ id: c.id, header: '许愿 · 看看这个场景', question: c.question, options, multiSelect: false }],
      })
      answers = res?.answers
    } catch (e) {
      if (exec.signal?.aborted || e?.code === 'ASK_ABORTED') return { ...base, status: 'unanswered', reason: '已取消' }
      throw e
    } finally {
      busy.delete(session)
    }
    if (latestTurn(session) !== turn) return { ...base, status: 'unanswered', reason: '对话已经往前走，旧回答不采用' }
    const a = Array.isArray(answers) && answers.length === 1 && answers[0]?.id === c.id ? answers[0] : null
    if (!a || !Array.isArray(a.selected)) return { ...base, status: 'unanswered', reason: '未取得有效回答' }
    const custom = typeof a.custom === 'string' ? a.custom.trim() : ''
    const now = stamp()
    if (custom && !a.selected.length) {
      if (custom.length > feedbackLimit) return { ...base, status: 'unanswered', reason: `补充太长（上限 ${feedbackLimit} 字），本轮不再弹卡` }
      core.decide(record, c.id, { custom }, now)
    } else if (!custom && a.selected.length === 1) {
      const pick = a.selected[0]
      const idx = c.options.findIndex(o => o.label === pick)
      if (pick === LATER) core.assume(record, c.id, now)
      else if (idx >= 0) core.decide(record, c.id, { index: idx }, now)
      else return { ...base, status: 'unanswered', reason: '回答不明确' }
    } else {
      return { ...base, status: 'unanswered', reason: '回答不明确：既选了项又写了补充' }
    }
    store.save(cwd, record)
    const left = core.remaining(record)
    const d = record.decisions.find(x => x.caseId === c.id)
    const assumed = record.assumptions.find(x => x.caseId === c.id)
    return {
      id: record.id, phase: record.phase,
      status: d ? (d.custom ? 'reframed' : 'decided') : 'deferred',
      caseId: c.id, question: c.question,
      choice: d ? d.label : LATER, rule: d ? d.rule : assumed.rule,
      remaining: left.length,
      next: d
        ? (d.custom ? '用户自己写了规则，按它来，优先于你给的选项。' : '按用户选的规则来。') + (left.length ? '先用一句话向用户确认你听到的意思；还有未定场景，需要时调用 wish {action:"next", id}。' : '没有未定场景了，调用 wish {action:"ready", id} 生成愿望单给用户确认。')
        : '用户拿不准：这一项记为假设，暂按你的推荐（options[0]），不替用户拍板，也不再追问这一项。' + (left.length ? '还有未定场景可 next。' : '调用 wish {action:"ready", id} 生成愿望单。'),
    }
  }

  ctx.tools.register({
    name: 'wish',
    description: '许愿式实现的状态入口，愿望单持久化在项目 .wish/<id>/ 下，重启后仍在。动作：open 新建（或带 id 修订）愿望——目标、1-5 个候选做法、具体场景选择题，工具会按风险×分歧自动向用户弹当前最该问的一题并记下答案；next 继续问下一题；draft 给草稿、ready 定稿并写入 WISH.md；authorize 只在用户明确说“开始做”后调用；tickets 登记纵向切片（每片带可执行的 check）；evidence 记录真实检查命令与实际输出，全部切片通过后自动 done；status 看进度（带 id 看详情）；close 作废。选择只代表偏好，authorize 之前不动实现代码。每个场景的 options[0] 视为你的推荐；outcomes 给每个候选方案一个选项下标；risk 0 小事/1 一般/2 重大；选项可带 preview（140 字内）展示实际效果。',
    parameters,
    output: { schema: {}, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    async execute(args, exec = {}) {
      const fail = (message, extra = {}) => ({ status: 'error', message, ...extra })
      const cwd = workdir(exec.agent?.session)
      const now = stamp()
      try {
        switch (args?.action) {
          case 'open': {
            const spec = core.normalizeOpen(args)
            let record
            if (args.id) {
              record = store.load(cwd, args.id)
              if (record.phase === 'closed') return fail('这张愿望单已作废，新开一张')
              core.revise(record, spec, now)
            } else {
              record = core.newRecord(spec, { id: store.newId(), now })
            }
            store.save(cwd, record)
            const res = await askNext(cwd, record, exec)
            return { ...res, revised: Boolean(args.id) && record.phase === 'clarify' && !record.authorization && record.evidence.length + record.tickets.length > 0 ? '需求有改动：旧授权失效，切片和证据保留' : undefined }
          }
          case 'next': {
            const record = store.load(cwd, args.id)
            if (record.phase === 'closed') return fail('这张愿望单已作废')
            return await askNext(cwd, record, exec)
          }
          case 'draft': {
            const record = store.load(cwd, args.id)
            if (record.phase === 'closed') return fail('这张愿望单已作废')
            if (record.phase === 'clarify') { record.phase = 'draft'; record.updatedAt = now; store.save(cwd, record) }
            return {
              id: record.id, phase: record.phase, status: 'draft', brief: core.brief(record),
              remaining: core.remaining(record).map(c => c.id),
              next: '把愿望单给用户看：要什么、已按他选的定了哪些、哪些暂按你的建议、哪些还没定。请他确认或只改一处；确认后调用 wish {action:"ready", id}。',
            }
          }
          case 'ready': {
            const record = store.load(cwd, args.id)
            if (record.phase === 'closed') return fail('这张愿望单已作废')
            if (record.phase === 'build' || record.phase === 'done') return { id: record.id, phase: record.phase, status: 'already', next: '已经开始实现了，不再退回定稿。' }
            const left = core.remaining(record)
            if (left.length) {
              return { id: record.id, phase: record.phase, status: 'blocked', remaining: left.map(c => c.id), reason: `还有 ${left.length} 个场景未定`, next: '调用 wish {action:"next", id} 继续问；低风险的可先用 draft 给用户看，用户说“先按你的建议”的项记为假设。' }
            }
            record.phase = 'ready'; record.updatedAt = now
            store.save(cwd, record)
            const file = store.writeBrief(cwd, record)
            return { id: record.id, phase: 'ready', status: 'ready', file, brief: core.brief(record), next: `愿望单已写入 ${file}。给用户确认这份单子；只有用户明确说开始做，才调用 wish {action:"authorize", id}。确认前不要写实现代码。` }
          }
          case 'authorize': {
            const record = store.load(cwd, args.id)
            if (record.phase === 'build' || record.phase === 'done') return { id: record.id, phase: record.phase, status: 'already', next: '已经获得过授权，继续按切片实现。' }
            if (record.phase !== 'ready') return { id: record.id, phase: record.phase, status: 'blocked', reason: record.phase === 'clarify' || record.phase === 'draft' ? '愿望单还没定稿' : '这张愿望单已作废', next: '先 wish {action:"ready", id} 生成并让用户确认愿望单。' }
            record.authorization = { at: now, turn: latestTurn(exec.agent?.session) ?? null }
            record.phase = 'build'; record.updatedAt = now
            store.save(cwd, record)
            return { id: record.id, phase: 'build', status: 'authorized', file: store.writeBrief(cwd, record), next: '开始实现。先按 wish-flow 把愿望单落成规格和纵向切片，用 wish {action:"tickets", id, tickets} 登记；每片先写会失败的检查，再最小实现，跑完用 wish {action:"evidence", ...} 记录真实输出。' }
          }
          case 'tickets': {
            const record = store.load(cwd, args.id)
            if (record.phase !== 'ready' && record.phase !== 'build') return fail(record.phase === 'closed' ? '这张愿望单已作废' : '先把愿望单 ready，再登记切片', { phase: record.phase })
            core.mergeTickets(record, args.tickets, now)
            store.save(cwd, record)
            if (record.phase === 'build') store.writeBrief(cwd, record)
            return { id: record.id, phase: record.phase, status: 'tickets', tickets: record.tickets, next: record.phase === 'build' ? '从第一片开始：先写会失败的检查，再最小实现，跑完记 evidence。' : '切片已登记。用户明确说开始做后 authorize，再逐片实现。' }
          }
          case 'evidence': {
            const record = store.load(cwd, args.id)
            const e = core.recordEvidence(record, args, now)
            store.save(cwd, record)
            const file = store.writeBrief(cwd, record)
            const done = record.tickets.filter(t => t.status === 'done').length
            return {
              id: record.id, phase: record.phase, status: 'recorded', pass: e.pass, ticketId: e.ticketId, file,
              progress: { done, total: record.tickets.length },
              next: record.phase === 'done'
                ? '全部切片都通过了。向用户交付：愿望单路径、每片证据、没有验证到的部分。'
                : e.pass ? '这一片通过。继续下一片；别忘向用户简短报告改了什么、跑了什么、看到什么。' : '这一片没通过：读错误找根因，修好重跑，再记一条 evidence。',
            }
          }
          case 'status': {
            if (!args.id) return { status: 'ok', dir: '.wish', wishes: store.list(cwd) }
            const r = store.load(cwd, args.id)
            return {
              id: r.id, title: r.title, goal: r.goal, phase: r.phase, file: `.wish/${r.id}/WISH.md`,
              authorization: r.authorization, remaining: core.remaining(r).map(c => ({ id: c.id, question: c.question, risk: c.risk })),
              decisions: r.decisions, assumptions: r.assumptions, tickets: r.tickets, evidence: r.evidence,
            }
          }
          case 'close': {
            const record = store.load(cwd, args.id)
            record.phase = 'closed'; record.updatedAt = now
            store.save(cwd, record)
            return { id: record.id, phase: 'closed', status: 'closed', next: '这张愿望单已作废，新话题新开一张。' }
          }
          default:
            return fail('未知动作。可用：open, next, draft, ready, authorize, tickets, evidence, status, close')
        }
      } catch (e) {
        return fail(e?.message || String(e))
      }
    },
  })
}
