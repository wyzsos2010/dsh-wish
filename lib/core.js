// 愿望单的纯状态逻辑：校验、选题、记决定、渲染。不做任何 I/O。
import { createHash } from 'node:crypto'
import { lintAcceptance, renderAcceptance } from './acceptance.js'
const CASE_ID = /^[a-z][a-z0-9_]{0,30}$/
const sha256 = (s) => createHash('sha256').update(s).digest('hex')
const isText = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
const fail = (msg) => { throw Error(msg) }

// 愿望的模式（poteto-mode 的剧本按任务类型分流）：决定开工提示与评审侧重，不改变门禁。
export const WISH_MODES = {
  feature: { label: '新功能', start: '先澄清用户要的结果，再切成纵向切片，第一片端到端可运行。', review: '规格轴对照愿望单查多做、少做、偷改需求。' },
  bug: { label: '修缺陷', start: '先在真实入口复现并写清期望与实际，再二分查找第一个做错决定的地方，让运行证据驱动最小修复。', review: '规格轴确认修的是复现过的根因，不是症状或碰巧变绿。' },
  refactor: { label: '重构', start: '先用特征测试、快照或等价对照钉住当前行为，只改结构；发现的新功能或缺陷另开切片。', review: '影响范围轴核对行为契约没变，新结构确实删掉了分支或非法状态。' },
  migration: { label: '迁移', start: '先写清终态与新路径，再分批迁移全部调用方，同一波删掉旧 API，不留半迁移状态。', review: '影响范围轴确认旧 API 已删、调用方全部迁完、没有遗留兼容层。' },
  prototype: { label: '原型', start: '先写下要检验的假设和判定指标，只做能回答它的最小原型，放独立目录，用完即弃。', review: '影响范围轴确认原型没有并入生产代码，结论回答了最初的假设。' },
  investigation: { label: '调查', start: '只读调研：每片是一个可证伪的假设加一条能证实或证伪它的检查，结论带引用。', review: '规格轴确认每个结论都有证据或明确标为推断，没有顺手改代码。' },
  perf: { label: '性能', start: '先测经得起检查的基线（口径、次数、波动、限制因素），每片带前后对比数字。', review: '影响范围轴核对数字带基线、环境与波动，说清限制它的是什么。' },
  visual: { label: '界面还原', start: '先建立参考截图或视觉回归基线，再逐屏迁移，用真实渲染的图像差异而非肉眼判断一致。', review: '规范轴以基线截图为标准，逐屏核对差异与交互状态。' },
  docs: { label: '文档', start: '先明确读者与读者要做的事，选对文档类型；示例必须实际跑过。', review: '规格轴确认读者照着能做成一件事，每个命令和示例真实可跑。' },
  deploy: { label: '上线发布', start: '先过部署门禁：构建通过、类型检查通过、无硬编码密钥、.env 不入库、未解决的评审问题清零、确认回滚路径；上线后逐项验证线上可用（HTTP 200、登录、P0 主路径、数据持久化、环境变量生效），并说清成本与回滚办法。', review: '影响范围轴核对部署门禁逐项有真实输出、线上验证有证据、回滚路径可执行、成本与遗留讲清楚了。' },
}

// 选择题里各方案落点越分散，越值得先问（Parallax 的熵排序）。
export function entropy(outcomes) {
  if (!outcomes.length) return 0
  const counts = new Map()
  for (const o of outcomes) counts.set(o, (counts.get(o) || 0) + 1)
  let bits = 0
  for (const c of counts.values()) { const p = c / outcomes.length; bits -= p * Math.log2(p) }
  return bits
}

export function normalizeOpen(input) {
  const { title, wish, goal, plans, cases, nonGoals = [], stories = [], testing = [], premises = [], reviewFocus = [], acceptance = [], states = [], mode = 'feature' } = input ?? {}
  if (!isText(title, 60)) fail('title 必填，60 字以内')
  if (!isText(wish, 2000)) fail('wish 必填：用户原话，2000 字以内')
  if (!isText(goal, 500)) fail('goal 必填：一句话复述目标，500 字以内')
  if (!Object.hasOwn(WISH_MODES, mode)) fail(`mode 只能是 ${Object.keys(WISH_MODES).join('、')}`)
  const normList = (v, name, maxItems, maxLen) => {
    if (!Array.isArray(v) || v.length > maxItems || v.some(g => !isText(g, maxLen))) fail(`${name} 最多 ${maxItems} 条，每条 ${maxLen} 字以内`)
    return v.map(g => g.trim())
  }
  const normNonGoals = normList(nonGoals, 'nonGoals', 12, 200)
  const normStories = normList(stories, 'stories', 12, 300)
  const normTesting = normList(testing, 'testing', 12, 300)
  const normPremises = normList(premises, 'premises', 12, 300)
  const normReviewFocus = normList(reviewFocus, 'reviewFocus', 8, 300)
  const normStates = normList(states, 'states', 12, 60)
  if (!Array.isArray(acceptance) || acceptance.length > 12) fail('acceptance 最多 12 条验收条目')
  const normAcceptance = acceptance.map((a, i) => {
    if (!a || typeof a !== 'object' || Array.isArray(a)) fail(`acceptance[${i}] 需要 { criterion, counterexample? }`)
    if (!isText(a.criterion, 400)) fail(`acceptance[${i}].criterion 必填：判定方式，400 字以内，写成只有一种读法、带可观测对象的句子`)
    if (a.counterexample !== undefined && (typeof a.counterexample !== 'string' || a.counterexample.length > 400)) fail(`acceptance[${i}].counterexample 400 字以内`)
    return { criterion: a.criterion.trim(), counterexample: (a.counterexample ?? '').trim() }
  })
  if (!Array.isArray(plans) || plans.length < 1 || plans.length > 5) fail('plans 需要 1-5 个候选方案')
  const normPlans = plans.map((p, i) => {
    if (!p || !isText(p.name, 60)) fail(`plans[${i}].name 必填，60 字以内`)
    if (p.summary !== undefined && (typeof p.summary !== 'string' || p.summary.length > 300)) fail(`plans[${i}].summary 300 字以内`)
    return { name: p.name.trim(), ...(p.summary?.trim() ? { summary: p.summary.trim() } : {}) }
  })
  if (!Array.isArray(cases) || cases.length > 8) fail('cases 最多 8 个场景')
  const seen = new Set()
  const normCases = cases.map((c, i) => {
    if (!c || typeof c.id !== 'string' || !CASE_ID.test(c.id)) fail(`cases[${i}].id 用小写字母开头的英文/数字/下划线`)
    if (seen.has(c.id)) fail(`cases 里 id 重复：${c.id}`)
    seen.add(c.id)
    if (!isText(c.question, 300)) fail(`场景 ${c.id} 的 question 必填，300 字以内`)
    if (!Number.isInteger(c.risk) || c.risk < 0 || c.risk > 2) fail(`场景 ${c.id} 的 risk 只能是 0、1 或 2`)
    if (!Array.isArray(c.options) || c.options.length < 2 || c.options.length > 5) fail(`场景 ${c.id} 需要 2-5 个选项`)
    const labels = new Set()
    const options = c.options.map((o, j) => {
      if (!o || !isText(o.label, 60)) fail(`场景 ${c.id} 的 options[${j}].label 必填，60 字以内`)
      if (labels.has(o.label)) fail(`场景 ${c.id} 的选项重名：${o.label}`)
      labels.add(o.label)
      if (!isText(o.rule, 300)) fail(`场景 ${c.id} 的选项“${o.label}”缺少 rule（选它意味着什么规则）`)
      if (o.preview !== undefined && (typeof o.preview !== 'string' || o.preview.length > 140)) fail(`场景 ${c.id} 的 preview 140 字以内`)
      return { label: o.label.trim(), rule: o.rule.trim(), ...(o.preview?.trim() ? { preview: o.preview.trim() } : {}) }
    })
    if (!Array.isArray(c.outcomes) || c.outcomes.length !== normPlans.length) fail(`场景 ${c.id} 的 outcomes 要给每个候选方案一个选项下标（共 ${normPlans.length} 个）`)
    if (c.outcomes.some(o => !Number.isInteger(o) || o < 0 || o >= options.length)) fail(`场景 ${c.id} 的 outcomes 有越界的选项下标`)
    const used = new Set(c.outcomes)
    if (used.size < 2) fail(`场景 ${c.id} 对每个方案的结果都一样，不构成选择题`)
    const unused = options.findIndex((_, j) => !used.has(j))
    if (unused >= 0) fail(`场景 ${c.id} 的选项“${options[unused].label}”没有任何方案会选到，删掉或调整 outcomes`)
    return { id: c.id, question: c.question.trim(), risk: c.risk, options, outcomes: [...c.outcomes] }
  })
  return { title: title.trim(), wish: wish.trim(), goal: goal.trim(), mode, nonGoals: normNonGoals, stories: normStories, testing: normTesting, premises: normPremises, reviewFocus: normReviewFocus, acceptanceCriteria: normAcceptance, states: normStates, plans: normPlans, cases: normCases }
}

