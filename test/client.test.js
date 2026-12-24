// 客户端自检：用几十行假 React 跑真实 client.js，确认输入区控件的显示、动作、刷新与清理。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import * as core from '../lib/core.js'

const t0 = '2026-12-19T10:00:00.000Z'
const spec = core.normalizeOpen({
  title: '订阅收银台', wish: '做个能收钱的收银台，先能收钱就行', goal: '让用户能付费订阅',
  plans: [{ name: '全留', summary: '所有方案都做' }, { name: '精选', summary: '只做最稳的' }],
  cases: [
    { id: 'billing', question: '多久扣一次钱？', risk: 2, options: [{ label: '按年付', rule: '一次扣一年' }, { label: '按月付', rule: '每月扣一次' }], outcomes: [1, 0] },
    { id: 'refund', question: '第二天想退款怎么办？', risk: 1, options: [{ label: '七天无理由', rule: '七天内原路全退' }, { label: '不退', rule: '付款后不退' }], outcomes: [1, 0] },
    { id: 'color', question: '按钮颜色？', risk: 0, options: [{ label: '蓝', rule: '蓝色' }, { label: '黑', rule: '黑色' }], outcomes: [0, 1] },
  ],
})
const fresh = (id = 'w-abcdef01') => core.newRecord(spec, { id, now: t0 })
const startedBuild = () => {
  const r = fresh()
  r.phase = 'ready'; r.authorization = { at: t0, turn: 1 }; r.phase = 'build'
  core.mergeTickets(r, [
    { id: 'A', title: '能登录', check: 'node a.test.js', kind: 'feature' },
    { id: 'B', title: '能扣款', check: 'node b.test.js', kind: 'bug', blockedBy: ['A'] },
  ], t0)
  core.recordEvidence(r, { ticketId: 'A', check: 'node a.test.js', observed: 'ok 3 passed', pass: true }, t0)
  core.addNote(r, { ticketId: 'A', decision: '用现成的会话表', why: '少建一张表', evidence: 'node a.test.js' }, t0)
  return r
}
const allDone = () => {
  const r = startedBuild()
  core.recordEvidence(r, { ticketId: 'B', check: 'node b.test.js', observed: 'ok pay passed', pass: true }, t0)
  return r
}
const regression = (r) => { core.recordEvidence(r, { check: 'npm test', observed: 'all passed', pass: true }, t0); return r }
const allReviewed = () => {
  const r = regression(allDone())
  for (const axis of ['spec', 'standards', 'blast_radius']) core.recordReview(r, { axis, verdict: 'pass', summary: '对照过，没问题' }, t0)
  return r
}
function fixtures() {
  const decided = fresh(); core.decide(decided, 'billing', { index: 0 }, t0); core.decide(decided, 'refund', { index: 1 }, t0)
  const stalled = startedBuild()
  core.recordEvidence(stalled, { ticketId: 'A', check: 'node a.test.js', observed: 'fail one', pass: false }, t0)
  core.recordEvidence(stalled, { ticketId: 'A', check: 'node a.test.js', observed: 'fail two', pass: false }, t0)
  const missing = allDone()
  const issues = regression(allDone()); core.recordReview(issues, { axis: 'spec', verdict: 'issues', summary: '按钮做成了黑色' }, t0)
  const ok = allReviewed()
  const accepted = allReviewed()
  core.acceptWish(accepted, { confirmAssumptions: true, note: '验收通过' }, t0)
  const ready = fresh(); ready.phase = 'ready'
  return {
    ready: core.board(ready), build: core.board(startedBuild()), clarify: core.board(fresh()), decided: core.board(decided),
    stalled: core.board(stalled), missing: core.board(missing), issues: core.board(issues), ok: core.board(ok), accepted: core.board(accepted),
  }
}
const FIX = fixtures()
const flush = () => new Promise((resolve) => setImmediate(resolve))

function mountClient(opts = {}) {
  // ---------- 假 React：useState / useEffect / Fragment；按组件位置保留状态与清理 ----------
  let cur = null
  const React = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) {
      return { type, props: { ...(props || {}), children: children.length <= 1 ? children[0] : children } }
    },
    useState(init) {
      const inst = cur.inst; const i = cur.idx++
      if (!(i in inst.states)) inst.states[i] = typeof init === 'function' ? init() : init
      const set = (v) => { inst.states[i] = typeof v === 'function' ? v(inst.states[i]) : v }
      return [inst.states[i], set]
    },
    useEffect(fn, deps) { cur.pending.push({ i: cur.idx++, fn, deps }) },
    useRef(init) {
      const inst = cur.inst; const i = cur.idx++
      if (!(i in inst.refs)) inst.refs[i] = { current: init }
      return inst.refs[i]
    },
  }
  const instances = new Map()
  function walk(n, path) {
    if (n === null || n === undefined || typeof n !== 'object') return n
    if (Array.isArray(n)) return n.map((x, i) => walk(x, path + '.' + i))
    if (typeof n.type === 'function') {
      const ipath = path + '#' + (n.type.name || 'fn')
      let inst = instances.get(ipath)
      if (!inst) { inst = { states: [], refs: {}, deps: [], cleanups: [] }; instances.set(ipath, inst) }
      walk.visited.add(ipath)
      const prev = cur
      const running = { inst, idx: 0, pending: [] }
      cur = running
      let out
      try { out = n.type(n.props) } finally {
        cur = prev
        for (const p of running.pending) {
          const old = inst.deps[p.i]
          const changed = !old || !p.deps || old.length !== p.deps.length || p.deps.some((d, k) => !Object.is(d, old[k]))
          if (!changed) continue
          if (typeof inst.cleanups[p.i] === 'function') { try { inst.cleanups[p.i]() } catch { /* 清理失败不挡住渲染 */ } }
          const c = p.fn()
          inst.cleanups[p.i] = typeof c === 'function' ? c : undefined
          inst.deps[p.i] = p.deps
        }
      }
      return walk(out, ipath + '/' + (n.type.name || 'c'))
    }
    const props = n.props || {}
    return { type: n.type, props: { ...props, children: walk(props.children, path + '/' + String(n.type)) } }
  }
  function drop(inst) {
    for (const c of inst.cleanups) { if (typeof c === 'function') { try { c() } catch { /* 清理失败不挡住测试 */ } } }
  }
  function renderRoot(key, node) {
    walk.visited = new Set()
    const tree = walk(node, key)
    for (const [ipath, inst] of [...instances]) {
      if (ipath !== key && !ipath.startsWith(key + '#')) continue
      if (walk.visited.has(ipath)) continue
      drop(inst); instances.delete(ipath)
    }
    return tree
  }
  function unmount() {
    for (const [ipath, inst] of [...instances]) { drop(inst); instances.delete(ipath) }
  }

  // ---------- 假宿主：fetch、会话输入框、文档事件、计时器 ----------
  const sent = []
  const state = { board: opts.board === undefined ? null : opts.board, boardResponse: null, authorize: opts.authorize || (() => ({ ok: true, authorized: true, phase: 'build' })), close: opts.close || (() => ({ ok: true, closed: true, notified: true })), send: opts.send || (async (text) => { sent.push(text) }) }
  const fetches = []
  const windows = new Map(); const docs = new Map()
  const addL = (map) => (type, fn) => { if (!map.has(type)) map.set(type, new Set()); map.get(type).add(fn) }
  const remL = (map) => (type, fn) => { const s = map.get(type); if (s) s.delete(fn) }
  const intervals = new Map(); const timeouts = new Map(); let seq = 1
  const inputState = { draft: '', attachmentIds: [], phase: 'plain' }
  const inputCalls = []
  const inputFace = {
    state: { getSnapshot: () => ({ ...inputState, attachmentIds: [...inputState.attachmentIds] }) },
    focus: () => { inputCalls.push(['focus']) },
    setDraft: (text) => { inputCalls.push(['setDraft', text]); inputState.draft = text },
  }
  const actx = { get: (k) => k === 'conversation' ? conversation : undefined }
  const conversation = { input: { for: (a) => { assert.equal(a, actx, '从会话作用域取输入框'); return inputFace } }, send: (text) => state.send(text) }
  const sessions = { scope: (id) => id === 's1' ? actx : undefined }
  const paneNode = opts.pane ? (typeof opts.pane.getBoundingClientRect === 'function' ? opts.pane : { getBoundingClientRect: () => opts.pane }) : null
  const sandbox = {
    window: { innerWidth: opts.viewport?.width || 1603, innerHeight: opts.viewport?.height || 1028, addEventListener: addL(windows), removeEventListener: remL(windows), __ModuleLoader__: null },
    document: {
      visibilityState: 'visible', body: {}, addEventListener: addL(docs), removeEventListener: remL(docs),
      querySelector: (sel) => {
        if (sel === '[data-wish-strip]') return paneNode ? { closest: (s) => s === '[data-conversation-content]' ? paneNode : null } : null
        if (sel === '[data-conversation-content]') return paneNode
        return null
      },
    },
    fetch: (url, o = {}) => {
      fetches.push({ url: String(url), opts: o })
      if (String(url).startsWith('api/wish/authorize')) return Promise.resolve({ json: () => Promise.resolve(state.authorize(JSON.parse(o.body || '{}'))) })
      if (String(url).startsWith('api/wish/close')) return Promise.resolve({ json: () => Promise.resolve(state.close(JSON.parse(o.body || '{}'))) })
      return Promise.resolve({ json: () => Promise.resolve(state.boardResponse ? state.boardResponse() : { ok: true, board: state.board }) })
    },
    setInterval: (fn) => { const id = seq++; intervals.set(id, fn); return id },
    clearInterval: (id) => { intervals.delete(id) },
    setTimeout: (fn) => { const id = seq++; timeouts.set(id, fn); return id },
    clearTimeout: (id) => { timeouts.delete(id) },
    encodeURIComponent,
  }
  let loaded = null
  sandbox.window.__ModuleLoader__ = { load(m) { loaded = m } }
  vm.runInNewContext(fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox)
  assert.equal(loaded.id, 'dsh-wish')
  const plugin = loaded.factory((name) => {
    if (name === 'react') return React
    if (name === 'react-dom') return {}
    throw new Error('unexpected require: ' + name)
  })
  const entries = {}
  plugin.apply({
    slots: { inject: (name, fn) => { fn() }, register: (o, Comp) => { entries[o.name] = { opts: o, Comp } } },
    get: (k) => k === 'sessions' ? sessions : k === 'conversation' ? conversation : undefined,
  })
  const el = (Comp, props) => ({ type: Comp, props: { ...props, children: [] } })
  const get = '/' + 'api/wish/board'
  return {
    entries, state, fetches, docs, intervals, timeouts, inputState, inputCalls, sessions, sent, conversation, get,
    renderEntry: (sessionId = 's1') => renderRoot('entry', el(entries['conversation.input.left'].Comp, { sessionId })),
    renderStrip: (sessionId = 's1') => renderRoot('strip', el(entries['conversation.input.dock'].Comp, { sessionId })),
    unmount,
    press(type, event = {}) { for (const fn of [...(docs.get(type) || [])]) fn(event) },
    focusWindow() { for (const fn of [...(windows.get('focus') || [])]) fn({}) },
    boardGets: () => fetches.filter(f => f.url.startsWith('api/wish/board')).length,
    posts: () => fetches.filter(f => f.url.startsWith('api/wish/authorize')),
    closes: () => fetches.filter(f => f.url.startsWith('api/wish/close')),
  }
}

