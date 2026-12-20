// 看板视图模型与只读路由的自检，不依赖 DSH 运行时。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as core from './core.js'
import * as store from './store.js'
import { apply } from './index.js'

const spec = core.normalizeOpen({
  title: '订阅收银台', wish: '做个能收钱的收银台，先能收钱就行', goal: '让用户能付费订阅',
  plans: [{ name: '全留', summary: '所有方案都做' }, { name: '精选', summary: '只做最稳的' }],
  cases: [
    { id: 'billing', question: '多久扣一次钱？', risk: 2, options: [{ label: '按年付', rule: '一次扣一年' }, { label: '按月付', rule: '每月扣一次' }], outcomes: [1, 0] },
    { id: 'refund', question: '第二天想退款怎么办？', risk: 1, options: [{ label: '七天无理由', rule: '七天内原路全退' }, { label: '不退', rule: '付款后不退' }], outcomes: [1, 0] },
    { id: 'color', question: '按钮颜色？', risk: 0, options: [{ label: '蓝', rule: '蓝色' }, { label: '黑', rule: '黑色' }], outcomes: [0, 1] },
  ],
})
const t0 = '2026-12-19T10:00:00.000Z'

test('看板：澄清阶段只列要定的场景，还没开工', () => {
  const r = core.newRecord(spec, { id: 'w-1', now: t0 })
  core.decide(r, 'billing', { index: 0 }, t0)
  const b = core.board(r)
  assert.equal(b.phaseLabel, '澄清中')
  assert.equal(b.modeLabel, '新功能')
  assert.equal(b.started, false)
  assert.deepEqual(b.cases.map(c => [c.id, c.status, c.label]), [['billing', 'decided', '按年付'], ['refund', 'open', '']])
  assert.deepEqual(b.stages.map(s => [s.key, s.state]), [['clarify', 'active'], ['ready', 'todo'], ['authorize', 'todo'], ['build', 'todo'], ['review', 'todo'], ['deliver', 'todo']])
  core.assume(r, 'refund', t0)
  const b2 = core.board(r)
  assert.equal(b2.cases.find(c => c.id === 'refund').status, 'assumed')
  assert.deepEqual(b2.stages.slice(0, 3).map(s => s.state), ['done', 'active', 'todo'])
})

test('看板：切片前沿、证据、连续失败与评审进度', () => {
  const r = core.newRecord(spec, { id: 'w-2', now: t0 })
  r.phase = 'ready'; r.authorization = { at: t0, turn: 7 }
  r.phase = 'build'
  core.mergeTickets(r, [
    { id: 'A', title: '能登录', check: 'node login.test.js', kind: 'feature' },
    { id: 'B', title: '能扣款', check: 'node pay.test.js', kind: 'bug', blockedBy: ['A'], safety: '只打沙箱' },
  ], t0)
  let b = core.board(r)
  assert.equal(b.started, true)
  assert.equal(b.authorizedAt, t0)
  assert.deepEqual(b.tickets.map(t => [t.id, t.ready, t.waiting]), [['A', true, []], ['B', false, ['A']]])
  assert.deepEqual(b.stages.slice(0, 4).map(s => s.state), ['done', 'done', 'done', 'active'])

  core.recordEvidence(r, { ticketId: 'A', check: 'node login.test.js', observed: 'ok 3 passed', pass: true }, t0)
  b = core.board(r)
  assert.deepEqual(b.progress, { done: 1, total: 2 })
  assert.deepEqual(b.tickets.map(t => [t.id, t.ready, t.waiting]), [['A', false, []], ['B', true, []]])
  assert.equal(b.tickets[0].evidence.observed, 'ok 3 passed')

  core.recordEvidence(r, { ticketId: 'A', check: 'node login.test.js', observed: 'fail one', pass: false }, t0)
  core.recordEvidence(r, { ticketId: 'A', check: 'node login.test.js', observed: 'fail two', pass: false }, t0)
  b = core.board(r)
  assert.equal(b.progress.done, 0)
  assert.equal(b.tickets[0].stalled, true)
  assert.equal(b.tickets[0].failures, 2)
  assert.equal(b.tickets[0].ready, false)
  assert.equal(b.tickets[1].ready, false)

  core.recordEvidence(r, { ticketId: 'A', check: 'node login.test.js', observed: 'ok', pass: true }, t0)
  core.recordEvidence(r, { ticketId: 'B', check: 'node pay.test.js', observed: 'ok', pass: true }, t0)
  b = core.board(r)
  assert.equal(b.phase, 'verify')
  assert.equal(b.phaseLabel, '待验收')
  assert.equal(b.reviewMissing, 3)
  assert.deepEqual(b.stages.slice(4).map(s => s.state), ['active', 'todo'])

  core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, t0)
  core.recordReview(r, { axis: 'spec', verdict: 'issues', summary: '按钮颜色做成了黑色，愿望单没要求改' }, t0)
  b = core.board(r)
  assert.equal(b.reviewIssues, 1)
  assert.equal(b.reviewMissing, 2)
  assert.equal(b.reviews.find(x => x.axis === 'spec').verdict, 'issues')
  assert.equal(b.stages.slice(4).map(s => s.state).join(), 'active,todo')

  for (const axis of ['spec', 'standards', 'blast_radius']) core.recordReview(r, { axis, verdict: 'pass', summary: '对照过，没问题' }, t0)
  b = core.board(r, [{ at: t0, mistake: '忘了跑回归', fix: '测试里加一条' }])
  assert.equal(b.reviewIssues, 0)
  assert.equal(b.reviewMissing, 0)
  assert.deepEqual(b.stages.slice(4).map(s => s.state), ['done', 'active'], '评审过了但用户还没验收，停在验收交付')
  assert.equal(b.lessons.length, 1)

  const acc = core.acceptWish(r, { confirmAssumptions: true, note: '验收通过' }, t0)
  assert.equal(acc.accepted, true)
  b = core.board(r)
  assert.equal(b.phase, 'accepted')
  assert.equal(b.phaseLabel, '已验收')
  assert.equal(b.acceptedAt, t0)
  assert.deepEqual(b.stages.slice(4).map(s => s.state), ['done', 'done'])

  core.recordEvidence(r, { ticketId: 'B', check: 'node pay.test.js', observed: 'ok again', pass: true }, t0)
  b = core.board(r)
  assert.equal(b.phase, 'verify', '已验收后又有新证据，退回待验收')
  assert.equal(b.acceptedAt, null)
  assert.equal(b.reviewMissing, 3, '新证据清空旧评审')
})

