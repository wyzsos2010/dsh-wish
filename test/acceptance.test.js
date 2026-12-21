// 验收条目机械检查自检：规则口径取自 Tommy1Tang/dsh-wish 的 contract_lint.py（MIT）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { lintAcceptance, renderAcceptance, lintText } from '../lib/acceptance.js'
import { normalizeOpen } from '../lib/core.js'

const good = [
  { criterion: '在待办列表页点『导出』，浏览器下载 待办.xlsx，数据行数等于当前列表条数', counterexample: '只显示导出数量但没有真的生成文件' },
  { criterion: 'When 订单从待支付变为已支付，系统向下单人推送 1 条通知；失败重试 3 次', counterexample: '通知发了但没人收到' },
]
const base = { nonGoals: ['不做移动端'], states: [] }

test('合格样例 PASS；软提示不阻断', () => {
  const r = lintAcceptance({ acceptance: good, ...base })
  assert.equal(r.ok, true)
  assert.equal(r.acCount, 2)
  assert.equal(r.errors.length, 0)
  // 单类可观测对象给 W1 警告，但仍通过
  const single = lintAcceptance({ acceptance: [{ criterion: '接口在 2 秒内返回', counterexample: '返回了但数据是空的' }], ...base })
  assert.equal(single.ok, true)
  assert.deepEqual(single.warnings.map(w => w.rule), ['W1'])
  const soft = lintAcceptance({ acceptance: [{ criterion: '列表在 2 秒内更快显示「完成」标签', counterexample: '标签出现但状态不对' }], ...base })
  assert.equal(soft.ok, true)
  assert.ok(soft.warnings.some(w => w.rule === 'W2' && w.message.includes('更快')))
})

test('E0/E1/E2/E3/E4/E7/S1 各自命中', () => {
  assert.equal(lintAcceptance({ acceptance: [], ...base }).errors[0].rule, 'E0')
  const r = lintAcceptance({ acceptance: [
    { criterion: '导出功能要友好易用，快速响应' },
    { criterion: '订单状态变化时要通知，失败时要重试', counterexample: '通知发了但没人收到' },
    { criterion: '', counterexample: 'x' },
  ], states: ['待支付'], nonGoals: [] })
  const byRule = Object.fromEntries(r.errors.map(e => [e.rule, e]))
  for (const rule of ['E1', 'E2', 'E3', 'E4', 'E7', 'E8', 'S1']) assert.ok(byRule[rule], '缺规则 ' + rule)
  assert.equal(byRule.E1.where, 'AC-01')
  assert.match(byRule.E3.message, /友好.*易用.*快速|友好/)
  assert.match(byRule.E7.message, /EARS/)
  assert.match(byRule.E8.message, /待支付/)
  assert.match(byRule.S1.message, /本次不做/)
})

test('EARS 中文句式与英文句式都接受；可观测对象只认判定方式不认反例', () => {
  for (const criterion of [
    '当订单从待支付变为已支付，系统在 2 秒内发送 1 条通知',
    '在订单处于待支付状态期间，取消按钮可点',
    '如果支付失败，页面显示「支付失败」提示并允许重试 3 次',
    'While 库存为 0 时，列表隐藏「购买」按钮',
  ]) {
    const r = lintAcceptance({ acceptance: [{ criterion, counterexample: '字面对上但实际没发生' }], ...base })
    assert.equal(r.ok, true, criterion + ' -> ' + JSON.stringify(r.errors))
  }
  // 反例里出现文件名不能算这条 AC 的可观测对象
  const onlyCounter = lintAcceptance({ acceptance: [{ criterion: '导出功能正常', counterexample: '导出的 待办.xlsx 是空的' }], ...base })
  assert.ok(onlyCounter.errors.some(e => e.rule === 'E4'))
})

test('状态枚举每个状态都要出现在验收条目里；renderAcceptance 生成可读 Markdown', () => {
  const r = lintAcceptance({ ...base, acceptance: [good[1]], states: ['待支付', '已支付', '已取消'] })
  assert.ok(r.ok === false)
  assert.match(r.errors.find(e => e.rule === 'E8').message, /已取消/)
  const md = renderAcceptance(good).join('\n')
  assert.match(md, /### AC-01/)
  assert.match(md, /> 反例：只显示导出数量/)
  assert.match(lintText({ ok: true, acCount: 2, errors: [], warnings: [] }), /验收检查：PASS/)
})

test('normalizeOpen 校验 acceptance 与 states 的形状', () => {
  const spec = normalizeOpen({
    title: 't', wish: 'w', goal: 'g', plans: [{ name: 'A' }], cases: [], nonGoals: ['x'],
    acceptance: [{ criterion: '在列表页点「导出」下载 待办.xlsx', counterexample: '空文件' }], states: ['待支付'],
  })
  assert.equal(spec.acceptanceCriteria.length, 1)
  assert.deepEqual(spec.acceptanceCriteria[0], { criterion: '在列表页点「导出」下载 待办.xlsx', counterexample: '空文件' })
  assert.deepEqual(spec.states, ['待支付'])
  assert.throws(() => normalizeOpen({ title: 't', wish: 'w', goal: 'g', plans: [{ name: 'A' }], cases: [], acceptance: ['纯字符串'] }), /acceptance\[0\]/)
  assert.throws(() => normalizeOpen({ title: 't', wish: 'w', goal: 'g', plans: [{ name: 'A' }], cases: [], acceptance: [{ criterion: '' }] }), /criterion 必填/)
  assert.throws(() => normalizeOpen({ title: 't', wish: 'w', goal: 'g', plans: [{ name: 'A' }], cases: [], states: '待支付' }), /states/)
})
