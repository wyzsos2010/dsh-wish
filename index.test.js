// 用假 ctx 跑完整许愿流程，不依赖 DSH 运行时。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from './index.js'

const answers = [
  [{ id: 'billing', selected: ['按年付'] }],
  [{ id: 'refund', selected: [], custom: '按季度扣，随时可退' }],
  [{ id: 'billing', selected: ['暂时拿不准，先按你的建议'] }],
]
const asked = []
let tool, skill, prompt
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-test-'))
apply({
  systemPrompt: { context: (c) => { prompt = c } },
  get: (k) => k === 'skills' ? { register: (s) => { skill = s } } : k === 'workingDirectory' ? { get: () => cwd } : undefined,
  userQuestions: { ask: async (req) => { asked.push(req); return { answers: answers.shift() ?? [] } } },
  tools: { register: (t) => { tool = t } },
})
const session = { snapshotEvents: () => [{ type: 'user/message', data: { source: { kind: 'user' } }, seq: 7 }, { type: 'user/message', data: { source: { kind: 'runtime-context' } }, seq: 8 }] }
const exec = { agent: { session }, signal: new AbortController().signal }
const call = (args, e = exec) => tool.execute(args, e)
const cases = [
  { id: 'billing', question: '用户点付款，多久扣一次钱？', risk: 2, options: [{ label: '按年付', rule: '一次扣一年', preview: '一年 ¥99' }, { label: '按月付', rule: '每月扣一次' }], outcomes: [0, 1] },
  { id: 'refund', question: '付款第二天想退款怎么办？', risk: 1, options: [{ label: '七天无理由', rule: '七天内原路全退' }, { label: '不退', rule: '付款后不退' }], outcomes: [1, 0] },
  { id: 'color', question: '按钮颜色？', risk: 0, options: [{ label: '蓝', rule: '蓝色' }, { label: '黑', rule: '黑色' }], outcomes: [0, 1] },
]
const wish = { title: '订阅收银台', wish: '做个能收钱的收银台', goal: '让用户能付费订阅', plans: [{ name: '全留' }, { name: '精选' }], cases }
let id

test('注册了提示、技能和工具', () => {
  assert.equal(prompt.name, 'wish:guide')
  assert.equal(skill.name, 'wish-flow')
  assert.match(skill.content, /许愿式实现/)
  assert.equal(tool.name, 'wish')
  assert.equal(tool.output.render({}, { ok: 1 })[0].text, '{"ok":1}')
})

test('open 弹最高优先的一题并记下选择', async () => {
  const r = await call({ action: 'open', ...wish })
  id = r.id
  assert.match(id, /^w-[a-f0-9]{8}$/)
  assert.equal(r.status, 'decided')
  assert.equal(r.caseId, 'billing')
  assert.equal(r.rule, '一次扣一年')
  assert.equal(r.remaining, 1)
  assert.deepEqual(asked[0].questions[0].options.map(o => o.label), ['按年付', '按月付', '暂时拿不准，先按你的建议'])
  assert.equal(asked[0].questions[0].options[0].description, '一年 ¥99')
  assert.ok(fs.existsSync(path.join(cwd, '.wish', id, 'wish.json')))
})

test('用户自己写的补充成为规则', async () => {
  const r = await call({ action: 'next', id })
  assert.equal(r.status, 'reframed')
  assert.equal(r.rule, '按季度扣，随时可退')
  assert.equal(r.remaining, 0)
})

test('ready 写愿望单，未授权前不能记证据', async () => {
  const blocked = await call({ action: 'evidence', id, check: 'x', observed: 'y', pass: true })
  assert.equal(blocked.status, 'error')
  const r = await call({ action: 'ready', id })
  assert.equal(r.status, 'ready')
  assert.match(r.brief, /「按年付」：一次扣一年/)
  assert.match(r.brief, /按季度扣，随时可退/)
  assert.match(r.brief, /主按钮蓝色|蓝色/) // risk 0 场景按 options[0] 记为默认
  assert.ok(fs.existsSync(path.join(cwd, r.file)))
})

test('authorize → tickets → evidence → done', async () => {
  let r = await call({ action: 'authorize', id })
  assert.equal(r.phase, 'build')
  r = await call({ action: 'tickets', id, tickets: [{ id: 'T1', title: '能付一年', check: 'npm test' }, { id: 'T2', title: '能退款', check: 'npm run refund-test' }] })
  assert.equal(r.tickets.length, 2)
  r = await call({ action: 'evidence', id, ticketId: 'T1', check: 'npm test', observed: '3 passed', pass: true })
  assert.deepEqual(r.progress, { done: 1, total: 2 })
  r = await call({ action: 'evidence', id, ticketId: 'T2', check: 'npm run refund-test', observed: '1 failed', pass: false })
  assert.equal(r.phase, 'build')
  r = await call({ action: 'evidence', id, ticketId: 'T2', check: 'npm run refund-test', observed: '1 passed', pass: true })
  assert.equal(r.phase, 'done')
  const md = fs.readFileSync(path.join(cwd, '.wish', id, 'WISH.md'), 'utf8')
  assert.match(md, /- \[x\] T1 能付一年/)
  assert.match(md, /1 failed/)
  assert.match(md, /已完成/)
})

test('status 列表与详情，重启后从磁盘读回', async () => {
  const list = await call({ action: 'status' })
  assert.equal(list.wishes[0].id, id)
  assert.equal(list.wishes[0].phase, 'done')
  const d = await call({ action: 'status', id })
  assert.equal(d.evidence.length, 3)
  assert.equal(d.decisions.length, 2)
})

test('修订回到澄清：失效的选项重问，用户拿不准记为假设，旧授权作废但切片保留', async () => {
  // billing 的选项改名 → 旧决定失效并重问；refund 是用户自己写的规则 → 保留
  const r = await call({ action: 'open', id, ...wish, cases: [{ ...cases[0], options: [{ label: '年付', rule: '一次扣一年' }, cases[0].options[1]] }, cases[1]] })
  assert.equal(r.status, 'deferred')
  assert.equal(r.rule, '一次扣一年')
  const st = await call({ action: 'status', id })
  assert.equal(st.phase, 'clarify')
  assert.equal(st.authorization, null)
  assert.equal(st.tickets.length, 2)
  assert.equal(st.decisions.length, 1)
  assert.equal(st.decisions[0].rule, '按季度扣，随时可退')
  assert.equal(st.assumptions[0].rule, '一次扣一年')
  assert.equal(st.remaining.length, 0)
})

test('没有用户通道或回答不明确时不记选择', async () => {
  const r = await call({ action: 'open', ...wish, cases: [cases[0]] }, { signal: exec.signal })
  assert.equal(r.status, 'no_user_channel')
  const r2 = await call({ action: 'open', ...wish, cases: [cases[0]] })
  assert.equal(r2.status, 'unanswered')
  assert.equal((await call({ action: 'status', id: r2.id })).decisions.length, 0)
})

test('作废后不再接受操作', async () => {
  const r = await call({ action: 'open', ...wish, cases: [] })
  assert.equal(r.status, 'clear')
  await call({ action: 'close', id: r.id })
  assert.equal((await call({ action: 'ready', id: r.id })).status, 'error')
})
