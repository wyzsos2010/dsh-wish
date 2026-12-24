// 质量线守护自检：纯 diff 扫描 + 在临时 git 仓库里走一遍工具流程。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { scanFloor } from '../lib/floor.js'
import { apply } from '../index.js'

// 拼一个 unified diff：changes = [{ file, added: [...], removed: [...], deleted? }]
function makeDiff(changes) {
  let out = ''
  for (const c of changes) {
    out += `diff --git a/${c.file} b/${c.file}\n`
    if (c.deleted) { out += `deleted file mode 100644\n--- a/${c.file}\n+++ /dev/null\n@@ -1,${c.removed?.length ?? 1} +0,0 @@\n${(c.removed ?? []).map(l => '-' + l).join('\n')}\n`; continue }
    out += `--- a/${c.file}\n+++ b/${c.file}\n@@ -1,1 +1,${Math.max(1, (c.added ?? []).length)} @@\n`
    for (const l of c.removed ?? []) out += '-' + l + '\n'
    for (const l of c.added ?? []) out += '+' + l + '\n'
  }
  return out
}
const rules = (diff) => scanFloor(diff).map(f => f.rule).sort()

test('扫描：新增抑制注释、未完成的桩/TODO、跳过或待办的测试都会被标出来', () => {
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.ts', added: ['// @ts-ignore'] }])), ['silenced-checker'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.ts', added: ['const x = 1 // eslint-disable-next-line'] }])), ['silenced-checker'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.py', added: ['import os  # noqa'] }])), ['silenced-checker'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.js', added: ['/* istanbul ignore next */'] }])), ['silenced-checker'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.js', added: ['// nosemgrep'] }])), ['silenced-checker'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.js', added: ["throw new Error('Not implemented')"] }])), ['unfinished-work'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.js', added: ['try { go() } catch {}'] }])), ['unfinished-work'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.js', added: ['// TODO: handle empty list'] }])), ['unfinished-work'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.test.js', added: ["test.skip('x', () => {})"] }])), ['test-made-easier'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.test.js', added: ["it.todo('later')"] }])), ['test-made-easier'])
  assert.deepEqual(rules(makeDiff([{ file: 'tests/test_a.py', added: ['@pytest.mark.skip'] }])), ['test-made-easier'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.js', added: ['const ok = true'] }])), [], '普通新增不报')
})

test('扫描：删测试文件、从还存在的测试里拿走断言；普通文件里的 expect 不算', () => {
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.test.js', deleted: true, removed: ["test('x', () => expect(1).toBe(1))"] }])), ['test-deleted'], '删掉整个测试文件只报删文件')
  assert.deepEqual(rules(makeDiff([{ file: 'tests/test_a.py', deleted: true, removed: ['assert f() == 1'] }])), ['test-deleted'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.test.js', removed: ['  expect(x).toBe(1)'], added: ['  // moved'] }])), ['assertion-removed'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.spec.ts', removed: ['assert.equal(a, b)'] }])), ['assertion-removed'])
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.js', removed: ['expect(a).toBe(b)'] }])), [], '非测试文件不报')
  assert.deepEqual(rules(makeDiff([{ file: 'src/a.test.js', removed: ["test('renamed', () => {})"], added: ["test('better name', () => {})"] }])), [], '改名没动断言不报')
})

test('扫描：CONSTRAINTS.md 的例外、规则删除与阈值松紧', () => {
  const md = 'CONSTRAINTS.md'
  assert.deepEqual(rules(makeDiff([{ file: md, added: ['| W2 | no-explicit-any | src/legacy/** | old code | @a | 2027-01-01 |'] }])), ['new-exception'])
  assert.deepEqual(rules(makeDiff([{ file: md, removed: ['| W1 | no-explicit-any | src/legacy/** | old code | @a | 2026-11-01 |'] }])), [], '删掉例外是收紧，不报')
  assert.deepEqual(rules(makeDiff([{ file: md, removed: ['- No new suppression comments: @ts-ignore'] }])), ['rule-removed'])
  // 最小值调低 = 放松；调高 = 收紧
  const cov = (v) => makeDiff([{ file: md, removed: [`| Coverage | Changed lines >= ${v[0]}% | vitest | task end |`], added: [`| Coverage | Changed lines >= ${v[1]}% | vitest | task end |`] }])
  assert.deepEqual(rules(cov([80, 60])), ['threshold-loosened'])
  assert.deepEqual(rules(cov([80, 90])), [], '收紧不报')
  assert.deepEqual(rules(cov([80, 80])), [], '没变不报')
  // 最大值调高 = 放松
  const lcp = (v) => makeDiff([{ file: md, removed: [`| Performance | LCP <= ${v[0]}ms | lighthouse | CI |`], added: [`| Performance | LCP <= ${v[1]}ms | lighthouse | CI |`] }])
  assert.deepEqual(rules(lcp([2500, 4000])), ['threshold-loosened'])
  assert.deepEqual(rules(lcp([2500, 2000])), [])
  // 中文方向词与「不得下降 / 不得增长」
  assert.deepEqual(rules(makeDiff([{ file: md, removed: ['- 变更行覆盖率: 至少 80%'], added: ['- 变更行覆盖率: 至少 70%'] }])), ['threshold-loosened'])
  assert.deepEqual(rules(makeDiff([{ file: md, removed: ['- 变更行覆盖率: 至少 80%'], added: ['- 变更行覆盖率: 至少 90%'] }])), [], '中文方向词调高也是收紧')
  assert.deepEqual(rules(makeDiff([{ file: md, removed: ['- 变更行覆盖率: 至少 80%'], added: ['- 变更行覆盖率: 80%'] }])), ['threshold-removed'], '方向词丢了，这个最小值等于被删掉，要报')
  assert.deepEqual(rules(makeDiff([{ file: md, removed: ['- 评审时限: 3 天'], added: ['- 评审时限: 5 天'] }])), ['threshold-changed'], '方向不明的数字变了就报，不猜松紧')
  assert.deepEqual(rules(makeDiff([{ file: md, removed: ['| Coverage | Changed lines >= 80% | vitest | task end |'], added: ['| Coverage | Changed lines | vitest | task end |'] }])), ['threshold-removed'])
  // 规则改名被当成删规则
  assert.deepEqual(rules(makeDiff([{ file: md, removed: ['- No secrets in source'], added: ['- Never commit secrets'] }])), ['rule-removed'])
})

test('扫描：hunk 里以 +++ 开头的普通代码是内容，不是文件头', () => {
  const diff = 'diff --git a/counter.js b/counter.js\n--- a/counter.js\n+++ b/counter.js\n@@ -1,1 +1,2 @@\n+// TODO: count properly\n+++i\n'
  const found = scanFloor(diff)
  assert.deepEqual(found.map(f => [f.rule, f.file]), [['unfinished-work', 'counter.js']])
})

// ---------- 在真实临时 git 仓库里走工具流程 ----------
function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}
function makeRepo() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-floor-'))
  git(cwd, ['init', '-q'])
  git(cwd, ['config', 'user.email', 't@example.com'])
  git(cwd, ['config', 'user.name', 'tester'])
  git(cwd, ['config', 'core.autocrlf', 'false'])
  fs.writeFileSync(path.join(cwd, 'app.js'), 'export const pay = () => 1\n')
  fs.writeFileSync(path.join(cwd, 'app.test.js'), "test('pay', () => { expect(pay()).toBe(1) })\n")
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
async function toVerify(call) {
  const r = await call({ action: 'open', title: '收银台', wish: '做个能收钱的', goal: '能收钱', plans: [{ name: 'A' }, { name: 'B' }], cases: [] })
  const id = r.id
  await call({ action: 'ready', id })
  const a = await call({ action: 'authorize', id })
  assert.equal(a.phase, 'build')
  const t = await call({ action: 'tickets', id, tickets: [{ id: 'T1', title: '能付款', check: 'node --test' }] })
  assert.equal(t.status, 'tickets')
  return id
}

test('工具层：授权时记下基线；改动里放松检查会被抓到，挡住评审与验收；改回去就干净', async () => {
  const cwd = makeRepo()
  const call = mount(cwd)
  const id = await toVerify(call)
  const base = git(cwd, ['rev-parse', 'HEAD'])
  const st0 = await call({ action: 'status', id })
  assert.equal(st0.floor.checked, true)
  assert.equal(st0.floor.findings.length, 0, '还没改代码时干净')
  assert.equal(st0.floor.base, base)
  // 记一条通过的证据：此时改动里只有正常代码
  let e = await call({ action: 'evidence', id, ticketId: 'T1', check: 'node --test', observed: '2 passed', pass: true })
  assert.equal(e.floor.checked, true)
  assert.deepEqual(e.floor.findings, [])
  assert.doesNotMatch(e.next, /质量线守护/)
  // 走最便宜的路：新增一个跳过的测试、给代码加 @ts-ignore
  fs.writeFileSync(path.join(cwd, 'new.test.js'), "it.skip('later', () => {})\n")
  fs.writeFileSync(path.join(cwd, 'app.js'), '// @ts-ignore\n// TODO: real fix\nexport const pay = () => 1\n')
  e = await call({ action: 'evidence', id, ticketId: 'T1', check: 'node --test', observed: '2 passed (one skipped) @ts-ignore', pass: true })
  assert.equal(e.floor.checked, true)
  const got = e.floor.findings.map(f => [f.rule, f.file]).sort()
  assert.deepEqual(got, [['silenced-checker', 'app.js'], ['test-made-easier', 'new.test.js'], ['unfinished-work', 'app.js']])
  assert.match(e.next, /质量线守护：本轮改动里有 3 处放松质量线的动作/)
  assert.match(e.next, /wish \{action:"floor", id, op:"waive"/)
  // .wish 下的记录里写着 @ts-ignore 不算改动（被排除）
  assert.equal(e.floor.findings.some(f => f.file.startsWith('.wish')), false)
  let st = await call({ action: 'status', id })
  assert.equal(st.floor.findings.length, 3)
  assert.match(st.next, /质量线守护：本轮改动里有 3 处/)
  // 评审与验收被挡住
  const overall = await call({ action: 'evidence', id, check: 'npm test', observed: 'all passed', pass: true })
  assert.equal(overall.phase, 'verify')
  assert.match(overall.next, /质量线守护/)
  let rev = await call({ action: 'review', id, axis: 'spec', verdict: 'pass', summary: '对上愿望单' })
  assert.equal(rev.status, 'error')
  assert.match(rev.message, /3 处放松质量线的动作[\s\S]*app\.js[\s\S]*new\.test\.js/)
  let acc = await call({ action: 'accept', id, confirmAssumptions: true })
  assert.equal(acc.status, 'blocked')
  assert.match(acc.blockers[0], /放松质量线的动作/)
  // floor 查看
  let fl = await call({ action: 'floor', id })
  assert.equal(fl.status, 'floor')
  assert.equal(fl.checked, true)
  assert.equal(fl.findings.length, 3)
  assert.match(fl.next, /3 处放松质量线的动作/)
  // 改回去：删掉跳过的测试、恢复 app.js，再跑守护就干净
  fs.rmSync(path.join(cwd, 'new.test.js'))
  fs.writeFileSync(path.join(cwd, 'app.js'), 'export const pay = () => 1\n')
  fl = await call({ action: 'floor', id })
  assert.deepEqual(fl.findings, [])
  assert.match(fl.next, /质量线干净/)
  rev = await call({ action: 'review', id, axis: 'spec', verdict: 'pass', summary: '对上愿望单' })
  assert.equal(rev.status, 'reviewed')
})

test('工具层：确属必要的放松可以带理由豁免；豁免写进愿望单、验收结果带出；错误参数被拒', async () => {
  const cwd = makeRepo()
  const call = mount(cwd)
  const id = await toVerify(call)
  // 新增一个暂时跳过的测试文件，里面留着 TODO；原有测试不动
  fs.writeFileSync(path.join(cwd, 'slow.test.js'), "// TODO: 等沙箱好了再打开\ntest.skip('pay', () => {})\n")
  await call({ action: 'evidence', id, ticketId: 'T1', check: 'node --test', observed: '1 skipped', pass: true })
  await call({ action: 'evidence', id, check: 'npm test', observed: '1 skipped', pass: true })
  let fl = await call({ action: 'floor', id })
  const kinds = fl.findings.map(f => f.rule).sort()
  assert.deepEqual(kinds, ['test-made-easier', 'unfinished-work'])
  // 参数校验
  assert.match((await call({ action: 'floor', id, op: 'waive', rule: 'nope', file: 'slow.test.js', reason: 'x' })).message, /rule 只能是/)
  assert.match((await call({ action: 'floor', id, op: 'waive', rule: 'test-made-easier', file: 'slow.test.js', reason: '  ' })).message, /reason 必填/)
  assert.match((await call({ action: 'floor', id, op: 'waive', rule: 'test-made-easier', file: 'other.js', reason: 'x' })).message, /没有这条未豁免的违规/)
  assert.match((await call({ action: 'floor', id, op: 'drop' })).message, /op 只能是 check 或 waive/)
  // 豁免其中一条：还剩一条，评审仍被挡住
  let w = await call({ action: 'floor', id, op: 'waive', rule: 'test-made-easier', file: 'slow.test.js', reason: '这条测试依赖外部沙箱，本单先不跑' })
  assert.equal(w.status, 'waived')
  assert.equal(w.findings.length, 1)
  let rev = await call({ action: 'review', id, axis: 'spec', verdict: 'pass', summary: '对上愿望单' })
  assert.equal(rev.status, 'error')
  assert.match(rev.message, /1 处放松质量线的动作[\s\S]*slow\.test\.js[\s\S]*TODO/)
  // 再豁免 TODO
  w = await call({ action: 'floor', id, op: 'waive', rule: 'unfinished-work', file: 'slow.test.js', reason: 'TODO 已登记在下一张愿望单' })
  assert.equal(w.findings.length, 0)
  // 重复豁免同一条：当前没有未豁免的了，报错
  assert.match((await call({ action: 'floor', id, op: 'waive', rule: 'test-made-easier', file: 'slow.test.js', reason: 'again' })).message, /没有这条未豁免的违规/)
  // 未豁免项清零 → 干净 → 评审通过
  fl = await call({ action: 'floor', id })
  assert.deepEqual(fl.findings, [])
  assert.equal(fl.waived.length, 2)
  for (const [axis, summary] of [['spec', '对上愿望单'], ['standards', '命名清楚'], ['blast_radius', '调用方已核对']]) rev = await call({ action: 'review', id, axis, verdict: 'pass', summary })
  assert.match(rev.next, /三轴评审通过/)
  const acc = await call({ action: 'accept', id, confirmAssumptions: true, summary: '验收通过' })
  assert.equal(acc.status, 'accepted')
  assert.equal(acc.floor.waived.length, 2)
  assert.match(acc.next, /2 处质量线例外[\s\S]*slow\.test\.js/)
  const md = fs.readFileSync(path.join(cwd, '.wish', id, 'WISH.md'), 'utf8')
  assert.match(md, /## 质量线例外（floor 豁免）[\s\S]*slow\.test\.js · test-made-easier — 理由：这条测试依赖外部沙箱，本单先不跑/)
  assert.match(md, /slow\.test\.js · unfinished-work — 理由：TODO 已登记在下一张愿望单/)
  // 验收后不再加例外
  const late = await call({ action: 'floor', id, op: 'waive', rule: 'test-made-easier', file: 'slow.test.js', reason: 'late' })
  assert.match(late.message, /已经验收，不再加质量线例外/)
})

test('工具层：不在 git 仓库里时如实说没检查，不当成干净，也不挡住流程', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-floor-nogit-'))
  const call = mount(cwd)
  const id = await toVerify(call)
  const e = await call({ action: 'evidence', id, ticketId: 'T1', check: 'node --test', observed: '2 passed', pass: true })
  assert.equal(e.floor.checked, false)
  assert.match(e.floor.reason, /不在 git 仓库/)
  assert.doesNotMatch(e.next, /质量线守护：本轮改动里有/)
  const fl = await call({ action: 'floor', id })
  assert.equal(fl.checked, false)
  assert.match(fl.next, /没能检查[\s\S]*不等于干净/)
  const st = await call({ action: 'status', id })
  assert.equal(st.floor.checked, false)
  assert.match(st.floor.reason, /不在 git 仓库/)
})
