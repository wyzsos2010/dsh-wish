// 预设增强自检：dsh-wish 要进入每一个 agent 预设，包括已激活和之后注册的。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { withWish, forceAllPresets, scheduleForceAllPresets } from '../lib/force-presets.js'

test('追加的插件名与包内真实声明一致：package.json 的 name 和宿主 cordis.patch.yml 的插入行', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.name, 'dsh-wish')
  const patch = fs.readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  assert.match(patch, /id:\s*wish\s*\n\s*name:\s*['"]dsh-wish['"]/)
  const probe = { id: 'probe', plugins: [] }
  withWish(probe)
  assert.deepEqual(probe.plugins[0], { id: 'wish', name: pkg.name })
})

test('withWish 只追加一次，已有 dsh-wish 或 id 为 wish 的预设不动，坏结构不碰', () => {
  const a = { id: 'lean', plugins: [{ id: 'persona', name: '@deepseek-ai/dsh-persona' }] }
  assert.equal(withWish(a), true)
  assert.deepEqual(a.plugins.at(-1), { id: 'wish', name: 'dsh-wish' })
  assert.equal(withWish(a), false)
  assert.equal(a.plugins.filter(p => p.name === 'dsh-wish').length, 1)
  const b = { id: 'custom', plugins: [{ id: 'wish', name: 'other-plugin' }] }
  assert.equal(withWish(b), false)
  assert.equal(b.plugins.length, 1)
  assert.equal(withWish({ id: 'broken', plugins: 'nope' }), false)
  assert.equal(withWish(null), false)
})

test('已注册的预设全部追加 dsh-wish：已激活的预设退役旧代并重建，已有该插件的预设不重复加载', async () => {
  const events = []
  const oldGen = { key: 'g-old', retired: false, users: 1 }
  const standard = { config: { id: 'standard', plugins: [{ id: 'persona', name: '@deepseek-ai/dsh-persona' }] }, generation: oldGen, ready: Promise.resolve() }
  const lean = { config: { id: 'flash-lean-ptc-v3-5', plugins: [{ id: 'persona', name: '@deepseek-ai/dsh-persona' }, { id: 'wish', name: 'dsh-wish' }] }, generation: { key: 'g-lean', retired: false, users: 0 }, ready: Promise.resolve() }
  const raw = {
    definitions: new Map([['standard', standard], ['flash-lean-ptc-v3-5', lean]]),
    async collect(gen) { events.push('collect:' + gen.key) },
    async activate(record) { events.push('activate:' + record.config.id); return { key: 'g-new-' + record.config.id, retired: false, users: 0 } },
    async register(definition) { events.push('register:' + definition.id); this.definitions.set(definition.id, { config: definition, generation: null }); return async () => {} },
  }
  const first = await forceAllPresets(raw)
  assert.equal(first.installed, true)
  assert.deepEqual(first.updated, ['standard'])
  assert.equal(oldGen.retired, true, '老代标记退役，老会话仍可用')
  assert.deepEqual(events, ['collect:g-old', 'activate:standard'])
  assert.deepEqual(standard.config.plugins.at(-1), { id: 'wish', name: 'dsh-wish' })
  assert.equal(standard.generation.key, 'g-new-standard')
  assert.equal(lean.config.plugins.length, 2, '已带 dsh-wish 的预设不动')
  assert.equal(lean.generation.key, 'g-lean')

  events.length = 0
  const again = await forceAllPresets(raw)
  assert.equal(again.installed, false, '重复注入是空操作')
  assert.deepEqual(events, [])

  const added = await raw.register({ id: 'later', plugins: [{ id: 'tool-pwsh', name: '@deepseek-ai/dsh-tool-pwsh' }] })
  assert.deepEqual(events, ['register:later'])
  assert.deepEqual(raw.definitions.get('later').config.plugins.at(-1), { id: 'wish', name: 'dsh-wish' }, '之后注册的预设也自动带上')
  assert.equal(typeof added, 'function')
})

test('scheduleForceAllPresets 等到 agentPresets 服务后注入，并容忍服务缺失', async () => {
  let injectDeps = null
  let cb = null
  const child = { agentPresets: { definitions: new Map(), async activate() { return {} }, async register(definition) { this.definitions.set(definition.id, { config: definition, generation: null }) } } }
  scheduleForceAllPresets({ inject: (deps, fn) => { injectDeps = deps; cb = fn }, logger: { warn() {} } })
  assert.deepEqual(injectDeps, ['agentPresets'])
  cb(child)
  await new Promise(r => setImmediate(r))
  await new Promise(r => setImmediate(r))
  await child.agentPresets.register({ id: 'late', plugins: [] })
  assert.deepEqual(child.agentPresets.definitions.get('late').config.plugins, [{ id: 'wish', name: 'dsh-wish' }])
  assert.doesNotThrow(() => scheduleForceAllPresets({ inject: (deps, fn) => fn({}), logger: { warn() {} } }))
})
