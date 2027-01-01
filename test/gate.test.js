// 宿主侧硬门禁自检：标准模式这类能看到 wish 的根会话，授权前写操作一律被拦；第一次要写时由插件直接弹许愿卡。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'

function harness(askImpl) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-gate-'))
  const asked = []
  let tool, guard, pre
  const ctx = {
    systemPrompt: { section() {} },
    get: (k) => k === 'skills' ? { register() {} } : k === 'workingDirectory' ? { get: () => cwd } : undefined,
    userQuestions: { ask: async (req) => {
      asked.push(req)
      const q = req.questions?.[0]
      if (askImpl) return askImpl(req, q)
      // 默认：场景题之外的开工确认卡由用户点「开始做」。
      return { answers: q?.header === '许愿 · 确认开工' ? [{ id: q.id, selected: ['开始做'] }] : [{ id: 'scope', selected: ['完整做好'] }] }
    } },
    tools: {
      register: (t) => { tool = t },
      getAll: (agent) => agent?.wishVisible === false ? [] : [{ name: 'wish' }, { name: 'write' }],
      get: (name, agent) => agent?.wishVisible === false ? undefined : { name },
      guard: (fn) => { guard = fn; return () => {} },
    },
    on: (event, fn) => { if (event === 'tools/pre-execute') pre = fn; return () => {} },
  }
  apply(ctx)
  const events = [{ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '许愿做一个测试用的番茄钟' }] }, seq: 7 }]
  const session = { id: 's-gate', header: {}, snapshotEvents: () => events }
  const agent = { session, wishVisible: true }
  const signal = new AbortController().signal
  const call = (name, extra = {}) => ({ name, agent, signal, arguments: {}, ...extra })
  // 一次真实调用：先走 pre-execute，再走 guard。
  const invoke = async (name, extra = {}) => {
    const exec = call(name, extra)
    await pre(exec, async () => ({ kind: 'allow' }))
    return guard(exec)
  }
  const records = () => fs.existsSync(path.join(cwd, '.wish')) ? fs.readdirSync(path.join(cwd, '.wish')).filter(n => n.startsWith('w-')).map(n => JSON.parse(fs.readFileSync(path.join(cwd, '.wish', n, 'wish.json'), 'utf8'))) : []
  return { cwd, asked, tool, guard, pre, events, session, agent, call, invoke, records, signal }
}

test('授权前：只读与 wish 放行；第一次写操作弹出许愿卡并落盘，工具仍被拒绝且提示愿望单编号', async () => {
  const h = harness()
  assert.equal(h.guard(h.call('read')), undefined)
  assert.equal(h.guard(h.call('glob')), undefined)
  assert.equal(h.guard(h.call('wish')), undefined)
  assert.equal(h.asked.length, 0)

  const denial = await h.invoke('write')
  assert.equal(h.asked.length, 1, '第一次要写时弹一次卡')
  const q = h.asked[0]
  assert.equal(q.agent, h.agent)
  assert.equal(q.signal, h.signal)
  assert.equal(q.questions[0].header, '许愿 · 动手前先确认')
  assert.deepEqual(q.questions[0].options.map(o => o.label), ['先做个最小可用版本（推荐）', '完整做好', '只是问问，先别动手', '暂时拿不准，先按你的建议'])
  assert.ok(denial && typeof denial.reason === 'string', '卡答完后这次写操作仍被拒绝')
  const [rec] = h.records()
  assert.ok(rec.id)
  assert.equal(rec.sessionId, 's-gate')
  assert.equal(rec.title, '许愿做一个测试用的番茄钟')
  assert.equal(rec.phase, 'clarify')
  assert.equal(rec.authorization, null)
  assert.equal(rec.gate.via, 'forced-card')
  assert.equal(rec.decisions[0].caseId, 'scope')
  assert.equal(rec.decisions[0].label, '完整做好')
  assert.match(denial.reason, new RegExp(rec.id))
  assert.match(denial.reason, /wish authorize/)
  assert.equal(denial.info.code, 'WISH_GATE')
  assert.ok(h.guard(h.call('pwsh')), '授权前 pwsh 同样被拦')
})