export function newRecord(spec, { id, now }) {
  return { version: 1, id, createdAt: now, updatedAt: now, ...spec, decisions: [], assumptions: [], phase: 'clarify', authorization: null, acceptance: null, contract: null, floorBase: null, floorWaivers: [], reuse: [], premortem: null, design: null, tickets: [], evidence: [], notes: [], reviews: [] }
}

// 修订同一张愿望单：保留下来的选项沿用旧决定，其余重新成为未定场景。
export function revise(record, spec, now) {
  const byId = new Map(spec.cases.map(c => [c.id, c]))
  record.decisions = record.decisions.filter(d => {
    const c = byId.get(d.caseId)
    return c && (d.custom || c.options.some(o => o.label === d.label))
  })
  record.assumptions = record.assumptions.filter(a => {
    const c = byId.get(a.caseId)
    return c && c.options.some(o => o.rule === a.rule)
  })
  // 故事或测试接缝改了，按序号认领的 covers 不再指向原来那条，整类作废重标；场景没了的 rule 认领也去掉。
  const storiesChanged = JSON.stringify(spec.stories ?? []) !== JSON.stringify(record.stories ?? [])
  const testingChanged = JSON.stringify(spec.testing ?? []) !== JSON.stringify(record.testing ?? [])
  for (const t of record.tickets ?? []) {
    if (!Array.isArray(t.covers)) continue
    t.covers = t.covers.filter(ref => {
      if (ref.startsWith('rule:')) return byId.has(ref.slice(5))
      if (ref.startsWith('story:')) return !storiesChanged
      if (ref.startsWith('seam:')) return !testingChanged
      return false
    })
  }
  const goalChanged = spec.goal !== record.goal
  Object.assign(record, spec, { updatedAt: now })
  // 目标换了，旧的野心档说的是另一个目标，作废，等用户重新定。
  if (goalChanged) delete record.ambition
  // 规格变了，之前跑的整体回归不再代表新需求：记下修订时已有几条证据，之后只有新记的整体回归才作数。
  record.specRevision = { at: now, evidenceCount: record.evidence.length }
  // 需求变了，旧的“开始做”、验收和针对旧 diff 的评审都不再算数，回到澄清阶段重新确认。
  if (record.phase !== 'clarify') { record.phase = 'clarify'; record.authorization = null; record.acceptance = null; record.reviews = [] }
  // 修订后要重新授权，届时按新愿望单重新冻结验收契约；旧指纹和旧修订记录不再代表当前合同。
  record.contract = null
  return record
}

const settledIds = (r) => new Set([...r.decisions.map(d => d.caseId), ...r.assumptions.map(a => a.caseId)])

export function remaining(record) {
  const settled = settledIds(record)
  return record.cases.filter(c => c.risk > 0 && !settled.has(c.id))
}

// 风险高的先问；同样风险，方案分歧大的先问。
export function topCase(record) {
  return remaining(record)
    .map(c => ({ c, bits: entropy(c.outcomes) }))
    .sort((a, b) => b.c.risk - a.c.risk || b.bits - a.bits)[0]?.c ?? null
}

export function decide(record, caseId, { index, custom }, now) {
  const c = record.cases.find(x => x.id === caseId) ?? fail('没有这个场景')
  const d = custom
    ? { caseId, question: c.question, label: '（自己写的）', rule: custom, custom: true, at: now }
    : { caseId, question: c.question, label: c.options[index].label, rule: c.options[index].rule, at: now }
  record.decisions = [...record.decisions.filter(x => x.caseId !== caseId), d]
  record.assumptions = record.assumptions.filter(x => x.caseId !== caseId)
  record.updatedAt = now
  return d
}

// 用户拿不准：暂按模型推荐（options[0]），记为假设，不冒充用户拍板。
export function assume(record, caseId, now) {
  const c = record.cases.find(x => x.id === caseId) ?? fail('没有这个场景')
  const a = { caseId, question: c.question, label: '暂按建议', rule: c.options[0].rule, at: now }
  record.assumptions = [...record.assumptions.filter(x => x.caseId !== caseId), a]
  record.updatedAt = now
  return a
}

// 野心阶梯（来自 Addy Osmani《Your Ambition is your Agent's Bottleneck》）：每个乘数撞的是不同的墙。
// 2x 还是同一套做法；5x 开始要协调；10x 要换计划、瓶颈是验证；100x 换的是问题本身。档位只是自述，不改变门禁；
// 唯一的硬规则是文章那句「可以跳级，不能跳过检查」：10x 以上必须先在 open 里给出测试接缝。
export const AMBITION_LEVELS = {
  '2x': { label: '2 倍 · 同样的事做得更快', wall: '手速' },
  '5x': { label: '5 倍 · 做得更多', wall: '协调' },
  '10x': { label: '10 倍 · 换一种做法', wall: '验证' },
  '100x': { label: '100 倍 · 换一个问题', wall: '产品与判断' },
}

// 记下「如果成本降到 1/N，我想做的更大版本是什么，第一个真正拦住它的是什么」。只在开工前可定。
export function setAmbition(record, { multiplier, bigger, bottleneck } = {}, now) {
  if (record.phase === 'closed') fail('这张愿望单已作废')
  if (!Object.hasOwn(AMBITION_LEVELS, multiplier)) fail(`multiplier 只能是 ${Object.keys(AMBITION_LEVELS).join('、')}`)
  if (!isText(bigger, 300)) fail('bigger 必填：如果成本降到现在的 1/N，你想做的更大版本是什么，300 字以内；具体到用户能看到的结果')
  if (!isText(bottleneck, 300)) fail('bottleneck 必填：做到这个版本，第一个真正拦住你的是什么，300 字以内')
  if (record.phase === 'build' || record.phase === 'verify' || record.phase === 'accepted') fail('已经开始实现，不再改野心档；要改先修订愿望单')
  if ((multiplier === '10x' || multiplier === '100x') && !(record.testing?.length)) fail(`${multiplier} 的野心不能跳过检查：先修订愿望单（open 带同一 id）并给出至少一条 testing 测试接缝——在哪一层、通过什么接口观察、什么结果算对；再定野心档`)
  record.ambition = { multiplier, bigger: bigger.trim(), bottleneck: bottleneck.trim(), at: now }
  record.updatedAt = now
  return record.ambition
}

// 项目级 IMPOSSIBLE 清单（同一篇文章）：agent 试过但暂时没做到的任务，连同当时的做法、失败的检查和原因。
// 模型或检查变好后重跑；很多「不可能」只是目标没写清或缺了能验证的检查。
export const IMPOSSIBLE_CAUSES = { model: '模型暂时做不到', spec: '目标没说清', check: '缺能验证的检查', other: '其他' }
export function normalizeImpossible({ task, tried, failedCheck, cause } = {}, now) {
  if (!isText(task, 300)) fail('task 必填：想让它做成什么，300 字以内')
  if (!isText(tried, 800)) fail('tried 必填：试过的做法——当时的提示、上下文、给了什么材料，800 字以内')
  if (!isText(failedCheck, 300)) fail('failedCheck 必填：哪条检查没过，或为什么没法确认它成了，300 字以内')
  if (cause !== undefined && !Object.hasOwn(IMPOSSIBLE_CAUSES, cause)) fail(`cause 只能是 ${Object.keys(IMPOSSIBLE_CAUSES).join('、')}`)
  return { task: task.trim(), tried: tried.trim(), failedCheck: failedCheck.trim(), ...(cause ? { cause } : {}), at: now }
}
export function recordImpossibleRetest(entry, { outcome, observed } = {}, now) {
  if (!entry || entry.status === 'solved') fail('这一条已经标记为做到，不用再复测')
  if (!Object.hasOwn({ still: '仍没做到', solved: '做到了', changed: '结果变了但还没确认' }, outcome)) fail('outcome 只能是 still、solved 或 changed')
  if (outcome === 'solved' && !isText(observed, 2000)) fail('observed 必填：实际看到什么能证明这次做到了')
  if (observed !== undefined && (typeof observed !== 'string' || observed.length > 2000)) fail('observed 2000 字以内')
  const retest = { at: now, outcome, ...(observed?.trim() ? { observed: observed.trim() } : {}) }
  entry.retests = [...(entry.retests ?? []), retest]
  entry.updatedAt = now
  if (outcome === 'solved') { entry.status = 'solved'; entry.solvedAt = now }
  return retest
}
export function impossibleDoc(entries = []) {
  const open = entries.filter(e => e.status !== 'solved')
  const solved = entries.filter(e => e.status === 'solved')
  const out = ['# IMPOSSIBLE', '', '> agent 试过但暂时没做到的事。模型或检查变好后重跑；解了的留作记录。', '']
  const item = (e) => {
    const lines = [`### ${e.id} · ${e.task}`]
    lines.push(`- 记录于：${e.at}${e.cause ? ` · 原因：${IMPOSSIBLE_CAUSES[e.cause] ?? e.cause}` : ''}`)
    lines.push(`- 试过：${e.tried}`, `- 检查：${e.failedCheck}`)
    for (const r of e.retests ?? []) lines.push(`- 复测（${r.at}）：${{ still: '仍没做到', solved: '做到了', changed: '结果变了但还没确认' }[r.outcome] ?? r.outcome}${r.observed ? ` — ${r.observed}` : ''}`)
    return lines.join('\n')
  }
  out.push(`## 还没做到（${open.length}）`, '')
  if (open.length) for (const e of open) out.push(item(e), '')
  else out.push('（暂无）', '')
  if (solved.length) { out.push(`## 已经做到（${solved.length}）`, ''); for (const e of solved) out.push(item(e), '') }
  return out.join('\n')
}

