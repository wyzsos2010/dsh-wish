// 看板视图模型与只读路由的自检，不依赖 DSH 运行时。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as core from '../lib/core.js'
import * as store from '../lib/store.js'
import { apply } from '../index.js'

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
function mountHost({ cwd, empty, controller, shared }) {
  const routes = {}
  let tool
  const ctx = {
    systemPrompt: { context() {} },
    get: (k) => k === 'skills' ? { register() {} } : k === 'workingDirectory' ? { get: (s) => s.cwd } : k === 'sessions' ? { get: (id) => id === 's1' ? { id, cwd, snapshotEvents: () => [{ type: 'user/message', data: { source: { kind: 'user' } }, seq: 12 }] } : id === 's2' ? { id, cwd: shared ? cwd : empty } : undefined } : k === 'sessionController' ? controller : undefined,
    tools: { register(t) { tool = t } },
    userQuestions: { ask: async (req) => { const q = req.questions?.[0]; return { answers: q?.header === '许愿 · 确认开工' ? [{ id: q.id, selected: ['开始做'] }] : [] } } },
    inject: (deps, cb) => {
      assert.deepEqual(deps, ['connection'])
      cb({ effect: (fn) => { const entry = fn(); routes[entry.path] = entry }, connection: { fetch: { register: (entry) => entry } } })
    },
  }
  apply(ctx)
  assert.equal(tool.name, 'wish')
  assert.deepEqual(Object.keys(routes).sort(), ['/api/wish/authorize', '/api/wish/board', '/api/wish/close'])
  assert.deepEqual(routes['/api/wish/board'].methods, ['GET'])
  assert.deepEqual(routes['/api/wish/authorize'].methods, ['POST'])
  assert.deepEqual(routes['/api/wish/close'].methods, ['POST'])
  const get = (q) => routes['/api/wish/board'].fetch(new Request('http://127.0.0.1/api/wish/board' + q))
  const post = (body) => routes['/api/wish/authorize'].fetch(new Request('http://127.0.0.1/api/wish/authorize', { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) }))
  const close = (body) => routes['/api/wish/close'].fetch(new Request('http://127.0.0.1/api/wish/close', { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) }))
  return { get, post, close }
}

test('看板路由：只读、按会话取项目目录、只显示本会话的活跃愿望单', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-board-'))
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-empty-'))
  const r = core.newRecord(spec, { id: 'w-c0ffee01', now: t0 })
  r.sessionId = 's1'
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
  c.sessionId = 's1'
  c.phase = 'closed'
  store.save(closed, c)
  const h2 = mountHost({ cwd: closed, empty })
  assert.deepEqual(await (await h2.get('?sessionId=s1')).json(), { ok: true, board: null }, '只有作废的愿望单时不出控件')
})

test('新会话不继承旧愿望：同一项目里各看各的；没有归属的旧记录不跨会话显示，也不能被别的会话授权', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-iso-'))
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-iso-empty-'))
  const legacy = core.newRecord(spec, { id: 'w-1e6ac001', now: t0 })
  legacy.phase = 'ready'
  store.save(cwd, legacy)
  const first = core.newRecord(spec, { id: 'w-5e551001', now: t0 })
  first.sessionId = 's1'; first.phase = 'ready'
  store.save(cwd, first)
  const prompts = []
  const controller = { prompt: async (req) => { prompts.push(req); return { accepted: true } } }
  const { get, post } = mountHost({ cwd, empty, controller, shared: true })

  assert.equal((await (await get('?sessionId=s1')).json()).board.id, 'w-5e551001', '老会话仍看自己的愿望单')
  assert.deepEqual(await (await get('?sessionId=s2')).json(), { ok: true, board: null }, '新会话不显示别的会话或没有归属的旧愿望')
  assert.equal((await post({ sessionId: 's2' })).status, 409, '新会话不能替旧愿望授权')
  assert.equal(prompts.length, 0)
  assert.equal(store.load(cwd, 'w-5e551001').phase, 'ready')

  const second = core.newRecord({ ...spec, title: '第二个愿望' }, { id: 'w-5e551002', now: '2026-12-19T11:00:00.000Z' })
  second.sessionId = 's2'
  store.save(cwd, second)
  assert.equal((await (await get('?sessionId=s2')).json()).board.id, 'w-5e551002', '新会话只看自己新开的')
  assert.equal((await (await get('?sessionId=s1')).json()).board.id, 'w-5e551001', '老会话不受新会话影响')
})

