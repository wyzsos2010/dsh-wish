import test from 'node:test'
import assert from 'node:assert/strict'
import * as core from '../lib/core.js'

const spec = (over = {}) => ({
  title: '订阅收银台', wish: '帮我做个收银台，能收钱就行', goal: '让用户能付费订阅',
  plans: [{ name: '全留', summary: '所有方案都做' }, { name: '精选', summary: '只做最稳的' }],
  cases: [
    { id: 'billing', question: '用户选好套餐点付款，多久扣一次钱？', risk: 2, options: [{ label: '按年付', rule: '一次扣一年', preview: '一年 ¥99' }, { label: '按月付', rule: '每月扣一次' }], outcomes: [1, 0] },
    { id: 'refund', question: '用户付款第二天想退款，怎么办？', risk: 1, options: [{ label: '七天无理由', rule: '七天内原路全退' }, { label: '不退', rule: '付款后不退' }], outcomes: [1, 0] },
    { id: 'color', question: '按钮颜色？', risk: 0, options: [{ label: '蓝色', rule: '主按钮蓝色' }, { label: '黑色', rule: '主按钮黑色' }], outcomes: [0, 1] },
  ],
  ...over,
})

test('normalizeOpen 接受合法输入并补默认值', () => {
  const s = core.normalizeOpen(spec())
  assert.equal(s.cases.length, 3)
  assert.equal(s.nonGoals.length, 0)
  assert.deepEqual(s.cases[0].options[0], { label: '按年付', rule: '一次扣一年', preview: '一年 ¥99' })
})

test('normalizeOpen 拒绝不构成选择题的输入', () => {
  const bad = (over, re) => assert.throws(() => core.normalizeOpen(spec(over)), re)
  bad({ plans: [] }, /1-5/)
  bad({ cases: [{ ...spec().cases[0], outcomes: [0] }] }, /outcomes/)
  bad({ cases: [{ ...spec().cases[0], outcomes: [0, 0] }] }, /都一样/)
  bad({ cases: [{ ...spec().cases[0], options: [...spec().cases[0].options, { label: '白嫖', rule: '不付钱' }], outcomes: [0, 1] }] }, /没有任何方案会选到/)
  bad({ cases: [{ ...spec().cases[0], risk: 3 }] }, /risk/)
  bad({ cases: [spec().cases[0], spec().cases[0]] }, /重复/)
  bad({ cases: [{ ...spec().cases[0], id: 'Bad-Id' }] }, /\.id/)
  bad({ cases: [{ ...spec().cases[0], options: [{ label: 'a', rule: 'x' }], outcomes: [0, 0] }] }, /2-5/)
})

test('topCase 先看风险再看分歧，低风险和已定的不再问', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  assert.equal(core.topCase(r).id, 'billing')
  core.decide(r, 'billing', { index: 0 }, 't1')
  assert.equal(core.topCase(r).id, 'refund')
  core.assume(r, 'refund', 't2')
  assert.equal(core.topCase(r), null)
  assert.equal(core.remaining(r).length, 0)
})

test('同风险时方案分歧大的先问', () => {
  const r = core.newRecord(core.normalizeOpen(spec({ cases: [
    { id: 'same', question: 'q1', risk: 1, options: [{ label: 'a', rule: 'a' }, { label: 'b', rule: 'b' }], outcomes: [0, 0, 0, 1] },
    { id: 'split', question: 'q2', risk: 1, options: [{ label: 'a', rule: 'a' }, { label: 'b', rule: 'b' }], outcomes: [0, 1, 0, 1] },
  ], plans: Array.from({ length: 4 }, (_, i) => ({ name: 'p' + i })) })), { id: 'w-00000001', now: 't0' })
  assert.ok(core.entropy(r.cases[1].outcomes) > core.entropy(r.cases[0].outcomes))
  assert.equal(core.topCase(r).id, 'split')
})

test('修订保留仍有效的决定，清掉旧授权', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  core.decide(r, 'billing', { index: 0 }, 't1')
  core.assume(r, 'refund', 't2')
  r.phase = 'build'
  r.authorization = { at: 't3' }
  r.tickets = [{ id: 'T1', title: 't', check: 'c', status: 'done' }]
  // billing 选项改名 → 旧决定失效；refund 规则不变 → 假设保留
  const next = core.normalizeOpen(spec({ cases: [
    { ...spec().cases[0], options: [{ label: '年付', rule: '一次扣一年' }, { label: '按月付', rule: '每月扣一次' }] },
    spec().cases[1],
  ] }))
  core.revise(r, next, 't4')
  assert.equal(r.phase, 'clarify')
  assert.equal(r.authorization, null)
  assert.equal(r.decisions.length, 0)
  assert.equal(r.assumptions.length, 1)
  assert.equal(r.tickets.length, 1)
  assert.equal(core.topCase(r).id, 'billing')
})

test('自己写的规则标记为 custom', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  const d = core.decide(r, 'billing', { custom: '按季度扣' }, 't1')
  assert.equal(d.custom, true)
  assert.equal(core.brief(r).includes('→ 按季度扣'), true)
})

test('brief 区分已拍板、暂按建议和切片证据', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  core.decide(r, 'billing', { index: 0 }, 't1')
  core.assume(r, 'refund', 't2')
  core.mergeTickets(r, [{ id: 'T1', title: '能付一年', check: 'npm test', covers: ['rule:billing'] }], 't3')
  r.phase = 'build'
  core.recordEvidence(r, { ticketId: 'T1', check: 'npm test', observed: 'ok 3 passed', pass: true }, 't4')
  const md = core.brief(r)
  assert.match(md, /已拍板的规则[\s\S]*「按年付」：一次扣一年/)
  assert.match(md, /暂按建议[\s\S]*七天内原路全退/)
  assert.match(md, /- \[x\] T1 能付一年/)
  assert.match(md, /实际：ok 3 passed/)
  assert.match(md, /- 阶段：待验收/)
  assert.match(md, /- 用户验收：未验收/)
  assert.match(md, /## 要求落点[\s\S]*\[x\] rule:billing .* → T1[\s\S]*\[ \] rule:refund .* 还没有切片认领/)
  assert.match(md, /认领：rule:billing/)
})

test('evidence 守住授权与真实性', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  assert.throws(() => core.recordEvidence(r, { check: 'x', observed: 'y', pass: true }, 't1'), /authorize/)
  r.phase = 'build'
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c1' }, { id: 'T2', title: 'b', check: 'c2' }], 't2')
  assert.throws(() => core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: '   ', pass: true }, 't3'), /observed/)
  assert.throws(() => core.recordEvidence(r, { ticketId: 'T9', check: 'c1', observed: 'o', pass: true }, 't3'), /没有这个切片/)
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'fail', pass: false }, 't4')
  assert.equal(r.tickets[0].status, 'todo')
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'ok', pass: true }, 't5')
  assert.equal(r.phase, 'build')
  core.recordEvidence(r, { ticketId: 'T2', check: 'c2', observed: 'ok', pass: true }, 't6')
  assert.equal(r.phase, 'verify')
})