// 假宿主：两个路由按 path 收进 routes；会话 cwd 由 map 决定，prompt 由 controller 记录。
function mountHost({ cwd, empty, controller }) {
  const routes = {}
  let tool
  const ctx = {
    systemPrompt: { context() {} },
    get: (k) => k === 'skills' ? { register() {} } : k === 'workingDirectory' ? { get: (s) => s.cwd } : k === 'sessions' ? { get: (id) => id === 's1' ? { id, cwd, snapshotEvents: () => [{ type: 'user/message', data: { source: { kind: 'user' } }, seq: 12 }] } : id === 's2' ? { id, cwd: empty } : undefined } : k === 'sessionController' ? controller : undefined,
    tools: { register(t) { tool = t } },
    userQuestions: { ask: async () => ({ answers: [] }) },
    inject: (deps, cb) => {
      assert.deepEqual(deps, ['connection'])
      cb({ effect: (fn) => { const entry = fn(); routes[entry.path] = entry }, connection: { fetch: { register: (entry) => entry } } })
    },
  }
  apply(ctx)
  assert.equal(tool.name, 'wish')
  assert.deepEqual(Object.keys(routes).sort(), ['/api/wish/authorize', '/api/wish/board'])
  assert.deepEqual(routes['/api/wish/board'].methods, ['GET'])
  assert.deepEqual(routes['/api/wish/authorize'].methods, ['POST'])
  const get = (q) => routes['/api/wish/board'].fetch(new Request('http://127.0.0.1/api/wish/board' + q))
  const post = (body) => routes['/api/wish/authorize'].fetch(new Request('http://127.0.0.1/api/wish/authorize', { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) }))
  return { get, post }
}

test('看板路由：只读、按会话取项目目录、无活跃愿望单返回 null', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-board-'))
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-empty-'))
  const r = core.newRecord(spec, { id: 'w-c0ffee01', now: t0 })
  r.phase = 'ready'
  store.save(cwd, r)
  const { get } = mountHost({ cwd, empty })
  let res = await get('')
  assert.equal(res.status, 400)
  res = await get('?sessionId=nope')
  assert.equal(res.status, 404)
  assert.equal((await res.json()).ok, false)
  res = await get('?sessionId=s2')
  assert.deepEqual(await res.json(), { ok: true, board: null })
  res = await get('?sessionId=s1')
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.board.id, 'w-c0ffee01')
  assert.equal(body.board.phaseLabel, '愿望单已定稿，等用户说开始做')
  assert.equal('next' in body.board, false, '不把模型续做提示带给界面')

  const closed = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-closed-'))
  const c = core.newRecord(spec, { id: 'w-c105ed00', now: t0 })
  c.phase = 'closed'
  store.save(closed, c)
  const h2 = mountHost({ cwd: closed, empty })
  assert.deepEqual(await (await h2.get('?sessionId=s1')).json(), { ok: true, board: null }, '只有作废的愿望单时不出控件')
})