test('已有愿望单但未授权：不再弹卡，直接拒绝；授权后放行', async () => {
  const h = harness()
  await h.invoke('write')
  assert.equal(h.asked.length, 1)
  const denied = await h.invoke('pwsh')
  assert.equal(h.asked.length, 1, '已有愿望单不再重复弹卡')
  assert.match(denied.reason, /写操作已拦截：已为用户弹出许愿卡/)
  const file = path.join(h.cwd, '.wish', h.records()[0].id, 'wish.json')
  const rec = JSON.parse(fs.readFileSync(file, 'utf8'))
  rec.authorization = { at: new Date().toISOString(), turn: 7, confirmed: true }
  fs.writeFileSync(file, JSON.stringify(rec))
  assert.equal(await h.invoke('pwsh'), undefined)
  assert.equal(h.guard(h.call('apply_patch')), undefined)
})

test('authorize 不能由模型自己说了算：用户没在确认卡上点「开始做」就不授权，写操作继续被拦', async () => {
  // 用户拒绝
  const h = harness((req, q) => q?.header === '许愿 · 确认开工'
    ? { answers: [{ id: q.id, selected: ['先别开始'] }] }
    : { answers: [{ id: 'scope', selected: ['完整做好'] }] })
  await h.invoke('write')
  const rec = h.records()[0]
  const ready = await h.tool.execute({ action: 'ready', id: rec.id }, { agent: h.agent, signal: h.signal })
  assert.equal(ready.status, 'ready')
  const before = h.asked.length
  const r = await h.tool.execute({ action: 'authorize', id: rec.id }, { agent: h.agent, signal: h.signal })
  assert.equal(r.status, 'not_authorized')
  assert.equal(r.authorized, false)
  assert.equal(h.asked.length, before + 1, 'authorize 必须真的向用户弹确认卡')
  assert.equal(h.asked.at(-1).questions[0].header, '许愿 · 确认开工')
  assert.deepEqual(h.asked.at(-1).questions[0].options.map(o => o.label), ['开始做', '先别开始'])
  assert.equal(h.records()[0].authorization, null)
  assert.ok(await h.invoke('write'), '未确认开工，写操作仍被拦截')

  // 用户关掉卡片
  const h2 = harness((req, q) => {
    if (q?.header === '许愿 · 确认开工') throw Object.assign(new Error('aborted'), { code: 'ASK_ABORTED' })
    return { answers: [{ id: 'scope', selected: ['完整做好'] }] }
  })
  await h2.invoke('write')
  assert.equal((await h2.tool.execute({ action: 'ready', id: h2.records()[0].id }, { agent: h2.agent, signal: h2.signal })).status, 'ready')
  const r2 = await h2.tool.execute({ action: 'authorize', id: h2.records()[0].id }, { agent: h2.agent, signal: h2.signal })
  assert.equal(r2.status, 'not_authorized')
  assert.equal(h2.records()[0].authorization, null)

  // 用户在卡上写了补充：不当作批准，交回模型修订愿望单
  const h3 = harness((req, q) => q?.header === '许愿 · 确认开工'
    ? { answers: [{ id: q.id, selected: [], custom: '先改成命令行版' }] }
    : { answers: [{ id: 'scope', selected: ['完整做好'] }] })
  await h3.invoke('write')
  assert.equal((await h3.tool.execute({ action: 'ready', id: h3.records()[0].id }, { agent: h3.agent, signal: h3.signal })).status, 'ready')
  const r3 = await h3.tool.execute({ action: 'authorize', id: h3.records()[0].id }, { agent: h3.agent, signal: h3.signal })
  assert.equal(r3.status, 'not_authorized')
  assert.match(r3.next, /先改成命令行版/)
  assert.equal(h3.records()[0].authorization, null)

  // 同一轮里用户已经点过「先别开始」：模型再调 authorize 也不重复弹卡
  const h4 = harness((req, q) => q?.header === '许愿 · 确认开工'
    ? { answers: [{ id: q.id, selected: ['先别开始'] }] }
    : { answers: [{ id: 'scope', selected: ['完整做好'] }] })
  await h4.invoke('write')
  const id4 = h4.records()[0].id
  await h4.tool.execute({ action: 'ready', id: id4 }, { agent: h4.agent, signal: h4.signal })
  const first = await h4.tool.execute({ action: 'authorize', id: id4 }, { agent: h4.agent, signal: h4.signal })
  assert.equal(first.status, 'not_authorized')
  const pops = h4.asked.filter(r => r.questions[0].header === '许愿 · 确认开工').length
  const again2 = await h4.tool.execute({ action: 'authorize', id: id4 }, { agent: h4.agent, signal: h4.signal })
  assert.equal(again2.status, 'not_authorized')
  assert.match(again2.reason, /不要重复请求授权/)
  assert.equal(h4.asked.filter(r => r.questions[0].header === '许愿 · 确认开工').length, pops, '同一轮不再弹第二张确认卡')
  assert.equal(h4.records()[0].authorization, null)
  // 新一轮用户开口后可以重新确认
  h4.events.push({ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '开始做吧' }] }, seq: 9 })
  const r4 = await h4.tool.execute({ action: 'authorize', id: id4 }, { agent: h4.agent, signal: h4.signal })
  assert.equal(r4.status, 'not_authorized', 'harness 默认对新一轮也答先别开始')
  assert.equal(h4.asked.filter(r => r.questions[0].header === '许愿 · 确认开工').length, pops + 1, '新一轮重新弹卡')
})

