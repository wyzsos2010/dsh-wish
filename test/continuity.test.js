// 任务连续性（flow start/continue/close、revise 单项复问、saved:false 诚实提示）。用假 ctx，不依赖 DSH 运行时。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'
import { parseFlow, createDecisionStore } from '../lib/continuity.js'

function harness(config = {}) {
  const state = { queue: [], asked: [] }
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-cont-'))
  let tool
  apply({
    systemPrompt: { section: () => {} },
    get: (k) => k === 'workingDirectory' ? { get: () => cwd } : undefined,
    userQuestions: { ask: async (req) => { state.asked.push(req); return { answers: state.queue.shift() ?? [] } } },
    tools: { register: (t) => { tool = t } },
  }, config)
  const session = { id: 's-cont-' + path.basename(cwd), snapshotEvents: () => [{ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '使用dsh-wish：许愿做一个订阅收银台' }] }, seq: 7 }] }
  const exec = { agent: { session }, signal: new AbortController().signal }
  return { state, cwd, session, call: (args) => tool.execute(args, exec), exec }
}

const cases = [
  { id: 'billing', question: '多久扣一次？', risk: 2, options: [{ label: '按年付', rule: '一次扣一年' }, { label: '按月付', rule: '每月扣一次' }], outcomes: [0, 1] },
  { id: 'refund', question: '能退款吗？', risk: 1, options: [{ label: '七天无理由', rule: '七天内原路全退' }, { label: '不退', rule: '付款后不退' }], outcomes: [1, 0] },
]
const wish = { title: '订阅收银台', wish: '做个收银台', goal: '让用户能付费订阅', plans: [{ name: '全留' }, { name: '精选' }], cases }
const LATER = '暂时拿不准，先按你的建议'
const readRecord = (cwd, id) => JSON.parse(fs.readFileSync(path.join(cwd, '.wish', id, 'wish.json'), 'utf8'))

test('parseFlow：合法形状放行，多余字段/坏编号/坏 revise 拒绝', () => {
  assert.equal(parseFlow(undefined), null)
  assert.deepEqual(parseFlow({ action: 'start' }), { action: 'start' })
  const id = '00000000-0000-4000-8000-000000000001'
  assert.equal(parseFlow({ action: 'continue', taskId: id, revise: 'billing' }).revise, 'billing')
  assert.equal(parseFlow({ action: 'close', taskId: id }).action, 'close')
  assert.throws(() => parseFlow({ action: 'jump' }), /任务选项无效/)
  assert.throws(() => parseFlow('start'), /任务选项无效/)
  assert.throws(() => parseFlow({ action: 'start', taskId: id }), /不认识的内容/)
  assert.throws(() => parseFlow({ action: 'continue', taskId: 'nope' }), /找不到对应的任务/)
  assert.throws(() => parseFlow({ action: 'continue', taskId: id, revise: 'Bad-Id' }), /只指定一个要改的决定/)
})

test('createDecisionStore：上限、覆盖、关闭与会话隔离', () => {
  const store = createDecisionStore()
  const s1 = {}, s2 = {}
  const full = 'x'.repeat(80)
  assert.equal(store.open(s1, '目标', 'x'.repeat(81)), null, '标签超过 80 字不建任务')
  const tasks = [1, 2, 3, 4].map(i => store.open(s1, '目标' + i, '按年付'))
  assert.ok(tasks.every(Boolean))
  assert.equal(store.open(s1, '目标5', '按年付'), null, '同一会话最多 4 个任务')
  const t = tasks[0]
  assert.equal(store.save(t, 'c0', full), true)
  for (let i = 1; i < 8; i++) assert.equal(store.save(t, 'c' + i, '选项'), true)
  assert.equal(store.save(t, 'c8', '选项'), false, '最多 8 个决定')
  assert.equal(store.save(t, 'c0', '改掉'), true, '已有场景可以覆盖，不占新名额')
  assert.equal(store.save(t, 'c0', 'y'.repeat(81)), false)
  assert.equal(store.get(s2, t.id), undefined, '按 session 对象隔离')
  assert.equal(store.view(t).choices.find(c => c.id === 'c0').label, '改掉')
  assert.equal(store.close(s2, t.id), false)
  assert.equal(store.close(s1, t.id), true)
  assert.equal(store.get(s1, t.id), undefined)
})