test('开始做：记授权并让模型接着干，重复点击不再发消息', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-auth-'))
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-auth-empty-'))
  const r = core.newRecord(spec, { id: 'w-a11ce001', now: t0 })
  r.phase = 'ready'
  store.save(cwd, r)
  const prompts = []
  const controller = { prompt: async (req) => { prompts.push(req); return { accepted: true } } }
  const { get, post } = mountHost({ cwd, empty, controller })

  let res = await post({ sessionId: 's1' })
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.authorized, true)
  assert.equal(body.phase, 'build')
  const saved = store.load(cwd, 'w-a11ce001')
  assert.equal(saved.phase, 'build')
  assert.equal(saved.authorization.turn, 12)
  assert.ok(saved.authorization.at)
  assert.equal(prompts.length, 1)
  assert.equal(prompts[0].sessionId, 's1')
  assert.equal(prompts[0].mode, 'queue')
  assert.deepEqual(prompts[0].content, [{ type: 'text', text: '开始做。' }])
  assert.match(prompts[0].requestId, /^wish-ui-/)
  assert.equal((await (await get('?sessionId=s1')).json()).board.phase, 'build')

  res = await post({ sessionId: 's1' })
  assert.equal((await res.json()).already, true)
  assert.equal(prompts.length, 1, '已授权后再点不重复催模型')
})

test('开始做：未定稿不授权；没模型通道不落授权；模型拒收时保留授权并说清楚', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-deny-'))
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-deny-empty-'))
  const r = core.newRecord(spec, { id: 'w-d0c00001', now: t0 })
  store.save(cwd, r)
  let prompts = 0
  let mode = 'ok'
  const controller = { prompt: async () => { prompts++; if (mode === 'boom') throw Error('agent disposed'); return { accepted: true } } }
  const { post } = mountHost({ cwd, empty, controller })

  assert.equal((await post({ sessionId: 's1' })).status, 409, '澄清中不能开始')
  assert.equal(store.load(cwd, 'w-d0c00001').authorization, null)
  assert.equal(prompts, 0)

  assert.equal((await post('not json')).status, 400)
  assert.equal((await post({})).status, 400)
  assert.equal((await post({ sessionId: 'nope' })).status, 404)
  assert.equal((await post({ sessionId: 's2' })).status, 409, '没有愿望单')

  const ready = store.load(cwd, 'w-d0c00001')
  ready.phase = 'ready'
  store.save(cwd, ready)
  const h2 = mountHost({ cwd, empty })
  let res = await h2.post({ sessionId: 's1' })
  assert.equal(res.status, 503)
  assert.equal(store.load(cwd, 'w-d0c00001').phase, 'ready', '没法通知模型时不动授权')
  assert.equal(store.load(cwd, 'w-d0c00001').authorization, null)

  mode = 'boom'
  res = await post({ sessionId: 's1' })
  assert.equal(res.status, 502)
  const body = await res.json()
  assert.equal(body.ok, false)
  assert.equal(body.authorized, true)
  assert.match(body.error, /已记下开工授权.*agent disposed/)
  const after = store.load(cwd, 'w-d0c00001')
  assert.equal(after.phase, 'build', '授权已生效，不因通知失败回滚')
  assert.ok(after.authorization.at)
  assert.equal(prompts, 1)
})

test('旧版记录里写成 done 的阶段，读进来按待验收对待，磁盘文件不被偷偷改写', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-legacy-'))
  const r = core.newRecord(spec, { id: 'w-0d000001', now: t0 })
  r.phase = 'done'
  store.save(cwd, r)
  const loaded = store.load(cwd, 'w-0d000001')
  assert.equal(loaded.phase, 'verify')
  assert.equal(JSON.parse(fs.readFileSync(path.join(cwd, '.wish', 'w-0d000001', 'wish.json'), 'utf8')).phase, 'done', 'load 不写盘')
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-legacy-empty-'))
  const { get } = mountHost({ cwd, empty })
  const body = await (await get('?sessionId=s1')).json()
  assert.equal(body.board.phase, 'verify')
  assert.equal(body.board.phaseLabel, '待验收')
})
