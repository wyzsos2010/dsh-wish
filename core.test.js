import test from 'node:test'
import assert from 'node:assert/strict'
import * as core from './core.js'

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
  core.mergeTickets(r, [{ id: 'T1', title: '能付一年', check: 'npm test' }], 't3')
  r.phase = 'build'
  core.recordEvidence(r, { ticketId: 'T1', check: 'npm test', observed: 'ok 3 passed', pass: true }, 't4')
  const md = core.brief(r)
  assert.match(md, /已拍板的规则[\s\S]*「按年付」：一次扣一年/)
  assert.match(md, /暂按建议[\s\S]*七天内原路全退/)
  assert.match(md, /- \[x\] T1 能付一年/)
  assert.match(md, /实际：ok 3 passed/)
  assert.match(md, /已完成/)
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
  assert.equal(r.phase, 'done')
})