test('切片依赖：阻塞校验、可开工前沿与按序验收', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  r.phase = 'build'
  core.mergeTickets(r, [
    { id: 'T1', title: '先能登录', check: 'npm run login' },
    { id: 'T2', title: '再能付款', check: 'npm run pay', blockedBy: ['T1'] },
  ], 't1')
  assert.deepEqual(core.availableTickets(r).map(t => t.id), ['T1'])
  assert.match(core.brief(r), /T2 再能付款.*（等 T1 先过）/)
  assert.throws(() => core.recordEvidence(r, { ticketId: 'T2', check: 'npm run pay', observed: 'ok', pass: true }, 't2'), /还被 T1 阻塞/)
  assert.equal(r.tickets[1].status, 'todo')
  core.recordEvidence(r, { ticketId: 'T1', check: 'npm run login', observed: 'ok', pass: true }, 't3')
  assert.deepEqual(core.availableTickets(r).map(t => t.id), ['T2'])
  core.recordEvidence(r, { ticketId: 'T2', check: 'npm run pay', observed: 'ok', pass: true }, 't4')
  assert.equal(r.phase, 'verify')
})

test('切片依赖：不存在的、自己的和成环的阻塞边都拒绝', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  assert.throws(() => core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c', blockedBy: ['T9'] }], 't1'), /不存在的切片 T9/)
  assert.throws(() => core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c', blockedBy: ['T1'] }], 't2'), /不能阻塞自己/)
  assert.throws(() => core.mergeTickets(r, [
    { id: 'T1', title: 'a', check: 'c', blockedBy: ['T2'] },
    { id: 'T2', title: 'b', check: 'c', blockedBy: ['T1'] },
  ], 't3'), /依赖成环/)
  assert.equal(r.tickets.length, 0)
})

test('切片检查变了或新增未完成前置会重新打开，失败也会重开', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  r.phase = 'build'
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c1' }, { id: 'T2', title: 'b', check: 'c2' }], 't1')
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'ok', pass: true }, 't2')
  core.recordEvidence(r, { ticketId: 'T2', check: 'c2', observed: 'ok', pass: true }, 't3')
  assert.equal(r.phase, 'verify')
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c1 更严格' }], 't4')
  assert.equal(r.tickets[0].status, 'todo')
  assert.equal(r.phase, 'build')
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1 更严格', observed: 'ok', pass: true }, 't5')
  assert.equal(r.phase, 'verify')
  core.recordEvidence(r, { ticketId: 'T2', check: 'c2', observed: '又挂了', pass: false }, 't6')
  assert.equal(r.phase, 'build')
  assert.deepEqual(core.availableTickets(r).map(t => t.id), ['T2'])
  // 给已通过的 T2 新增一个未完成的前置 T3，T2 失去已通过状态
  core.mergeTickets(r, [{ id: 'T3', title: 'c', check: 'c3' }], 't7')
  core.mergeTickets(r, [{ id: 'T3', title: 'c', check: 'c3' }, { id: 'T2', title: 'b', check: 'c2', blockedBy: ['T3'] }], 't8')
  assert.equal(r.tickets.find(t => t.id === 'T2').status, 'todo')
})

test('前置被重开时，整条下游都会重开，与切片登记顺序无关', () => {
  for (const order of [['A', 'B', 'C'], ['C', 'B', 'A'], ['B', 'C', 'A']]) {
    const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000002', now: 't0' })
    r.phase = 'ready'; r.authorization = { at: 't0', turn: 1 }; r.phase = 'build'
    const defs = {
      A: { id: 'A', title: 'a', check: 'node a' },
      B: { id: 'B', title: 'b', check: 'node b', blockedBy: ['A'] },
      C: { id: 'C', title: 'c', check: 'node c', blockedBy: ['B'] },
    }
    core.mergeTickets(r, order.map(id => defs[id]), 't1')
    for (const id of ['A', 'B', 'C']) core.recordEvidence(r, { ticketId: id, check: defs[id].check, observed: 'ok', pass: true }, 't2')
    assert.equal(r.phase, 'verify', order.join(','))
    core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, 't2b')
    for (const axis of ['spec', 'standards', 'blast_radius']) core.recordReview(r, { axis, verdict: 'pass', summary: 'ok' }, 't3')
    // 只改最上游 A 的检查：A、B、C 都要重开，旧的最终评审作废
    core.mergeTickets(r, [{ id: 'A', title: 'a', check: 'node a --strict' }], 't4')
    assert.deepEqual(Object.fromEntries(r.tickets.map(t => [t.id, t.status])), { A: 'todo', B: 'todo', C: 'todo' }, order.join(','))
    assert.equal(r.phase, 'build')
    assert.equal(r.reviews.length, 0)
    assert.deepEqual(core.availableTickets(r).map(t => t.id), ['A'], '只有最上游可开工')
    // 重做 A 不会让还没重做的 B、C 混成完成
    core.recordEvidence(r, { ticketId: 'A', check: 'node a --strict', observed: 'ok', pass: true }, 't5')
    assert.equal(r.phase, 'build')
    assert.equal(r.tickets.find(t => t.id === 'C').status, 'todo')
    // 新登记的中间切片重开时，下游同样跟着重开
    core.mergeTickets(r, [{ id: 'B', title: 'b', check: 'node b --strict', blockedBy: ['A'] }], 't6')
    core.recordEvidence(r, { ticketId: 'B', check: 'node b --strict', observed: 'ok', pass: true }, 't7')
    core.recordEvidence(r, { ticketId: 'C', check: 'node c', observed: 'ok', pass: true }, 't8')
    assert.equal(r.phase, 'verify')
    core.recordEvidence(r, { ticketId: 'B', check: 'node b --strict', observed: '还挂着', pass: false }, 't9')
    assert.deepEqual(Object.fromEntries(r.tickets.map(t => [t.id, t.status])), { A: 'done', B: 'todo', C: 'todo' }, order.join(','))
  }
})