test('用户在确认卡上点「开始做」才写入授权并放行写入；模型事后反悔也无法自行解锁', async () => {
  const h = harness()
  await h.invoke('write')
  const id = h.records()[0].id
  // 模型直接调 authorize，没有用户点卡（模拟旧记录：已有 authorization 但没 confirmed）
  const file = path.join(h.cwd, '.wish', id, 'wish.json')
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  raw.authorization = { at: new Date().toISOString(), turn: 7 }
  raw.phase = 'build'
  fs.writeFileSync(file, JSON.stringify(raw))
  const denied = await h.invoke('write')
  assert.ok(denied, '没有用户确认的旧授权不放行')
  assert.match(denied.reason, /还没有得到用户本人确认/)

  const r = await h.tool.execute({ action: 'authorize', id }, { agent: h.agent, signal: h.signal })
  assert.equal(r.status, 'authorized')
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(saved.authorization.confirmed, true)
  assert.equal(saved.phase, 'build')
  assert.equal(await h.invoke('write'), undefined)
  assert.equal(await h.invoke('pwsh'), undefined)
  // 已确认后再调 authorize 不再弹卡
  const again = await h.tool.execute({ action: 'authorize', id }, { agent: h.agent, signal: h.signal })
  assert.equal(again.status, 'already')
})

test('用户选“只是问问，先别动手”或自写规则：回答写进愿望单，仍不放行写入', async () => {
  const h = harness(() => ({ answers: [{ id: 'scope', selected: ['只是问问，先别动手'] }] }))
  const denied = await h.invoke('edit')
  assert.match(denied.reason, /只是问问，先别动手/)
  assert.equal(h.records()[0].decisions[0].label, '只是问问，先别动手')

  const h2 = harness(() => ({ answers: [{ id: 'scope', selected: [], custom: '先做个命令行版，只要算时长' }] }))
  await h2.invoke('write')
  const d = h2.records()[0].decisions[0]
  assert.equal(d.custom, true)
  assert.equal(d.rule, '先做个命令行版，只要算时长')
  assert.ok(await h2.invoke('write'), '自写规则后仍未授权，继续拦截')
})

test('用户点“暂时拿不准”记为假设并采用推荐项', async () => {
  const h = harness(() => ({ answers: [{ id: 'scope', selected: ['暂时拿不准，先按你的建议'] }] }))
  await h.invoke('write')
  const rec = h.records()[0]
  assert.equal(rec.decisions.length, 0)
  assert.equal(rec.assumptions[0].caseId, 'scope')
  assert.match(rec.assumptions[0].rule, /最小版本/)
})

test('带「（推荐）」后缀的选项：界面回传去掉后缀的标签也能记成用户的选择', async () => {
  // 强制许愿卡上直接点推荐项
  const h = harness((req, q) => q?.header === '许愿 · 确认开工'
    ? { answers: [{ id: q.id, selected: ['开始做'] }] }
    : { answers: [{ id: 'scope', selected: ['先做个最小可用版本'] }] })
  await h.invoke('write')
  const g = h.records()[0]
  assert.equal(g.decisions.length, 1)
  assert.equal(g.decisions[0].label, '先做个最小可用版本（推荐）')
  assert.match(g.decisions[0].rule, /最小版本/)

  // 模型自己 open 的场景题里点推荐项
  const h2 = harness((req, q) => {
    if (q?.header === '许愿 · 确认开工') return { answers: [{ id: q.id, selected: ['开始做'] }] }
    return { answers: [{ id: 'use', selected: ['浏览器直达'] }] }
  })
  const r = await h2.tool.execute({
    action: 'open', title: '测试', wish: '做一个测试工具', goal: '能打开就用',
    plans: [{ name: '网页' }, { name: '命令行' }],
    cases: [{ id: 'use', question: '怎么用？', risk: 1, options: [{ label: '浏览器直达（推荐）', rule: '打开网页即可' }, { label: '命令行', rule: '终端里运行' }], outcomes: [0, 1] }],
  }, { agent: h2.agent, signal: h2.signal })
  assert.equal(r.status, 'decided')
  assert.equal(r.choice, '浏览器直达（推荐）')
  assert.equal(h2.records().find(x => x.id === r.id).decisions[0].label, '浏览器直达（推荐）')
})

