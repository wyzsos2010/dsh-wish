// v0.13 自检：验收契约冻结与判据漂移、前提、三振、现场清点（closeout）与技术债台账（debt）。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import * as core from '../lib/core.js'
import { apply } from '../index.js'
import { isProcessArtifact } from '../lib/floor.js'

const spec = (over = {}) => ({
  title: '订阅收银台', wish: '帮我做个收银台，能收钱就行', goal: '让用户能付费订阅',
  plans: [{ name: '全留' }, { name: '精选' }],
  cases: [{ id: 'billing', question: '多久扣一次钱？', risk: 2, options: [{ label: '按年付', rule: '一次扣一年' }, { label: '按月付', rule: '每月扣一次' }], outcomes: [1, 0] }],
  ...over,
})
function readyRecord(over = {}) {
  const r = core.newRecord(core.normalizeOpen(spec(over)), { id: 'w-00000013', now: 't0' })
  core.decide(r, 'billing', { index: 0 }, 't1')
  r.phase = 'ready'
  return r
}

test('前提（premises）：校验、写进愿望单、随契约冻结；修订后可改', () => {
  const bad = (over) => assert.throws(() => core.normalizeOpen(spec(over)), /premises/)
  bad({ premises: '不是数组' })
  bad({ premises: ['x'.repeat(301)] })
  bad({ premises: Array.from({ length: 13 }, (_, i) => '前提' + i) })
  const r = readyRecord({ premises: ['支付走已有的 Stripe 账号', '只做桌面端浏览器'] })
  assert.equal(r.premises.length, 2)
  const md = core.brief(r)
  assert.match(md, /## 前提与假设（不是用户的要求；哪条不成立要先告诉用户）\n- 支付走已有的 Stripe 账号\n- 只做桌面端浏览器/)
  assert.match(core.handoffDoc(r, [], 't9'), /## 前提与假设\n- 支付走已有的 Stripe 账号/)
  core.revise(r, core.normalizeOpen(spec({ premises: ['只做桌面端浏览器', '支付先记账不扣款'] })), 't2')
  assert.deepEqual(r.premises, ['只做桌面端浏览器', '支付先记账不扣款'])
  assert.equal(r.phase, 'clarify')
})

test('验收契约：授权时冻结；改判据被识别；改回或重新冻结才恢复', () => {
  const r = readyRecord()
  assert.equal(r.contract, null)
  assert.deepEqual(core.contractDrift(r), { frozen: false, ok: true, changed: [], added: [], requirements: false })
  core.mergeTickets(r, [{ id: 'T1', title: '能付款', check: 'node --test pay.test.js' }, { id: 'T2', title: '能退款', check: 'node --test refund.test.js', blockedBy: ['T1'] }], 't2')
  const c = core.freezeContract(r, 't3')
  assert.match(c.sha, /^[a-f0-9]{64}$/)
  assert.equal(c.at, 't3')
  assert.equal(c.rules, 1)
  assert.deepEqual(c.checks, { T1: 'node --test pay.test.js', T2: 'node --test refund.test.js' })
  assert.equal(core.contractDrift(r).ok, true)
  // 同一份内容再冻结指纹不变；内容变了指纹变
  assert.equal(core.freezeContract(r, 't4').sha, c.sha)
  // 授权后才登记的新切片：登记那一刻它的 check 就冻结进契约，不算漂移
  core.mergeTickets(r, [{ id: 'T3', title: '发票', check: 'node --test invoice.test.js' }], 't5')
  let d = core.contractDrift(r)
  assert.equal(d.ok, true)
  assert.deepEqual(d.added, [])
  assert.equal(r.contract.checks.T3, 'node --test invoice.test.js')
  // 改 T1 的 check：漂移，切片被重开
  core.mergeTickets(r, [{ id: 'T1', title: '能付款', check: 'echo ok' }], 't6')
  assert.equal(r.tickets.find(t => t.id === 'T1').status, 'todo')
  d = core.contractDrift(r)
  assert.equal(d.ok, false)
  assert.deepEqual(d.changed, [{ id: 'T1', frozen: 'node --test pay.test.js', now: 'echo ok' }])
  assert.match(core.reviewBlockers(r).join('\n'), /冻结的验收判据被改过[\s\S]*T1[\s\S]*node --test pay\.test\.js[\s\S]*echo ok/)
  assert.match(core.acceptBlockers(r).join('\n'), /冻结的验收判据被改过/)
  // 改回去：不再漂移
  core.mergeTickets(r, [{ id: 'T1', title: '能付款', check: 'node --test pay.test.js' }], 't7')
  assert.equal(core.contractDrift(r).ok, true)
  // 要求本身被改（兜底：正常只有修订才会改，而修订会清空契约）
  const frozen = r.contract
  r.goal = '换了个目标'
  d = core.contractDrift(r)
  assert.equal(d.requirements, true)
  assert.equal(d.ok, false)
  assert.match(core.reviewBlockers(r).join('\n'), /验收契约（目标、规则、故事、测试接缝或前提）与现在不一致/)
  r.goal = '让用户能付费订阅'
  r.contract = frozen
  // 修订：契约作废，等重新授权再冻结
  core.revise(r, core.normalizeOpen(spec({ goal: '换一个目标' })), 't8')
  assert.equal(r.contract, null)
  assert.equal(r.authorization, null)
})

test('验收契约：判据被改后不能靠重记通过把证据做绿；失败照记；重新冻结后可以', () => {
  const r = readyRecord()
  r.phase = 'build'
  r.authorization = { at: 't1', turn: 1 }
  core.mergeTickets(r, [{ id: 'T1', title: '能付款', check: 'node --test pay.test.js' }], 't2')
  core.freezeContract(r, 't1')
  const e = core.recordEvidence(r, { ticketId: 'T1', check: 'node --test pay.test.js', observed: '3 passed', pass: true }, 't3')
  assert.equal(e.pass, true)
  assert.equal(r.phase, 'verify')
  // 改短尺子
  core.mergeTickets(r, [{ id: 'T1', title: '能付款', check: 'true' }], 't4')
  assert.equal(r.phase, 'build')
  // 失败可以照记（红就是红）
  const red = core.recordEvidence(r, { ticketId: 'T1', check: 'true', observed: '还是红的', pass: false }, 't5')
  assert.equal(red.pass, false)
  // 通过不行
  assert.throws(() => core.recordEvidence(r, { ticketId: 'T1', check: 'true', observed: '绿的', pass: true }, 't6'), /不能单方面改判据/)
  // 改回原判据后通过可以记
  core.mergeTickets(r, [{ id: 'T1', title: '能付款', check: 'node --test pay.test.js' }], 't7')
  const ok = core.recordEvidence(r, { ticketId: 'T1', check: 'node --test pay.test.js', observed: '3 passed', pass: true }, 't8')
  assert.equal(ok.pass, true)
  assert.equal(r.phase, 'verify')
  // 模拟判据在通过之后被悄悄改了：评审与验收都被挡住
  r.tickets[0].check = 'true'
  assert.equal(core.contractDrift(r).ok, false)
  assert.throws(() => core.recordReview(r, { axis: 'spec', verdict: 'pass', summary: '对上' }, 't9'), /冻结的验收判据被改过/)
  // 用户重新确认后重新冻结新契约：旧证据作废（切片被重开），新判据下的通过才作数
  core.revise(r, core.normalizeOpen(spec()), 't10')
  assert.equal(r.contract, null)
  r.phase = 'ready'
  core.freezeContract(r, 't11')
  assert.equal(core.contractDrift(r).ok, true)
  assert.equal(r.contract.checks.T1, 'true')
})

// ---------- 工具层：在临时 git 仓库里走流程 ----------
function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}
function makeRepo(files = {}) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-v13-'))
  git(cwd, ['init', '-q'])
  git(cwd, ['config', 'user.email', 't@example.com'])
  git(cwd, ['config', 'user.name', 'tester'])
  git(cwd, ['config', 'core.autocrlf', 'false'])
  for (const [name, text] of Object.entries(Object.keys(files).length ? files : { 'README.md': '# fixture\n' })) {
    fs.mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true })
    fs.writeFileSync(path.join(cwd, name), text)
  }
  git(cwd, ['add', '-A'])
  git(cwd, ['commit', '-qm', 'init'])
  return cwd
}
function mount(cwd) {
  let tool
  apply({
    systemPrompt: { context() {} },
    get: (k) => k === 'skills' ? { register() {} } : k === 'workingDirectory' ? { get: () => cwd } : undefined,
    tools: { register(t) { tool = t } },
    userQuestions: { ask: async (req) => { const q = req.questions?.[0]; return { answers: q?.header === '许愿 · 确认开工' ? [{ id: q.id, selected: ['开始做'] }] : [] } } },
  })
  return (args) => tool.execute(args, { agent: { session: { snapshotEvents: () => [{ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '许愿做一个测试' }] }, seq: 3 }] } }, signal: new AbortController().signal })
}
async function opened(call, extra = {}) {
  const r = await call({ action: 'open', title: '收银台', wish: '做个能收钱的', goal: '能收钱', plans: [{ name: 'A' }, { name: 'B' }], cases: [], ...extra })
  assert.notEqual(r.status, 'error', r.message)
  return r.id
}