test('normalizeOpen 接收可选用户故事与测试接缝，并做边界校验', () => {
  const s = core.normalizeOpen(spec({ stories: [' 作为读者，我想先试读再订阅 '], testing: [' 在 HTTP 接口层断言订阅后返回 201 '] }))
  assert.deepEqual(s.stories, ['作为读者，我想先试读再订阅'])
  assert.deepEqual(s.testing, ['在 HTTP 接口层断言订阅后返回 201'])
  const r = core.newRecord(s, { id: 'w-00000001', now: 't0' })
  const md = core.brief(r)
  assert.match(md, /## 用户故事[\s\S]*先试读再订阅/)
  assert.match(md, /## 测试接缝与验收方式[\s\S]*HTTP 接口层/)
  assert.deepEqual(core.normalizeOpen(spec()).stories, [])
  assert.throws(() => core.normalizeOpen(spec({ stories: Array(13).fill('x') })), /stories 最多 12 条/)
  assert.throws(() => core.normalizeOpen(spec({ testing: ['x'.repeat(301)] })), /testing 最多 12 条/)
})

test('决策留痕只追加、要授权与原因，并写进愿望单', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  assert.throws(() => core.addNote(r, { decision: '选 A', why: '因为 B' }, 't1'), /开始实现/)
  r.phase = 'build'
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c' }], 't1')
  assert.throws(() => core.addNote(r, { decision: '选 A' }, 't2'), /why 必填/)
  assert.throws(() => core.addNote(r, { ticketId: 'T9', decision: '选 A', why: '因为 B' }, 't2'), /没有这个切片/)
  core.addNote(r, { ticketId: 'T1', decision: '先做 SQLite', why: '单机部署不需要独立数据库', evidence: 'ADR-0001' }, 't2')
  core.addNote(r, { decision: '改走事件表', why: '并发写入下计数会丢', result: 'T1 重开' }, 't3')
  assert.deepEqual(r.notes.map(n => n.decision), ['先做 SQLite', '改走事件表'])
  assert.equal(r.notes[0].ticketId, 'T1')
  assert.equal(r.notes[1].ticketId, null)
  const md = core.brief(r)
  assert.match(md, /## 实现决策记录（只追加）[\s\S]*先做 SQLite[\s\S]*为什么：单机部署不需要独立数据库[\s\S]*证据：ADR-0001[\s\S]*改走事件表[\s\S]*结果：T1 重开/)
})

test('同一片连续失败两次判为卡住，通过后清零，续做点给出前提提醒', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  r.phase = 'build'
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c1' }, { id: 'T2', title: 'b', check: 'c2' }], 't1')
  assert.match(core.resumeHint(r), /可开工：T1、T2/)
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'red 1', pass: false }, 't2')
  assert.equal(core.consecutiveFailures(r, 'T1'), 1)
  assert.deepEqual(core.stalledTickets(r), [])
  core.recordEvidence(r, { ticketId: 'T2', check: 'c2', observed: 'red', pass: false }, 't3')
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'red 2', pass: false }, 't4')
  assert.equal(core.consecutiveFailures(r, 'T1'), 2)
  assert.deepEqual(core.stalledTickets(r), ['T1'])
  const hint = core.resumeHint(r)
  assert.match(hint, /T1 已连续失败 2 次以上/)
  assert.doesNotMatch(hint, /可开工：T1/)
  assert.match(hint, /可开工：T2/)
  assert.match(core.brief(r), /T1 .*⚠ 已连续 2 次未通过/)
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'green', pass: true }, 't5')
  assert.equal(core.consecutiveFailures(r, 'T1'), 0)
  assert.deepEqual(core.stalledTickets(r), [])
  assert.equal(r.phase, 'build')
  core.recordEvidence(r, { ticketId: 'T2', check: 'c2', observed: 'green', pass: true }, 't6')
  assert.equal(r.phase, 'verify')
  assert.match(core.resumeHint(r), /切片都通过了，先补齐两件事再评审/)
})

test('续做点跟着阶段走：先问未定场景、等授权、先登记切片', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  assert.match(core.resumeHint(r), /还有 2 个场景未定.*billing/)
  r.phase = 'ready'
  assert.match(core.resumeHint(r), /authorize/)
  r.phase = 'build'
  assert.match(core.resumeHint(r), /还没有切片/)
})

test('切片 kind 与 safety：默认 feature，非法类型拒绝，写进愿望单', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  r.phase = 'build'
  core.mergeTickets(r, [
    { id: 'T1', title: '修复重复扣款', check: 'npm run pay-test', kind: 'bug', safety: '扣款前先查订单状态，只有 pending 才扣' },
    { id: 'T2', title: '能看订单', check: 'npm run orders' },
  ], 't1')
  assert.equal(r.tickets[0].kind, 'bug')
  assert.equal(r.tickets[1].kind, 'feature')
  assert.equal(r.tickets[0].safety, '扣款前先查订单状态，只有 pending 才扣')
  const md = core.brief(r)
  assert.match(md, /T1 修复重复扣款 — 修缺陷 · 检查：npm run pay-test/)
  assert.match(md, /安全依赖：扣款前先查订单状态/)
  assert.match(md, /T2 能看订单 — 功能 · 检查/)
  assert.throws(() => core.mergeTickets(r, [{ id: 'T3', title: 'x', check: 'c', kind: 'chore' }], 't2'), /kind 只能是/)
  assert.throws(() => core.mergeTickets(r, [{ id: 'T3', title: 'x', check: 'c', safety: 'x'.repeat(401) }], 't2'), /safety 400 字以内/)
})

test('最终评审：待验收且整体回归通过、要求全覆盖后才能记，三轴通过才闭环，发现问题或新证据都清空旧评审', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000001', now: 't0' })
  core.decide(r, 'billing', { index: 0 }, 't0')
  core.decide(r, 'refund', { index: 0 }, 't0')
  r.phase = 'build'
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c1', covers: ['rule:billing', 'rule:refund'] }], 't1')
  assert.throws(() => core.recordReview(r, { axis: 'spec', verdict: 'pass', summary: '对得上' }, 't2'), /全部切片通过后/)
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'ok', pass: true }, 't3')
  assert.equal(r.phase, 'verify')
  // 切片全过但还没跑整体回归：评审被挡住，提示里说清缺什么
  assert.throws(() => core.recordReview(r, { axis: 'spec', verdict: 'pass', summary: '对得上' }, 't3b'), /还没有在全部切片通过之后跑整体检查/)
  assert.match(core.resumeHint(r), /切片都通过了，先补齐两件事再评审：还没有在全部切片通过之后跑整体检查/)
  core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, 't3c')
  assert.match(core.resumeHint(r), /整体回归通过、要求都有切片认领了.*code-review.*还缺：规格轴（spec）、规范轴（standards）、影响范围轴（blast_radius）/)
  assert.throws(() => core.recordReview(r, { axis: 'style', verdict: 'pass', summary: 'x' }, 't4'), /axis 只能是/)
  assert.throws(() => core.recordReview(r, { axis: 'spec', verdict: 'ok', summary: 'x' }, 't4'), /verdict 只能是/)
  assert.throws(() => core.recordReview(r, { axis: 'spec', verdict: 'pass', summary: ' ' }, 't4'), /summary 必填/)
  core.recordReview(r, { axis: 'spec', verdict: 'pass', summary: '对照 WISH.md 无多做少做' }, 't4')
  core.recordReview(r, { axis: 'standards', verdict: 'pass', summary: '无重复，命名清楚' }, 't5')
  assert.match(core.resumeHint(r), /还缺：影响范围轴（blast_radius）/)
  core.recordReview(r, { axis: 'blast_radius', verdict: 'issues', summary: 'src/pay.js:42 的 pending 检查被跳过，可复现重复扣款' }, 't6')
  assert.equal(r.reviews.length, 1)
  assert.match(core.resumeHint(r), /未解决的问题（影响范围轴）.*附加 evidence.*重新评审三轴/)
  assert.match(core.brief(r), /## 最终评审（针对当前 diff）[\s\S]*规格轴：未评审[\s\S]*影响范围轴：有问题.*src\/pay\.js:42/)
  core.recordReview(r, { axis: 'blast_radius', verdict: 'pass', summary: '已补 pending 检查并实跑复现用例' }, 't7')
  assert.match(core.resumeHint(r), /还缺：规格轴（spec）、规范轴（standards）/)
  core.recordReview(r, { axis: 'spec', verdict: 'pass', summary: '符合愿望单' }, 't8')
  core.recordReview(r, { axis: 'standards', verdict: 'pass', summary: '符合仓库约定' }, 't9')
  assert.match(core.resumeHint(r), /三轴评审通过，但这还不是验收.*wish \{action:"accept", id\}/)
  core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, 't10')
  assert.deepEqual(r.reviews, [])
  assert.match(core.resumeHint(r), /整体回归通过、要求都有切片认领了.*还缺：规格轴（spec）、规范轴（standards）、影响范围轴（blast_radius）/)
})