const text = (n) => n === null || n === undefined || typeof n === 'boolean' ? ''
  : typeof n === 'string' || typeof n === 'number' ? String(n)
  : Array.isArray(n) ? n.map(text).join(' ')
  : n.type === 'style' ? '' : text(n.props?.children)
const cls = (n, name) => typeof n?.props?.className === 'string' && n.props.className.split(/\s+/).includes(name)
function all(n, pred, out = []) {
  if (!n || typeof n !== 'object') return out
  if (Array.isArray(n)) { n.forEach(x => all(x, pred, out)); return out }
  if (n.type === 'style') return out
  if (pred(n)) out.push(n)
  if (n.props) all(n.props.children, pred, out)
  return out
}
const buttonByText = (tree, label) => all(tree, (x) => x.type === 'button' && text(x).includes(label))[0]
const primary = (tree) => all(tree, (x) => x.type === 'button' && x.props['data-wish-primary'] !== undefined)[0]
const notes = (tree) => all(tree, (x) => x.props?.role === 'status' && cls(x, 'dshw-note'))
const popOf = (tree) => all(tree, (x) => x.props?.['data-wish-pop'] === '1')[0]
const entryButton = (tree) => all(tree, (x) => x.props?.['data-wish-entry'] === '1')[0]
const taOf = (tree) => all(tree, (x) => x.type === 'textarea')[0]
const sendButton = (tree) => all(tree, (x) => x.props?.['data-wish-send'] === '1')[0]
const chipOf = (tree, label) => all(tree, (x) => x.type === 'button' && cls(x, 'dshw-chip') && text(x).includes(label))[0]

test('注册两个输入区位置；没愿望时只有「许个愿」，两处共用一个轮询', async () => {
  const env = mountClient({ board: null })
  assert.deepEqual(Object.keys(env.entries).sort(), ['conversation.input.dock', 'conversation.input.left'])
  assert.equal(env.entries['conversation.input.left'].opts.id, 'wish-entry')
  assert.equal(env.entries['conversation.input.dock'].opts.id, 'wish-strip')
  let entry = env.renderEntry()
  let strip = env.renderStrip()
  assert.equal(text(entry), '', '首次渲染还没数据，不闪一下按钮')
  assert.equal(strip, null)
  await flush()
  entry = env.renderEntry(); strip = env.renderStrip()
  assert.match(text(entry), /许个愿/)
  assert.equal(buttonByText(entry, '许个愿').props['data-wish-entry'], '1')
  assert.equal(strip, null, '没愿望时不占输入框上方的位置')
  assert.equal(env.boardGets(), 1, '两个位置共用一个轮询')
  assert.equal(env.intervals.size, 1)

  for (const fn of [...env.intervals.values()]) fn()
  await flush()
  assert.equal(env.boardGets(), 2, '每 2.5 秒重读一次')
  env.focusWindow(); await flush()
  assert.equal(env.boardGets(), 3, '切回窗口也刷新')
  env.unmount()
  assert.equal(env.intervals.size, 0, '卸载后清掉计时器')
})

test('点「许个愿」弹出就地写愿望的卡片：说明、输入框、示例句、默认禁用的发送键', async () => {
  const env = mountClient({ board: null })
  env.renderEntry(); env.renderStrip(); await flush()
  let entry = env.renderEntry()
  assert.equal(popOf(entry), undefined, '默认收起')
  const trigger = entryButton(entry)
  assert.equal(trigger.props['aria-haspopup'], 'dialog')
  assert.equal(trigger.props['aria-expanded'], false)
  trigger.props.onClick()
  entry = env.renderEntry()
  const pop = popOf(entry)
  assert.ok(pop, '点一下弹出卡片')
  assert.equal(pop.props.role, 'dialog')
  assert.equal(pop.props['aria-label'], '许个愿')
  assert.equal(entryButton(entry).props['aria-expanded'], true)
  const s = text(pop)
  for (const part of ['许个愿', '许愿式实现', '用一句话说出你想要的结果', 'DSH 会先问你几道场景题', '没想好？点一句试试', 'Enter', 'Shift', '换行', '0 / 200', '许下愿望', '它是怎么工作的？']) assert.ok(s.includes(part), '弹层缺：' + part)
  for (const sample of ['做个记账小工具', '登录一直转圈，帮我查查', '把旧接口都换成新的']) assert.ok(s.includes(sample), '缺示例句：' + sample)
  const ta = taOf(pop)
  assert.equal(ta.type, 'textarea')
  assert.equal(ta.props.value, '')
  assert.equal(ta.props.maxLength, 200)
  assert.equal(ta.props.rows, 2)
  assert.match(ta.props.placeholder, /做一个能收钱的收银台/)
  assert.equal(ta.props['aria-label'], '你的愿望')
  assert.equal(sendButton(pop).props.disabled, true, '空内容不能发')
  assert.equal(all(pop, (x) => x.props?.id === 'dshw-help').length, 0, '说明默认收起')
  assert.equal(text(entry).includes('你说“开始做”才动工'), false)
  assert.equal(env.inputCalls.length, 0, '打开弹层不碰下面的输入框')
})

