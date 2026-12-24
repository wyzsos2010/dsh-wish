// v0.14 自检：复用调研（wish reuse）、事前验尸（wish premortem）、上线发布模式（mode deploy）。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as core from '../lib/core.js'
import { apply } from '../index.js'

const spec = (over = {}) => ({
  title: '发票导出', wish: '帮我把发票导成表格', goal: '能把发票导出成 CSV',
  plans: [{ name: '现成库' }, { name: '自己写' }],
  cases: [{ id: 'format', question: '导出成什么格式？', risk: 1, options: [{ label: 'CSV', rule: '导出 CSV' }, { label: 'Excel', rule: '导出 xlsx' }], outcomes: [0, 1] }],
  ...over,
})
function fresh(over = {}) {
  const r = core.newRecord(core.normalizeOpen(spec(over)), { id: 'w-00000014', now: 't0' })
  core.decide(r, 'format', { index: 0 }, 't1')
  r.phase = 'ready'
  return r
}

test('复用调研：校验必填与来源；采用现成必须给出处；自己实现可以没有候选', () => {
  const r = fresh()
  assert.deepEqual(r.reuse, [])
  assert.throws(() => core.addReuse(r, { searched: 'npm', decision: 'build', why: '没找到' }, 't2'), /need 必填/)
  assert.throws(() => core.addReuse(r, { need: 'CSV 导出', decision: 'build', why: '没找到' }, 't2'), /searched 必填/)
  assert.throws(() => core.addReuse(r, { need: 'CSV 导出', searched: 'npm', decision: 'copy', why: 'x' }, 't2'), /decision 只能是/)
  assert.throws(() => core.addReuse(r, { need: 'CSV 导出', searched: 'npm', decision: 'build' }, 't2'), /why 必填/)
  assert.throws(() => core.addReuse(r, { need: 'CSV 导出', searched: 'npm', decision: 'adopt', why: '现成' }, 't2'), /found 至少给一条来源/)
  assert.throws(() => core.addReuse(r, { need: 'CSV 导出', searched: 'npm', decision: 'adapt', found: [{ name: 'csv-writer', url: 'ftp://x' }], why: '现成' }, 't2'), /url 必填/)
  assert.throws(() => core.addReuse(r, { need: 'CSV 导出', searched: 'npm', decision: 'build', found: [{ name: 'x', url: 'https://x', fit: 'great' }], why: 'x' }, 't2'), /fit 只能是/)
  assert.throws(() => core.addReuse(r, { need: 'CSV 导出', searched: 'npm', decision: 'build', found: Array.from({ length: 6 }, (_, i) => ({ name: 'p' + i, url: 'https://x/' + i })), why: 'x' }, 't2'), /最多 5 条/)
  // 自己实现、搜过但没有合适的：允许 found 为空
  const none = core.addReuse(r, { need: '发票 PDF 解析', searched: 'GitHub "invoice pdf parser"、npm invoice、官方 starter', decision: 'build', why: '现有库都不支持中文电子发票版式' }, 't2')
  assert.deepEqual(none.found, [])
  assert.equal(none.decision, 'build')
  // 直接采用：必须有出处，fit 默认 reference
  const adopted = core.addReuse(r, { need: 'CSV 序列化', searched: 'npm csv-stringify、GitHub 同类项目', decision: 'adopt', found: [{ name: 'csv-stringify', url: 'https://github.com/adaltas/node-csv', fit: 'direct' }, { name: 'papaparse', url: 'https://www.papaparse.com/' }], why: 'csv-stringify 维护活跃、MIT、流式写出适合大数据量' }, 't3')
  assert.equal(adopted.found.length, 2)
  assert.equal(adopted.found[1].fit, 'reference')
  assert.equal(r.reuse.length, 2)
  const md = core.brief(r)
  assert.match(md, /## 复用调研（避免造轮子）\n- \*\*发票 PDF 解析\*\* → 自己实现：现有库都不支持中文电子发票版式（搜索：GitHub "invoice pdf parser"、npm invoice、官方 starter）/)
  assert.match(md, /- \*\*CSV 序列化\*\* → 直接采用现成的：csv-stringify 维护活跃、MIT、流式写出适合大数据量/)
  assert.match(md, /\[直接可用\] csv-stringify — https:\/\/github\.com\/adaltas\/node-csv/)
  assert.match(md, /\[仅作参考\] papaparse — https:\/\/www\.papaparse\.com\//)
  // 验收后不再补记
  r.phase = 'accepted'
  assert.throws(() => core.addReuse(r, { need: 'x', searched: 'y', decision: 'build', why: 'z' }, 't4'), /已经验收或作废/)
})

test('事前验尸：正好三条、技术/产品/工程各一、三要素必填；写进愿望单与交接单', () => {
  const r = fresh()
  const good = [
    { kind: 'technical', what: '批量导出接口', why: '一万条发票逐条查库导致超时', signal: '1000 条导出耗时超过 10 秒' },
    { kind: 'product', what: '导出格式选择', why: '用户要的是能直接报税的模板，不是通用 CSV', signal: '试用者第一句话是问能不能直接上传税务系统' },
    { kind: 'engineering', what: '电子发票解析适配', why: '各地版式不同，硬编码字段解析一换省份就坏', signal: '第二个省份的样例解析失败' },
  ]
  assert.throws(() => core.recordPremortem(r, { risks: good.slice(0, 2) }, 't2'), /正好 3 条/)
  assert.throws(() => core.recordPremortem(r, { risks: [good[0], good[1], { ...good[2], kind: 'other' }] }, 't2'), /kind 只能是/)
  assert.throws(() => core.recordPremortem(r, { risks: [good[0], good[1], { ...good[2], what: ' ' }] }, 't2'), /what 必填/)
  assert.throws(() => core.recordPremortem(r, { risks: [good[0], good[1], { ...good[2], why: '' }] }, 't2'), /why 必填/)
  assert.throws(() => core.recordPremortem(r, { risks: [good[0], good[1], { ...good[2], signal: undefined }] }, 't2'), /signal 必填/)
  assert.throws(() => core.recordPremortem(r, { risks: [good[0], { ...good[1], kind: 'technical' }, { ...good[2], kind: 'technical' }] }, 't2'), /不同维度/)
  const p = core.recordPremortem(r, { risks: good }, 't3')
  assert.equal(p.at, 't3')
  assert.equal(p.risks.length, 3)
  const md = core.brief(r)
  assert.match(md, /## 事前验尸（如果 90 天后失败了，最可能的原因）/)
  assert.match(md, /- \[技术\] 什么失败：批量导出接口；为什么：一万条发票逐条查库导致超时；第一个预警信号：1000 条导出耗时超过 10 秒/)
  assert.match(md, /- \[产品\] 什么失败：导出格式选择；为什么：用户要的是能直接报税的模板，不是通用 CSV；第一个预警信号：试用者第一句话是问能不能直接上传税务系统/)
  assert.match(md, /- \[工程\] 什么失败：电子发票解析适配；为什么：各地版式不同，硬编码字段解析一换省份就坏；第一个预警信号：第二个省份的样例解析失败/)
  assert.match(core.handoffDoc(r, [], 't9'), /## 事前验尸的预警信号\n- \[技术\] 1000 条导出耗时超过 10 秒（批量导出接口）/)
  // 再记一次是整体替换，不是追加
  const p2 = core.recordPremortem(r, { risks: [good[1], good[2], good[0]] }, 't4')
  assert.equal(p2.at, 't4')
  assert.equal(r.premortem.risks.length, 3)
  r.phase = 'accepted'
  assert.throws(() => core.recordPremortem(r, { risks: good }, 't5'), /已经验收或作废/)
})

test('上线发布模式：mode deploy 有部署门禁开工提示与评审侧重', () => {
  const s = core.normalizeOpen(spec({ mode: 'deploy' }))
  assert.equal(s.mode, 'deploy')
  assert.equal(core.WISH_MODES.deploy.label, '上线发布')
  assert.match(core.WISH_MODES.deploy.start, /部署门禁[\s\S]*回滚路径[\s\S]*线上/)
  assert.match(core.WISH_MODES.deploy.review, /部署门禁[\s\S]*回滚/)
})

test('工具层：reuse / premortem 写入愿望单，status 带出，mode deploy 生效，错误参数被拒', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-v14-'))
  let tool
  apply({
    systemPrompt: { context() {} },
    get: (k) => k === 'skills' ? { register() {} } : k === 'workingDirectory' ? { get: () => cwd } : undefined,
    tools: { register(t) { tool = t } },
    userQuestions: { ask: async (req) => { const q = req.questions?.[0]; return { answers: q?.header === '许愿 · 确认开工' ? [{ id: q.id, selected: ['开始做'] }] : [] } } },
  })
  const call = (args) => tool.execute(args, { agent: { session: { snapshotEvents: () => [{ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '许愿做一个测试' }] }, seq: 3 }] } }, signal: new AbortController().signal })
  const r = await call({ action: 'open', title: '发票导出', wish: '帮我把发票导成表格', goal: '能导出 CSV', plans: [{ name: 'A' }, { name: 'B' }], cases: [], mode: 'deploy' })
  assert.equal(r.mode, 'deploy')
  assert.match(r.modeStart, /部署门禁/)
  const id = r.id
  let e = await call({ action: 'reuse', id, need: 'CSV 序列化', searched: 'npm csv-stringify', decision: 'build', why: '想自己写' })
  assert.equal(e.status, 'reuse')
  assert.match(e.next, /已搜索，无现成方案/)
  e = await call({ action: 'reuse', id, need: 'CSV 序列化', searched: 'npm csv-stringify', found: [{ name: 'csv-stringify', url: 'https://github.com/adaltas/node-csv', fit: 'direct' }], decision: 'adopt', why: 'MIT、维护活跃' })
  assert.equal(e.status, 'reuse')
  assert.equal(e.total, 2)
  assert.match(e.next, /直接采用现成的（csv-stringify）/)
  const bad = await call({ action: 'reuse', id, need: 'x', searched: 'y', decision: 'adopt', why: 'z' })
  assert.equal(bad.status, 'error')
  assert.match(bad.message, /found 至少给一条来源/)
  const risks = [
    { kind: 'technical', what: '导出接口', why: '逐条查询超时', signal: '1000 条超过 10 秒' },
    { kind: 'product', what: '导出格式', why: '不是报税模板', signal: '试用者问能不能直接上传' },
    { kind: 'engineering', what: '版式解析', why: '硬编码字段', signal: '第二个省份解析失败' },
  ]
  let p = await call({ action: 'premortem', id, risks })
  assert.equal(p.status, 'premortem')
  assert.equal(p.premortem.risks.length, 3)
  assert.match(p.next, /预警信号/)
  const badP = await call({ action: 'premortem', id, risks: risks.slice(0, 1) })
  assert.equal(badP.status, 'error')
  assert.match(badP.message, /正好 3 条/)
  const st = await call({ action: 'status', id })
  assert.equal(st.reuse.length, 2)
  assert.equal(st.premortem.risks.length, 3)
  assert.equal(st.contract, null, '还没授权，不冻结契约')
  const md = fs.readFileSync(path.join(cwd, '.wish', id, 'WISH.md'), 'utf8')
  assert.match(md, /## 复用调研（避免造轮子）[\s\S]*csv-stringify/)
  assert.match(md, /## 事前验尸（如果 90 天后失败了，最可能的原因）[\s\S]*\[技术\][\s\S]*\[产品\][\s\S]*\[工程\]/)
})

test('设计规范：方向、签名元素、令牌必填且校验上限；写进愿望单与交接单；待验收阶段改规范会清空旧评审', () => {
  const r = fresh({ mode: 'visual' })
  assert.equal(r.design, null)
  assert.throws(() => core.recordDesign(r, { signature: '留白', tokens: ['间距 8'] }, 't2'), /direction 必填/)
  assert.throws(() => core.recordDesign(r, { direction: '极简克制', tokens: ['间距 8'] }, 't2'), /signature 必填/)
  assert.throws(() => core.recordDesign(r, { direction: '极简克制', signature: '留白', tokens: [] }, 't2'), /tokens 需要 1-12 条/)
  assert.throws(() => core.recordDesign(r, { direction: '极简克制', signature: '留白', tokens: Array.from({ length: 13 }, (_, i) => 't' + i) }, 't2'), /tokens 需要 1-12 条/)
  assert.throws(() => core.recordDesign(r, { direction: '极简克制', signature: '留白', tokens: ['间距 8'], references: Array.from({ length: 6 }, (_, i) => 'r' + i) }, 't2'), /references 需要 0-5 条/)
  assert.throws(() => core.recordDesign(r, { direction: '极简克制', signature: '留白', tokens: ['间距 8'], avoid: Array.from({ length: 9 }, (_, i) => 'a' + i) }, 't2'), /avoid 需要 0-8 条/)
  const d = core.recordDesign(r, {
    direction: '极简克制', signature: '一条 1px 的发丝分隔线加超大留白，其余全部收着',
    tokens: ['配色：主色 #5E6AD2；背景 #0D0D0D；文字主色 #F5F5F7', '正文 15px / 行高 1.5；标题 28/20/16', '间距 4/8/12/16/24/32', '圆角：按钮 6、卡片 8', '图标：Phosphor 线性 1.5px'],
    references: ['Linear.app 的仪表盘', '用户给的截图 2 张'],
    avoid: ['紫蓝渐变背景', '通篇 Inter'],
  }, 't3')
  assert.equal(d.at, 't3')
  assert.equal(d.tokens.length, 5)
  const md = core.brief(r)
  assert.match(md, /## 设计规范（界面类愿望）\n- 审美方向：极简克制\n- 签名元素（把大胆花在这里）：一条 1px 的发丝分隔线加超大留白，其余全部收着\n- 设计令牌：\n  - 配色：主色 #5E6AD2；背景 #0D0D0D；文字主色 #F5F5F7/)
  assert.match(md, /- 参考：\n  - Linear\.app 的仪表盘/)
  assert.match(md, /- 明确避开：\n  - 紫蓝渐变背景\n  - 通篇 Inter/)
  const hf = core.handoffDoc(r, [], 't9')
  assert.match(hf, /## 设计规范\n- 审美方向：极简克制\n- 签名元素：一条 1px 的发丝分隔线/)
  // 待验收时改设计规范：旧评审清空
  r.phase = 'verify'
  r.reviews = [{ axis: 'visual', verdict: 'pass', summary: '看起来过', at: 't4' }]
  core.recordDesign(r, { direction: '极简克制', signature: '只留一个签名元素：超大留白', tokens: ['间距 8/16/32'] }, 't5')
  assert.deepEqual(r.reviews, [])
  r.phase = 'accepted'
  assert.throws(() => core.recordDesign(r, { direction: '极简克制', signature: '留白', tokens: ['间距 8'] }, 't6'), /已经验收或作废/)
})

test('工具层：mode visual 下 design 写入愿望单与 status，错误参数被拒', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-v15-'))
  let tool
  apply({
    systemPrompt: { context() {} },
    get: (k) => k === 'skills' ? { register() {} } : k === 'workingDirectory' ? { get: () => cwd } : undefined,
    tools: { register(t) { tool = t } },
    userQuestions: { ask: async (req) => { const q = req.questions?.[0]; return { answers: q?.header === '许愿 · 确认开工' ? [{ id: q.id, selected: ['开始做'] }] : [] } } },
  })
  const call = (args) => tool.execute(args, { agent: { session: { snapshotEvents: () => [{ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '许愿做一个测试' }] }, seq: 3 }] } }, signal: new AbortController().signal })
  const r = await call({ action: 'open', title: '仪表盘改版', wish: '把仪表盘做得好用一点', goal: '运营能一眼看到今日异常', plans: [{ name: 'A' }, { name: 'B' }], cases: [], mode: 'visual' })
  const id = r.id
  let d = await call({ action: 'design', id, direction: '极简克制', signature: '超大留白加一个发丝分隔线', tokens: ['配色：主色 #5E6AD2；背景 #F7F7F8', '正文 15px / 行高 1.5', '间距 4/8/12/16/24/32'] })
  assert.equal(d.status, 'design')
  assert.equal(d.design.direction, '极简克制')
  assert.match(d.next, /设计规范已写进 WISH\.md[\s\S]*六维审计[\s\S]*visual/)
  const bad = await call({ action: 'design', id, direction: '极简克制', signature: '留白', tokens: [] })
  assert.equal(bad.status, 'error')
  assert.match(bad.message, /tokens 需要 1-12 条/)
  const st = await call({ action: 'status', id })
  assert.equal(st.design.signature, '超大留白加一个发丝分隔线')
  assert.equal(st.design.tokens.length, 3)
  const md = fs.readFileSync(path.join(cwd, '.wish', id, 'WISH.md'), 'utf8')
  assert.match(md, /## 设计规范（界面类愿望）[\s\S]*审美方向：极简克制[\s\S]*正文 15px \/ 行高 1\.5/)
})