test('任务模式：默认 feature，非法值拒绝，写进愿望单与评审提示', () => {
  const s = core.normalizeOpen(spec({ mode: 'bug' }))
  assert.equal(s.mode, 'bug')
  assert.equal(core.normalizeOpen(spec()).mode, 'feature')
  assert.throws(() => core.normalizeOpen(spec({ mode: 'party' })), /mode 只能是/)
  const r = core.newRecord(s, { id: 'w-00000002', now: 't0' })
  r.phase = 'build'
  core.mergeTickets(r, [{ id: 'T1', title: '复现重复扣款', check: 'npm run pay-test', kind: 'bug' }], 't1')
  core.recordEvidence(r, { ticketId: 'T1', check: 'npm run pay-test', observed: 'ok', pass: true }, 't2')
  core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, 't2b')
  assert.match(core.brief(r), /- 模式：修缺陷/)
  assert.match(core.resumeHint(r), /本单模式「修缺陷」：规格轴确认修的是复现过的根因/)
})

test('项目教训：校验必填、写进愿望单与续做提示', () => {
  assert.throws(() => core.normalizeLesson({ fix: '加断言' }, 't0'), /mistake 必填/)
  assert.throws(() => core.normalizeLesson({ mistake: '又忘了跑测试' }, 't0'), /fix 必填/)
  assert.throws(() => core.normalizeLesson({ mistake: 'x', fix: 'y', evidence: 'z'.repeat(301) }, 't0'), /evidence 300/)
  const l = core.normalizeLesson({ mistake: '改完没跑回归', fix: '把回归命令接进 pretest', evidence: 'package.json:12' }, 't0')
  assert.deepEqual(l, { at: 't0', mistake: '改完没跑回归', fix: '把回归命令接进 pretest', evidence: 'package.json:12' })
  const r = core.newRecord(core.normalizeOpen(spec({ mode: 'bug' })), { id: 'w-00000003', now: 't0' })
  r.phase = 'build'
  assert.match(core.resumeHint(r, [l]), /项目里记着 1 条教训/)
  assert.match(core.lessonBrief([l]), /## 项目教训（防复发）[\s\S]*改完没跑回归 → 把回归命令接进 pretest（证据：package\.json:12）/)
})

test('交接单：带出目标、续做点、切片、最近决策与教训', () => {
  const r = core.newRecord(core.normalizeOpen(spec({ mode: 'refactor' })), { id: 'w-00000004', now: 't0' })
  r.phase = 'build'
  let md = core.handoffDoc(r, [{ at: 't0', mistake: '没跑回归', fix: '接进 pretest' }], 't1')
  assert.match(md, /^# 交接单：订阅收银台/)
  assert.match(md, /模式：重构/)
  assert.match(md, /## 接手先做\n还没有切片：按 wish-flow/)
  core.mergeTickets(r, [{ id: 'T1', title: '抽出计费模块', check: 'npm test', kind: 'refactor' }], 't2')
  core.addNote(r, { ticketId: 'T1', decision: '先钉住行为快照', why: '无测试覆盖', evidence: 'npm test' }, 't3')
  md = core.handoffDoc(r, [{ at: 't0', mistake: '没跑回归', fix: '接进 pretest' }], 't4')
  assert.match(md, /- \[ \] T1 抽出计费模块 — 重构/)
  assert.match(md, /## 最近的决策记录[\s\S]*先钉住行为快照（为什么：无测试覆盖）/)
  assert.match(md, /## 项目教训（防复发）[\s\S]*没跑回归 → 接进 pretest/)
})

test('修订需求会清空旧评审；原样重发切片保留评审，真改动才清', () => {
  const s = core.normalizeOpen(spec())
  const r = core.newRecord(s, { id: 'w-00000005', now: 't0' })
  r.phase = 'build'
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c1' }], 't1')
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'ok', pass: true }, 't2')
  core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, 't2b')
  for (const axis of ['spec', 'standards', 'blast_radius']) core.recordReview(r, { axis, verdict: 'pass', summary: 'ok' }, 't3')
  assert.equal(r.reviews.length, 3)
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c1' }], 't4')
  assert.equal(r.reviews.length, 3, '原样重发不该清评审')
  assert.equal(r.phase, 'verify')
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c2' }], 't5')
  assert.deepEqual(r.reviews, [])
  assert.equal(r.phase, 'build')
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c2' }], 't6')
  assert.equal(r.phase, 'build')
  core.recordEvidence(r, { ticketId: 'T1', check: 'c2', observed: 'ok', pass: true }, 't7')
  core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, 't7b')
  for (const axis of ['spec', 'standards', 'blast_radius']) core.recordReview(r, { axis, verdict: 'pass', summary: 'ok' }, 't8')
  assert.equal(r.reviews.length, 3)
  core.revise(r, core.normalizeOpen(spec({ goal: '新目标' })), 't9')
  assert.deepEqual(r.reviews, [])
  assert.equal(r.phase, 'clarify')
  assert.equal(r.authorization, null)
  assert.equal(r.tickets[0].status, 'done')
})

test('clarify 与 draft 阶段的续做提示也带出项目教训', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000006', now: 't0' })
  const lessons = [{ at: 't0', mistake: '没跑回归', fix: '接进 pretest' }]
  assert.match(core.resumeHint(r, lessons), /先 wish \{action:"next", id\} 问当前最该定的 billing[\s\S]*项目里记着 1 条教训/)
  r.phase = 'draft'
  assert.match(core.resumeHint(r, lessons), /项目里记着 1 条教训/)
})