const TICKET_ID = /^[A-Za-z][A-Za-z0-9_-]{0,15}$/
export const TICKET_KINDS = { feature: '功能', bug: '修缺陷', refactor: '重构', migration: '迁移', prototype: '原型' }
export const REVIEW_AXES = { spec: '规格轴', standards: '规范轴', blast_radius: '影响范围轴' }
// 可选加评轴（pstack interrogate 与专项评审）：不是交付前置；但记了 issues 就要修完重跑，和核心三轴一样清空重评。
export const EXTRA_REVIEW_AXES = { adversarial: '对抗评审', security: '安全与权限', accessibility: '可访问性', performance: '性能', visual: '视觉还原', migration: '迁移完整性' }
export const ALL_REVIEW_AXES = { ...REVIEW_AXES, ...EXTRA_REVIEW_AXES }

function normalizeBlockedBy(value, id) {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > 30) fail(`切片 ${id} 的 blockedBy 需要切片编号数组`)
  const out = []
  for (const b of value) {
    if (typeof b !== 'string' || !TICKET_ID.test(b)) fail(`切片 ${id} 的 blockedBy 有不合法的编号：${b}`)
    if (b === id) fail(`切片 ${id} 不能阻塞自己`)
    if (!out.includes(b)) out.push(b)
  }
  return out
}

function findCycle(tickets) {
  const byId = new Map(tickets.map(t => [t.id, t]))
  const state = new Map()
  const stack = []
  const visit = (id) => {
    state.set(id, 1)
    stack.push(id)
    for (const b of byId.get(id).blockedBy ?? []) {
      if (state.get(b) === 1) return [...stack.slice(stack.indexOf(b)), b]
      if (!state.get(b)) { const c = visit(b); if (c) return c }
    }
    stack.pop()
    state.set(id, 2)
    return null
  }
  for (const t of tickets) {
    if (state.get(t.id)) continue
    const c = visit(t.id)
    if (c) return c
  }
  return null
}

// 前置不再是 done 时，依赖它的已通过切片也一并重开，一直到不再变化；只扫一遍会看登记顺序漏掉下游。
function reopenDependents(tickets) {
  for (let changed = true; changed;) {
    changed = false
    for (const t of tickets) {
      if (t.status === 'done' && (t.blockedBy ?? []).some(b => tickets.find(x => x.id === b)?.status !== 'done')) { t.status = 'todo'; changed = true }
    }
  }
}

// 要求编号：rule:<场景id>、story:<第几条>、seam:<第几条>。非目标不是可认领的要求，写进来直接拒绝。
function normalizeCovers(value, record, id) {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > 40) fail(`切片 ${id} 的 covers 需要要求编号数组，如 rule:billing、story:1、seam:2`)
  const out = []
  for (const ref of value) {
    const m = typeof ref === 'string' ? /^(rule|story|seam):([A-Za-z0-9_]+)$/.exec(ref) : null
    if (!m) fail(`切片 ${id} 的 covers 里有不认识的编号：${String(ref)}。可用 rule:<场景id>、story:<第几条>、seam:<第几条>；非目标不能认领`)
    const [, kind, n] = m
    if (kind === 'rule') {
      const c = record.cases.find(x => x.id === n)
      if (!c) fail(`切片 ${id} 的 covers 指向不存在的场景：${ref}`)
      if (!settledIds(record).has(n)) fail(`切片 ${id} 的 covers 指向还没定的场景：${ref}。先让用户定下这条规则（或记为假设）再认领`)
    } else {
      const list = kind === 'story' ? (record.stories ?? []) : (record.testing ?? [])
      const i = /^[1-9]\d*$/.test(n) ? Number(n) : 0
      if (i < 1 || i > list.length) fail(`切片 ${id} 的 covers 指向不存在的${kind === 'story' ? '用户故事' : '测试接缝'}：${ref}（共 ${list.length} 条，按第几条从 1 数）`)
    }
    if (!out.includes(ref)) out.push(ref)
  }
  return out
}

// 切片可带 blockedBy 阻塞边、kind 类型、safety（改动安全依赖的关键事实）与 covers（认领的愿望单要求）；改了 check 或新增未完成的前置，旧的通过不再作数。
export function mergeTickets(record, tickets, now) {
  if (!Array.isArray(tickets) || tickets.length < 1 || tickets.length > 30) fail('tickets 需要 1-30 片')
  const inputIds = new Set()
  const parsed = tickets.map((t, i) => {
    if (!t || typeof t.id !== 'string' || !TICKET_ID.test(t.id)) fail(`tickets[${i}].id 用字母开头的英文/数字/下划线/连字符，最长 16 位`)
    if (inputIds.has(t.id)) fail(`tickets 里 id 重复：${t.id}`)
    inputIds.add(t.id)
    if (!isText(t.title, 120)) fail(`切片 ${t.id} 的 title 必填，120 字以内`)
    if (!isText(t.check, 300)) fail(`切片 ${t.id} 的 check 必填：一条能跑的验收命令或能看到的信号`)
    const kind = t.kind ?? 'feature'
    if (!Object.hasOwn(TICKET_KINDS, kind)) fail(`切片 ${t.id} 的 kind 只能是 ${Object.keys(TICKET_KINDS).join('、')}`)
    if (t.safety !== undefined && !isText(t.safety, 400)) fail(`切片 ${t.id} 的 safety 400 字以内：写清这片安全所依赖的关键事实`)
    let interfaces
    if (t.interfaces !== undefined) {
      if (!t.interfaces || typeof t.interfaces !== 'object' || Array.isArray(t.interfaces)) fail(`切片 ${t.id} 的 interfaces 需要 { consumes?: string[], produces?: string[] }`)
      const out = {}
      for (const k of ['consumes', 'produces']) {
        if (t.interfaces[k] === undefined) continue
        const list = t.interfaces[k]
        if (!Array.isArray(list) || list.length > 8 || list.some(x => !isText(x, 200))) fail(`切片 ${t.id} 的 interfaces.${k} 最多 8 条，每条 200 字以内`)
        out[k] = list.map(x => x.trim())
      }
      if (Object.keys(out).length) interfaces = out
    }
    return { id: t.id, title: t.title.trim(), check: t.check.trim(), kind, safety: t.safety?.trim(), interfaces, blockedBy: normalizeBlockedBy(t.blockedBy, t.id), covers: normalizeCovers(t.covers, record, t.id) }
  })
  const wasAllPassed = record.phase === 'verify' || record.phase === 'accepted'
  const work = record.tickets.map(t => ({ ...t, blockedBy: [...(t.blockedBy ?? [])], covers: [...(t.covers ?? [])] }))
  for (const t of parsed) {
    const old = work.find(x => x.id === t.id)
    if (!old) { work.push({ id: t.id, title: t.title, check: t.check, kind: t.kind, ...(t.safety ? { safety: t.safety } : {}), ...(t.interfaces ? { interfaces: t.interfaces } : {}), blockedBy: t.blockedBy ?? [], covers: t.covers ?? [], status: 'todo' }); continue }
    old.title = t.title
    old.kind = t.kind
    if (t.safety !== undefined) old.safety = t.safety
    if (t.interfaces !== undefined) old.interfaces = t.interfaces
    if (old.check !== t.check) { old.check = t.check; old.status = 'todo' }
    if (t.blockedBy !== undefined) old.blockedBy = t.blockedBy
    if (t.covers !== undefined) old.covers = t.covers
  }
  for (const t of work) {
    for (const b of t.blockedBy) if (!work.some(x => x.id === b)) fail(`切片 ${t.id} 被不存在的切片 ${b} 阻塞`)
  }
  reopenDependents(work)
  const cycle = findCycle(work)
  if (cycle) fail(`切片依赖成环：${cycle.join(' → ')}`)
  record.tickets = work
  // 切片是在授权之后才登记的：每片的 check 第一次登记时就地冻结进契约，之后改它才算漂移。
  if (record.contract) {
    record.contract.checks ??= {}
    for (const t of work) if (!Object.hasOwn(record.contract.checks, t.id)) record.contract.checks[t.id] = t.check
  }
  if (record.phase === 'build' || wasAllPassed) {
    const allDone = work.length > 0 && work.every(t => t.status === 'done')
    record.phase = allDone ? (record.phase === 'accepted' ? 'accepted' : 'verify') : 'build'
  }
  // 只有真的新增或重开了切片，旧评审才作废；原样重发不清。
  if (wasAllPassed && work.some(t => t.status !== 'done')) record.reviews = []
  // 离开「已验收」就作废验收记录（只补 covers 不算离开）。
  if (record.phase !== 'accepted') record.acceptance = null
  record.updatedAt = now
  return record.tickets
}

