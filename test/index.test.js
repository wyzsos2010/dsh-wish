// 用假 ctx 跑完整许愿流程，不依赖 DSH 运行时。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'
import * as core from '../lib/core.js'

const answers = [
  [{ id: 'billing', selected: ['按年付'] }],
  [{ id: 'refund', selected: [], custom: '按季度扣，随时可退' }],
  [{ id: 'billing', selected: ['暂时拿不准，先按你的建议'] }],
]
const asked = []
let tool, skill, prompt
const skills = []
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-test-'))
apply({
  systemPrompt: { context: (c) => { prompt = c } },
  get: (k) => k === 'skills' ? { register: (s) => { skills.push(s); if (s.name === 'wish-flow') skill = s } } : k === 'workingDirectory' ? { get: () => cwd } : undefined,
  // 开工确认卡由用户点「开始做」；场景题仍按 answers 脚本作答。
  userQuestions: { ask: async (req) => { asked.push(req); const q = req.questions?.[0]; if (q?.header === '许愿 · 确认开工') return { answers: [{ id: q.id, selected: ['开始做'] }] }; return { answers: answers.shift() ?? [] } } },
  tools: { register: (t) => { tool = t } },
})
const session = { id: 's-index', snapshotEvents: () => [{ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '许愿做一个订阅收银台' }] }, seq: 7 }, { type: 'user/message', data: { source: { kind: 'runtime-context' } }, seq: 8 }] }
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
  assert.match(prompt.text, /显式入口，不是自动流程[\s\S]*使用dsh-wish[\s\S]*许愿做一个[\s\S]*不得调用 `wish`[\s\S]*没有 `wish`[\s\S]*尚未加载或未注入/)
  assert.equal(skill.name, 'wish-flow')
  assert.deepEqual(skills.map(s => s.name).sort(), ['wish-acceptance', 'wish-comments', 'wish-design', 'wish-diagnose', 'wish-flow', 'wish-visual'])
  assert.ok(skills.every(s => s.source === 'runtime' && s.provider === 'dsh-wish'), 'dsh-skill 读取时要求 source/provider 为字符串')
  assert.match(skills.find(s => s.name === 'wish-design').content, /wish design|wish \{ action:"design"/)
  assert.match(skills.find(s => s.name === 'wish-visual').content, /visual\/server\.cjs/)
  assert.match(skills.find(s => s.name === 'wish-diagnose').content, /diagnose\/scan\.cjs/)
  assert.match(skills.find(s => s.name === 'wish-comments').content, /references\/comment-library\/index\.md/)
  assert.match(skills.find(s => s.name === 'wish-acceptance').content, /EARS/)
  assert.ok(fs.existsSync(new URL('../lib/visual/server.cjs', import.meta.url)), 'wish-visual 指到的服务脚本真实存在')
  assert.ok(fs.existsSync(new URL('../lib/diagnose/scan.cjs', import.meta.url)), 'wish-diagnose 指到的扫描脚本真实存在')
  assert.match(skill.content, /许愿式实现/)
  assert.equal(tool.name, 'wish')
  assert.equal(tool.output.render({}, { ok: 1 })[0].text, '{"ok":1}')
})

test('wish-flow 带上从 superpowers 融入的六段指导，并保留原有主体', () => {
  const text = skill.content
  for (const part of ['### 成单读回', '### 测试卫生', '**按难度选模型**', '**交给评审者的两条要求**', '### 收到评审意见', '**收尾清理与集成的安全线**']) {
    assert.ok(text.includes(part), 'wish-flow 缺：' + part)
  }
  for (const idea of ['镜像断言', '变更探测器', '回归测试要反证', '不判清单', '规格是愿景文档', '从没提交过的文件', '用户没回答就是保留', '不写就继承当前会话模型']) {
    assert.ok(text.includes(idea), '缺关键规则：' + idea)
  }
  for (const keep of ['三条底线', '## 5. 实现（build）', '### 派活、并发与长跑', '## 6. 收尾与评审', '## 9. 常见走偏']) assert.ok(text.includes(keep), '原有结构丢失：' + keep)
})