test('可选加评轴：不强制交付，但记了 issues 同样要修完重评', () => {
  const r = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000007', now: 't0' })
  r.phase = 'build'
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c' }], 't1')
  core.recordEvidence(r, { ticketId: 'T1', check: 'c', observed: 'ok', pass: true }, 't2')
  core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, 't2b')
  core.recordReview(r, { axis: 'adversarial', verdict: 'pass', summary: '没找到反例' }, 't3')
  assert.match(core.resumeHint(r), /还缺：规格轴（spec）、规范轴（standards）、影响范围轴（blast_radius）/)
  assert.match(core.brief(r), /## 最终评审（针对当前 diff）[\s\S]*规格轴：未评审[\s\S]*对抗评审：通过/)
  core.recordReview(r, { axis: 'spec', verdict: 'pass', summary: 'ok' }, 't4')
  core.recordReview(r, { axis: 'standards', verdict: 'pass', summary: 'ok' }, 't4')
  assert.equal(r.reviews.length, 3)
  core.recordReview(r, { axis: 'blast_radius', verdict: 'issues', summary: 'src/pay.js:42 缺 pending 检查' }, 't5')
  assert.deepEqual(r.reviews.map(x => x.axis), ['blast_radius'])
  assert.match(core.resumeHint(r), /未解决的问题（影响范围轴）/)
  core.recordReview(r, { axis: 'blast_radius', verdict: 'pass', summary: '已修并实跑' }, 't6')
  assert.match(core.resumeHint(r), /还缺：规格轴（spec）、规范轴（standards）/)
  assert.throws(() => core.recordReview(r, { axis: 'style', verdict: 'pass', summary: 'x' }, 't7'), /axis 只能是/)
})

const withStories = () => core.normalizeOpen(spec({ stories: ['作为读者，我想先试读再订阅', '作为编辑，我想看到草稿'], testing: ['在 HTTP 接口层断言订阅后返回 201'] }))

test('要求覆盖：生效规则、故事、接缝都要被切片认领；乱写编号、未定规则、不存在的条目一律拒绝', () => {
  const s = withStories()
  const r = core.newRecord(s, { id: 'w-00000010', now: 't0' })
  core.decide(r, 'billing', { index: 0 }, 't1')
  core.assume(r, 'refund', 't2')
  r.phase = 'ready'; r.authorization = { at: 't3', turn: 1 }; r.phase = 'build'
  // 低风险又没定过的 color 不算必须认领的要求
  assert.deepEqual(core.requirements(r).map(x => x.ref), ['rule:billing', 'rule:refund', 'story:1', 'story:2', 'seam:1'])
  assert.deepEqual(core.uncovered(r).map(x => x.ref), ['rule:billing', 'rule:refund', 'story:1', 'story:2', 'seam:1'])
  const bad = (covers, re) => assert.throws(() => core.mergeTickets(r, [{ id: 'TX', title: 'a', check: 'c', covers }], 't4'), re)
  bad(['goal:1'], /不认识的编号/)
  bad(['nongoal:1'], /不认识的编号.*非目标不能认领/)
  bad(['rule:nope'], /不存在的场景/)
  bad(['rule:color'], /还没定的场景/)
  bad(['story:3'], /不存在的用户故事/)
  bad(['seam:0'], /不存在的测试接缝/)
  bad('rule:billing', /需要要求编号数组/)
  assert.equal(r.tickets.length, 0, '校验失败不落盘')
  core.mergeTickets(r, [
    { id: 'T1', title: '能付一年', check: 'c1', covers: ['rule:billing', 'story:1', 'seam:1', 'rule:billing'] },
    { id: 'T2', title: '能退款', check: 'c2', covers: ['rule:refund'] },
  ], 't5')
  assert.deepEqual(r.tickets[0].covers, ['rule:billing', 'story:1', 'seam:1'], '重复的编号去掉')
  assert.deepEqual(core.coverage(r).map(x => [x.ref, x.tickets]), [['rule:billing', ['T1']], ['rule:refund', ['T2']], ['story:1', ['T1']], ['story:2', []], ['seam:1', ['T1']]])
  assert.deepEqual(core.uncovered(r).map(x => x.ref), ['story:2'])
  // 只补 covers、不改 check：已通过状态保留
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'ok', pass: true }, 't6')
  core.mergeTickets(r, [{ id: 'T1', title: '能付一年', check: 'c1', covers: ['rule:billing', 'story:1', 'story:2', 'seam:1'] }], 't7')
  assert.equal(r.tickets[0].status, 'done', '只补 covers 不重开切片')
  assert.equal(r.phase, 'build')
  assert.deepEqual(core.coverage(r).find(x => x.ref === 'rule:refund').tickets, ['T2'], '被还没通过的切片认领也算有落点')
  // 把 T2 的认领撤掉：缺口立刻反映在续做提示里
  core.mergeTickets(r, [{ id: 'T2', title: '能退款', check: 'c2', covers: [] }], 't7a')
  assert.deepEqual(core.uncovered(r).map(x => x.ref), ['rule:refund'])
  assert.match(core.resumeHint(r), /还有 1 条要求没有切片认领：rule:refund/)
  const md = core.brief(r)
  assert.match(md, /## 要求落点[\s\S]*\[x\] rule:billing .* → T1[\s\S]*\[ \] rule:refund .* 还没有切片认领[\s\S]*\[x\] story:2 .* → T1/)
  // 修订掉 refund 场景：它的规则认领被清掉，还在的场景保留；故事与接缝没变，按序号的认领保留
  const revised = core.normalizeOpen(spec({ stories: s.stories, testing: s.testing, cases: [spec().cases[0], spec().cases[2]] }))
  core.revise(r, revised, 't8')
  assert.deepEqual(r.tickets.find(t => t.id === 'T2').covers, [], '场景没了，rule:refund 认领被清掉')
  assert.deepEqual(r.tickets.find(t => t.id === 'T1').covers, ['rule:billing', 'story:1', 'story:2', 'seam:1'])
})