// 共享接口预检：只做精确字符串比对，给出软警告，不阻断登记。
export function interfaceWarnings(record) {
  const produced = new Map()
  for (const t of record.tickets ?? []) for (const p of t.interfaces?.produces ?? []) { if (!produced.has(p)) produced.set(p, []); produced.get(p).push(t.id) }
  const warnings = []
  for (const [p, owners] of produced) if (owners.length > 1) warnings.push(`多个切片都声明产出「${p}」：${owners.join('、')}`)
  for (const t of record.tickets ?? []) {
    for (const c of t.interfaces?.consumes ?? []) {
      const owners = produced.get(c) ?? []
      if (!owners.length) warnings.push(`切片 ${t.id} 声明消费「${c}」，但没有切片声明产出它`)
      else if (owners.length === 1 && owners[0] === t.id) warnings.push(`切片 ${t.id} 只消费自己产出的「${c}」`)
    }
  }
  return warnings
}

// 前沿：还没通过、且前置都已通过的切片。
export function availableTickets(record) {
  return record.tickets.filter(t => t.status === 'todo' && (t.blockedBy ?? []).every(b => record.tickets.find(x => x.id === b)?.status === 'done'))
}

// ---------- 要求覆盖：愿望单里每条生效的规则、每条用户故事、每条测试接缝都要有切片认领，验收才算数 ----------
const shorten = (s, n = 24) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t }

// 已拍板或记为假设的场景规则，加上每条用户故事与测试接缝。低风险又没定过的场景不算要求，只在验收时当「暂按建议」过目。
export function requirements(record) {
  const settled = settledIds(record)
  const items = []
  for (const c of record.cases) if (settled.has(c.id)) items.push({ ref: 'rule:' + c.id, kind: 'rule', label: c.question })
  ;(record.stories ?? []).forEach((s, i) => items.push({ ref: `story:${i + 1}`, kind: 'story', label: s }))
  ;(record.testing ?? []).forEach((s, i) => items.push({ ref: `seam:${i + 1}`, kind: 'seam', label: s }))
  return items
}

export function coverage(record) {
  const byRef = new Map()
  for (const t of record.tickets ?? []) for (const ref of t.covers ?? []) {
    if (!byRef.has(ref)) byRef.set(ref, [])
    if (!byRef.get(ref).includes(t.id)) byRef.get(ref).push(t.id)
  }
  return requirements(record).map(it => ({ ...it, tickets: byRef.get(it.ref) ?? [] }))
}

export function uncovered(record) {
  return coverage(record).filter(x => x.tickets.length === 0)
}

// 最后一条证据不带 ticketId 且通过：全部切片通过之后跑过一遍整体检查（通常是全量测试）。之后记任何新证据都会让它失效。
export function finalRegressionFresh(record) {
  const last = record.evidence?.[record.evidence.length - 1]
  return Boolean(last && last.ticketId === null && last.pass === true && record.evidence.length > (record.specRevision?.evidenceCount ?? 0))
}

// 交付时要让用户过目的「暂按建议」：用户说拿不准的假设，加上低风险又没定过、按推荐默认值走的场景。
export function guesses(record) {
  const settled = settledIds(record)
  return [
    ...(record.assumptions ?? []).map(a => ({ caseId: a.caseId, question: a.question, rule: a.rule, kind: 'assumed' })),
    ...record.cases.filter(c => c.risk === 0 && !settled.has(c.id)).map(c => ({ caseId: c.id, question: c.question, rule: c.options[0].rule, kind: 'lowRisk' })),
  ]
}

// 记最终评审前必须满足的条件；返回没有满足的项，空数组表示可以评。
export function reviewBlockers(record) {
  const out = []
  if ((record.ambition?.multiplier === '10x' || record.ambition?.multiplier === '100x') && !(record.testing?.length)) out.push(`野心档是 ${record.ambition.multiplier}，但愿望单里没有 testing 测试接缝：10x 以上不能跳过检查，先用 wish {action:"open", id} 修订补上至少一条测试接缝`)
  if (!finalRegressionFresh(record)) out.push('还没有在全部切片通过之后跑整体检查：用 wish {action:"evidence", id, check, observed, pass:true}（不带 ticketId）把整套检查（通常是全量测试）真实跑一遍并记下结果')
  const gaps = uncovered(record)
  if (gaps.length) out.push(`还有 ${gaps.length} 条要求没有切片认领：${gaps.map(g => `${g.ref}（${shorten(g.label)}）`).join('、')}；在 wish {action:"tickets", id, tickets} 里给对应切片补 covers（rule:<场景id>、story:<第几条>、seam:<第几条>）`)
  const drift = contractDrift(record)
  if (drift.changed.length) out.push(`授权时冻结的验收判据被改过：${drift.changed.map(c => `${c.id}（原「${c.frozen}」→ 现「${c.now ?? '已删除'}」）`).join('、')}；实现者不能单方面改判据。改回原样，或向用户说明后重新确认愿望单（wish {action:"open", id} 修订）并重新 authorize 冻结新契约`)
  if (drift.requirements) out.push('授权时冻结的验收契约（目标、规则、故事、测试接缝或前提）与现在不一致；请重新确认愿望单并重新 authorize')
  return out
}

// 三轴都记了 pass，且没有任何轴（含可选加评轴）留着 issues。
export function reviewClosed(record) {
  const states = reviewState(record)
  return !states.some(s => s.review?.verdict === 'issues') && states.filter(s => !s.extra).every(s => s.review?.verdict === 'pass')
}

// 验收前的全部缺口：整体回归、要求覆盖、三轴评审。空数组表示只差用户点头（和确认暂按建议的规则）。
export function acceptBlockers(record) {
  const out = reviewBlockers(record)
  const states = reviewState(record)
  const issues = states.filter(s => s.review?.verdict === 'issues')
  if (issues.length) out.push(`最终评审还有没解决的问题：${issues.map(s => s.label).join('、')}；修完重跑整体检查并记 evidence（会清空旧评审）再重评`)
  const missing = states.filter(s => !s.extra && !s.review)
  if (missing.length) out.push(`最终评审还缺：${missing.map(s => `${s.label}（${s.axis}）`).join('、')}；逐轴用 wish {action:"review", ...} 记录真实结论`)
  return out
}

// 用户验收：只有用户明确说验收通过才调用。通过后进入终态 accepted，并把这次证据与评审的状态一起记进 acceptance。
export function acceptWish(record, { confirmAssumptions, note, turn } = {}, now) {
  if (record.phase === 'accepted') return { already: true, acceptance: record.acceptance }
  if (record.phase !== 'verify') fail(record.phase === 'build' ? '切片还没全部通过，还不能验收' : record.phase === 'closed' ? '这张愿望单已作废' : '还没到验收：先定稿、开工并让全部切片通过')
  const blockers = acceptBlockers(record)
  if (blockers.length) return { blocked: blockers }
  const open = guesses(record)
  if (open.length && confirmAssumptions !== true) return { blocked: [], assumptions: open }
  if (note !== undefined && (typeof note !== 'string' || note.length > 2000)) fail('验收备注 2000 字以内')
  record.acceptance = { at: now, turn: turn ?? null, ...(note?.trim() ? { note: note.trim() } : {}) }
  record.phase = 'accepted'; record.updatedAt = now
  return { accepted: true, acceptance: record.acceptance }
}

export function recordEvidence(record, { ticketId, check, observed, pass }, now) {
  if (record.phase !== 'build' && record.phase !== 'verify' && record.phase !== 'accepted') fail('还没开始实现：先让用户明确说开始做，再调用 authorize')
  if (ticketId !== undefined && !record.tickets.some(t => t.id === ticketId)) fail(`没有这个切片：${ticketId}`)
  if (!isText(check, 500)) fail('check 必填：实际跑的命令或检查')
  if (!isText(observed, 2000)) fail('observed 必填：实际看到的输出或结果')
  if (typeof pass !== 'boolean') fail('pass 必填：true 或 false')
  const ticket = ticketId === undefined ? null : record.tickets.find(t => t.id === ticketId)
  if (ticket) {
    const waiting = (ticket.blockedBy ?? []).filter(b => record.tickets.find(x => x.id === b)?.status !== 'done')
    if (waiting.length) fail(`切片 ${ticketId} 还被 ${waiting.join('、')} 阻塞：先让它们通过，再验证这一片`)
    // 验收判据在授权时冻结：实现者不能一边写代码一边把尺子改短再宣布通过。
    const frozen = record.contract?.checks?.[ticketId]
    if (pass === true && frozen !== undefined && frozen !== ticket.check) fail(`切片 ${ticketId} 的验收判据在授权时冻结为「${frozen}」，现在变成了「${ticket.check}」：实现者不能单方面改判据。把 check 改回原样再验证；如果原判据确实写错了，向用户说明并由用户重新确认愿望单（wish open 修订会退回定稿），再重新 authorize 冻结新契约`)
  }
  const e = { ticketId: ticketId ?? null, check: check.trim(), observed: observed.trim(), pass, at: now }
  record.evidence.push(e)
  // 代码或检查变了，之前的最终评审不再代表当前 diff。
  record.reviews = []
  if (ticket) ticket.status = pass ? 'done' : 'todo'
  // 这一片没通过，原本压在它上面的已通过切片也不再作数，和改检查重开走同一条规则。
  if (ticket && !pass) reopenDependents(record.tickets)
  record.updatedAt = now
  const allDone = record.tickets.length > 0 && record.tickets.every(t => t.status === 'done')
  // 切片全过进入「待验收」；任何一片没通过回到「实现中」。已验收的单子记了新证据就退回待验收，验收记录作废。
  record.phase = allDone ? 'verify' : 'build'
  record.acceptance = null
  return e
}