test('示例句一点就填进框里并启用发送；说明可展开收起；字数跟着变', async () => {
  const env = mountClient({ board: null })
  env.renderEntry(); await flush()
  entryButton(env.renderEntry()).props.onClick()
  let entry = env.renderEntry()
  chipOf(entry, '做个记账小工具').props.onClick()
  entry = env.renderEntry()
  assert.equal(taOf(entry).props.value, '做个记账小工具')
  assert.equal(text(entry).includes('7 / 200'), true)
  assert.equal(sendButton(entry).props.disabled, false)

  // 自己改字：可清空，清空后发送键又禁用
  const typed = '把下载文件夹里的截图按月份归档'
  taOf(entry).props.onChange({ target: { value: typed } })
  entry = env.renderEntry()
  assert.equal(taOf(entry).props.value, typed)
  assert.ok(text(entry).includes(typed.length + ' / 200'))
  taOf(entry).props.onChange({ target: { value: '   ' } })
  entry = env.renderEntry()
  assert.equal(sendButton(entry).props.disabled, true, '只有空白不能发')

  // 点第二句示例会替换掉框里的内容
  taOf(entry).props.onChange({ target: { value: '随便写点' } })
  entry = env.renderEntry()
  chipOf(entry, '登录一直转圈，帮我查查').props.onClick()
  entry = env.renderEntry()
  assert.equal(taOf(entry).props.value, '登录一直转圈，帮我查查')
  assert.equal(sendButton(entry).props.disabled, false)

  // 展开说明：三步都出来，再点收起
  buttonByText(entry, '它是怎么工作的？').props.onClick()
  entry = env.renderEntry()
  const s = text(all(entry, (x) => x.props?.id === 'dshw-help')[0])
  for (const part of ['说一句愿望', '回答场景题', '你说“开始做”才动工', '先写成愿望单', '逐片验证']) assert.ok(s.includes(part), '说明缺：' + part)
  assert.equal(buttonByText(entry, '收起说明').props['aria-expanded'], true)
  buttonByText(entry, '收起说明').props.onClick()
  entry = env.renderEntry()
  assert.equal(all(entry, (x) => x.props?.id === 'dshw-help').length, 0)
  assert.equal(buttonByText(entry, '它是怎么工作的？').props['aria-expanded'], false)
})

test('在弹层里写愿望按 Enter 或点「许下愿望」就发出去：走会话发送入口，不碰草稿，成功后收起并清空', async () => {
  const env = mountClient({ board: null })
  env.renderEntry(); await flush()
  entryButton(env.renderEntry()).props.onClick()
  let entry = env.renderEntry()
  taOf(entry).props.onChange({ target: { value: '  做一个能收钱的收银台，先能收钱就行  ' } })
  entry = env.renderEntry()
  const prevented = { called: false }
  taOf(entry).props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => { prevented.called = true } })
  await flush()
  assert.equal(prevented.called, true, 'Enter 不换行')
  assert.deepEqual(env.sent, ['使用dsh-wish：做一个能收钱的收银台，先能收钱就行'], '去掉首尾空白后带触发前缀整句发出')
  entry = env.renderEntry()
  assert.equal(popOf(entry), undefined, '发完收起')
  assert.equal(entryButton(entry).props['aria-expanded'], false)
  assert.equal(env.inputState.draft, '', '没有动下面输入框')
  assert.equal(env.inputCalls.length, 0)
  // 再打开是干净的
  entryButton(entry).props.onClick()
  entry = env.renderEntry()
  assert.equal(taOf(entry).props.value, '')
  assert.equal(sendButton(entry).props.disabled, true)

  // 点按钮发送也可以
  taOf(entry).props.onChange({ target: { value: '把旧接口都换成新的' } })
  entry = env.renderEntry()
  sendButton(entry).props.onClick()
  await flush()
  assert.deepEqual(env.sent, ['使用dsh-wish：做一个能收钱的收银台，先能收钱就行', '使用dsh-wish：把旧接口都换成新的'])
  assert.equal(popOf(env.renderEntry()), undefined)
})

test('Shift+Enter 与输入法组字中的 Enter 不发送，只留给用户换行', async () => {
  const env = mountClient({ board: null })
  env.renderEntry(); await flush()
  entryButton(env.renderEntry()).props.onClick()
  let entry = env.renderEntry()
  taOf(entry).props.onChange({ target: { value: '做一个工具' } })
  entry = env.renderEntry()
  let prevented = 0
  taOf(entry).props.onKeyDown({ key: 'Enter', shiftKey: true, preventDefault: () => { prevented++ } })
  taOf(entry).props.onKeyDown({ key: 'Enter', shiftKey: false, isComposing: true, preventDefault: () => { prevented++ } })
  taOf(entry).props.onKeyDown({ key: 'Enter', shiftKey: false, nativeEvent: { isComposing: true }, preventDefault: () => { prevented++ } })
  await flush()
  assert.equal(env.sent.length, 0)
  assert.equal(prevented, 0)
  assert.ok(popOf(env.renderEntry()))
})

test('发送中不重复发，按钮显示正在许下；成功后只发一次', async () => {
  let release
  const calls = []
  const env = mountClient({ board: null, send: (text) => { calls.push(text); return new Promise((resolve) => { release = resolve }) } })
  env.renderEntry(); await flush()
  entryButton(env.renderEntry()).props.onClick()
  let entry = env.renderEntry()
  taOf(entry).props.onChange({ target: { value: '做个记账小工具' } })
  entry = env.renderEntry()
  sendButton(entry).props.onClick()
  entry = env.renderEntry()
  const btn = sendButton(entry)
  assert.equal(btn.props.disabled, true, '发送中禁用')
  assert.equal(btn.props['aria-busy'], true)
  assert.ok(text(btn).includes('正在许下…'))
  btn.props.onClick()
  taOf(entry).props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault() {} })
  await flush()
  assert.deepEqual(calls, ['使用dsh-wish：做个记账小工具'], '连点只发一次')
  taOf(entry).props.onChange({ target: { value: '另一句' } })
  entry = env.renderEntry()
  sendButton(entry).props.onClick()
  assert.deepEqual(calls, ['使用dsh-wish：做个记账小工具'], '发送中改了字再点也不发')
  release()
  await flush()
  assert.equal(popOf(env.renderEntry()), undefined)
})

test('发送失败：弹层不关、愿望还在框里、清楚说明原因，之后可以再试', async () => {
  let fail = true
  const env = mountClient({ board: null, send: async (text) => { if (fail) throw new Error('conversation.send failed: gateway/internal: boom'); return undefined } })
  env.renderEntry(); await flush()
  entryButton(env.renderEntry()).props.onClick()
  let entry = env.renderEntry()
  taOf(entry).props.onChange({ target: { value: '做个记账小工具' } })
  entry = env.renderEntry()
  sendButton(entry).props.onClick(); await flush()
  entry = env.renderEntry()
  assert.ok(popOf(entry), '还在弹层里')
  assert.equal(taOf(entry).props.value, '做个记账小工具', '文字没丢')
  const alert = all(popOf(entry), (x) => x.props?.role === 'alert')[0]
  assert.ok(alert, '要有错误提示')
  assert.ok(text(alert).includes('没发出去') && text(alert).includes('gateway/internal') && text(alert).includes('可以再试一次'))
  assert.equal(sendButton(entry).props.disabled, false, '可以重试')
  fail = false
  sendButton(entry).props.onClick(); await flush()
  entry = env.renderEntry()
  assert.equal(popOf(entry), undefined, '重试成功后收起')
})