test('验收态：切片全过只是待验收；整体回归、要求覆盖、三轴评审都齐了，还要用户确认暂按建议才能验收', () => {
  const s = core.normalizeOpen(spec({ stories: ['作为读者，我想先试读再订阅'] }))
  const r = core.newRecord(s, { id: 'w-00000011', now: 't0' })
  core.decide(r, 'billing', { index: 0 }, 't1')
  core.assume(r, 'refund', 't2')
  r.phase = 'ready'; r.authorization = { at: 't3', turn: 1 }; r.phase = 'build'
  assert.throws(() => core.acceptWish(r, {}, 't4'), /切片还没全部通过/)
  core.mergeTickets(r, [
    { id: 'T1', title: '能付一年', check: 'c1', covers: ['rule:billing', 'story:1'] },
    { id: 'T2', title: '能退款', check: 'c2', covers: ['rule:refund'] },
  ], 't4')
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'ok', pass: true }, 't5')
  core.recordEvidence(r, { ticketId: 'T2', check: 'c2', observed: 'ok', pass: true }, 't6')
  assert.equal(r.phase, 'verify', '切片全过只是待验收，不是完成')
  // 1) 还没整体回归
  let res = core.acceptWish(r, {}, 't7')
  assert.equal(res.accepted, undefined)
  assert.match(res.blocked[0], /整体检查/)
  assert.match(res.blocked.join(' '), /最终评审还缺：规格轴（spec）、规范轴（standards）、影响范围轴（blast_radius）/)
  // 整体回归失败不算通过
  core.recordEvidence(r, { check: 'npm test', observed: '1 failed', pass: false }, 't8')
  assert.equal(core.finalRegressionFresh(r), false)
  assert.match(core.acceptWish(r, {}, 't9').blocked[0], /整体检查/)
  // 整体回归通过后，差的是评审
  core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, 't10')
  assert.equal(core.finalRegressionFresh(r), true)
  res = core.acceptWish(r, {}, 't11')
  assert.match(res.blocked.join(' '), /最终评审还缺：规格轴（spec）、规范轴（standards）、影响范围轴（blast_radius）/)
  // 评审里发现问题也要挡住验收
  core.recordReview(r, { axis: 'spec', verdict: 'issues', summary: '少做了退款入口' }, 't12')
  res = core.acceptWish(r, {}, 't13')
  assert.match(res.blocked.join(' '), /没解决的问题：规格轴/)
  for (const axis of ['spec', 'standards', 'blast_radius']) core.recordReview(r, { axis, verdict: 'pass', summary: 'ok' }, 't14')
  assert.equal(core.reviewClosed(r), true)
  // 2) 门禁都过了，但还有暂按建议的规则：refund 是假设，color 是低风险没定过的
  res = core.acceptWish(r, {}, 't15')
  assert.equal(res.accepted, undefined)
  assert.deepEqual(res.blocked, [])
  assert.deepEqual(res.assumptions.map(a => [a.caseId, a.kind]), [['refund', 'assumed'], ['color', 'lowRisk']])
  assert.equal(r.phase, 'verify', '没经用户确认不能进入已验收')
  assert.match(core.reviewHint(r), /三轴评审通过，但这还不是验收[\s\S]*confirmAssumptions:true[\s\S]*七天内原路全退/)
  // 3) 用户确认后才验收
  res = core.acceptWish(r, { confirmAssumptions: true, note: '就是我要的', turn: 9 }, 't16')
  assert.equal(res.accepted, true)
  assert.equal(r.phase, 'accepted')
  assert.deepEqual(r.acceptance, { at: 't16', turn: 9, note: '就是我要的' })
  assert.deepEqual(core.acceptWish(r, {}, 't17'), { already: true, acceptance: r.acceptance })
  const md = core.brief(r)
  assert.match(md, /- 阶段：已验收/)
  assert.match(md, /- 用户验收：已验收（t16）：就是我要的/)
  assert.match(core.reviewHint(r), /用户已验收/)
  assert.match(core.resumeHint(r), /用户已验收/)
  assert.throws(() => core.recordReview(r, { axis: 'spec', verdict: 'pass', summary: 'x' }, 't18'), /已验收；要重新评审先记一条新的 evidence/)
})

test('验收后又有新证据：退回待验收，验收记录与旧评审一并作废；只改标题或补 covers 不影响已验收', () => {
  const s = core.normalizeOpen(spec({ stories: ['作为读者，我想先试读再订阅'] }))
  const r = core.newRecord(s, { id: 'w-00000012', now: 't0' })
  r.phase = 'ready'; r.authorization = { at: 't0', turn: 1 }; r.phase = 'build'
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c1', covers: ['story:1'] }], 't1')
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'ok', pass: true }, 't2')
  core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, 't3')
  for (const axis of ['spec', 'standards', 'blast_radius']) core.recordReview(r, { axis, verdict: 'pass', summary: 'ok' }, 't4')
  assert.equal(core.acceptWish(r, { confirmAssumptions: true }, 't5').accepted, true)
  // 只改标题、同样的 covers：仍在已验收
  core.mergeTickets(r, [{ id: 'T1', title: '改个更清楚的标题', check: 'c1', covers: ['story:1'] }], 't6')
  assert.equal(r.phase, 'accepted'); assert.ok(r.acceptance)
  // 记一条新的切片证据（即使是同一切片、同样通过）：退回待验收，验收作废，评审清空
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'ok again', pass: true }, 't7')
  assert.equal(r.phase, 'verify'); assert.equal(r.acceptance, null); assert.deepEqual(r.reviews, [])
  assert.match(core.acceptWish(r, {}, 't8').blocked[0], /整体检查/, '旧的整体回归不再新鲜')
  // 重跑整体回归、重评后能再次验收
  core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, 't9')
  for (const axis of ['spec', 'standards', 'blast_radius']) core.recordReview(r, { axis, verdict: 'pass', summary: 'ok again' }, 't10')
  assert.equal(core.acceptWish(r, { confirmAssumptions: true }, 't11').accepted, true)
  // 已验收后改了切片的检查：切片重开，回实现中，验收与评审作废
  core.mergeTickets(r, [{ id: 'T1', title: '改个更清楚的标题', check: 'c1 --strict', covers: ['story:1'] }], 't12')
  assert.equal(r.phase, 'build'); assert.equal(r.acceptance, null); assert.deepEqual(r.reviews, [])
  assert.equal(r.tickets[0].status, 'todo')
})

