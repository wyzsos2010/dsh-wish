// 让 dsh-wish 进入每一个 agent 预设：预设各自声明插件清单，宿主里加载的插件不会自动出现在精简/PTC 等预设里。
// 这里在预设注册表上追加一行 dsh-wish；对已经激活的预设重建一代（老会话保留旧代，新会话用新代）。
const MARK = Symbol.for('dsh-wish.force-all-presets')
const ORIGINAL = Symbol.for('cordis.original')
const ROW = { id: 'wish', name: 'dsh-wish' }

function unwrap(service) {
  let cur = service
  for (let i = 0; i < 8 && cur && typeof cur === 'object'; i++) {
    let orig
    try { orig = cur[ORIGINAL] } catch { orig = undefined }
    if (!orig || orig === cur) break
    cur = orig
  }
  return cur
}

export function withWish(definition) {
  if (!definition || !Array.isArray(definition.plugins)) return false
  if (definition.plugins.some(p => p && (p.name === 'dsh-wish' || p.id === 'wish'))) return false
  definition.plugins.push({ ...ROW })
  return true
}

export async function forceAllPresets(service, log = () => {}) {
  const raw = unwrap(service)
  if (!raw || typeof raw !== 'object' || raw[MARK]) return { installed: false, updated: [] }
  raw[MARK] = true
  const original = raw.register
  if (typeof original === 'function') {
    raw.register = function (definition) {
      try { withWish(definition) } catch { /* 注册失败由注册表自己报告 */ }
      return original.call(this, definition)
    }
  }
  const updated = []
  const defs = raw.definitions
  if (!defs || typeof defs.values !== 'function' || typeof raw.activate !== 'function') return { installed: true, updated }
  for (const record of [...defs.values()]) {
    try {
      if (!withWish(record?.config)) continue
      const gen = record.generation
      if (gen) {
        gen.retired = true
        if (typeof raw.collect === 'function') await raw.collect(gen)
      }
      record.generation = undefined
      record.broken = undefined
      record.ready = Promise.resolve(raw.activate(record))
      const next = await record.ready
      if (next && typeof next === 'object') record.generation = next
      if (record.broken) log('dsh-wish: 追加到预设 ' + record.config.id + ' 后激活失败：' + record.broken)
      else updated.push(record.config.id)
    } catch (e) {
      log('dsh-wish: 追加到预设 ' + (record?.config?.id || '?') + ' 失败：' + (e?.message || String(e)))
    }
  }
  return { installed: true, updated }
}

export function scheduleForceAllPresets(ctx) {
  try {
    ctx.inject?.(['agentPresets'], (child) => {
      const service = child.agentPresets !== undefined ? child.agentPresets : child.get?.('agentPresets')
      forceAllPresets(service, (msg) => ctx.logger?.warn?.(msg)).catch((e) => ctx.logger?.warn?.('dsh-wish: 预设增强失败 ' + (e?.message || String(e))))
    })
  } catch (e) {
    ctx.logger?.warn?.('dsh-wish: 预设增强注入失败 ' + (e?.message || String(e)))
  }
}