test('宿主没有会话发送入口时如实告知，不假装已发出', async () => {
  const env = mountClient({ board: null })
  env.conversation.send = undefined
  env.renderEntry(); await flush()
  entryButton(env.renderEntry()).props.onClick()
  let entry = env.renderEntry()
  taOf(entry).props.onChange({ target: { value: '做个记账小工具' } })
  entry = env.renderEntry()
  sendButton(entry).props.onClick(); await flush()
  entry = env.renderEntry()
  assert.ok(popOf(entry))
  const alert = all(popOf(entry), (x) => x.props?.role === 'alert')[0]
  assert.match(text(alert), /不支持从弹层直接发送.*在下方输入框里写下你的愿望/)
  assert.equal(taOf(entry).props.value, '做个记账小工具')
})

test('再点一次按钮、点 ×、按 Esc、点外面都能收起；点弹层内部不收起', async () => {
  const env = mountClient({ board: null })
  env.renderEntry(); await flush()
  const openIt = () => { entryButton(env.renderEntry()).props.onClick(); assert.ok(popOf(env.renderEntry())) }
  openIt()
  entryButton(env.renderEntry()).props.onClick()
  assert.equal(popOf(env.renderEntry()), undefined, '再点一下收起')
  openIt()
  all(env.renderEntry(), (x) => x.props?.['aria-label'] === '收起')[0].props.onClick()
  assert.equal(popOf(env.renderEntry()), undefined, '× 收起')
  openIt()
  env.press('keydown', { key: 'Escape' })
  assert.equal(popOf(env.renderEntry()), undefined, 'Esc 收起')
  openIt()
  env.press('mousedown', { target: { closest: (sel) => sel === '[data-wish-pop]' ? {} : null } })
  assert.ok(popOf(env.renderEntry()), '点弹层里面不收起')
  env.press('mousedown', { target: { closest: (sel) => sel === '[data-wish-entry]' ? {} : null } })
  assert.ok(popOf(env.renderEntry()), '点触发按钮交给 click 处理')
  env.press('mousedown', { target: { closest: () => null } })
  assert.equal(popOf(env.renderEntry()), undefined, '点外面收起')
  env.unmount()
  assert.equal((env.docs.get('keydown') || new Set()).size, 0, '卸载后不残留键盘监听')
  assert.equal((env.docs.get('mousedown') || new Set()).size, 0, '卸载后不残留鼠标监听')
})

test('愿望单出现后弹层让位给许愿条，不再显示入口按钮', async () => {
  const env = mountClient({ board: null })
  env.renderEntry(); await flush()
  entryButton(env.renderEntry()).props.onClick()
  assert.ok(popOf(env.renderEntry()))
  env.state.board = FIX.clarify
  for (const fn of [...env.intervals.values()]) fn()
  await flush()
  assert.equal(env.renderEntry(), null, '有愿望后入口按钮消失')
  const strip = env.renderStrip()
  assert.ok(strip && text(strip).includes('还有 2 个场景没定'))
})

test('等你说开始做：许愿条显示现状与「开始做」；点一下授权、通知模型并切到实现中', async () => {
  const env = mountClient({ board: FIX.ready, authorize: () => { env.state.board = FIX.build; return { ok: true, authorized: true, phase: 'build' } } })
  env.renderEntry(); let strip = env.renderStrip(); await flush()
  assert.equal(env.renderEntry(), null, '有愿望时工具行不再重复放「许个愿」')
  strip = env.renderStrip()
  const s = text(strip)
  for (const part of ['订阅收银台', '等你开始做', '愿望单已定稿', '开始做']) assert.ok(s.includes(part), '缺：' + part)
  assert.equal(all(strip, (n) => cls(n, 'dshw-strip'))[0].props['data-tone'], 'warn')

  const btn = primary(strip)
  assert.equal(btn.type, 'button')
  btn.props.onClick()
  await flush()
  assert.equal(env.posts().length, 1)
  assert.equal(env.posts()[0].opts.method, 'POST')
  assert.equal(env.posts()[0].opts.headers['content-type'], 'application/json')
  assert.equal(env.posts()[0].opts.body, '{"sessionId":"s1"}')

  strip = env.renderStrip(); env.renderEntry()
  const after = text(strip)
  for (const part of ['实现中', '下一片：能扣款', '1/2', '继续做下一片', '已开始。DSH 正在接着按愿望单推进。']) assert.ok(after.includes(part), '缺：' + part)
  assert.equal(all(strip, (n) => n.props?.role === 'progressbar')[0].props['aria-valuenow'], 1)
  assert.equal(notes(strip).length, 1)
  assert.equal(notes(strip)[0].props['data-kind'], 'info')
  assert.equal(env.renderEntry(), null)
  assert.ok(env.boardGets() >= 2, '动作完成后立刻重读愿望单')
  assert.equal(env.timeouts.size, 1, '提示 6 秒后自动收起')
  for (const fn of [...env.timeouts.values()]) fn()
  strip = env.renderStrip()
  assert.equal(notes(strip).length, 0)
})

test('开始做没能通知模型：保留授权并明确提示，不假装已开工', async () => {
  const msg = '已记下开工授权，但没能通知模型：agent disposed。请在对话里说“开始做”。'
  const env = mountClient({ board: FIX.ready, authorize: () => { env.state.board = FIX.build; return { ok: false, authorized: true, phase: 'build', error: msg } } })
  env.renderEntry(); env.renderStrip(); await flush()
  primary(env.renderStrip()).props.onClick()
  await flush()
  const strip = env.renderStrip()
  assert.equal(notes(strip).length, 1)
  assert.equal(notes(strip)[0].props['data-kind'], 'error')
  assert.ok(text(notes(strip)[0]).includes('agent disposed'))
  assert.ok(text(strip).includes('实现中'), '授权已生效，状态下一次刷新就变')
})

test('其余主操作只把一句话填进空输入框，由用户按发送；已有草稿不覆盖', async () => {
  const cases = [
    ['clarify', '还有 2 个场景没定', 'brand', '继续回答', '继续问下一个场景吧。'],
    ['decided', '场景都定了，可以定稿', 'brand', '生成愿望单', '场景都定了，生成愿望单给我确认。'],
    ['build', '下一片：能扣款', 'brand', '继续做下一片', '继续做下一片。'],
    ['stalled', '能登录 连续失败', 'error', '先核对前提', '先停下核对失败的前提，再决定怎么继续。'],
    ['missing', '评审还差 3 项', 'warn', '去评审', '继续完成最终评审，逐轴给出结论。'],
    ['issues', '评审发现 1 个问题', 'error', '去修复', '先修掉最终评审发现的问题，重跑检查后再重新评审。'],
    ['ok', '三轴评审通过，等你验收', 'warn', '验收通过', '验收通过，可以交付了。'],
    ['accepted', '你已验收，可以交付', 'success', '收尾交付', '按最终评审结论收尾并交付，给出证据路径和复盘。'],
  ]
  for (const [name, summary, tone, label, draft] of cases) {
    const env = mountClient({ board: FIX[name] })
    env.renderEntry(); env.renderStrip(); await flush()
    let strip = env.renderStrip()
    const s = text(strip)
    assert.ok(s.includes(summary), `${name} 应显示现状：${summary}`)
    assert.ok(s.includes(label), `${name} 应有主操作：${label}`)
    assert.equal(all(strip, (n) => cls(n, 'dshw-strip'))[0].props['data-tone'], tone, `${name} 的语气`)
    const btn = primary(strip)
    assert.equal(btn.props['data-wish-primary'], 'draft')
    btn.props.onClick()
    assert.equal(env.posts().length, 0, `${name} 不直接替用户发消息`)
    assert.deepEqual(env.inputCalls, [['setDraft', draft], ['focus']])
    assert.equal(env.inputState.draft, draft)
    strip = env.renderStrip()
    assert.ok(text(notes(strip)[0]).includes('已填进输入框'))
    // 草稿已有内容时再点：不覆盖，只提示可以自己发什么
    primary(strip).props.onClick()
    assert.equal(env.inputCalls.filter(c => c[0] === 'setDraft').length, 1, `${name} 不重复填`)
    assert.equal(env.inputState.draft, draft)
    strip = env.renderStrip()
    assert.equal(notes(strip)[0].props['data-kind'], 'error')
    const t = text(notes(strip)[0])
    assert.ok(t.includes('已有草稿，没有覆盖') && t.includes(draft), `${name} 提示原文`)
    env.unmount()
  }
})