test('放弃愿望：只作废当前会话的那张并请模型停下，其他会话与磁盘记录不受牵连', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-discard-'))
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-discard-empty-'))
  const a = core.newRecord(spec, { id: 'w-d15ca001', now: t0 })
  a.sessionId = 's1'; a.phase = 'build'
  core.mergeTickets(a, [{ id: 'A', title: '做到一半', check: 'node a.test.js' }], t0)
  store.save(cwd, a)
  const b = core.newRecord({ ...spec, title: '另一个会话的愿望' }, { id: 'w-d15ca002', now: t0 })
  b.sessionId = 's2'; b.phase = 'ready'
  store.save(cwd, b)
  const prompts = []
  let fail = false
  const controller = { prompt: async (req) => { if (fail) throw Error('agent disposed'); prompts.push(req); return { accepted: true } } }
  const { get, close } = mountHost({ cwd, empty, controller, shared: true })

  assert.equal((await close('not json')).status, 400)
  assert.equal((await close({})).status, 400)
  assert.equal((await close({ sessionId: 'nope' })).status, 404)

  let res = await close({ sessionId: 's1' })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true, closed: true, id: 'w-d15ca001', notified: true })
  assert.equal(store.load(cwd, 'w-d15ca001').phase, 'closed')
  assert.equal(store.load(cwd, 'w-d15ca001').tickets[0].status, 'todo', '只作废愿望单，不删已有工作记录')
  assert.equal(store.load(cwd, 'w-d15ca002').phase, 'ready', '不碰其他会话的愿望')
  assert.equal(prompts.length, 1)
  assert.equal(prompts[0].sessionId, 's1')
  assert.equal(prompts[0].mode, 'queue')
  assert.match(prompts[0].content[0].text, /放弃.*停下/)
  assert.deepEqual(await (await get('?sessionId=s1')).json(), { ok: true, board: null }, '放弃后本会话看板清空')
  assert.equal((await (await get('?sessionId=s2')).json()).board.id, 'w-d15ca002')
  assert.equal((await close({ sessionId: 's1' })).status, 409, '没有可放弃的愿望时如实报错')

  fail = true
  res = await close({ sessionId: 's2' })
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.closed, true)
  assert.equal(body.notified, false)
  assert.match(body.warning, /已放弃愿望.*agent disposed/)
  assert.equal(store.load(cwd, 'w-d15ca002').phase, 'closed', '通知失败不回滚作废')
})