test('整体回归必须是最后一条通过的证据；规格修订后旧的整体回归失效，要重新跑', () => {
  const r = core.newRecord(withStories(), { id: 'w-00000013', now: 't0' })
  r.phase = 'ready'; r.authorization = { at: 't0', turn: 1 }; r.phase = 'build'
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c1', covers: ['story:1', 'story:2', 'seam:1'] }], 't1')
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'ok', pass: true }, 't2')
  core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, 't3')
  assert.equal(core.finalRegressionFresh(r), true)
  // 又记了一条切片证据：它成了最后一条，整体回归不再新鲜
  core.recordEvidence(r, { ticketId: 'T1', check: 'c1', observed: 'ok again', pass: true }, 't4')
  assert.equal(core.finalRegressionFresh(r), false)
  assert.throws(() => core.recordReview(r, { axis: 'spec', verdict: 'pass', summary: 'ok' }, 't5'), /还没有在全部切片通过之后跑整体检查/)
  core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, 't6')
  assert.equal(core.finalRegressionFresh(r), true)
  for (const axis of ['spec', 'standards', 'blast_radius']) core.recordReview(r, { axis, verdict: 'pass', summary: 'ok' }, 't6b')
  core.acceptWish(r, { confirmAssumptions: true }, 't7')
  assert.equal(r.phase, 'accepted')
  // 修订：故事从两条改成一条 → story 认领整类作废，seam 认领保留；已验收和旧整体回归都失效
  core.revise(r, core.normalizeOpen(spec({ stories: ['作为读者，我想先试读再订阅'], testing: ['在 HTTP 接口层断言订阅后返回 201'] })), 't8')
  assert.equal(r.phase, 'clarify')
  assert.equal(r.acceptance, null)
  assert.deepEqual(r.specRevision, { at: 't8', evidenceCount: 4 })
  assert.deepEqual(r.tickets[0].covers, ['seam:1'])
  assert.equal(core.finalRegressionFresh(r), false, '修订前跑的整体回归不算数')
  // 重新定稿并授权后切片仍是全过（grant 会置为待验收），但整体回归要按新规格重跑
  r.authorization = { at: 't9', turn: 2 }; r.phase = 'verify'
  // 即便切回待验收，没重跑整体回归就不能评审
  assert.throws(() => core.recordReview(r, { axis: 'spec', verdict: 'pass', summary: 'ok' }, 't10'), /还没有在全部切片通过之后跑整体检查/)
  core.recordEvidence(r, { check: 'npm test', observed: 'all passed after revise', pass: true }, 't11')
  assert.equal(core.finalRegressionFresh(r), true)
  // 故事变了，原来的 story 认领已作废：要按新愿望单重新认领，否则评审仍被挡住
  assert.throws(() => core.recordReview(r, { axis: 'spec', verdict: 'pass', summary: '按修订后的愿望单核对' }, 't12'), /还有 1 条要求没有切片认领：story:1/)
  core.mergeTickets(r, [{ id: 'T1', title: 'a', check: 'c1', covers: ['story:1', 'seam:1'] }], 't13')
  assert.equal(r.phase, 'verify')
  assert.equal(r.tickets[0].status, 'done', '只补认领不重开切片')
  assert.equal(core.finalRegressionFresh(r), true, '补认领不算新证据，整体回归仍有效')
  core.recordReview(r, { axis: 'spec', verdict: 'pass', summary: '按修订后的愿望单核对' }, 't14')
  assert.equal(r.reviews.length, 1)
})