test('open 记录 reviewFocus；tickets 记录 interfaces 并对缺失的产出给出软提醒', async () => {
  const focusSpec = { title: '带接口与评审重点', wish: '把导入做稳', goal: '导入表格不出错', plans: [{ name: '直接解析' }], cases: [], reviewFocus: ['并发导入同一文件时是否重复', '空文件导入的提示'] }
  const opened = await call({ action: 'open', ...focusSpec })
  assert.ok(opened.id)
  assert.equal(JSON.parse(fs.readFileSync(path.join(cwd, '.wish', opened.id, 'wish.json'), 'utf8')).sessionId, 's-index', '新开的愿望单记住自己属于哪个会话')
  const ready = await call({ action: 'ready', id: opened.id })
  assert.equal(ready.status, 'ready')
  const t = await call({ action: 'tickets', id: opened.id, tickets: [
    { id: 'T1', title: '解析层', check: 'node parse.test.js', produces: undefined, interfaces: { produces: ['parseCsv(text: string): Row[]'] } },
    { id: 'T2', title: '导入按钮', check: 'node ui.test.js', blockedBy: ['T1'], interfaces: { consumes: ['parseCsv(text: string): Row[]', 'saveRows(rows: Row[]): Promise<void>'] } },
  ] })
  assert.equal(t.status, 'tickets')
  assert.equal(t.interfaceWarnings.length, 1)
  assert.match(t.interfaceWarnings[0], /T2.*saveRows.*没有切片声明产出/)
  assert.match(t.next, /接口预检提醒/)
  assert.ok(t.tickets[0].interfaces.produces.includes('parseCsv(text: string): Row[]'))
  const st = await call({ action: 'status', id: opened.id })
  assert.equal(st.reviewFocus.length, 2)
  const md = fs.readFileSync(path.join(cwd, '.wish', opened.id, 'WISH.md'), 'utf8')
  for (const part of ['评审重点', '并发导入同一文件时是否重复', '产出接口：parseCsv(text: string): Row[]', '消费接口：parseCsv(text: string): Row[]；saveRows(rows: Row[]): Promise<void>']) assert.ok(md.includes(part), 'WISH.md 缺：' + part)
  const badFocus = await call({ action: 'open', id: opened.id, ...focusSpec, reviewFocus: 'x' })
  assert.equal(badFocus.status, 'error')
  assert.match(badFocus.message, /reviewFocus/)
  const badIface = await call({ action: 'tickets', id: opened.id, tickets: [{ id: 'T3', title: '坏接口', check: 'node t3.test.js', interfaces: { produces: 'not-array' } }] })
  assert.equal(badIface.status, 'error')
  assert.match(badIface.message, /interfaces\.produces/)
})