test('卡片被关掉或取消：不落盘、同一轮不再骚扰；下一轮用户再提才重弹', async () => {
  const h = harness(() => { throw Object.assign(new Error('aborted'), { code: 'ASK_ABORTED' }) })
  const first = await h.invoke('write')
  assert.equal(h.asked.length, 1)
  assert.match(first.reason, /还没有愿望单/)
  assert.equal(h.records().length, 0)
  await h.invoke('write')
  assert.equal(h.asked.length, 1, '同一轮不重复弹卡')
  h.events.push({ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '许愿做一个测试用的番茄钟' }] }, seq: 9 })
  await h.invoke('write')
  assert.equal(h.asked.length, 2, '新的一轮重新弹')
})

test('并行多个写调用只弹一张卡；子代理和看不到 wish 的会话不受影响', async () => {
  let release
  const h = harness(() => new Promise((resolve) => { release = () => resolve({ answers: [{ id: 'scope', selected: ['完整做好'] }] }) }))
  const p1 = h.invoke('write')
  const p2 = h.invoke('edit')
  await new Promise(r => setTimeout(r, 10))
  assert.equal(h.asked.length, 1)
  release()
  await Promise.all([p1, p2])
  assert.equal(h.records().length, 1)
  assert.equal(h.records()[0].decisions[0].label, '完整做好')

  h.session.header = { origin: 'subagent' }
  assert.equal(await h.invoke('write'), undefined)
  h.session.header = {}
  h.agent.wishVisible = false
  assert.equal(await h.invoke('write'), undefined)
})

test('触发条件：只有许愿框前缀或触发词才启用；普通任务不弹卡、不拦写、wish 工具直接拒绝', async () => {
  const h = harness()
  h.events[0].data.content[0].text = '帮我写一个番茄钟'
  assert.equal(await h.invoke('write'), undefined, '普通任务不拦写')
  assert.equal(h.asked.length, 0, '普通任务不弹许愿卡')
  const refused = await h.tool.execute({ action: 'open', title: '番茄钟', wish: '做个番茄钟', goal: '能用', plans: [{ name: 'A' }], cases: [] }, { agent: h.agent, signal: h.signal })
  assert.equal(refused.status, 'error')
  assert.equal(refused.triggered, false)
  assert.equal(h.records().length, 0, '未触发时不产生愿望单')

  h.events.push({ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '使用dsh-wish 做个番茄钟' }] }, seq: 9 })
  const denied = await h.invoke('write')
  assert.ok(denied && denied.info.code === 'WISH_GATE', '带触发词时进入门禁并弹卡')
  assert.equal(h.asked.length, 1)
  assert.equal(h.records().length, 1)

  // 流程进行中：下一轮用户说“开始做”不带触发词，仍可继续调用 wish。
  h.events.push({ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '开始做吧' }] }, seq: 10 })
  assert.equal(h.guard(h.call('write')) === undefined, false, '有未作废愿望单时门禁仍生效')
  const st = await h.tool.execute({ action: 'status' }, { agent: h.agent, signal: h.signal })
  assert.equal(st.status, 'ok', '流程进行中允许 wish status')
})

test('网络类工具（web / MCP / 浏览器）在授权前也不受许愿门禁拦截，写操作照旧被拦', async () => {
  const h = harness()
  await h.invoke('write')
  const askedBefore = h.asked.length
  for (const name of ['web_search', 'web_fetch', 'mcp__github__get_me', 'mcp__misakanet__misakanet_search', 'bcdp_help']) {
    assert.equal(await h.invoke(name), undefined, `${name} 应放行`)
  }
  assert.equal(h.asked.length, askedBefore, '网络工具不触发许愿卡')
  assert.ok(await h.invoke('write'), '写操作仍被拦')
  assert.ok(await h.invoke('pwsh'), 'pwsh 仍被拦')
})