// ---------- 验收契约：授权那一刻冻结「什么算数」——目标、已定规则、故事、测试接缝、前提与每片的检查命令 ----------
// 取自 devteam 的验收指纹与 wish-driven-engineering 的需求冻结：实现段只读判据，改判据要用户重新授权。
function contractParts(record) {
  const settled = settledIds(record)
  const rules = record.cases.filter(c => settled.has(c.id)).map(c => {
    const d = (record.decisions ?? []).find(x => x.caseId === c.id)
    const a = (record.assumptions ?? []).find(x => x.caseId === c.id)
    return { id: c.id, question: c.question, rule: d ? d.rule : a ? a.rule : c.options[0].rule, how: d ? (d.custom ? 'custom' : 'decided') : a ? 'assumed' : 'lowRisk' }
  })
  const requirements = {
    goal: record.goal,
    nonGoals: record.nonGoals ?? [],
    stories: record.stories ?? [],
    testing: record.testing ?? [],
    premises: record.premises ?? [],
    rules,
  }
  const checks = Object.fromEntries((record.tickets ?? []).map(t => [t.id, t.check]))
  return { requirements, checks }
}

export function contractSnapshot(record) {
  const { requirements, checks } = contractParts(record)
  return { ...requirements, checks }
}

export function freezeContract(record, now) {
  const { requirements, checks } = contractParts(record)
  record.contract = {
    sha: sha256(JSON.stringify({ requirements, checks })),
    reqSha: sha256(JSON.stringify(requirements)),
    at: now,
    rules: requirements.rules.length,
    checks: { ...checks },
  }
  return record.contract
}

// 冻结之后判据被动过的部分：改了的检查（changed）、新加的切片（added，允许，只是列出来）、要求本身变了（requirements）。
export function contractDrift(record) {
  const c = record.contract
  if (!c) return { frozen: false, ok: true, changed: [], added: [], requirements: false }
  const { requirements, checks } = contractParts(record)
  const changed = []
  for (const [id, check] of Object.entries(c.checks ?? {})) {
    const t = (record.tickets ?? []).find(x => x.id === id)
    if (!t) changed.push({ id, frozen: check, now: null })
    else if (t.check !== check) changed.push({ id, frozen: check, now: t.check })
  }
  const added = (record.tickets ?? []).filter(t => !Object.hasOwn(c.checks ?? {}, t.id)).map(t => t.id)
  const requirementsChanged = sha256(JSON.stringify(requirements)) !== c.reqSha
  return { frozen: true, ok: changed.length === 0 && !requirementsChanged, changed, added, requirements: requirementsChanged }
}

// ---------- 复用调研（hlvibes 的 RESEARCH「避免造轮子」）：动手前先搜社区有没有现成的，搜了就要留结论 ----------
export const REUSE_DECISIONS = { adopt: '直接采用现成的', adapt: '适配现成的', build: '自己实现' }
export const REUSE_FITS = { direct: '直接可用', adapt: '需要适配', reference: '仅作参考' }