test('输入框只有附件也算已有草稿；发送中不填；拿不到输入框时给出要发的话', async () => {
  const env = mountClient({ board: FIX.build })
  env.renderEntry(); env.renderStrip(); await flush()
  env.inputState.attachmentIds = ['a1']
  primary(env.renderStrip()).props.onClick()
  assert.deepEqual(env.inputCalls, [['focus']], '有附件时不碰草稿，只把焦点交回输入框')
  assert.ok(text(env.renderStrip()).includes('已有草稿，没有覆盖'))
  env.inputState.attachmentIds = []; env.inputState.phase = 'sending'
  primary(env.renderStrip()).props.onClick()
  assert.equal(env.inputCalls.length, 1, '正在发送时不改草稿')
  assert.ok(text(env.renderStrip()).includes('正在发送上一条'))
  // 拿不到宿主输入框（例如旧版宿主没有这个入口）时，把要发的话原样告诉用户
  env.inputState.phase = 'plain'
  const scope = env.sessions.scope
  env.sessions.scope = () => undefined
  primary(env.renderStrip()).props.onClick()
  const note = text(notes(env.renderStrip())[0])
  assert.ok(note.includes('现在没法自动填入输入框，请直接输入：继续做下一片。'))
  assert.equal(env.inputState.draft, '', '仍然不直接发消息')
  env.sessions.scope = scope
  env.unmount()
})

