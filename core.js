// 愿望单的纯状态逻辑：校验、选题、记决定、渲染。不做任何 I/O。
const CASE_ID = /^[a-z][a-z0-9_]{0,30}$/
const isText = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
const fail = (msg) => { throw Error(msg) }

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
  const { title, wish, goal, plans, cases, nonGoals = [] } = input ?? {}
  if (!isText(title, 60)) fail('title 必填，60 字以内')
  if (!isText(wish, 2000)) fail('wish 必填：用户原话，2000 字以内')
  if (!isText(goal, 500)) fail('goal 必填：一句话复述目标，500 字以内')
  if (!Array.isArray(nonGoals) || nonGoals.length > 12 || nonGoals.some(g => !isText(g, 200))) fail('nonGoals 最多 12 条，每条 200 字以内')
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
  return { title: title.trim(), wish: wish.trim(), goal: goal.trim(), nonGoals: nonGoals.map(g => g.trim()), plans: normPlans, cases: normCases }
}

export function newRecord(spec, { id, now }) {
  return { version: 1, id, createdAt: now, updatedAt: now, ...spec, decisions: [], assumptions: [], phase: 'clarify', authorization: null, tickets: [], evidence: [] }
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
  Object.assign(record, spec, { updatedAt: now })
  // 需求变了，旧的“开始做”不再算数，回到澄清阶段重新确认。
  if (record.phase !== 'clarify') { record.phase = 'clarify'; record.authorization = null }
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

export function mergeTickets(record, tickets, now) {
  if (!Array.isArray(tickets) || tickets.length < 1 || tickets.length > 30) fail('tickets 需要 1-30 片')
  const ids = new Set(record.tickets.map(t => t.id))
  const inputIds = new Set()
  for (const [i, t] of tickets.entries()) {
    if (!t || typeof t.id !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,15}$/.test(t.id)) fail(`tickets[${i}].id 用字母开头的英文/数字/下划线/连字符，最长 16 位`)
    if (inputIds.has(t.id)) fail(`tickets 里 id 重复：${t.id}`)
    inputIds.add(t.id)
    if (!isText(t.title, 120)) fail(`切片 ${t.id} 的 title 必填，120 字以内`)
    if (!isText(t.check, 300)) fail(`切片 ${t.id} 的 check 必填：一条能跑的验收命令或能看到的信号`)
    const old = record.tickets.find(x => x.id === t.id)
    if (old) { old.title = t.title.trim(); old.check = t.check.trim() }
    else { record.tickets.push({ id: t.id, title: t.title.trim(), check: t.check.trim(), status: 'todo' }); ids.add(t.id) }
  }
  record.updatedAt = now
  return record.tickets
}

export function recordEvidence(record, { ticketId, check, observed, pass }, now) {
  if (record.phase !== 'build' && record.phase !== 'done') fail('还没开始实现：先让用户明确说开始做，再调用 authorize')
  if (ticketId !== undefined && !record.tickets.some(t => t.id === ticketId)) fail(`没有这个切片：${ticketId}`)
  if (!isText(check, 500)) fail('check 必填：实际跑的命令或检查')
  if (!isText(observed, 2000)) fail('observed 必填：实际看到的输出或结果')
  if (typeof pass !== 'boolean') fail('pass 必填：true 或 false')
  const e = { ticketId: ticketId ?? null, check: check.trim(), observed: observed.trim(), pass, at: now }
  record.evidence.push(e)
  if (ticketId && pass) record.tickets.find(t => t.id === ticketId).status = 'done'
  record.updatedAt = now
  const done = record.tickets.filter(t => t.status === 'done').length
  if (record.phase === 'build' && record.tickets.length > 0 && done === record.tickets.length) record.phase = 'done'
  return e
}

const PHASE_LABEL = { clarify: '澄清中', draft: '草稿', ready: '愿望单已定稿，等用户说开始做', build: '实现中', done: '已完成', closed: '已作废' }

export function brief(record) {
  const out = [`# 愿望单：${record.title}`, '', `> 用户原话：${record.wish}`, '', '## 目标', record.goal, '']
  if (record.nonGoals.length) out.push('## 非目标', ...record.nonGoals.map(g => `- ${g}`), '')
  out.push('## 候选方案', ...record.plans.map((p, i) => `${i + 1}. **${p.name}**${p.summary ? ` — ${p.summary}` : ''}`), '')
  out.push('## 已拍板的规则')
  out.push(...(record.decisions.length
    ? record.decisions.map(d => `- **${d.question}** → ${d.custom ? '' : `「${d.label}」：`}${d.rule}`)
    : ['（暂无）']), '')
  const settled = settledIds(record)
  const lowRisk = record.cases
    .filter(c => c.risk === 0 && !settled.has(c.id))
    .map(c => ({ question: c.question, rule: c.options[0].rule }))
  const guesses = [...record.assumptions, ...lowRisk]
  if (guesses.length) out.push('## 暂按建议（用户拿不准或低风险，可改）', ...guesses.map(a => `- **${a.question}** → ${a.rule}`), '')
  const rest = remaining(record)
  if (rest.length) out.push('## 还没定的场景', ...rest.map(c => `- ${c.question}`), '')
  if (record.tickets.length) {
    out.push('## 切片与证据')
    for (const t of record.tickets) {
      out.push(`- [${t.status === 'done' ? 'x' : ' '}] ${t.id} ${t.title} — 检查：${t.check}`)
      for (const e of record.evidence.filter(x => x.ticketId === t.id)) {
        out.push(`  - ${e.pass ? '通过' : '未通过'}（${e.at}）`, `    - 检查：${e.check}`, `    - 实际：${e.observed.replace(/\n/g, '\n      ')}`)
      }
    }
    for (const e of record.evidence.filter(x => !x.ticketId)) {
      out.push(`- 附加检查：${e.pass ? '通过' : '未通过'}（${e.at}）— ${e.check}`, `  - 实际：${e.observed.replace(/\n/g, '\n    ')}`)
    }
    out.push('')
  }
  out.push('## 状态', `- 阶段：${PHASE_LABEL[record.phase] ?? record.phase}`, `- 执行授权：${record.authorization ? `已获得（${record.authorization.at}）` : '未获得'}`)
  return out.join('\n') + '\n'
}