test('flow start → continue 记住已选、revise 只复问一项、close 收尾、授权不变', async () => {
  const h = harness()
  assert.equal((await h.call({ action: 'open', ...wish, flow: { action: 'jump' } })).status, 'error')
  assert.match((await h.call({ action: 'open', ...wish, flow: { action: 'start', taskId: 'x' } })).message, /不认识的内容/)

  h.state.queue.push([{ id: 'billing', selected: ['按年付'] }])
  const opened = await h.call({ action: 'open', ...wish, flow: { action: 'start' } })
  assert.equal(opened.status, 'decided')
  assert.equal(opened.continuity.saved, true)
  const taskId = opened.continuity.taskId
  assert.match(taskId, /^[a-f0-9-]{36}$/)
  assert.deepEqual(opened.continuity.choices, [{ id: 'billing', label: '按年付' }])
  const id = opened.id

  // continue：同样目标，已答的 billing 不再问，直接问 refund；用户自写规则照记
  h.state.queue.push([{ id: 'refund', selected: [], custom: '按季度扣，随时可退' }])
  const second = await h.call({ action: 'next', id, flow: { action: 'continue', taskId } })
  assert.equal(second.caseId, 'refund')
  assert.equal(second.continuity.saved, true)
  assert.deepEqual(second.continuity.choices.map(c => c.id), ['billing', 'refund'])

  // revise：只复问 billing，refund 的决定保留
  h.state.queue.push([{ id: 'billing', selected: ['按月付'] }])
  const revised = await h.call({ action: 'next', id, flow: { action: 'continue', taskId, revise: 'billing' } })
  assert.equal(revised.caseId, 'billing')
  assert.equal(revised.continuity.choices.find(c => c.id === 'billing').label, '按月付')
  assert.equal(revised.continuity.choices.find(c => c.id === 'refund').label, '按季度扣，随时可退')
  let rec = readRecord(h.cwd, id)
  assert.equal(rec.decisions.find(d => d.caseId === 'billing').rule, '每月扣一次')
  assert.equal(rec.decisions.find(d => d.caseId === 'refund').rule, '按季度扣，随时可退')

  // revise 后选“拿不准”：旧决定作废，只记假设，并从任务选择里移除
  h.state.queue.push([{ id: 'refund', selected: [LATER] }])
  const unsure = await h.call({ action: 'next', id, flow: { action: 'continue', taskId, revise: 'refund' } })
  assert.equal(unsure.status, 'deferred')
  assert.deepEqual(unsure.continuity.choices.map(c => c.id), ['billing'])
  rec = readRecord(h.cwd, id)
  assert.equal(rec.decisions.some(d => d.caseId === 'refund'), false)
  assert.equal(rec.assumptions.some(a => a.caseId === 'refund'), true)

  // 已经不算已选的那一项，revise 找不到
  const missing = await h.call({ action: 'next', id, flow: { action: 'continue', taskId, revise: 'refund' } })
  assert.equal(missing.status, 'deferred')
  assert.match(missing.reason, /没有找到要改的那一项/)
  assert.equal(missing.authorized, false)

  // 目标不同的愿望单不接续旧选择
  const other = await h.call({ action: 'open', ...wish, goal: '完全不同的目标', flow: { action: 'continue', taskId } })
  assert.equal(other.status, 'deferred')
  assert.match(other.reason, /没有找到这件事/)

  // close：只收尾任务记忆，不结束愿望单，不授予授权
  const closed = await h.call({ action: 'next', id, flow: { action: 'close', taskId } })
  assert.equal(closed.status, 'closed')
  assert.equal(closed.authorized, false)
  rec = readRecord(h.cwd, id)
  assert.notEqual(rec.phase, 'closed')
  assert.equal(rec.authorization, null)
  const after = await h.call({ action: 'next', id, flow: { action: 'continue', taskId } })
  assert.equal(after.status, 'deferred')
  assert.match(after.reason, /没有找到这件事/)
  // 三次真实弹卡：open billing、continue refund、revise billing、revise refund 共 4 次；被挡下的调用不弹卡
  assert.deepEqual(h.state.asked.map(r => r.questions[0].id), ['billing', 'refund', 'billing', 'refund'])
})

test('拿不准不建任务；label 超 80 字如实返回 saved:false；config.continuity=false 时带 flow 直接停', async () => {
  const h = harness()
  h.state.queue.push([{ id: 'billing', selected: [LATER] }])
  const unsure = await h.call({ action: 'open', ...wish, flow: { action: 'start' } })
  assert.equal(unsure.status, 'deferred')
  assert.equal(unsure.continuity, undefined, '没有实际选定就不建任务')

  const long = '按季度扣除费用，并且随时可以申请全额退款，不需要任何理由'.repeat(3)
  assert.ok(long.length > 80)
  const h2 = harness()
  h2.state.queue.push([{ id: 'billing', selected: [], custom: long }])
  const big = await h2.call({ action: 'open', ...wish, flow: { action: 'start' } })
  assert.equal(big.status, 'reframed')
  assert.equal(big.continuity.saved, false)
  assert.equal(big.continuity.taskId, undefined)
  assert.match(big.next, /没有记住这次的选择/)
  assert.match(big.next, /下次可能要你再说一遍/)
  assert.equal(readRecord(h2.cwd, big.id).decisions.find(d => d.caseId === 'billing').custom, true)

  const h3 = harness({ continuity: false })
  const off = await h3.call({ action: 'open', ...wish, flow: { action: 'start' } })
  assert.equal(off.status, 'deferred')
  assert.match(off.reason, /这次不保留已选的内容/)
  assert.equal(h3.state.asked.length, 0, '关闭连续性时不弹卡')
})