test('野心档：开工前可定，写进愿望单与交接单；10x 以上必须有测试接缝，开工后不再改', () => {
  const r = core.newRecord(withStories(), { id: 'w-00000020', now: 't0' })
  core.decide(r, 'billing', { index: 0 }, 't1')
  r.phase = 'ready'
  const a = core.setAmbition(r, { multiplier: '5x', bigger: '  一个人也能同时照看二十家门店的收银  ', bottleneck: '  每家店的账目核对要人工做  ' }, 't2')
  assert.deepEqual(a, { multiplier: '5x', bigger: '一个人也能同时照看二十家门店的收银', bottleneck: '每家店的账目核对要人工做', at: 't2' })
  assert.equal(r.phase, 'ready', '定档不改变阶段，不等于开工')
  const md = core.brief(r)
  assert.match(md, /## 野心与瓶颈\n- 档位：5 倍 · 做得更多（这一档通常撞的是：协调）\n- 更大的版本：一个人也能同时照看二十家门店的收银\n- 第一个瓶颈：每家店的账目核对要人工做/)
  assert.match(core.handoffDoc(r, [], 't3'), /## 野心与瓶颈[\s\S]*5 倍 · 做得更多/)
  // 校验
  assert.throws(() => core.setAmbition(r, { multiplier: '3x', bigger: 'x', bottleneck: 'y' }, 't4'), /multiplier 只能是/)
  assert.throws(() => core.setAmbition(r, { multiplier: '2x', bigger: '  ', bottleneck: 'y' }, 't4'), /bigger 必填/)
  assert.throws(() => core.setAmbition(r, { multiplier: '2x', bigger: 'x', bottleneck: '  ' }, 't4'), /bottleneck 必填/)
  assert.throws(() => core.setAmbition(r, { multiplier: '2x', bigger: 'x'.repeat(301), bottleneck: 'y' }, 't4'), /bigger 必填/)
  // 2x/5x 不强制测试接缝；没有故事的愿望单也能定
  const plain = core.newRecord(core.normalizeOpen(spec()), { id: 'w-00000021', now: 't0' })
  assert.equal(core.setAmbition(plain, { multiplier: '2x', bigger: '把上线从三个月缩到六周', bottleneck: '手写模板太慢' }, 't1').multiplier, '2x')
  // 10x/100x 不能跳过检查
  assert.throws(() => core.setAmbition(plain, { multiplier: '10x', bigger: '自动处理所有对账', bottleneck: '没有可信的验证' }, 't2'), /10x 的野心不能跳过检查[\s\S]*testing/)
  assert.throws(() => core.setAmbition(plain, { multiplier: '100x', bigger: '换一个问题', bottleneck: '不知道该做什么' }, 't2'), /100x 的野心不能跳过检查/)
  assert.equal(plain.ambition.multiplier, '2x', '被拒绝的档位不覆盖旧档')
  // 有测试接缝就能定 10x
  const high = core.newRecord(withStories(), { id: 'w-00000022', now: 't0' })
  assert.equal(core.setAmbition(high, { multiplier: '10x', bigger: '每家店自己对账，人只看异常', bottleneck: '验证自动对账是否可信' }, 't1').multiplier, '10x')
  // 开工后再改档被拒绝，旧档保留
  high.phase = 'build'
  assert.throws(() => core.setAmbition(high, { multiplier: '100x', bigger: 'x', bottleneck: 'y' }, 't2'), /已经开始实现，不再改野心档/)
  assert.equal(high.ambition.multiplier, '10x')
  // 开工后修订掉测试接缝：评审与验收会被挡住，直到补回接缝或改档前先修订
  high.phase = 'clarify'
  core.revise(high, core.normalizeOpen(spec({ stories: high.stories })), 't3')
  high.phase = 'verify'
  assert.match(core.reviewBlockers(high).join(' '), /野心档是 10x，但愿望单里没有 testing 测试接缝/)
  // 目标变了，旧野心档作废；只改其他内容则保留
  const g = core.newRecord(withStories(), { id: 'w-00000023', now: 't0' })
  core.setAmbition(g, { multiplier: '5x', bigger: '大版本', bottleneck: '协调' }, 't1')
  core.revise(g, core.normalizeOpen(withStories()), 't2')
  assert.equal(g.ambition.multiplier, '5x', '目标没变，野心档保留')
  core.revise(g, core.normalizeOpen({ ...withStories(), goal: '换了目标' }), 't3')
  assert.equal(g.ambition, undefined, '目标变了，旧野心档作废')
})

test('IMPOSSIBLE 清单：校验必填、分类、复测流转与 Markdown 渲染', () => {
  assert.throws(() => core.normalizeImpossible({ tried: 'x', failedCheck: 'y' }, 't0'), /task 必填/)
  assert.throws(() => core.normalizeImpossible({ task: 'x', failedCheck: 'y' }, 't0'), /tried 必填/)
  assert.throws(() => core.normalizeImpossible({ task: 'x', tried: 'y' }, 't0'), /failedCheck 必填/)
  assert.throws(() => core.normalizeImpossible({ task: 'x', tried: 'y', failedCheck: 'z', cause: 'luck' }, 't0'), /cause 只能是/)
  const a = core.normalizeImpossible({ task: '  把整个设计系统迁移到新主题  ', tried: ' 给了 token 表和三个示例组件 ', failedCheck: ' 12 个页面里只改对了 3 个 ', cause: 'spec' }, 't0')
  assert.deepEqual(a, { task: '把整个设计系统迁移到新主题', tried: '给了 token 表和三个示例组件', failedCheck: '12 个页面里只改对了 3 个', cause: 'spec', at: 't0' })
  const b = core.normalizeImpossible({ task: '一次读完 200 个文件并答对跨文件问题', tried: '单次提示塞入全部文件', failedCheck: '漏掉第 150 个文件里的定义' }, 't1')
  const entry = (e, id) => ({ id, ...e, status: 'open', retests: [], updatedAt: e.at })
  const ea = entry(a, 'i-0000000a'), eb = entry(b, 'i-0000000b')
  assert.match(core.impossibleDoc([]), /## 还没做到（0）[\s\S]*（暂无）/)
  assert.throws(() => core.recordImpossibleRetest(ea, { outcome: 'solved', observed: '  ' }, 't2'), /observed 必填/)
  assert.throws(() => core.recordImpossibleRetest(ea, { outcome: 'won', observed: 'x' }, 't2'), /outcome 只能是/)
  assert.throws(() => core.recordImpossibleRetest(ea, { outcome: 'still', observed: 'x'.repeat(2001) }, 't2'), /observed 2000/)
  const r1 = core.recordImpossibleRetest(ea, { outcome: 'still', observed: '新模型还是只改对 5 个' }, 't2')
  assert.deepEqual(r1, { at: 't2', outcome: 'still', observed: '新模型还是只改对 5 个' })
  assert.equal(ea.status, 'open'); assert.equal(ea.updatedAt, 't2')
  const r2 = core.recordImpossibleRetest(ea, { outcome: 'changed', observed: '改对了 9 个，剩下 3 个是同一类' }, 't3')
  assert.equal(r2.outcome, 'changed'); assert.equal(ea.status, 'open')
  const r3 = core.recordImpossibleRetest(ea, { outcome: 'solved', observed: '补了逐页截图对照后 12 个全部对' }, 't4')
  assert.equal(r3.outcome, 'solved'); assert.equal(ea.status, 'solved'); assert.equal(ea.solvedAt, 't4')
  assert.equal(ea.retests.length, 3)
  assert.throws(() => core.recordImpossibleRetest(ea, { outcome: 'still' }, 't5'), /已经标记为做到/)
  const doc = core.impossibleDoc([ea, eb])
  assert.match(doc, /## 还没做到（1）[\s\S]*### i-0000000b · 一次读完 200 个文件并答对跨文件问题/)
  assert.match(doc, /## 已经做到（1）[\s\S]*### i-0000000a · 把整个设计系统迁移到新主题[\s\S]*原因：目标没说清[\s\S]*复测（t2）：仍没做到 — 新模型还是只改对 5 个[\s\S]*复测（t4）：做到了 — 补了逐页截图对照后 12 个全部对/)
  // 原因只记录已给的；没给 cause 的条目不写原因
  const openSection = doc.split('## 已经做到')[0]
  assert.equal(openSection.includes('原因：'), false)
})

test('IMPOSSIBLE 清单落盘：坏文件改名留底，复测与截断都写回 JSON 和 Markdown', async () => {
  const { default: fs } = await import('node:fs')
  const { default: os } = await import('node:os')
  const { default: path } = await import('node:path')
    const store = await import('../lib/store.js')
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-impossible-'))
  assert.deepEqual(store.loadImpossible(cwd), [])
  const e = store.addImpossible(cwd, core.normalizeImpossible({ task: '跨文件问答', tried: '一次塞入全部文件', failedCheck: '漏掉定义', cause: 'model' }, 't0'))
  assert.match(e.id, /^i-[a-f0-9]{8}$/)
  assert.equal(e.status, 'open'); assert.deepEqual(e.retests, [])
  assert.equal(store.loadImpossible(cwd).length, 1)
  assert.match(fs.readFileSync(path.join(cwd, '.wish', 'IMPOSSIBLE.md'), 'utf8'), /## 还没做到（1）[\s\S]*跨文件问答/)
  const updated = store.retestImpossible(cwd, e.id, { outcome: 'still', observed: '还是漏' }, 't1')
  assert.equal(updated.retests.length, 1)
  assert.throws(() => store.retestImpossible(cwd, 'i-ffffffff', { outcome: 'still' }, 't2'), /没有这个条目：i-ffffffff/)
  assert.throws(() => store.retestImpossible(cwd, 'nope', { outcome: 'still' }, 't2'), /没有这个条目编号/)
  // 坏文件：先留底再开新文件
  const file = path.join(cwd, '.wish', 'impossible.json')
  fs.writeFileSync(file, '{broken', 'utf8')
  assert.deepEqual(store.loadImpossible(cwd), [])
  const e2 = store.addImpossible(cwd, core.normalizeImpossible({ task: '新任务', tried: 'x', failedCheck: 'y' }, 't3'))
  assert.ok(fs.readdirSync(path.join(cwd, '.wish')).some(n => n.startsWith('impossible.json.corrupt-')))
  assert.deepEqual(store.loadImpossible(cwd).map(x => x.id), [e2.id])
  // 数组里的坏条目跳过，不让一条坏数据卡死读取
  fs.writeFileSync(file, JSON.stringify([{ id: 'i-0000000a', task: 'ok', tried: 't', failedCheck: 'f' }, { id: 'bad' }, null, { id: 'i-0000000b', task: 5, tried: 't', failedCheck: 'f' }]), 'utf8')
  assert.deepEqual(store.loadImpossible(cwd).map(x => x.id), ['i-0000000a'])
})