test('工具层：authorize 冻结契约、status 带出指纹与漂移、改判据后通过被拒、重新授权需重新确认', async () => {
  const cwd = makeRepo()
  const call = mount(cwd)
  const id = await opened(call, { premises: ['支付走已有账号'] })
  assert.equal((await call({ action: 'ready', id })).status, 'ready')
  assert.match(fs.readFileSync(path.join(cwd, '.wish', id, 'WISH.md'), 'utf8'), /## 前提与假设[\s\S]*支付走已有账号/)
  let st = await call({ action: 'status', id })
  assert.equal(st.contract, null, '授权前不冻结')
  const a = await call({ action: 'authorize', id })
  assert.equal(a.status, 'authorized')
  assert.match(a.next, /已冻结验收契约（[a-f0-9]{12}）/)
  st = await call({ action: 'status', id })
  assert.match(st.contract.sha, /^[a-f0-9]{64}$/)
  assert.equal(st.contract.drift.ok, true)
  assert.equal(st.contract.rules, 0)
  await call({ action: 'tickets', id, tickets: [{ id: 'T1', title: '能付款', check: 'node --test pay.test.js' }] })
  // 改判据：重新打开，记通过被拒，失败照记
  const t = await call({ action: 'tickets', id, tickets: [{ id: 'T1', title: '能付款', check: 'echo ok' }] })
  assert.equal(t.status, 'tickets')
  assert.equal(t.tickets.find(x => x.id === 'T1').status, 'todo')
  let e = await call({ action: 'evidence', id, ticketId: 'T1', check: 'echo ok', observed: 'ok', pass: false })
  assert.equal(e.status, 'recorded')
  e = await call({ action: 'evidence', id, ticketId: 'T1', check: 'echo ok', observed: 'ok', pass: true })
  assert.equal(e.status, 'error')
  assert.match(e.message, /冻结为「node --test pay\.test\.js」[\s\S]*变成了「echo ok」[\s\S]*不能单方面改判据/)
  st = await call({ action: 'status', id })
  assert.equal(st.contract.drift.ok, false)
  assert.deepEqual(st.contract.drift.changed, [{ id: 'T1', frozen: 'node --test pay.test.js', now: 'echo ok' }])
  assert.match(fs.readFileSync(path.join(cwd, '.wish', id, 'WISH.md'), 'utf8'), /验收契约：已冻结[\s\S]*授权后有判据被改过/)
  // 改回原判据 → 可以记通过
  await call({ action: 'tickets', id, tickets: [{ id: 'T1', title: '能付款', check: 'node --test pay.test.js' }] })
  e = await call({ action: 'evidence', id, ticketId: 'T1', check: 'node --test pay.test.js', observed: '3 passed', pass: true })
  assert.equal(e.status, 'recorded')
  assert.equal(e.phase, 'verify')
  assert.equal((await call({ action: 'status', id })).contract.drift.ok, true)
})

test('工具层：同一片连续三次未通过 → 三振，交回用户而不是换写法续命', async () => {
  const cwd = makeRepo()
  const call = mount(cwd)
  const id = await opened(call)
  await call({ action: 'ready', id })
  await call({ action: 'authorize', id })
  await call({ action: 'tickets', id, tickets: [{ id: 'T1', title: '能付款', check: 'node --test pay.test.js' }] })
  let e = await call({ action: 'evidence', id, ticketId: 'T1', check: 'node --test pay.test.js', observed: '失败 1', pass: false })
  assert.equal(e.stalled, undefined)
  assert.doesNotMatch(e.next, /连续 2 次/)
  e = await call({ action: 'evidence', id, ticketId: 'T1', check: 'node --test pay.test.js', observed: '失败 2', pass: false })
  assert.equal(e.stalled, true)
  assert.equal(e.takeover, undefined)
  assert.match(e.next, /已连续 2 次未通过：停手[\s\S]*共同假设/)
  e = await call({ action: 'evidence', id, ticketId: 'T1', check: 'node --test pay.test.js', observed: '失败 3', pass: false })
  assert.equal(e.stalled, true)
  assert.equal(e.takeover, true)
  assert.equal(e.consecutiveFailures, 3)
  assert.match(e.next, /连续 3 次未通过（三振）：停手交回用户[\s\S]*不要再换个写法试同一做法/)
})

test('工具层：closeout 只报告像过程件的未跟踪文件，不动源码与用户文件；debt 列出 shortcut 标记', async () => {
  const cwd = makeRepo({
    'app.js': "export const pay = () => 1\n// shortcut: 线性扫描全部订单，超过一万单就换索引\n",
    'old.js': "// ponytail: 只支持单币种，接入第二个币种前必须改\n",
  })
  const call = mount(cwd)
  const id = await opened(call)
  // 没有未跟踪文件时干净
  let c = await call({ action: 'closeout', id })
  assert.equal(c.checked, true)
  assert.deepEqual(c.leftovers, [])
  assert.match(c.next, /没发现像过程件的未跟踪文件/)
  // 本轮自己造的临时件 + 用户原有的普通文件
  fs.writeFileSync(path.join(cwd, 'verify.log'), 'log\n')
  fs.writeFileSync(path.join(cwd, 'app.js.bak'), 'backup\n')
  fs.mkdirSync(path.join(cwd, 'scratch'), { recursive: true })
  fs.writeFileSync(path.join(cwd, 'scratch', 'note.txt'), 'draft\n')
  fs.writeFileSync(path.join(cwd, 'real.js'), 'export const real = 1\n')
  c = await call({ action: 'closeout', id })
  assert.equal(c.checked, true)
  assert.deepEqual([...c.leftovers].sort(), ['app.js.bak', 'scratch/note.txt', 'verify.log'])
  assert.ok(c.untracked.includes('real.js'))
  assert.ok(!c.leftovers.includes('real.js'))
  assert.match(c.next, /发现 3 个像过程件的未跟踪文件/)
  assert.equal(isProcessArtifact('src/a.js'), false)
  assert.equal(isProcessArtifact('.wish/w-1/WISH.md'), false)
  // 删掉自己造的，源码与用户文件还在
  fs.rmSync(path.join(cwd, 'verify.log'))
  fs.rmSync(path.join(cwd, 'app.js.bak'))
  fs.rmSync(path.join(cwd, 'scratch'), { recursive: true, force: true })
  c = await call({ action: 'closeout', id })
  assert.deepEqual(c.leftovers, [])
  assert.ok(fs.existsSync(path.join(cwd, 'real.js')))
  assert.ok(fs.existsSync(path.join(cwd, 'app.js')))
  // 技术债台账
  const d = await call({ action: 'debt' })
  assert.equal(d.checked, true)
  assert.equal(d.count, 2)
  const texts = d.entries.map(e => `${e.file}:${e.line}:${e.text}`).sort()
  assert.deepEqual(texts, [
    'app.js:2:shortcut: 线性扫描全部订单，超过一万单就换索引',
    'old.js:1:ponytail: 只支持单币种，接入第二个币种前必须改',
  ])
  assert.match(d.next, /记录在案的取舍，不是缺陷/)
  // 没有标记时是干净的空台账
  fs.writeFileSync(path.join(cwd, 'app.js'), 'export const pay = () => 1\n')
  fs.writeFileSync(path.join(cwd, 'old.js'), 'export const old = 1\n')
  const d2 = await call({ action: 'debt' })
  assert.equal(d2.count, 0)
  assert.match(d2.next, /没扫到 shortcut: 或 ponytail: 标记/)
})

test('工具层：不在 git 仓库里时 closeout 与 debt 如实说没检查', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-v13-nogit-'))
  const call = mount(cwd)
  const id = await opened(call)
  const c = await call({ action: 'closeout', id })
  assert.equal(c.checked, false)
  assert.match(c.reason, /不在 git 仓库/)
  assert.match(c.next, /没做成[\s\S]*如实说明/)
  const d = await call({ action: 'debt' })
  assert.equal(d.checked, false)
  assert.match(d.reason, /不在 git 仓库/)
  assert.deepEqual(d.entries, [])
})