export function addReuse(record, { need, searched, found, decision, why }, now) {
  if (record.phase === 'accepted' || record.phase === 'closed') fail('这张愿望单已经验收或作废，不再补记复用调研')
  if (!isText(need, 200)) fail('need 必填：要解决的能力或要造的东西是什么，200 字以内')
  if (!isText(searched, 300)) fail('searched 必填：搜了哪些地方、用了什么关键词，300 字以内；没搜到也照实写')
  if (!Object.hasOwn(REUSE_DECISIONS, decision)) fail(`decision 只能是 ${Object.keys(REUSE_DECISIONS).join('、')}（adopt 直接采用 / adapt 适配后采用 / build 自己实现）`)
  if (!isText(why, 500)) fail('why 必填：为什么这样定，500 字以内')
  const raw = found ?? []
  if (!Array.isArray(raw) || raw.length > 5) fail('found 最多 5 条候选，每条 { name, url, fit? }')
  const fits = raw.map((f, i) => {
    if (!f || !isText(f.name, 100)) fail(`found[${i}].name 必填，100 字以内`)
    if (!isText(f.url, 400) || !/^https?:\/\//.test(f.url.trim())) fail(`found[${i}].url 必填，要 http(s) 链接，400 字以内`)
    const fit = f.fit ?? 'reference'
    if (!Object.hasOwn(REUSE_FITS, fit)) fail(`found[${i}].fit 只能是 ${Object.keys(REUSE_FITS).join('、')}（direct 直接可用 / adapt 需要适配 / reference 仅作参考）`)
    return { name: f.name.trim(), url: f.url.trim(), fit }
  })
  if ((decision === 'adopt' || decision === 'adapt') && fits.length === 0) fail('决定采用或适配现成方案时，found 至少给一条来源（name 与 url）；只用官方 starter 或 CLI 也把出处写上')
  const entry = { at: now, need: need.trim(), searched: searched.trim(), found: fits, decision, why: why.trim() }
  ;(record.reuse ??= []).push(entry)
  record.updatedAt = now
  return entry
}

// ---------- 事前验尸（hlvibes 的 PRE-MORTEM）：假设 90 天后失败了，最可能的三个原因；技术 / 产品 / 工程各一个 ----------
export const PREMORTEM_KINDS = { technical: '技术', product: '产品', engineering: '工程' }

export function recordPremortem(record, { risks }, now) {
  if (record.phase === 'accepted' || record.phase === 'closed') fail('这张愿望单已经验收或作废，不再改事前验尸')
  if (!Array.isArray(risks) || risks.length !== 3) fail('risks 需要正好 3 条：技术、产品、工程各一条')
  const out = risks.map((r, i) => {
    if (!r || !Object.hasOwn(PREMORTEM_KINDS, r.kind)) fail(`risks[${i}].kind 只能是 technical（技术）、product（产品）或 engineering（工程）`)
    if (!isText(r.what, 300)) fail(`risks[${i}].what 必填：具体哪个组件或结果会失败（不是“项目失败”），300 字以内`)
    if (!isText(r.why, 300)) fail(`risks[${i}].why 必填：失败的机制或根因（不是“没做好”），300 字以内`)
    if (!isText(r.signal, 300)) fail(`risks[${i}].signal 必填：第一个可观察的早期预警信号（不是“用户不满意”），300 字以内`)
    return { kind: r.kind, what: r.what.trim(), why: r.why.trim(), signal: r.signal.trim() }
  })
  const kinds = new Set(out.map(r => r.kind))
  if (kinds.size !== 3) fail('三个失败场景要来自不同维度：technical（性能、并发、数据一致性）、product（体验、需求偏差、复杂度膨胀）、engineering（维护性、外部依赖）各一条')
  record.premortem = { at: now, risks: out }
  record.updatedAt = now
  return record.premortem
}

// ---------- 设计规范（hlvibes 的 vibe-design）：审美方向、签名元素、设计令牌；不是替用户猜风格，而是把参考提成规则 ----------
export function recordDesign(record, { direction, signature, tokens, references, avoid }, now) {
  if (record.phase === 'accepted' || record.phase === 'closed') fail('这张愿望单已经验收或作废，不再改设计规范')
  if (!isText(direction, 80)) fail('direction 必填：审美方向（如极简克制、温暖亲近、科技锋利、工业实用或自定义方向），80 字以内')
  if (!isText(signature, 200)) fail('signature 必填：把大胆花在一个地方的签名元素（反常规字体、激进留白、独特对比、破格布局、纹理等），200 字以内')
  const list = (v, name, min, max, len) => {
    const a = v ?? []
    if (!Array.isArray(a) || a.length < min || a.length > max || a.some(x => !isText(x, len))) fail(`${name} 需要 ${min}-${max} 条，每条 ${len} 字以内`)
    return a.map(x => x.trim())
  }
  const out = {
    at: now, direction: direction.trim(), signature: signature.trim(),
    tokens: list(tokens, 'tokens', 1, 12, 200),
    references: list(references, 'references', 0, 5, 300),
    avoid: list(avoid, 'avoid', 0, 8, 200),
  }
  record.design = out
  // 设计规范变了，待验收阶段的旧评审不再代表当前界面。
  if (record.phase === 'verify') record.reviews = []
  record.updatedAt = now
  return out
}

// 决策留痕（show-me-your-work）：只追加，不改写。证据写指针，不抄整段输出。
export function addNote(record, { ticketId, decision, why, evidence, result }, now) {
  if (record.phase !== 'build' && record.phase !== 'verify' && record.phase !== 'accepted') fail('开始实现后再记决策记录：先让用户明确说开始做并 authorize')
  if (ticketId !== undefined && !record.tickets.some(t => t.id === ticketId)) fail(`没有这个切片：${ticketId}`)
  if (!isText(decision, 300)) fail('decision 必填：选了什么或做了什么，一句话，300 字以内')
  if (!isText(why, 500)) fail('why 必填：为什么这么选，500 字以内')
  for (const [k, v] of [['evidence', evidence], ['result', result]]) {
    if (v !== undefined && (typeof v !== 'string' || v.length > 300)) fail(`${k} 300 字以内，写证据指针或一句结果`)
  }
  const n = {
    at: now, phase: record.phase, ticketId: ticketId ?? null, decision: decision.trim(), why: why.trim(),
    ...(evidence?.trim() ? { evidence: evidence.trim() } : {}),
    ...(result?.trim() ? { result: result.trim() } : {}),
  }
  ;(record.notes ??= []).push(n)
  record.updatedAt = now
  return n
}

// 最终评审（matt 的双轴 + pstack 的 blast radius）：只记在全部切片通过之后；发现新证据就清空重评。
export function recordReview(record, { axis, verdict, summary }, now) {
  if (record.phase === 'accepted') fail('这张愿望单已验收；要重新评审先记一条新的 evidence，它会退回待验收并清空旧评审')
  if (record.phase !== 'verify') fail('全部切片通过后再做最终评审')
  const blockers = reviewBlockers(record)
  if (blockers.length) fail('现在还不能记最终评审：' + blockers.join('；'))
  if (!Object.hasOwn(ALL_REVIEW_AXES, axis)) fail(`axis 只能是 ${Object.keys(ALL_REVIEW_AXES).join('、')}`)
  if (verdict !== 'pass' && verdict !== 'issues') fail('verdict 只能是 pass 或 issues')
  if (!isText(summary, 2000)) fail('summary 必填：评审看到了什么，发现问题要带文件行或实跑证据，2000 字以内')
  const r = { axis, verdict, summary: summary.trim(), at: now }
  // 记了问题说明还要改代码：其他轴的旧结论一并作废，修完三轴重评。
  record.reviews = [...(verdict === 'issues' ? [] : (record.reviews ?? []).filter(x => x.axis !== axis)), r]
  record.updatedAt = now
  return r
}

export function reviewState(record) {
  const latest = new Map((record.reviews ?? []).map(r => [r.axis, r]))
  return [
    ...Object.entries(REVIEW_AXES).map(([axis, label]) => ({ axis, label, review: latest.get(axis) ?? null })),
    ...Object.entries(EXTRA_REVIEW_AXES).filter(([axis]) => latest.has(axis)).map(([axis, label]) => ({ axis, label, review: latest.get(axis), extra: true })),
  ]
}

export function reviewHint(record) {
  if (record.phase === 'accepted') return '用户已验收。交付时给出愿望单与 WISH.md 路径、每片证据、三轴评审结论、验收时确认的暂按建议项、没验证到的部分；再用一句复盘：哪里绕了路、下次怎么用检查或结构避免。'
  const states = reviewState(record)
  const mode = WISH_MODES[record.mode ?? 'feature'] ?? WISH_MODES.feature
  const issues = states.filter(s => s.review?.verdict === 'issues')
  if (issues.length) return `最终评审还有未解决的问题（${issues.map(s => s.label).join('、')}）：修掉后重跑整套检查并记一条附加 evidence（会清空旧评审），再重新评审三轴。`
  const blockers = reviewBlockers(record)
  if (blockers.length) return `切片都通过了，先补齐两件事再评审：${blockers.join('；')}。`
  const missing = states.filter(s => !s.review)
  if (missing.length) return `整体回归通过、要求都有切片认领了。交付前按 code-review 做最终评审，用 wish {action:"review", id, axis, verdict, summary} 逐轴记录真实结论；还缺：${missing.map(s => `${s.label}（${s.axis}）`).join('、')}。规格轴对照愿望单查多做/少做/偷改需求；规范轴对照仓库约定查重复、过长、含糊命名与浅模块；影响范围轴核对改动安全依赖的关键事实、调用方与未验证项，必要时派全新上下文的评审子代理各看一轴。本单模式「${mode.label}」：${mode.review}`
  const open = guesses(record)
  return '三轴评审通过，但这还不是验收：把愿望单、每片证据和评审结论给用户看，请用户确认结果是不是他要的。只有用户明确说验收通过，才调用 wish {action:"accept", id}' + (open.length ? `；调用时带 confirmAssumptions:true，表示用户已确认这几条暂按建议的规则：${open.map(g => `${g.question} → ${g.rule}`).join('；')}。` : '。') + ' 不要替用户宣布完成。'
}

// 同一片自上次通过以来连续失败了几次：两次以上说明该核对前提，而不是继续叠补丁。
export function consecutiveFailures(record, ticketId) {
  let n = 0
  for (let i = record.evidence.length - 1; i >= 0; i--) {
    const e = record.evidence[i]
    if (e.ticketId !== ticketId) continue
    if (e.pass) break
    n++
  }
  return n
}

export function stalledTickets(record) {
  return record.tickets.filter(t => t.status !== 'done' && consecutiveFailures(record, t.id) >= 2).map(t => t.id)
}

// 续做点（recall / session-pickup）：只读现有状态，告诉下一个代理现在该做什么。
export function resumeHint(record, lessons = []) {
  if (record.phase === 'closed') return '这张愿望单已作废，新话题新开一张。'
  const tail = lessons.length ? ` 项目里记着 ${lessons.length} 条教训（.wish/lessons.json）：动手前先对照，别再犯。` : ''
  if (record.phase === 'clarify' || record.phase === 'draft') {
    const c = topCase(record)
    return (c
      ? `还有 ${remaining(record).length} 个场景未定：先 wish {action:"next", id} 问当前最该定的 ${c.id}。`
      : '场景都定了：调用 wish {action:"ready", id} 生成愿望单给用户确认。') + tail
  }
  if (record.phase === 'ready') return '把愿望单给用户确认；只有用户明确说开始做，才调用 wish {action:"authorize", id}。' + tail
  if (record.phase === 'verify' || record.phase === 'accepted') return reviewHint(record) + tail
  if (!record.tickets.length) return '还没有切片：按 wish-flow 把愿望单切成可独立验收的纵向切片，用 wish {action:"tickets", id, tickets} 登记；每片用 covers 认领它落地的规则（rule:<场景id>）、用户故事（story:<第几条>）与测试接缝（seam:<第几条>）。' + tail
  const stalled = stalledTickets(record)
  const parts = []
  if (stalled.length) parts.push(`切片 ${stalled.join('、')} 已连续失败 2 次以上：停手，写下这些失败共同假设的那句话，先做一个能证伪它的观察（读真实错误、日志或状态），确认前提后再改；不要继续叠补丁。`)
  const ready = availableTickets(record).map(t => t.id).filter(id => !stalled.includes(id))
  if (ready.length) parts.push(`可开工：${ready.join('、')}。一次一片：先写会失败的检查，再最小实现，跑完记 evidence。`)
  const waiting = record.tickets.filter(t => t.status !== 'done' && !ready.includes(t.id) && !stalled.includes(t.id))
  if (waiting.length) parts.push(`等前置通过：${waiting.map(t => `${t.id}（等 ${(t.blockedBy ?? []).filter(b => record.tickets.find(x => x.id === b)?.status !== 'done').join('、')}）`).join('；')}。`)
  const gaps = uncovered(record)
  if (gaps.length) parts.push(`还有 ${gaps.length} 条要求没有切片认领：${gaps.map(g => `${g.ref}（${shorten(g.label)}）`).join('、')}；用 wish {action:"tickets", id, tickets} 给对应切片补 covers。`)
  return (parts.join(' ') || '当前没有可开工的切片。') + tail
}

const PHASE_LABEL = { clarify: '澄清中', draft: '草稿', ready: '愿望单已定稿，等用户说开始做', build: '实现中', verify: '待验收', accepted: '已验收', closed: '已作废' }

// 看板的只读视图模型：把一份愿望单摊平成界面要画的东西，阶段与提示只在这里算一次。
export function board(record, lessons = []) {
  const p = record.phase
  const mode = record.mode ?? 'feature'
  const settled = settledIds(record)
  const decided = new Map(record.decisions.map(d => [d.caseId, d]))
  const assumed = new Map((record.assumptions ?? []).map(a => [a.caseId, a]))
  const stalls = stalledTickets(record)
  const reviews = reviewState(record).map(s => ({ axis: s.axis, label: s.label, extra: Boolean(s.extra), verdict: s.review?.verdict ?? 'pending', summary: s.review?.summary ?? '', at: s.review?.at ?? null }))
  const issues = reviews.filter(r => r.verdict === 'issues')
  const missing = reviews.filter(r => r.verdict === 'pending')
  const byId = new Map(record.tickets.map(t => [t.id, t]))
  const last = new Map()
  for (const e of record.evidence ?? []) last.set(e.ticketId, e)
  const done = record.tickets.filter(t => t.status === 'done').length
  const closed = p === 'closed'
  const started = p === 'build' || p === 'verify' || p === 'accepted'
  const closedReviews = reviewClosed(record)
  const stages = closed ? [] : [
    { key: 'clarify', label: '问清愿望', state: started || p === 'ready' || remaining(record).length === 0 ? 'done' : 'active' },
    { key: 'ready', label: '定稿愿望单', state: p === 'ready' ? 'active' : started ? 'done' : remaining(record).length === 0 ? 'active' : 'todo' },
    { key: 'authorize', label: '开工授权', state: record.authorization ? 'done' : p === 'ready' ? 'active' : 'todo' },
    { key: 'build', label: '切片实现', state: p === 'build' ? 'active' : (p === 'verify' || p === 'accepted') ? 'done' : 'todo' },
    { key: 'review', label: '最终评审', state: p === 'verify' ? (closedReviews ? 'done' : 'active') : p === 'accepted' ? 'done' : 'todo' },
    { key: 'deliver', label: '验收交付', state: p === 'accepted' ? 'done' : (p === 'verify' && closedReviews) ? 'active' : 'todo' },
  ]
  return {
    id: record.id, title: record.title, wish: record.wish, goal: record.goal,
    mode, modeLabel: (WISH_MODES[mode] ?? WISH_MODES.feature).label, phase: p, phaseLabel: PHASE_LABEL[p] ?? p,
    closed, started,
    createdAt: record.createdAt, updatedAt: record.updatedAt,
    authorizedAt: record.authorization?.at ?? null,
    acceptedAt: record.acceptance?.at ?? null,
    acceptanceNote: record.acceptance?.note ?? '',
    stages,
    progress: { done, total: record.tickets.length },
    cases: record.cases.filter(c => c.risk > 0 || settled.has(c.id)).map(c => {
      const d = decided.get(c.id), a = assumed.get(c.id)
      return { id: c.id, question: c.question, risk: c.risk, status: d ? 'decided' : a ? 'assumed' : 'open', label: d?.label ?? a?.label ?? '', rule: d?.rule ?? a?.rule ?? '', at: d?.at ?? a?.at ?? null }
    }),
    plans: record.plans ?? [], stories: record.stories ?? [], nonGoals: record.nonGoals ?? [], testing: record.testing ?? [],
    tickets: record.tickets.map(t => {
      const waiting = (t.blockedBy ?? []).filter(b => byId.get(b)?.status !== 'done')
      const e = last.get(t.id)
      return {
        id: t.id, title: t.title, kind: t.kind, kindLabel: TICKET_KINDS[t.kind] ?? t.kind, check: t.check, safety: t.safety ?? '',
        interfaces: t.interfaces ? { consumes: [...(t.interfaces.consumes ?? [])], produces: [...(t.interfaces.produces ?? [])] } : null,
        blockedBy: t.blockedBy ?? [], status: t.status, ready: t.status === 'todo' && waiting.length === 0 && !stalls.includes(t.id),
        waiting, stalled: stalls.includes(t.id), failures: consecutiveFailures(record, t.id),
        evidence: e ? { check: e.check, observed: e.observed, pass: e.pass, at: e.at } : null,
      }
    }),
    evidence: (record.evidence ?? []).map(e => ({ ticketId: e.ticketId, check: e.check, observed: e.observed, pass: e.pass, at: e.at })),
    notes: record.notes ?? [],
    reviews, reviewIssues: issues.length, reviewMissing: missing.length,
    lessons: lessons ?? [],
    reviewFocus: [...(record.reviewFocus ?? [])],
    acceptanceCriteria: (record.acceptanceCriteria ?? []).map(a => ({ criterion: a.criterion, counterexample: a.counterexample ?? '' })),
    states: [...(record.states ?? [])],
    interfaceWarnings: interfaceWarnings(record),
    // 已记录但默认不展开的底稿：只读透传，旧记录没有这些字段时给空值。
    premises: [...(record.premises ?? [])],
    ambition: record.ambition ? { ...record.ambition, label: (AMBITION_LEVELS[record.ambition.multiplier] ?? { label: record.ambition.multiplier }).label } : null,
    reuse: (record.reuse ?? []).map(r => ({
      at: r.at, need: r.need, searched: r.searched, decision: r.decision,
      decisionLabel: REUSE_DECISIONS[r.decision] ?? r.decision, why: r.why,
      found: (r.found ?? []).map(f => ({ ...f, fitLabel: REUSE_FITS[f.fit] ?? f.fit })),
    })),
    premortem: record.premortem ? {
      at: record.premortem.at,
      risks: (record.premortem.risks ?? []).map(r => ({ ...r, kindLabel: PREMORTEM_KINDS[r.kind] ?? r.kind })),
    } : null,
    design: record.design ? {
      ...record.design,
      tokens: [...(record.design.tokens ?? [])],
      references: [...(record.design.references ?? [])],
      avoid: [...(record.design.avoid ?? [])],
    } : null,
  }
}

// 项目级教训（pstack correct / matt retro）：同一个错误被纠正两次以上，就把它变成结构上的约束记下来。
export function normalizeLesson({ mistake, fix, evidence } = {}, now) {
  if (!isText(mistake, 300)) fail('mistake 必填：反复出现的错误是什么，300 字以内')
  if (!isText(fix, 300)) fail('fix 必填：改什么结构让这个错误不再发生（断言、测试、类型、lint 或删除），300 字以内')
  if (!isText(evidence, 300)) fail('evidence 300 字以内且必填：写证据指针（测试名、文件行或命令结果）；没有证据的教训不进项目约束')
  return { at: now, mistake: mistake.trim(), fix: fix.trim(), evidence: evidence.trim() }
}

export function lessonBrief(lessons) {
  if (!lessons.length) return ''
  return ['## 项目教训（防复发）', ...lessons.map(l => `- ${l.mistake} → ${l.fix}${l.evidence ? `（证据：${l.evidence}）` : ''}`)].join('\n') + '\n'
}

// 交接单（matt handoff / pstack session-pickup、pause-safely）：让新会话里的人只读这一份就能接着干。
export function handoffDoc(record, lessons = [], now) {
  const mode = WISH_MODES[record.mode ?? 'feature'] ?? WISH_MODES.feature
  const out = [`# 交接单：${record.title}`, '', `> 生成于 ${now} · 阶段：${PHASE_LABEL[record.phase] ?? record.phase} · 模式：${mode.label}`, '', '## 目标', record.goal, '', '## 接手先做', resumeHint(record, lessons), '']
  if (record.ambition) out.push('## 野心与瓶颈', ambitionLines(record.ambition), '')
  if (record.premises?.length) out.push('## 前提与假设', ...record.premises.map(p => `- ${p}`), '')
  if (record.premortem?.risks?.length) out.push('## 事前验尸的预警信号', ...['technical', 'product', 'engineering'].map(k => record.premortem.risks.find(r => r.kind === k)).filter(Boolean).map(r => `- [${PREMORTEM_KINDS[r.kind]}] ${r.signal}（${r.what}）`), '')
  if (record.design) out.push('## 设计规范', `- 审美方向：${record.design.direction}`, `- 签名元素：${record.design.signature}`, ...record.design.tokens.map(t => `- 令牌：${t}`), '')
  if (record.nonGoals.length) out.push('## 非目标', ...record.nonGoals.map(g => `- ${g}`), '')
  if (record.decisions.length) out.push('## 已拍板的规则', ...record.decisions.map(d => `- ${d.question} → ${d.rule}`), '')
  if (record.assumptions.length) out.push('## 暂按建议的假设', ...record.assumptions.map(a => `- ${a.question} → ${a.rule}`), '')
  if (record.tickets.length) {
    out.push('## 切片现状')
    for (const t of record.tickets) {
      const waiting = (t.blockedBy ?? []).filter(b => record.tickets.find(x => x.id === b)?.status !== 'done')
      out.push(`- [${t.status === 'done' ? 'x' : ' '}] ${t.id} ${t.title} — ${TICKET_KINDS[t.kind ?? 'feature']}${waiting.length ? `（等 ${waiting.join('、')}）` : ''}${t.safety ? ` · 安全依赖：${t.safety}` : ''}${t.covers?.length ? ` · 认领：${t.covers.join('、')}` : ''}`)
    }
    out.push('')
  }
  if (record.phase === 'verify' || record.phase === 'accepted') {
    out.push('## 验收前的门禁')
    const gaps = reviewBlockers(record)
    if (!record.tickets.every(t => t.status === 'done')) out.push('- 还有切片没通过')
    if (gaps.length) out.push(...gaps.map(g => `- ${g}`))
    else out.push('- 整体回归与要求覆盖已满足')
    const open = guesses(record)
    if (open.length) out.push(`- 暂按建议的规则（验收时要用户确认）：${open.map(g => `${g.question} → ${g.rule}`).join('；')}`)
    out.push('')
  }
  const recent = (record.notes ?? []).slice(-5)
  if (recent.length) out.push('## 最近的决策记录', ...recent.map(n => `- ${n.at}${n.ticketId ? ` · ${n.ticketId}` : ''}：${n.decision}（为什么：${n.why}）`), '')
  if (record.evidence.length) out.push('## 最近的证据', ...record.evidence.slice(-3).map(e => `- ${e.pass ? '通过' : '未通过'}${e.ticketId ? ` · ${e.ticketId}` : ''}：${e.check}`), '')
  if ((record.reviews ?? []).length) out.push('## 最终评审', ...reviewState(record).map(s => `- ${s.label}：${s.review ? (s.review.verdict === 'pass' ? '通过' : '有问题') + ' — ' + s.review.summary : '未评审'}`), '')
  if (lessons.length) out.push(lessonBrief(lessons).trimEnd(), '')
  out.push('## 文件', `- 愿望单：.wish/${record.id}/WISH.md（完整规则与全部证据）`, `- 状态：.wish/${record.id}/wish.json`, '- 做不到的事：.wish/IMPOSSIBLE.md（模型或检查变好后重跑）')
  return out.join('\n') + '\n'
}

const ambitionLines = (a) => {
  const level = AMBITION_LEVELS[a.multiplier] ?? { label: a.multiplier, wall: '' }
  return [`- 档位：${level.label}${level.wall ? `（这一档通常撞的是：${level.wall}）` : ''}`, `- 更大的版本：${a.bigger}`, `- 第一个瓶颈：${a.bottleneck}`, `- 记于：${a.at}`]
}

export function brief(record) {
  const out = [`# 愿望单：${record.title}`, '', `> 用户原话：${record.wish}`, '', '## 目标', record.goal, '']
  if (record.ambition) out.push('## 野心与瓶颈', ...ambitionLines(record.ambition), '')
  if (record.premises?.length) out.push('## 前提与假设（不是用户的要求；哪条不成立要先告诉用户）', ...record.premises.map(p => `- ${p}`), '')
  if (record.reuse?.length) {
    out.push('## 复用调研（避免造轮子）')
    for (const r of record.reuse) {
      out.push(`- **${r.need}** → ${REUSE_DECISIONS[r.decision]}：${r.why}（搜索：${r.searched}）`)
      for (const f of r.found) out.push(`  - [${REUSE_FITS[f.fit]}] ${f.name} — ${f.url}`)
    }
    out.push('')
  }
  if (record.premortem?.risks?.length) {
    out.push('## 事前验尸（如果 90 天后失败了，最可能的原因）')
    for (const k of ['technical', 'product', 'engineering']) {
      const r = record.premortem.risks.find(x => x.kind === k)
      if (r) out.push(`- [${PREMORTEM_KINDS[k]}] 什么失败：${r.what}；为什么：${r.why}；第一个预警信号：${r.signal}`)
    }
    out.push('')
  }
  if (record.design) {
    out.push('## 设计规范（界面类愿望）', `- 审美方向：${record.design.direction}`, `- 签名元素（把大胆花在这里）：${record.design.signature}`, '- 设计令牌：', ...record.design.tokens.map(t => `  - ${t}`))
    if (record.design.references.length) out.push('- 参考：', ...record.design.references.map(r => `  - ${r}`))
    if (record.design.avoid.length) out.push('- 明确避开：', ...record.design.avoid.map(a => `  - ${a}`))
    out.push('')
  }
  if (record.stories?.length) out.push('## 用户故事', ...record.stories.map(s => `- ${s}`), '')
  if (record.nonGoals.length) out.push('## 非目标', ...record.nonGoals.map(g => `- ${g}`), '')
  if (record.testing?.length) out.push('## 测试接缝与验收方式', ...record.testing.map(s => `- ${s}`), '')
  if (record.reviewFocus?.length) out.push('## 评审重点（规格暗示但测试还没覆盖的输入或失败模式）', ...record.reviewFocus.map(s => `- ${s}`), '')
  if (record.acceptanceCriteria?.length) {
    const lint = lintAcceptance({ acceptance: record.acceptanceCriteria, states: record.states ?? [], nonGoals: record.nonGoals ?? [] })
    out.push('## 验收条目（每条只有一种读法；机械检查：' + (lint.ok ? 'PASS' : 'FAIL') + '）', ...renderAcceptance(record.acceptanceCriteria))
  }
  if (record.states?.length) out.push('## 状态枚举（每个状态都要有验收条目覆盖）', ...record.states.map(s => `- ${s}`), '')
  out.push('## 候选方案', ...record.plans.map((p, i) => `${i + 1}. **${p.name}**${p.summary ? ` — ${p.summary}` : ''}`), '')
  out.push('## 已拍板的规则')
  out.push(...(record.decisions.length
    ? record.decisions.map(d => `- **${d.question}** → ${d.custom ? '' : `「${d.label}」：`}${d.rule}`)
    : ['（暂无）']), '')
  const settled = settledIds(record)
  const openGuesses = guesses(record)
  if (openGuesses.length) out.push('## 暂按建议（用户拿不准或低风险，验收时用户要过目）', ...openGuesses.map(a => `- **${a.question}** → ${a.rule}`), '')
  const rest = remaining(record)
  if (rest.length) out.push('## 还没定的场景', ...rest.map(c => `- ${c.question}`), '')
  if (record.tickets.length) {
    out.push('## 切片与证据')
    for (const t of record.tickets) {
      const waiting = (t.blockedBy ?? []).filter(b => record.tickets.find(x => x.id === b)?.status !== 'done')
      const fails = t.status === 'done' ? 0 : consecutiveFailures(record, t.id)
      out.push(`- [${t.status === 'done' ? 'x' : ' '}] ${t.id} ${t.title} — ${TICKET_KINDS[t.kind ?? 'feature'] ?? '功能'} · 检查：${t.check}${waiting.length ? `（等 ${waiting.join('、')} 先过）` : ''}${fails >= 2 ? ` ⚠ 已连续 ${fails} 次未通过：先核对共同前提，别继续叠补丁` : ''}${t.covers?.length ? ` · 认领：${t.covers.join('、')}` : ''}`)
      if (t.safety) out.push(`  - 安全依赖：${t.safety}`)
      if (t.interfaces?.produces?.length) out.push(`  - 产出接口：${t.interfaces.produces.join('；')}`)
      if (t.interfaces?.consumes?.length) out.push(`  - 消费接口：${t.interfaces.consumes.join('；')}`)
      for (const e of record.evidence.filter(x => x.ticketId === t.id)) {
        out.push(`  - ${e.pass ? '通过' : '未通过'}（${e.at}）`, `    - 检查：${e.check}`, `    - 实际：${e.observed.replace(/\n/g, '\n      ')}`)
      }
    }
    for (const e of record.evidence.filter(x => !x.ticketId)) {
      out.push(`- 附加检查：${e.pass ? '通过' : '未通过'}（${e.at}）— ${e.check}`, `  - 实际：${e.observed.replace(/\n/g, '\n    ')}`)
    }
    out.push('')
  }
  // 要求落点：每条生效规则、故事、测试接缝有没有切片认领，验收时逐条能对。
  const reqs = coverage(record)
  if (reqs.length) {
    out.push('## 要求落点')
    for (const it of reqs) out.push(`- [${it.tickets.length ? 'x' : ' '}] ${it.ref} ${shorten(it.label, 60)}${it.tickets.length ? ` → ${it.tickets.join('、')}` : ' → 还没有切片认领'}`)
    out.push('')
  }
  if (record.notes?.length) {
    out.push('## 实现决策记录（只追加）')
    for (const n of record.notes) {
      out.push(`- ${n.at}${n.ticketId ? ` · ${n.ticketId}` : ''}：${n.decision}`, `  - 为什么：${n.why}`)
      if (n.evidence) out.push(`  - 证据：${n.evidence}`)
      if (n.result) out.push(`  - 结果：${n.result}`)
    }
    out.push('')
  }
  if (record.reviews?.length) {
    out.push('## 最终评审（针对当前 diff）')
    for (const s of reviewState(record)) {
      out.push(s.review
        ? `- ${s.label}：${s.review.verdict === 'pass' ? '通过' : '有问题'}（${s.review.at}）— ${s.review.summary}`
        : `- ${s.label}：未评审`)
    }
    out.push('')
  }
  // 质量线：例外要写明理由并出现在交付物里；证据记录时发现过放松动作的也标出来。
  if (record.floorWaivers?.length) {
    out.push('## 质量线例外（floor 豁免）')
    for (const w of record.floorWaivers) out.push(`- ${w.file} · ${w.rule} — 理由：${w.reason}（${w.at}）`)
    out.push('')
  }
  const guarded = (record.evidence ?? []).filter(e => e.floor?.findings?.length)
  if (guarded.length) {
    out.push('## 质量线守护记录（记录证据时发现、当时还没豁免的放松动作）')
    for (const e of guarded) out.push(`- ${e.at}${e.ticketId ? ` · ${e.ticketId}` : ''}：${e.floor.findings.map(f => `${f.file} ${f.rule}`).join('；')}`)
    out.push('')
  }
  const drift = contractDrift(record)
  out.push('## 状态', `- 阶段：${PHASE_LABEL[record.phase] ?? record.phase}`, `- 模式：${(WISH_MODES[record.mode ?? 'feature'] ?? WISH_MODES.feature).label}`, `- 执行授权：${record.authorization ? `已获得（${record.authorization.at}）` : '未获得'}`, `- 验收契约：${record.contract ? `已冻结（${record.contract.sha.slice(0, 12)}，${record.contract.at}）${drift.ok ? '' : '；授权后有判据被改过，见下'}` : '未冻结（用户授权开工时冻结）'}`, `- 用户验收：${record.acceptance ? `已验收（${record.acceptance.at}）${record.acceptance.note ? `：${record.acceptance.note}` : ''}` : '未验收'}`)
  if (drift.changed.length) out.push('', '### 授权后被改动的判据', ...drift.changed.map(c => `- ${c.id}：原「${c.frozen}」→ 现「${c.now ?? '已删除'}」`))
  return out.join('\n') + '\n'
}