test('开始做：记授权并让模型接着干，重复点击不再发消息', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-auth-'))
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-auth-empty-'))
  const r = core.newRecord(spec, { id: 'w-a11ce001', now: t0 })
  r.sessionId = 's1'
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
  r.sessionId = 's1'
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
  r.sessionId = 's1'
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

test('看板底稿：只读带出前提、野心、复用调研、事前验尸与设计规范，旧记录给空值', () => {
  const old = core.board(core.newRecord(spec, { id: 'w-old', now: t0 }))
  assert.deepEqual(old.premises, [])
  assert.equal(old.ambition, null)
  assert.deepEqual(old.reuse, [])
  assert.equal(old.premortem, null)
  assert.equal(old.design, null)

  const withPremises = core.normalizeOpen({
    ...spec, title: '带底稿的愿望', premises: ['用户已经有现成的登录态', '只支持桌面端'],
  })
  const r = core.newRecord(withPremises, { id: 'w-dossier', now: t0 })
  core.setAmbition(r, { multiplier: '5x', bigger: '成本降到 1/5 后做团队版', bottleneck: '多人协作的权限模型' }, t0)
  core.addReuse(r, {
    need: '表格导出', searched: 'GitHub、npm：csv export', decision: 'adapt',
    found: [{ name: 'SheetJS', url: 'https://example.com/sheetjs', fit: 'adapt' }, { name: 'csv-stringify', url: 'https://example.com/csv', fit: 'reference' }],
    why: '复用成熟解析，自己只写表头映射',
  }, t0)
  core.recordPremortem(r, { risks: [
    { kind: 'technical', what: '导出大表时内存翻倍', why: '一次性拼整张表', signal: '内存曲线锯齿上涨' },
    { kind: 'product', what: '用户以为导出会保留样式', why: '文案没说清是纯数据', signal: '首批反馈都在问格式' },
    { kind: 'engineering', what: '列名映射散落在页面里', why: '没有单一映射表', signal: '改一列要改三处' },
  ] }, t0)
  core.recordDesign(r, { direction: '克制实用', signature: '导出按钮用图标加文字', tokens: ['主色沿用宿主', '圆角 8px'], references: [], avoid: ['渐变按钮'] }, t0)
  const b = core.board(r)
  assert.deepEqual(b.premises, ['用户已经有现成的登录态', '只支持桌面端'])
  assert.equal(b.ambition.multiplier, '5x')
  assert.equal(b.ambition.label, '5 倍 · 做得更多')
  assert.equal(b.ambition.bigger, '成本降到 1/5 后做团队版')
  assert.equal(b.ambition.bottleneck, '多人协作的权限模型')
  assert.equal(b.reuse.length, 1)
  assert.equal(b.reuse[0].decisionLabel, '适配现成的')
  assert.equal(b.reuse[0].why, '复用成熟解析，自己只写表头映射')
  assert.deepEqual(b.reuse[0].found.map(f => [f.name, f.fitLabel]), [['SheetJS', '需要适配'], ['csv-stringify', '仅作参考']])
  assert.deepEqual(b.premortem.risks.map(x => [x.kind, x.kindLabel]), [['technical', '技术'], ['product', '产品'], ['engineering', '工程']])
  assert.equal(b.premortem.risks[0].signal, '内存曲线锯齿上涨')
  assert.equal(b.design.direction, '克制实用')
  assert.deepEqual(b.design.tokens, ['主色沿用宿主', '圆角 8px'])
  // 只读：改动看板返回的对象不影响记录
  b.design.direction = '被改了'; b.premises.push('被改了')
  assert.equal(r.design.direction, '克制实用')
  assert.equal(r.premises.length, 2)
})

test('旧记录兼容：没有 reviewFocus 与 interfaces 的愿望单照常读、看板与 WISH.md 正常；补 interfaces 后保存再读仍在', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-oldfmt-'))
  try {
    const r = core.newRecord(spec, { id: 'w-0a1b2c3d', now: t0 })
    r.phase = 'ready'; r.authorization = { at: t0, turn: 1 }; r.phase = 'build'
    delete r.reviewFocus
    core.mergeTickets(r, [{ id: 'A', title: '老切片', check: 'node a.test.js' }], t0)
    // 模拟旧版落盘：记录里没有 reviewFocus，切片里没有 interfaces。
    const dir = path.join(cwd, '.wish', r.id); fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'wish.json'), JSON.stringify(r, null, 2))
    const loaded = store.load(cwd, r.id)
    let b = core.board(loaded)
    assert.deepEqual(b.reviewFocus, [])
    assert.equal(b.tickets[0].interfaces, null)
    assert.deepEqual(b.interfaceWarnings, [])
    assert.ok(!core.brief(loaded).includes('评审重点'))
    core.mergeTickets(loaded, [
      { id: 'A', title: '老切片', check: 'node a.test.js', interfaces: { produces: ['foo(): void'] } },
      { id: 'B', title: '新切片', check: 'node b.test.js', blockedBy: ['A'], interfaces: { consumes: ['foo(): void'] } },
    ], t0)
    store.save(cwd, loaded)
    const again = store.load(cwd, r.id)
    b = core.board(again)
    assert.deepEqual(b.tickets.find(t => t.id === 'A').interfaces, { consumes: [], produces: ['foo(): void'] })
    assert.deepEqual(b.tickets.find(t => t.id === 'B').interfaces, { consumes: ['foo(): void'], produces: [] })
    assert.deepEqual(b.interfaceWarnings, [])
    assert.ok(core.brief(again).includes('产出接口：foo(): void'))
  } finally { fs.rmSync(cwd, { recursive: true, force: true }) }
})