test('验收条目：lint 抓反例/模糊词/可观测对象/EARS/状态覆盖，ready 挡住不合格契约，修好后通过', async () => {
  const base = { title: '验收条目测试', wish: '做个导出', goal: '导出待办', plans: [{ name: '直接导出' }], cases: [], nonGoals: ['不做移动端'] }
  const bad = await call({ action: 'open', ...base, acceptance: [
    { criterion: '导出功能要友好易用，快速响应' },
    { criterion: '订单状态变化时要通知，失败时要重试', counterexample: '通知发了但没人收到' },
  ], states: ['待支付', '已取消'] })
  assert.ok(bad.id)
  assert.equal(bad.acceptanceLint.ok, false)
  const rules = bad.acceptanceLint.errors.map(e => e.rule)
  for (const r of ['E1', 'E3', 'E4', 'E7', 'E8']) assert.ok(rules.includes(r), '缺规则 ' + r)
  let r = await call({ action: 'ready', id: bad.id })
  assert.equal(r.status, 'blocked')
  assert.equal(r.lint.ok, false)
  assert.match(r.text, /验收检查：FAIL/)
  r = await call({ action: 'lint', id: bad.id })
  assert.equal(r.ok, false)
  assert.match(r.text, /\[E1\] AC-01/)
  const fixed = await call({ action: 'open', id: bad.id, ...base, acceptance: [
    { criterion: '在待办列表页点『导出』，浏览器下载 待办.xlsx，第一行表头是「编号/标题/状态」，数据行数等于当前列表条数', counterexample: '只显示导出数量但没有真的生成文件——字面对上了，实际没导出' },
    { criterion: 'When 订单从待支付变为已支付，系统向下单人推送 1 条通知；失败重试 3 次', counterexample: '通知发了但没人收到' },
    { criterion: 'If 订单已取消，则系统拒绝后续支付回调，列表显示「已取消」标签', counterexample: '回调返回成功但状态仍是已取消' },
  ], states: ['待支付', '已支付', '已取消'] })
  assert.equal(fixed.acceptanceLint.ok, true)
  r = await call({ action: 'ready', id: bad.id })
  assert.equal(r.status, 'ready')
  const md = fs.readFileSync(path.join(cwd, '.wish', bad.id, 'WISH.md'), 'utf8')
  for (const part of ['## 验收条目', '### AC-01', '判定方式', '> 反例：', '## 状态枚举', '机械检查：PASS']) assert.ok(md.includes(part), 'WISH.md 缺 ' + part)
  const st = await call({ action: 'status', id: bad.id })
  assert.equal(st.acceptanceCriteria.length, 3)
  assert.equal(st.acceptanceLint.ok, true)
  const b = core.board(JSON.parse(fs.readFileSync(path.join(cwd, '.wish', bad.id, 'wish.json'), 'utf8')))
  assert.equal(b.acceptanceCriteria.length, 3)
  assert.deepEqual(b.states, ['待支付', '已支付', '已取消'])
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

test('authorize → tickets → evidence → verify（待验收，不是完成）', async () => {
  let r = await call({ action: 'authorize', id })
  assert.equal(r.phase, 'build')
  r = await call({ action: 'tickets', id, tickets: [{ id: 'T1', title: '能付一年', check: 'npm test' }, { id: 'T2', title: '能退款', check: 'npm run refund-test' }] })
  assert.equal(r.tickets.length, 2)
  r = await call({ action: 'evidence', id, ticketId: 'T1', check: 'npm test', observed: '3 passed', pass: true })
  assert.deepEqual(r.progress, { done: 1, total: 2 })
  r = await call({ action: 'evidence', id, ticketId: 'T2', check: 'npm run refund-test', observed: '1 failed', pass: false })
  assert.equal(r.phase, 'build')
  r = await call({ action: 'evidence', id, ticketId: 'T2', check: 'npm run refund-test', observed: '1 passed', pass: true })
  assert.equal(r.phase, 'verify')
  assert.match(r.next, /整体检查|整体回归/)
  const md = fs.readFileSync(path.join(cwd, '.wish', id, 'WISH.md'), 'utf8')
  assert.match(md, /- \[x\] T1 能付一年/)
  assert.match(md, /1 failed/)
  assert.match(md, /- 阶段：待验收/)
  assert.match(md, /- 用户验收：未验收/)
})

test('status 列表与详情，重启后从磁盘读回', async () => {
  const list = await call({ action: 'status' })
  assert.equal(list.wishes[0].id, id)
  assert.equal(list.wishes[0].phase, 'verify')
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

test('工具层：blockedBy 挡住证据，前沿随通过推进，改 check 重新打开', async () => {
  const r = await call({ action: 'open', ...wish, cases: [] })
  const wid = r.id
  assert.match(prompt.text, /blockedBy/)
  assert.match(skill.content, /poteto-mode/)
  assert.equal((await call({ action: 'ready', id: wid })).status, 'ready')
  assert.equal((await call({ action: 'authorize', id: wid })).status, 'authorized')
  let t = await call({ action: 'tickets', id: wid, tickets: [
    { id: 'A', title: '能登录', check: 'npm run login' },
    { id: 'B', title: '能付款', check: 'npm run pay', blockedBy: ['A'] },
  ] })
  assert.deepEqual(t.ready, ['A'])
  let e = await call({ action: 'evidence', id: wid, ticketId: 'B', check: 'npm run pay', observed: 'ok', pass: true })
  assert.equal(e.status, 'error')
  assert.match(e.message, /阻塞/)
  e = await call({ action: 'evidence', id: wid, ticketId: 'A', check: 'npm run login', observed: 'ok', pass: true })
  assert.equal(e.status, 'recorded')
  assert.deepEqual(e.ready, ['B'])
  e = await call({ action: 'evidence', id: wid, ticketId: 'B', check: 'npm run pay', observed: 'ok', pass: true })
  assert.equal(e.phase, 'verify')
  t = await call({ action: 'tickets', id: wid, tickets: [{ id: 'B', title: '能付款', check: 'npm run pay -- strict' }] })
  assert.deepEqual(t.reopened, ['B'])
  assert.deepEqual(t.ready, ['B'])
  assert.equal(t.phase, 'build')
  const st = await call({ action: 'status', id: wid })
  assert.deepEqual(st.available, ['B'])
  assert.equal(st.tickets.find(x => x.id === 'B').status, 'todo')
  // 判据在授权时冻结：实现段不能自己把 check 改成别的再记通过
  e = await call({ action: 'evidence', id: wid, ticketId: 'B', check: 'npm run pay -- strict', observed: 'ok', pass: true })
  assert.equal(e.status, 'error')
  assert.match(e.message, /不能单方面改判据/)
  // 改回原判据就能继续；新判据要生效得让用户重新确认愿望单并重新授权
  await call({ action: 'tickets', id: wid, tickets: [{ id: 'B', title: '能付款', check: 'npm run pay' }] })
  e = await call({ action: 'evidence', id: wid, ticketId: 'B', check: 'npm run pay', observed: 'ok', pass: true })
  assert.equal(e.phase, 'verify')
})

test('工具层：用户故事/测试接缝、连续失败提醒、决策留痕与续做点', async () => {
  const r = await call({ action: 'open', ...wish, cases: [], stories: ['作为读者，我想先试读再订阅'], testing: ['在 HTTP 接口层断言订阅返回 201'] })
  const wid = r.id
  assert.match(prompt.text, /wish note/)
  assert.match(skill.content, /show-me-your-work/)
  assert.equal((await call({ action: 'note', id: wid, decision: '先做年付', why: '用户选的主路径' })).status, 'error')
  assert.equal((await call({ action: 'ready', id: wid })).status, 'ready')
  const auth = await call({ action: 'authorize', id: wid })
  assert.match(auth.next, /note/)
  await call({ action: 'tickets', id: wid, tickets: [{ id: 'T1', title: '能订阅', check: 'npm test' }, { id: 'T2', title: '能看订单', check: 'npm run orders' }] })
  let e = await call({ action: 'evidence', id: wid, ticketId: 'T1', check: 'npm test', observed: '1 failed: 201 expected, got 500', pass: false })
  assert.equal(e.stalled, undefined)
  assert.match(e.next, /读真实错误/)
  e = await call({ action: 'evidence', id: wid, ticketId: 'T1', check: 'npm test', observed: '1 failed: 201 expected, got 500', pass: false })
  assert.equal(e.stalled, true)
  assert.equal(e.consecutiveFailures, 2)
  assert.match(e.next, /停手[\s\S]*共同假设[\s\S]*note/)
  let st = await call({ action: 'status', id: wid })
  assert.deepEqual(st.stalled, ['T1'])
  assert.match(st.next, /T1 已连续失败 2 次以上/)
  assert.match(st.next, /可开工：T2/)
  const n = await call({ action: 'note', id: wid, ticketId: 'T1', decision: '先查路由层', why: '日志显示请求没进处理器', evidence: 'npm test 输出', result: '待验证' })
  assert.equal(n.status, 'noted')
  assert.equal(n.ticketId, 'T1')
  const saved = JSON.parse(fs.readFileSync(path.join(cwd, '.wish', wid, 'wish.json'), 'utf8'))
  assert.deepEqual(saved.stories, ['作为读者，我想先试读再订阅'])
  assert.deepEqual(saved.testing, ['在 HTTP 接口层断言订阅返回 201'])
  assert.equal(saved.notes.length, 1)
  const md = fs.readFileSync(path.join(cwd, '.wish', wid, 'WISH.md'), 'utf8')
  assert.match(md, /## 用户故事[\s\S]*先试读再订阅/)
  assert.match(md, /## 实现决策记录（只追加）[\s\S]*先查路由层[\s\S]*日志显示请求没进处理器/)
  assert.match(md, /⚠ 已连续 2 次未通过/)
  e = await call({ action: 'evidence', id: wid, ticketId: 'T1', check: 'npm test', observed: '2 passed', pass: true })
  assert.equal(e.stalled, undefined)
  e = await call({ action: 'evidence', id: wid, ticketId: 'T2', check: 'npm run orders', observed: 'ok', pass: true })
  assert.equal(e.phase, 'verify')
  assert.match(e.next, /还没有在全部切片通过之后跑整体检查/)
  st = await call({ action: 'status', id: wid })
  assert.deepEqual(st.stalled, [])
  assert.equal(st.notes.length, 1)
  assert.match(st.next, /切片都通过了，先补齐两件事再评审[\s\S]*整体检查[\s\S]*story:1[\s\S]*seam:1/)
  assert.equal(st.finalRegressionFresh, false)
})

test('工具层：kind/safety 开工提示、三轴 review 闭环与新 evidence 清空评审', async () => {
  const r = await call({ action: 'open', ...wish, cases: [] })
  const wid = r.id
  assert.equal((await call({ action: 'ready', id: wid })).status, 'ready')
  await call({ action: 'authorize', id: wid })
  let t = await call({ action: 'tickets', id: wid, tickets: [
    { id: 'T1', title: '修复重复扣款', check: 'npm run pay-test', kind: 'bug', safety: '只有 pending 订单才扣款' },
  ] })
  assert.equal(t.tickets[0].kind, 'bug')
  assert.match(t.next, /先在真实入口复现/)
  let e = await call({ action: 'evidence', id: wid, ticketId: 'T1', check: 'npm run pay-test', observed: '1 passed', pass: true })
  assert.equal(e.phase, 'verify')
  assert.match(e.next, /整体检查/)
  e = await call({ action: 'evidence', id: wid, check: 'npm test', observed: 'all passed', pass: true })
  assert.equal(e.phase, 'verify')
  assert.match(e.next, /还缺：规格轴（spec）、规范轴（standards）、影响范围轴（blast_radius）/)
  assert.equal((await call({ action: 'review', id: wid, axis: 'spec', verdict: 'pass', summary: '符合愿望单' })).verdict, 'pass')
  await call({ action: 'review', id: wid, axis: 'standards', verdict: 'pass', summary: '命名清楚' })
  let rev = await call({ action: 'review', id: wid, axis: 'blast_radius', verdict: 'issues', summary: 'src/pay.js:42 缺少 pending 检查' })
  assert.equal(rev.verdict, 'issues')
  assert.match(rev.next, /清空旧评审.*重新评审三轴/)
  assert.deepEqual(rev.missing, ['spec', 'standards'])
  rev = await call({ action: 'review', id: wid, axis: 'blast_radius', verdict: 'pass', summary: '已补检查并实跑' })
  assert.match(rev.next, /还缺：规格轴（spec）、规范轴（standards）/)
  await call({ action: 'review', id: wid, axis: 'spec', verdict: 'pass', summary: '符合愿望单' })
  rev = await call({ action: 'review', id: wid, axis: 'standards', verdict: 'pass', summary: '符合仓库约定' })
  assert.match(rev.next, /三轴评审通过/)
  let st = await call({ action: 'status', id: wid })
  assert.equal(st.reviews.length, 3)
  assert.match(st.next, /三轴评审通过/)
  const md = fs.readFileSync(path.join(cwd, '.wish', wid, 'WISH.md'), 'utf8')
  assert.match(md, /## 最终评审（针对当前 diff）[\s\S]*规格轴：通过[\s\S]*影响范围轴：通过/)
  e = await call({ action: 'evidence', id: wid, check: 'npm test', observed: 'all passed', pass: true })
  assert.equal(e.phase, 'verify')
  assert.match(e.next, /还缺：规格轴（spec）、规范轴（standards）、影响范围轴（blast_radius）/)
  st = await call({ action: 'status', id: wid })
  assert.deepEqual(st.reviews, [])
  assert.match(skill.content, /blast_radius 影响范围轴/)
  assert.match(prompt.text, /wish review/)
})

test('工具层：mode 开工提示、lesson 项目教训与 handoff 交接单', async () => {
  const r = await call({ action: 'open', ...wish, cases: [], mode: 'perf' })
  const wid = r.id
  assert.equal(r.mode, 'perf')
  assert.match(r.modeStart, /基线/)
  assert.equal(r.lessons, 0)
  assert.equal((await call({ action: 'open', ...wish, cases: [], mode: 'party' })).status, 'error')
  assert.equal((await call({ action: 'ready', id: wid })).status, 'ready')
  const a = await call({ action: 'authorize', id: wid })
  assert.match(a.next, /本单模式「性能」/)
  await call({ action: 'tickets', id: wid, tickets: [{ id: 'T1', title: '基线', check: 'node bench.js' }] })
  const lesson = await call({ action: 'lesson', mistake: '改完没重跑基准', fix: '把 bench 接进 npm run bench 并在提交前跑', evidence: 'bench.js:3' })
  assert.equal(lesson.status, 'lesson')
  assert.equal(lesson.total, 1)
  assert.equal((await call({ action: 'lesson', mistake: '只有错误' })).status, 'error')
  let st = await call({ action: 'status', id: wid })
  assert.equal(st.mode, 'perf')
  assert.equal(st.lessons.length, 1)
  assert.match(st.next, /项目里记着 1 条教训/)
  const h = await call({ action: 'handoff', id: wid })
  assert.equal(h.status, 'handoff')
  assert.match(h.file, /HANDOFF\.md$/)
  const md = fs.readFileSync(path.join(cwd, h.file), 'utf8')
  assert.match(md, /# 交接单：订阅收银台/)
  assert.match(md, /模式：性能/)
  assert.match(md, /改完没重跑基准 → 把 bench 接进 npm run bench/)
  const all = await call({ action: 'status' })
  assert.equal(all.lessons.length, 1)
  assert.ok(all.wishes.length > 0)
  const e = await call({ action: 'evidence', id: wid, ticketId: 'T1', check: 'node bench.js', observed: 'p95 120ms', pass: true })
  assert.equal(e.phase, 'verify')
  assert.equal((await call({ action: 'evidence', id: wid, check: 'npm test', observed: 'all passed', pass: true })).phase, 'verify')
  const wishMd = fs.readFileSync(path.join(cwd, '.wish', wid, 'WISH.md'), 'utf8')
  assert.match(wishMd, /## 项目教训（防复发）[\s\S]*改完没重跑基准 → 把 bench 接进 npm run bench/)
  st = await call({ action: 'status', id: wid })
  assert.match(st.next, /本单模式「性能」[\s\S]*项目里记着 1 条教训/)
})

test('工具层：修订需求清空旧评审，重新授权后进入待验收并要求重跑整体回归与重评', async () => {
  const r = await call({ action: 'open', ...wish, cases: [] })
  const wid = r.id
  await call({ action: 'ready', id: wid })
  await call({ action: 'authorize', id: wid })
  await call({ action: 'tickets', id: wid, tickets: [{ id: 'T1', title: '能付款', check: 'npm test' }] })
  await call({ action: 'evidence', id: wid, ticketId: 'T1', check: 'npm test', observed: 'ok', pass: true })
  await call({ action: 'evidence', id: wid, check: 'npm test', observed: 'all passed', pass: true })
  for (const axis of ['spec', 'standards', 'blast_radius']) await call({ action: 'review', id: wid, axis, verdict: 'pass', summary: '通过' })
  let st = await call({ action: 'status', id: wid })
  assert.equal(st.reviews.length, 3)
  const rev = await call({ action: 'open', ...wish, goal: '让用户能付费订阅并能退款', cases: [], id: wid })
  assert.equal(rev.phase, 'clarify')
  st = await call({ action: 'status', id: wid })
  assert.deepEqual(st.reviews, [])
  assert.equal((await call({ action: 'ready', id: wid })).status, 'ready')
  const a = await call({ action: 'authorize', id: wid })
  assert.equal(a.phase, 'verify')
  assert.match(a.next, /重做三轴[\s\S]*还没有在全部切片通过之后跑整体检查/)
  const t = await call({ action: 'tickets', id: wid, tickets: [{ id: 'T1', title: '能付款', check: 'npm test' }] })
  assert.equal(t.phase, 'verify')
  assert.match(t.next, /还没有在全部切片通过之后跑整体检查/)
  assert.deepEqual((await call({ action: 'status', id: wid })).reviews, [])
})

test('工具层：坏教训文件不拖垮写入，也不静默覆盖', async () => {
  const dir = path.join(cwd, '.wish')
  fs.writeFileSync(path.join(dir, 'lessons.json'), '{bad json', 'utf8')
  assert.ok(Array.isArray((await call({ action: 'status' })).lessons))
  const r = await call({ action: 'lesson', mistake: '再次手改坏了教训文件', fix: '把校验放进读取函数', evidence: 'store.js' })
  assert.equal(r.status, 'lesson')
  assert.equal(r.total, 1)
  const backup = fs.readdirSync(dir).find(f => f.startsWith('lessons.json.corrupt-'))
  assert.ok(backup, '坏文件应改名留底')
  assert.equal(fs.readFileSync(path.join(dir, backup), 'utf8'), '{bad json')
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'lessons.json'), 'utf8')).length, 1)
  fs.writeFileSync(path.join(dir, 'lessons.json'), JSON.stringify([null, { mistake: '只写了一半' }, { mistake: '没跑回归', fix: '接进 pretest' }]), 'utf8')
  const st = await call({ action: 'status' })
  assert.equal(st.lessons.length, 1)
  assert.equal(st.lessons[0].mistake, '没跑回归')
  const r2 = await call({ action: 'lesson', mistake: '同类错误', fix: '加断言', evidence: 'index.test.js:325 这条测试' })
  assert.equal(r2.total, 2)
  // 没有证据的教训不进项目约束
  const bare = await call({ action: 'lesson', mistake: '只有结论', fix: '加断言' })
  assert.equal(bare.status, 'error')
  assert.match(bare.message, /evidence 300 字以内且必填/)
})

test('工具层：可选加评轴不替代三轴，记 issues 清空其他轴并要求重评', async () => {
  const r = await call({ action: 'open', ...wish, cases: [] })
  const wid = r.id
  await call({ action: 'ready', id: wid })
  await call({ action: 'authorize', id: wid })
  await call({ action: 'tickets', id: wid, tickets: [{ id: 'T1', title: 'a', check: 'c' }] })
  await call({ action: 'evidence', id: wid, ticketId: 'T1', check: 'c', observed: 'ok', pass: true })
  await call({ action: 'evidence', id: wid, check: 'npm test', observed: 'all passed', pass: true })
  let rev = await call({ action: 'review', id: wid, axis: 'adversarial', verdict: 'pass', summary: '找不到反例' })
  assert.equal(rev.verdict, 'pass')
  assert.deepEqual(rev.missing, ['spec', 'standards', 'blast_radius'])
  await call({ action: 'review', id: wid, axis: 'spec', verdict: 'pass', summary: '符合愿望单' })
  await call({ action: 'review', id: wid, axis: 'standards', verdict: 'pass', summary: '命名清楚' })
  rev = await call({ action: 'review', id: wid, axis: 'blast_radius', verdict: 'pass', summary: '安全事实已证实' })
  assert.match(rev.next, /三轴评审通过/)
  let st = await call({ action: 'status', id: wid })
  assert.equal(st.reviews.length, 4)
  rev = await call({ action: 'review', id: wid, axis: 'security', verdict: 'issues', summary: 'src/auth.js:12 缺少权限校验' })
  assert.equal(rev.verdict, 'issues')
  st = await call({ action: 'status', id: wid })
  assert.deepEqual(st.reviews.map(x => x.axis), ['security'])
  assert.match(st.next, /未解决的问题（安全与权限）/)
  await call({ action: 'evidence', id: wid, check: 'npm test', observed: 'ok', pass: true })
  st = await call({ action: 'status', id: wid })
  assert.deepEqual(st.reviews, [])
})

test('工具层：整体回归、要求覆盖、三轴评审与用户验收逐道放行', async () => {
  const r = await call({ action: 'open', ...wish, cases: [], stories: ['作为读者，我想先试读再订阅'], testing: ['在 HTTP 接口层断言订阅返回 201'] })
  const wid = r.id
  await call({ action: 'ready', id: wid })
  assert.equal((await call({ action: 'accept', id: wid })).status, 'blocked', '还没开工不能验收')
  assert.equal((await call({ action: 'accept', id: wid })).phase, 'ready')
  await call({ action: 'authorize', id: wid })
  let t = await call({ action: 'tickets', id: wid, tickets: [{ id: 'T1', title: '能订阅', check: 'npm test' }] })
  assert.equal(t.coverage.total, 2)
  assert.equal(t.coverage.covered, 0)
  assert.deepEqual(t.coverage.missing.map(x => x.ref), ['story:1', 'seam:1'])
  assert.match(t.next, /还有 2 条要求没有切片认领/)
  let e = await call({ action: 'evidence', id: wid, ticketId: 'T1', check: 'npm test', observed: '2 passed', pass: true })
  assert.equal(e.phase, 'verify')
  assert.match(e.next, /整体检查/)
  // 整体回归没跑：评审与验收都挡住
  let rev = await call({ action: 'review', id: wid, axis: 'spec', verdict: 'pass', summary: '对上愿望单' })
  assert.equal(rev.status, 'error')
  assert.match(rev.message, /整体检查/)
  let acc = await call({ action: 'accept', id: wid, confirmAssumptions: true })
  assert.equal(acc.status, 'blocked')
  assert.match(acc.blockers.join(' '), /整体检查/)
  // 整体回归通过后，还差要求认领与三轴评审
  e = await call({ action: 'evidence', id: wid, check: 'npm test', observed: '2 passed (full suite)', pass: true })
  assert.equal(e.phase, 'verify')
  rev = await call({ action: 'review', id: wid, axis: 'spec', verdict: 'pass', summary: '对上愿望单' })
  assert.equal(rev.status, 'error')
  assert.match(rev.message, /还有 2 条要求没有切片认领：story:1（作为读者，我想先试读再订阅）、seam:1/)
  acc = await call({ action: 'accept', id: wid, confirmAssumptions: true })
  assert.match(acc.blockers.join(' '), /story:1/)
  // 补认领：不改 check，不重开，整体回归仍有效
  t = await call({ action: 'tickets', id: wid, tickets: [{ id: 'T1', title: '能订阅', check: 'npm test', covers: ['story:1', 'seam:1'] }] })
  assert.equal(t.phase, 'verify')
  assert.deepEqual(t.coverage.missing, [])
  assert.match(t.next, /整体回归通过、要求都有切片认领了[\s\S]*还缺：规格轴/)
  assert.equal((await call({ action: 'status', id: wid })).finalRegressionFresh, true)
  // 乱写认领编号：工具返回明确错误，不落盘
  const bad = await call({ action: 'tickets', id: wid, tickets: [{ id: 'T1', title: '能订阅', check: 'npm test', covers: ['story:9'] }] })
  assert.equal(bad.status, 'error')
  assert.match(bad.message, /不存在的用户故事：story:9/)
  for (const [axis, summary] of [['spec', '对上愿望单'], ['standards', '命名清楚'], ['blast_radius', '调用方都已核对']]) rev = await call({ action: 'review', id: wid, axis, verdict: 'pass', summary })
  assert.match(rev.next, /三轴评审通过，但这还不是验收[\s\S]*accept/)
  acc = await call({ action: 'accept', id: wid, summary: '用户说：就是我要的' })
  assert.equal(acc.status, 'accepted')
  assert.equal(acc.phase, 'accepted')
  assert.equal(acc.acceptance.note, '用户说：就是我要的')
  assert.equal(acc.acceptance.turn, 7)
  assert.match(acc.next, /用户已验收[\s\S]*交付/)
  const st = await call({ action: 'status', id: wid })
  assert.equal(st.phase, 'accepted')
  assert.equal(st.acceptance.note, '用户说：就是我要的')
  assert.deepEqual(st.coverage.map(x => [x.ref, x.tickets]), [['story:1', ['T1']], ['seam:1', ['T1']]])
  assert.equal(st.finalRegressionFresh, true)
  assert.match(st.next, /用户已验收/)
  const md = fs.readFileSync(path.join(cwd, '.wish', wid, 'WISH.md'), 'utf8')
  assert.match(md, /- 阶段：已验收/)
  assert.match(md, /- 用户验收：已验收.*用户说：就是我要的/)
  assert.equal((await call({ action: 'accept', id: wid })).status, 'already')
  // 验收之后又有新证据：退回待验收，评审与验收作废
  e = await call({ action: 'evidence', id: wid, check: 'npm test', observed: '2 passed again', pass: true })
  assert.equal(e.phase, 'verify')
  const st2 = await call({ action: 'status', id: wid })
  assert.equal(st2.acceptance, null)
  assert.deepEqual(st2.reviews, [])
  // 清单里出现已验收之外的动作提示
  assert.equal((await call({ action: 'accept', id: wid })).status, 'blocked')
})

test('工具层：用户拿不准的规则在验收时要用户确认；没确认只停在待验收', async () => {
  answers.push([{ id: 'billing', selected: ['按年付'] }], [{ id: 'refund', selected: ['暂时拿不准，先按你的建议'] }])
  const r = await call({ action: 'open', ...wish, cases: [cases[0], cases[1]] })
  const wid = r.id
  assert.equal(r.status, 'decided')
  const r2 = await call({ action: 'next', id: wid })
  assert.equal(r2.status, 'deferred')
  await call({ action: 'ready', id: wid })
  await call({ action: 'authorize', id: wid })
  let t = await call({ action: 'tickets', id: wid, tickets: [{ id: 'T1', title: '能收钱', check: 'npm test', covers: ['rule:billing', 'rule:refund'] }] })
  assert.equal(t.coverage.covered, 2)
  await call({ action: 'evidence', id: wid, ticketId: 'T1', check: 'npm test', observed: '1 passed', pass: true })
  await call({ action: 'evidence', id: wid, check: 'npm test', observed: '1 passed', pass: true })
  for (const axis of ['spec', 'standards', 'blast_radius']) await call({ action: 'review', id: wid, axis, verdict: 'pass', summary: '通过' })
  let acc = await call({ action: 'accept', id: wid })
  assert.equal(acc.status, 'blocked')
  assert.deepEqual(acc.assumptions.map(x => [x.caseId, x.kind]), [['refund', 'assumed']])
  assert.match(acc.next, /逐条告诉用户[\s\S]*七天内原路全退/)
  assert.equal((await call({ action: 'status', id: wid })).phase, 'verify', '没确认不落验收')
  acc = await call({ action: 'accept', id: wid, confirmAssumptions: true })
  assert.equal(acc.status, 'accepted')
})

test('工具层：开工前用 aim 定野心档与瓶颈；10x 以上没有测试接缝被拒；写进愿望单与状态', async () => {
  const r = await call({ action: 'open', ...wish, cases: [], testing: ['在 HTTP 接口层断言订阅返回 201'] })
  const wid = r.id
  assert.equal(r.phase, 'clarify')
  let a = await call({ action: 'aim', id: wid, multiplier: '2x', bigger: '把上线从三个月缩到六周', bottleneck: '手写页面模板太慢' })
  assert.equal(a.status, 'aimed')
  assert.equal(a.phase, 'clarify', '定档不是开工')
  assert.equal(a.ambition.multiplier, '2x')
  assert.match(a.next, /2 倍 · 同样的事做得更快[\s\S]*手速[\s\S]*不等于开工/)
  assert.equal((await call({ action: 'authorize', id: wid })).status, 'blocked', '定档后仍要 ready 与用户授权')
  await call({ action: 'ready', id: wid })
  a = await call({ action: 'aim', id: wid, multiplier: '10x', bigger: '让小团队一个人就能运营整套订阅收银', bottleneck: '没法确认自动改动的计费逻辑是对的' })
  assert.equal(a.status, 'aimed')
  assert.match(a.next, /10 倍 · 换一种做法[\s\S]*验证/)
  let st = await call({ action: 'status', id: wid })
  assert.equal(st.ambition.multiplier, '10x')
  assert.equal(st.ambition.bigger, '让小团队一个人就能运营整套订阅收银')
  const md = fs.readFileSync(path.join(cwd, '.wish', wid, 'WISH.md'), 'utf8')
  assert.match(md, /## 野心与瓶颈[\s\S]*10 倍 · 换一种做法（这一档通常撞的是：验证）[\s\S]*第一个瓶颈：没法确认自动改动的计费逻辑是对的/)
  // 开工后不再改档
  await call({ action: 'authorize', id: wid })
  a = await call({ action: 'aim', id: wid, multiplier: '100x', bigger: 'x', bottleneck: 'y' })
  assert.equal(a.status, 'error')
  assert.match(a.message, /已经开始实现，不再改野心档/)
  assert.equal((await call({ action: 'status', id: wid })).ambition.multiplier, '10x')
  // 校验
  const plain = await call({ action: 'open', ...wish, cases: [] })
  assert.equal((await call({ action: 'aim', id: plain.id, multiplier: '10x', bigger: '换做法', bottleneck: '验证' })).status, 'error')
  assert.match((await call({ action: 'aim', id: plain.id, multiplier: '10x', bigger: '换做法', bottleneck: '验证' })).message, /10x 的野心不能跳过检查[\s\S]*testing/)
  assert.equal((await call({ action: 'aim', id: plain.id, multiplier: '9x', bigger: 'x', bottleneck: 'y' })).status, 'error')
  assert.equal((await call({ action: 'aim', id: plain.id, multiplier: '5x', bigger: ' ', bottleneck: 'y' })).status, 'error')
  assert.equal((await call({ action: 'aim', id: wid, multiplier: '5x', bigger: 'x', bottleneck: 'y' })).message, '已经开始实现，不再改野心档；要改先修订愿望单')
})

test('工具层：impossible 记录、列出、复测；状态带出清单；做到了留作记录', async () => {
  let l = await call({ action: 'impossible' })
  assert.equal(l.status, 'impossible')
  assert.equal(l.open, 0)
  assert.deepEqual(l.entries, [])
  assert.equal((await call({ action: 'impossible', op: 'add', tried: 'x', failedCheck: 'y' })).status, 'error')
  assert.equal((await call({ action: 'impossible', op: 'add', task: '跨文件问答', failedCheck: 'y' })).status, 'error')
  let add = await call({ action: 'impossible', op: 'add', task: '一次读完 200 个文件并答对跨文件问题', tried: '单次提示塞入全部文件，没有索引', failedCheck: '漏掉第 150 个文件里的定义', cause: 'model' })
  assert.equal(add.status, 'impossible')
  assert.equal(add.op, 'add')
  assert.match(add.entry.id, /^i-[a-f0-9]{8}$/)
  assert.match(add.file, /IMPOSSIBLE\.md$/)
  assert.match(add.next, /复测/)
  const iid = add.entry.id
  l = await call({ action: 'impossible', op: 'list' })
  assert.equal(l.total, 1); assert.equal(l.open, 1)
  assert.equal(l.entries[0].task, '一次读完 200 个文件并答对跨文件问题')
  const file = path.join(cwd, add.file)
  const md = fs.readFileSync(file, 'utf8')
  assert.match(md, /^# IMPOSSIBLE/)
  assert.match(md, /## 还没做到（1）[\s\S]*一次读完 200 个文件并答对跨文件问题[\s\S]*原因：模型暂时做不到[\s\S]*单次提示塞入全部文件/)
  // 状态不带 id 时带出项目清单
  let st = await call({ action: 'status' })
  assert.equal(st.impossible.open, 1)
  assert.equal(st.impossible.entries[0].id, iid)
  // 复测：still 保持未解决
  let r = await call({ action: 'impossible', op: 'retest', entry: iid, outcome: 'still', observed: '换了更大的上下文窗口，还是漏掉一个定义' })
  assert.equal(r.status, 'impossible')
  assert.equal(r.entry.status, 'open')
  assert.equal(r.entry.retests.length, 1)
  // solved 必须带 observed
  r = await call({ action: 'impossible', op: 'retest', entry: iid, outcome: 'solved' })
  assert.equal(r.status, 'error')
  assert.match(r.message, /observed 必填/)
  r = await call({ action: 'impossible', op: 'retest', entry: iid, outcome: 'solved', observed: '先建符号索引再按需读取，30 题全对' })
  assert.equal(r.entry.status, 'solved')
  assert.equal(r.entry.solvedAt, r.entry.retests.at(-1).at)
  assert.match(r.next, /这次做到了/)
  l = await call({ action: 'impossible', op: 'list' })
  assert.equal(l.total, 1); assert.equal(l.open, 0)
  assert.match(fs.readFileSync(file, 'utf8'), /## 还没做到（0）[\s\S]*## 已经做到（1）[\s\S]*复测.*做到了 — 先建符号索引再按需读取，30 题全对/)
  // 已解决的不再复测；不存在的条目报错
  r = await call({ action: 'impossible', op: 'retest', entry: iid, outcome: 'still' })
  assert.equal(r.status, 'error')
  assert.match(r.message, /已经标记为做到/)
  r = await call({ action: 'impossible', op: 'retest', entry: 'i-ffffffff', outcome: 'still' })
  assert.equal(r.status, 'error')
  assert.match(r.message, /没有这个条目：i-ffffffff/)
  assert.equal((await call({ action: 'impossible', op: 'retest', entry: iid, outcome: 'maybe' })).status, 'error')
  assert.equal((await call({ action: 'impossible', op: 'drop' })).status, 'error')
  // handoff 与 WISH.md 指引到 IMPOSSIBLE.md
  const h = await call({ action: 'handoff', id })
  assert.match(fs.readFileSync(path.join(cwd, h.file), 'utf8'), /\.wish\/IMPOSSIBLE\.md/)
})