test('点标题打开完整看板，Esc 关闭；⋯ 菜单可看板、新愿望、写交接单，点外面收起', async () => {
  const env = mountClient({ board: FIX.build })
  env.renderEntry(); env.renderStrip(); await flush()
  let strip = env.renderStrip()
  const info = all(strip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0]
  assert.equal(info.props['aria-haspopup'], 'dialog')
  info.props.onClick()
  strip = env.renderStrip()
  let dialogs = all(strip, (n) => n.props?.role === 'dialog')
  assert.equal(dialogs.length, 1, '看板以弹层出现')
  assert.equal(dialogs[0].props['aria-modal'], 'true')
  assert.equal(dialogs[0].props['aria-label'], '许愿看板')
  const board = text(dialogs[0])
  for (const part of ['订阅收银台', '已通过 1/2 片', '问清愿望', '切片实现', '最终评审', '场景决定', '多久扣一次钱？', '纵向切片', '能登录', '能扣款', '验收：node b.test.js', '证据记录', 'ok 3 passed', '决策留痕', '用现成的会话表', '少建一张表']) assert.ok(board.includes(part), '看板缺：' + part)
  assert.equal(all(dialogs[0], (n) => n.props?.role === 'progressbar')[0].props['aria-valuenow'], 1)

  env.press('keydown', { key: 'Escape' })
  strip = env.renderStrip()
  assert.equal(all(strip, (n) => n.props?.role === 'dialog').length, 0, 'Esc 关闭')
  assert.equal(env.posts().length, 0, '看板只读')

  // 再打开，点「关闭」按钮
  all(strip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  strip = env.renderStrip()
  buttonByText(all(strip, (n) => n.props?.role === 'dialog')[0], '关闭').props.onClick()
  assert.equal(all(env.renderStrip(), (n) => n.props?.role === 'dialog').length, 0)

  // ⋯ 菜单
  strip = env.renderStrip()
  all(strip, (n) => n.type === 'button' && n.props['aria-label'] === '更多许愿操作')[0].props.onClick()
  strip = env.renderStrip()
  const menuText = text(all(strip, (n) => cls(n, 'dshw-menu'))[0] || [])
  for (const item of ['查看完整看板', '新愿望', '写交接单', '放弃这个愿望']) assert.ok(menuText.includes(item), '菜单缺：' + item)
  buttonByText(strip, '写交接单').props.onClick()
  assert.deepEqual(env.inputCalls, [['setDraft', '帮我写一份交接单。'], ['focus']])
  strip = env.renderStrip()
  assert.equal(all(strip, (n) => cls(n, 'dshw-menu')).length, 0, '选完收起菜单')
  assert.ok(text(notes(strip)[0]).includes('按发送就开始写交接单'))

  // 新愿望：清空草稿后点
  env.inputState.draft = ''; env.inputCalls.length = 0
  all(strip, (n) => n.type === 'button' && n.props['aria-label'] === '更多许愿操作')[0].props.onClick()
  strip = env.renderStrip()
  buttonByText(strip, '新愿望').props.onClick()
  assert.deepEqual(env.inputCalls, [['setDraft', '我想再许一个新的愿望。'], ['focus']])

  // 菜单开着时点外面收起
  env.inputState.draft = ''
  strip = env.renderStrip()
  all(strip, (n) => n.type === 'button' && n.props['aria-label'] === '更多许愿操作')[0].props.onClick()
  assert.equal(all(env.renderStrip(), (n) => cls(n, 'dshw-menu')).length, 1)
  env.press('mousedown', { target: { closest: () => null } })
  assert.equal(all(env.renderStrip(), (n) => cls(n, 'dshw-menu')).length, 0)
})

test('放弃愿望：先二次确认并说明后果，确认后调用关闭接口、看板清空并回到「许个愿」；失败时保留看板并提示', async () => {
  const env = mountClient({ board: FIX.build })
  env.state.close = (body) => { assert.deepEqual(body, { sessionId: 's1' }); env.state.board = null; return { ok: true, closed: true, id: 'w-abcdef01', notified: true } }
  env.renderEntry(); env.renderStrip(); await flush()
  const more = () => all(env.renderStrip(), (n) => n.type === 'button' && n.props['aria-label'] === '更多许愿操作')[0]
  more().props.onClick()
  let strip = env.renderStrip()
  buttonByText(strip, '放弃这个愿望').props.onClick()
  strip = env.renderStrip()
  assert.ok(text(strip).includes('已经写进项目的文件不会删除'), '确认前说清后果')
  assert.equal(env.closes().length, 0, '还没确认，不发请求')
  buttonByText(strip, '再想想').props.onClick()
  strip = env.renderStrip()
  assert.equal(env.closes().length, 0)
  assert.ok(text(strip).includes('写交接单'), '再想想回到菜单')

  buttonByText(strip, '放弃这个愿望').props.onClick()
  strip = env.renderStrip()
  const confirmBtn = all(strip, (n) => n.props?.['data-wish-discard-confirm'] === '1')[0]
  assert.ok(confirmBtn, '有确认放弃按钮')
  confirmBtn.props.onClick()
  await flush(); await flush()
  assert.equal(env.closes().length, 1)
  assert.equal(env.closes()[0].opts.method, 'POST')
  assert.equal(JSON.parse(env.closes()[0].opts.body).sessionId, 's1')
  strip = env.renderStrip()
  assert.equal(strip, null, '放弃后许愿条消失')
  assert.ok(text(env.renderEntry()).includes('许个愿'), '工具行重新出现许个愿入口')
  env.unmount()

  const bad = mountClient({ board: FIX.build, close: () => ({ ok: false, error: '网络异常，没能清除，请重试。' }) })
  bad.renderEntry(); bad.renderStrip(); await flush()
  all(bad.renderStrip(), (n) => n.type === 'button' && n.props['aria-label'] === '更多许愿操作')[0].props.onClick()
  buttonByText(bad.renderStrip(), '放弃这个愿望').props.onClick()
  all(bad.renderStrip(), (n) => n.props?.['data-wish-discard-confirm'] === '1')[0].props.onClick()
  await flush(); await flush()
  strip = bad.renderStrip()
  assert.ok(strip, '失败时看板不消失')
  assert.match(text(notes(strip)[0]), /网络异常，没能清除/)
  assert.equal(bad.state.board.id, FIX.build.id, '失败时仍显示原愿望')
  bad.unmount()
})

test('读取失败：工具行不显示，输入框上方给重试；重试成功后恢复许愿条', async () => {
  const env = mountClient({ board: null, })
  env.state.boardResponse = () => ({ ok: false, error: '会话不存在或已关闭' })
  env.renderEntry(); env.renderStrip(); await flush()
  assert.equal(env.renderEntry(), null, '状态不明时不乱放「许个愿」')
  let strip = env.renderStrip()
  assert.match(text(strip), /许愿状态读取失败，点此重试/)
  assert.equal(buttonByText(strip, '点此重试').props.title, '会话不存在或已关闭')
  env.state.boardResponse = null; env.state.board = FIX.ready
  buttonByText(strip, '点此重试').props.onClick(); await flush()
  strip = env.renderStrip()
  assert.ok(text(strip).includes('愿望单已定稿'))
  assert.equal(primary(strip).props['data-wish-primary'], 'authorize')
  assert.equal(env.renderEntry(), null, '恢复后工具行按钮让位给许愿条')
})

test('开始做返回失败时如实提示、仍停在该一步；没有 sessionId 两个位置都不渲染', async () => {
  const env = mountClient({ board: FIX.ready })
  env.renderEntry(); env.renderStrip(); await flush()
  env.state.authorize = () => ({ ok: false, error: '服务返回异常，请重试。' })
  primary(env.renderStrip()).props.onClick(); await flush()
  const strip = env.renderStrip()
  assert.equal(notes(strip)[0].props['data-kind'], 'error')
  assert.ok(text(notes(strip)[0]).includes('服务返回异常，请重试。'))
  assert.equal(primary(strip).props['data-wish-primary'], 'authorize')
  assert.equal(primary(strip).props.disabled, false, '失败后可以再点')
  assert.equal(env.renderEntry(''), null)
  assert.equal(env.renderStrip(''), null)
})

test('弹层定位：右侧胶囊右对齐、左侧胶囊左对齐、太窄时夹在视口内，箭头不越界', () => {
  const env = mountClient({ board: null })
  const place = env.entries['conversation.input.left'].Comp.__placePopover
  assert.equal(typeof place, 'function')
  // 真实界面里偏右的胶囊：右对齐往左展开，离左边界还很远
  const rightPill = place({ left: 800, right: 912 }, 392, 1204)
  assert.equal(rightPill.left, 912 + 8 - 392 - 800, '弹层右缘贴胶囊右缘 + 8')
  assert.ok(rightPill.arrow > 280 && rightPill.arrow < 392 - 14, '箭头在弹层内、指向胶囊中线')
  // 偏左的胶囊：右对齐会超出左边界，改为左对齐
  const leftPill = place({ left: 20, right: 132 }, 392, 1204)
  assert.equal(leftPill.left, -8, '左对齐贴胶囊左缘 - 8')
  assert.ok(leftPill.arrow > 14 && leftPill.arrow < 392 - 14)
  // 视口很窄、胶囊夹在中间，左右对齐都放不下：夹在视口内，仍不超出左右边界
  const vw = 420
  const narrowWidth = vw - 40
  const middle = place({ left: 100, right: 212 }, 392, vw)
  assert.equal(100 + middle.left, 12, '被夹到左边距 12')
  assert.ok(100 + middle.left + narrowWidth <= vw - 12, '不超出右边界（宽度被视口收窄）')
  assert.ok(middle.arrow >= 14 && middle.arrow <= narrowWidth - 28, '箭头仍在弹层内')
  // 宽度比 CSS 默认窄时用实际宽度
  const narrow = place({ left: 400, right: 512 }, 300, 1000)
  assert.equal(narrow.left, 512 + 8 - 300 - 400)
  env.unmount()
})

test('看板完成态的勾看得见：浅绿底而不是与勾同色的 success-secondary；头部按钮与状态卡用统一语气', async () => {
  const env = mountClient({ board: FIX.build })
  env.renderEntry(); env.renderStrip(); await flush()
  let strip = env.renderStrip()
  all(strip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  const dialog = all(env.renderStrip(), (n) => n.props?.role === 'dialog' && cls(n, 'dshw-board'))[0]
  const ticks = all(dialog, (n) => n.type === 'span' && n.props?.['aria-hidden'] === true && n.props.children === '✓')
  assert.ok(ticks.length >= 3, '已完成步骤显示勾')
  for (const t of ticks) {
    assert.match(t.props.style.background, /color-mix\(in srgb, var\(--dsw-alias-state-success-primary\)/, '完成态底色不能和勾同色')
    assert.equal(t.props.style.color, 'var(--dsw-alias-state-success-primary)')
  }
  const refresh = buttonByText(dialog, '刷新')
  const close = buttonByText(dialog, '关闭')
  assert.ok(cls(refresh, 'dshw-pillbtn') && cls(close, 'dshw-pillbtn'), '头部按钮用圆角胶囊')
  assert.equal(refresh.props.style, undefined, '不再用旧的内联方框样式')
  const status = all(dialog, (n) => cls(n, 'dshw-status'))[0]
  assert.ok(status, '状态卡带语气类')
  assert.equal(status.props['data-tone'], 'brand')
  env.unmount()
  // 待开工状态卡是 warn 语气
  const env2 = mountClient({ board: FIX.ready })
  env2.renderStrip(); await flush()
  let s2 = env2.renderStrip()
  all(s2, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  const d2 = all(env2.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
  assert.equal(all(d2, (n) => cls(n, 'dshw-status'))[0].props['data-tone'], 'warn')
  env2.unmount()
})

test('有愿望时许愿条右侧有可见的「新愿望」＋按钮：只在输入框为空时起草，不覆盖草稿', async () => {
  const env = mountClient({ board: FIX.ready })
  env.renderEntry(); env.renderStrip(); await flush()
  let strip = env.renderStrip()
  // 「…」菜单开着时点 ＋：也要收起菜单，不能留下悬空菜单
  all(strip, (n) => n.type === 'button' && n.props['aria-label'] === '更多许愿操作')[0].props.onClick()
  assert.equal(all(env.renderStrip(), (n) => cls(n, 'dshw-menu')).length, 1)
  strip = env.renderStrip()
  let add = all(strip, (n) => n.type === 'button' && n.props['aria-label'] === '新愿望')[0]
  assert.ok(add, '许愿条上有新愿望按钮')
  assert.ok(cls(add, 'dshw-add'))
  add.props.onClick()
  assert.deepEqual(env.inputCalls, [['setDraft', '我想再许一个新的愿望。'], ['focus']])
  strip = env.renderStrip()
  assert.match(text(notes(strip)[0]), /起草新愿望/)
  assert.equal(all(strip, (n) => cls(n, 'dshw-menu')).length, 0, '点 ＋ 后菜单收起')
  // 已有草稿时不覆盖，给提示
  env.inputCalls.length = 0
  env.inputState.draft = '我正在写别的事'
  strip = env.renderStrip()
  add = all(strip, (n) => n.type === 'button' && n.props['aria-label'] === '新愿望')[0]
  add.props.onClick()
  strip = env.renderStrip()
  assert.equal(env.inputState.draft, '我正在写别的事')
  assert.match(text(notes(strip)[0]), /已有草稿/)
  env.unmount()
})

test('证据记录默认只显示最近 3 条，可展开全部再收起', async () => {
  const r = core.newRecord(spec, { id: 'w-abcdef09', now: t0 })
  r.phase = 'ready'; r.authorization = { at: t0, turn: 1 }; r.phase = 'build'
  core.mergeTickets(r, [{ id: 'A', title: '能登录', check: 'node a.test.js', kind: 'feature' }], t0)
  for (let i = 1; i <= 5; i++) core.recordEvidence(r, { ticketId: 'A', check: 'node a.test.js', observed: 'run ' + i + ' passed', pass: true }, t0)
  const b = core.board(r)
  assert.equal(b.evidence.length, 5)
  const env = mountClient({ board: b })
  env.renderEntry(); env.renderStrip(); await flush()
  let strip = env.renderStrip()
  all(strip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  assert.match(text(all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]), /证据记录\s+5 条 · 通过 5 · 失败 0/, '标题行给出通过/失败统计')
  const rows = () => {
    const d = all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
    return all(d, (n) => n.props?.['data-wish-evidence'] === '1')
  }
  assert.equal(rows().length, 3, '默认只显示最近 3 条')
  let shown = text(rows())
  assert.ok(shown.includes('run 5 passed'), '保留最新一条')
  assert.ok(!shown.includes('run 2 passed'), '较早的折叠起来')
  let btn = all(env.renderStrip(), (n) => n.props?.['data-wish-evidence-toggle'] === '1')[0]
  assert.equal(btn.props['aria-expanded'], false)
  assert.match(text(btn), /展开全部 5 条/)
  btn.props.onClick()
  assert.equal(rows().length, 5, '展开后全部显示')
  btn = all(env.renderStrip(), (n) => n.props?.['data-wish-evidence-toggle'] === '1')[0]
  assert.equal(btn.props['aria-expanded'], true)
  assert.match(text(btn), /收起/)
  btn.props.onClick()
  assert.equal(rows().length, 3, '可以再收起')
  env.unmount()
})

test('愿望底稿默认收起，展开后显示前提、野心、验尸预警、复用结论与设计规范', async () => {
  const withPremises = core.normalizeOpen({ ...spec, title: '带底稿的愿望', premises: ['用户已有登录态'] })
  const r = core.newRecord(withPremises, { id: 'w-abcdef10', now: t0 })
  core.setAmbition(r, { multiplier: '5x', bigger: '团队版', bottleneck: '权限模型' }, t0)
  core.addReuse(r, { need: '导出表格', searched: 'npm csv', decision: 'adapt', found: [{ name: 'SheetJS', url: 'https://example.com', fit: 'adapt' }], why: '成熟解析直接用' }, t0)
  core.recordPremortem(r, { risks: [
    { kind: 'technical', what: '内存翻倍', why: '一次性拼表', signal: '内存锯齿' },
    { kind: 'product', what: '格式不符', why: '文案没说清', signal: '反馈集中问格式' },
    { kind: 'engineering', what: '映射散落', why: '没有单一表', signal: '改一列动三处' },
  ] }, t0)
  core.recordDesign(r, { direction: '克制实用', signature: '导出按钮图标加文字', tokens: ['圆角 8px'], references: [], avoid: ['渐变按钮'] }, t0)
  const env = mountClient({ board: core.board(r) })
  env.renderEntry(); env.renderStrip(); await flush()
  let strip = env.renderStrip()
  all(strip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  let dialog = all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
  let t = text(dialog)
  assert.ok(t.includes('愿望底稿'))
  for (const fact of ['前提 1 条', '风险 3 条', '复用调研 1 条', '设计规范', '野心 5x']) assert.ok(t.includes(fact), '摘要缺：' + fact)
  assert.ok(!t.includes('用户已有登录态'), '默认收起，不展示底稿细节')
  assert.ok(!t.includes('内存翻倍'))
  let toggle = all(dialog, (n) => n.props?.['data-wish-dossier-toggle'] === '1')[0]
  assert.equal(toggle.props['aria-expanded'], false)
  toggle.props.onClick()
  dialog = all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
  t = text(dialog)
  for (const part of ['5x', '5 倍 · 做得更多', '团队版', '权限模型', '用户已有登录态', '技术', '内存翻倍', '内存锯齿', '成熟解析直接用', 'SheetJS', '需要适配', '克制实用', '导出按钮图标加文字', '圆角 8px', '渐变按钮']) assert.ok(t.includes(part), '展开后缺：' + part)
  toggle = all(dialog, (n) => n.props?.['data-wish-dossier-toggle'] === '1')[0]
  assert.equal(toggle.props['aria-expanded'], true)
  toggle.props.onClick()
  assert.ok(!text(all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]).includes('内存翻倍'), '可以再收起')
  env.unmount()

  const old = mountClient({ board: FIX.build })
  old.renderEntry(); old.renderStrip(); await flush()
  let oldStrip = old.renderStrip()
  all(oldStrip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  const oldDialog = all(old.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
  assert.equal(all(oldDialog, (n) => n.props?.['data-wish-dossier-toggle'] === '1').length, 0, '没有底稿的旧愿望不显示这个区块')
  old.unmount()
})

test('禁用主按钮用中性灰而不是看起来还能点；失败态许愿条的主按钮用警示色', () => {
  const src = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(src, /\.dshw-cta:disabled\{background:var\(--dsw-alias-interactive-bg-hover\);color:var\(--dsw-alias-label-tertiary\);opacity:1/)
  assert.match(src, /\.dshw-strip\[data-tone="error"\] \.dshw-cta\{background:var\(--dsw-alias-state-error-primary\)/)
})

test('看板头部新增下一步主操作与时间信息：点按钮关看板并执行，失败态按钮跟警示色', async () => {
  let env = mountClient({ board: FIX.ready, authorize: () => { env.state.board = FIX.build; return { ok: true, authorized: true, phase: 'build' } } })
  env.renderEntry(); env.renderStrip(); await flush()
  let strip = env.renderStrip()
  all(strip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  let board = all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
  const meta = all(board, (n) => n.props?.['data-wish-meta'] === '1')[0]
  assert.ok(meta, '看板显示创建时间')
  assert.match(text(meta), /^创建 \d\d-\d\d \d\d:\d\d$/)
  assert.ok(!text(meta).includes('授权'), '还没授权时不显示授权时间')
  let cta = all(board, (n) => n.props?.['data-wish-board-primary'] !== undefined)[0]
  assert.ok(cta, '看板头部有下一步主操作')
  assert.match(text(cta), /开始做/)
  assert.equal(cta.props['data-tone'], 'warn')
  assert.equal(cta.props.disabled, undefined)
  cta.props.onClick()
  await flush(); await flush()
  assert.equal(all(env.renderStrip(), (n) => cls(n, 'dshw-board')).length, 0, '点主操作后看板关闭')
  assert.equal(env.posts().length, 1, '照常发起授权')
  strip = env.renderStrip()
  assert.match(text(notes(strip)[0]), /已开始/)
  assert.ok(text(strip).includes('实现中'))
  env.unmount()

  env = mountClient({ board: FIX.build })
  env.renderEntry(); env.renderStrip(); await flush()
  strip = env.renderStrip()
  all(strip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  board = all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
  const meta2 = text(all(board, (n) => n.props?.['data-wish-meta'] === '1')[0])
  assert.ok(meta2.includes('创建 ') && meta2.includes('授权 '), '有授权时间就一并显示')
  cta = all(board, (n) => n.props?.['data-wish-board-primary'] !== undefined)[0]
  assert.match(text(cta), /继续做下一片/)
  cta.props.onClick()
  strip = env.renderStrip()
  assert.equal(all(strip, (n) => cls(n, 'dshw-board')).length, 0)
  assert.deepEqual(env.inputCalls, [['setDraft', '继续做下一片。'], ['focus']])
  assert.equal(env.sent.length, 0, '只起草不发送')
  assert.match(text(notes(strip)[0]), /按发送就开始/)
  env.unmount()

  env = mountClient({ board: FIX.stalled })
  env.renderEntry(); env.renderStrip(); await flush()
  strip = env.renderStrip()
  all(strip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  board = all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
  cta = all(board, (n) => n.props?.['data-wish-board-primary'] !== undefined)[0]
  assert.match(text(cta), /先核对前提/)
  assert.equal(cta.props['data-tone'], 'error', '失败态看板主操作跟警示色')
  env.unmount()
})

test('「…」菜单开着时点标题开看板：菜单先收起，关掉看板后不会悬空', async () => {
  const env = mountClient({ board: FIX.build })
  env.renderEntry(); env.renderStrip(); await flush()
  let strip = env.renderStrip()
  all(strip, (n) => n.type === 'button' && n.props['aria-label'] === '更多许愿操作')[0].props.onClick()
  strip = env.renderStrip()
  assert.equal(all(strip, (n) => cls(n, 'dshw-menu')).length, 1)
  all(strip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  strip = env.renderStrip()
  const dialog = all(strip, (n) => cls(n, 'dshw-board'))[0]
  assert.ok(dialog, '看板打开')
  assert.equal(dialog.props.tabIndex, -1, '看板可接收初始焦点')
  assert.equal(all(strip, (n) => cls(n, 'dshw-menu')).length, 0, '打开看板时收起菜单')
  buttonByText(dialog, '关闭').props.onClick()
  strip = env.renderStrip()
  assert.equal(all(strip, (n) => cls(n, 'dshw-board')).length, 0)
  assert.equal(all(strip, (n) => cls(n, 'dshw-menu')).length, 0, '关掉看板后没有悬空菜单')
  env.unmount()
})

test('看板新增「范围与验收」：默认收起只给计数，展开显示用户故事、测试接缝与明确不做的事', async () => {
  const fullSpec = core.normalizeOpen({
    ...spec, title: '带范围说明的愿望',
    stories: ['作为运营，我想一键导出筛选结果，以便月底汇总。'],
    testing: ['页面点导出后下载的文件行数与筛选结果一致'],
    nonGoals: ['不做定时自动发送', '不改现有筛选逻辑'],
  })
  const r = core.newRecord(fullSpec, { id: 'w-abcdef11', now: t0 })
  const env = mountClient({ board: core.board(r) })
  env.renderEntry(); env.renderStrip(); await flush()
  let strip = env.renderStrip()
  all(strip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  let dialog = all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
  let t = text(dialog)
  for (const fact of ['范围与验收', '用户故事 1 条', '测试接缝 1 条', '非目标 2 条']) assert.ok(t.includes(fact), '摘要缺：' + fact)
  assert.ok(!t.includes('作为运营'), '默认收起，不展示故事细节')
  assert.ok(!t.includes('不做定时自动发送'))
  let toggle = all(dialog, (n) => n.props?.['data-wish-scope-toggle'] === '1')[0]
  assert.equal(toggle.props['aria-expanded'], false)
  toggle.props.onClick()
  dialog = all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
  t = text(dialog)
  for (const part of ['用户故事', '作为运营，我想一键导出筛选结果，以便月底汇总。', '测试接缝（在哪一层、通过什么接口观察、什么结果算对）', '页面点导出后下载的文件行数与筛选结果一致', '这次明确不做', '不做定时自动发送', '不改现有筛选逻辑']) assert.ok(t.includes(part), '展开后缺：' + part)
  toggle = all(dialog, (n) => n.props?.['data-wish-scope-toggle'] === '1')[0]
  assert.equal(toggle.props['aria-expanded'], true)
  toggle.props.onClick()
  assert.ok(!text(all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]).includes('作为运营'), '可以再收起')
  env.unmount()

  // 没有故事/测试接缝/非目标的旧愿望不显示这个区块
  const old = mountClient({ board: FIX.build })
  old.renderEntry(); old.renderStrip(); await flush()
  let oldStrip = old.renderStrip()
  all(oldStrip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  const oldDialog = all(old.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
  assert.equal(all(oldDialog, (n) => n.props?.['data-wish-scope-toggle'] === '1').length, 0)
  old.unmount()
})

test('看板遮罩按真实会话窗格定位：从许愿条往上找 data-conversation-content，量不到退回全窗口', async () => {
  const pane = { top: 56, left: 360, width: 980, height: 900, right: 1340, bottom: 956 }
  const env = mountClient({ board: FIX.build, pane, viewport: { width: 1603, height: 1028 } })
  env.renderEntry(); env.renderStrip(); await flush()
  let strip = env.renderStrip()
  assert.equal(typeof env.entries['conversation.input.dock'].Comp.__paneRect, 'function')
  const measured = env.entries['conversation.input.dock'].Comp.__paneRect({ querySelector: (s) => s === '[data-conversation-content]' ? { getBoundingClientRect: () => pane } : null }, { innerWidth: 1603, innerHeight: 1028 })
  assert.equal(JSON.stringify(measured), JSON.stringify({ top: 56, left: 360, width: 980, height: 900 }), '跨 vm 取到的普通对象按字段比较')
  all(strip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  env.renderStrip()
  strip = env.renderStrip()
  const mask = all(strip, (n) => cls(n, 'dshw-mask'))[0]
  assert.ok(mask, '看板以遮罩打开')
  assert.equal(mask.props['data-wish-pane'], '1', '量到窗格')
  assert.equal(JSON.stringify(mask.props.style), JSON.stringify({ '--dshw-pane-top': '56px', '--dshw-pane-left': '360px', '--dshw-pane-width': '980px', '--dshw-pane-height': '900px' }))
  env.unmount()

  // 量不到会话窗格（旧宿主/自检无布局）：不写变量，CSS 默认铺满视口
  const old = mountClient({ board: FIX.build, pane: null })
  old.renderEntry(); old.renderStrip(); await flush()
  let oldStrip = old.renderStrip()
  all(oldStrip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  old.renderStrip()
  oldStrip = old.renderStrip()
  const oldMask = all(oldStrip, (n) => cls(n, 'dshw-mask'))[0]
  assert.equal(oldMask.props['data-wish-pane'], '0')
  assert.equal(oldMask.props.style, undefined, '退回 CSS 默认的 inset:0 全窗口')
  old.unmount()
})

test('看板轮询失败时保留旧数据并显示「正在显示上次结果」，恢复后提示消失', async () => {
  const env = mountClient({ board: FIX.build })
  env.renderEntry(); env.renderStrip(); await flush()
  let strip = env.renderStrip()
  all(strip, (n) => n.type === 'button' && cls(n, 'dshw-info'))[0].props.onClick()
  let dialog = all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
  assert.equal(all(dialog, (n) => n.props?.['data-wish-stale'] === '1').length, 0, '正常时没有失败提示')
  env.state.boardResponse = () => ({ ok: false, error: '会话不存在或已关闭' })
  for (const fn of [...env.intervals.values()]) fn()
  await flush()
  strip = env.renderStrip()
  dialog = all(strip, (n) => cls(n, 'dshw-board'))[0]
  assert.ok(dialog, '读取失败时不关闭看板')
  const stale = all(dialog, (n) => n.props?.['data-wish-stale'] === '1')[0]
  assert.ok(stale, '显示陈旧数据提示')
  assert.equal(stale.props.role, 'status')
  assert.match(text(stale), /读取失败，正在显示上次结果/)
  assert.ok(text(dialog).includes('纵向切片') && text(dialog).includes('订阅收银台'), '保留上次的看板数据')
  env.state.boardResponse = null
  for (const fn of [...env.intervals.values()]) fn()
  await flush()
  dialog = all(env.renderStrip(), (n) => cls(n, 'dshw-board'))[0]
  assert.equal(all(dialog, (n) => n.props?.['data-wish-stale'] === '1').length, 0, '恢复后提示消失')
  env.unmount()
})

test('窄栏规则写在真实样式里：容器查询阈值 560px，宽栏保持单行', () => {
  const src = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(src, /\.dshw-wrap\{[^}]*container-type:inline-size/)
  assert.match(src, /@container \(max-width:560px\)\{\.dshw-main\{flex-wrap:wrap;row-gap:6px\}\.dshw-info\{flex:1 1 100%\}\.dshw-summary\{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:17px\}/)
  assert.match(src, /\.dshw-mask\{position:fixed;top:var\(--dshw-pane-top,0px\);left:var\(--dshw-pane-left,0px\);width:var\(--dshw-pane-width,100vw\);height:var\(--dshw-pane-height,100vh\)/)
})
