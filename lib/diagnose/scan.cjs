#!/usr/bin/env node
// 许愿会话诊断扫描器：只读 DSH 的 session.v4.jsonl.zstd，输出带行号的摘要。不改任何会话文件。
// 用法：node diagnose/scan.cjs [--session <id 或后缀> | --file <路径> | --latest] [--root <sessions 目录>] [--json]
'use strict'
const fs = require('fs')
const os = require('os')
const path = require('path')
const zlib = require('zlib')

function sessionsRoot() { return process.env.DSH_SESSIONS_DIR || path.join(os.homedir(), '.dsh', 'sessions') }
function listSessions(root) {
  const out = []
  if (!root || !fs.existsSync(root)) return out
  for (const bucket of fs.readdirSync(root)) {
    const dir = path.join(root, bucket)
    let names = []
    try { names = fs.readdirSync(dir) } catch { continue }
    for (const name of names) {
      const file = path.join(dir, name, 'session.v4.jsonl.zstd')
      try {
        const st = fs.statSync(file)
        if (st.isFile()) out.push({ id: name, bucket, file, size: st.size, mtimeMs: st.mtimeMs })
      } catch { /* 不是会话目录 */ }
    }
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs)
}
function pickSession({ root, id, file }) {
  if (file) return file
  const all = listSessions(root)
  if (!all.length) throw Error('没有找到 DSH 会话文件：' + root)
  if (!id) return all[0].file
  const hit = all.find(s => s.id === id) || all.find(s => s.id === 'session-' + id) || all.find(s => s.id.endsWith(id))
  if (!hit) throw Error('没有找到匹配的会话：' + id)
  return hit.file
}
function readEvents(file) {
  if (typeof zlib.zstdDecompressSync !== 'function') throw Error('当前 Node 不支持 zstd 解压（需要 Node 22.15+ 或 23+）；可用系统 zstd 解压后再分析')
  const raw = zlib.zstdDecompressSync(fs.readFileSync(file)).toString('utf8')
  const lines = raw.split('\n').filter(l => l.trim())
  const events = []
  for (let i = 0; i < lines.length; i++) {
    try { events.push({ line: i + 1, ev: JSON.parse(lines[i]) }) } catch { events.push({ line: i + 1, ev: null }) }
  }
  return events
}
const textOf = (content) => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map(c => (c && typeof c.text === 'string') ? c.text : '').filter(Boolean).join('\n')
}
const clip = (s, n = 160) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t }
function digest(file) {
  const rows = readEvents(file)
  const d = {
    file, sessionId: '', cwd: '', title: '', startedAt: null, endedAt: null, durationMs: null,
    counts: { turns: 0, steps: 0, userMessages: 0, assistantMessages: 0, toolCalls: 0, toolResults: 0 },
    tools: {}, wishCalls: [], userMessages: [], longestTurns: [], repeatedCalls: [], failures: [],
    evidence: { pass: 0, fail: 0 }, parseErrors: 0,
  }
  const calls = new Map()
  const sigCount = new Map()
  const turnStart = new Map()
  const turnMs = []
  let seq = 0
  for (const { line, ev } of rows) {
    if (!ev) { d.parseErrors++; continue }
    if (typeof ev.seq === 'number') seq = ev.seq
    const data = ev.data || {}
    if (ev.type === 'session') { d.sessionId = ev.id || ''; d.cwd = ev.cwd || ''; d.startedAt = ev.createdAt || null }
    else if (ev.type === 'session/title') d.title = data.title || d.title
    else if (ev.type === 'user/message') {
      const text = textOf(data.content)
      if (text) { d.counts.userMessages++; d.userMessages.push({ line, seq, time: ev.time || null, text: clip(text, 200) }) }
    }
    else if (ev.type === 'assistant/message') d.counts.assistantMessages++
    else if (ev.type === 'turn/start') { d.counts.turns++; if (data.turn != null) turnStart.set(data.turn, ev.time || null) }
    else if (ev.type === 'step/start') d.counts.steps++
    else if (ev.type === 'turn/end') {
      const t0 = turnStart.get(data.turn)
      if (t0 && ev.time) turnMs.push({ turn: data.turn, ms: ev.time - t0 })
      if (ev.time) d.endedAt = ev.time
    }
    else if (ev.type === 'tool/call') {
      d.counts.toolCalls++
      const name = data.name || '?'
      d.tools[name] = (d.tools[name] || 0) + 1
      calls.set(data.callId, { line, name, args: data.arguments || '' })
      const sig = name + '\u0000' + String(data.arguments || '')
      if (!sigCount.has(sig)) sigCount.set(sig, { name, sample: clip(data.arguments || '', 120), count: 0, lines: [] })
      const s = sigCount.get(sig); s.count++; s.lines.push(line)
      if (name === 'wish' || name.endsWith('_wish')) {
        let a = {}
        try { a = JSON.parse(data.arguments || '{}') } catch { /* 参数不是 JSON */ }
        d.wishCalls.push({ line, seq, action: a.action || '', id: a.id || '', ticketId: a.ticketId || '', pass: typeof a.pass === 'boolean' ? a.pass : undefined })
        if (a.action === 'evidence') { if (a.pass === true) d.evidence.pass++; else if (a.pass === false) d.evidence.fail++ }
      }
    }
    else if (ev.type === 'tool/result') {
      d.counts.toolResults++
      const callId = data.toolCallId || data.message?.toolCallId
      const call = calls.get(callId)
      const text = textOf(data.message?.content)
      const badExit = /\[exit code:\s*([1-9]\d*)\]/.exec(text)
      const badHead = /^\s*(Error|TypeError|ReferenceError|AssertionError|SyntaxError|RangeError)\b/.test(text)
      if (badExit || badHead) d.failures.push({ line, seq, tool: call ? call.name : '?', callLine: call ? call.line : null, snippet: clip(badExit ? text.slice(0, 200) : text, 180) })
    }
  }
  d.durationMs = d.startedAt && d.endedAt ? d.endedAt - d.startedAt : null
  d.longestTurns = turnMs.sort((a, b) => b.ms - a.ms).slice(0, 5)
  d.repeatedCalls = [...sigCount.values()].filter(s => s.count >= 2).sort((a, b) => b.count - a.count).slice(0, 12)
  d.wishCalls = d.wishCalls.slice(0, 200)
  d.failures = d.failures.slice(0, 20)
  return d
}
function render(d) {
  const out = []
  const fmt = (ms) => ms == null ? '未知' : (ms >= 60000 ? Math.round(ms / 60000) + ' 分钟' : Math.round(ms / 1000) + ' 秒')
  out.push('# 会话扫描摘要（只读）', '')
  out.push('- 文件：' + d.file)
  out.push('- 会话：' + (d.sessionId || '?') + (d.title ? ' · ' + d.title : ''))
  out.push('- 目录：' + (d.cwd || '?') + ' · 总时长：' + fmt(d.durationMs) + ' · 轮次 ' + d.counts.turns + ' · 步数 ' + d.counts.steps)
  out.push('- 工具调用 ' + d.counts.toolCalls + ' 次；wish 调用 ' + d.wishCalls.length + ' 次（evidence 通过 ' + d.evidence.pass + '、失败 ' + d.evidence.fail + '）' + (d.parseErrors ? '；无法解析的行 ' + d.parseErrors : ''))
  out.push('', '## 工具次数', ...Object.entries(d.tools).sort((a, b) => b[1] - a[1]).map(([k, v]) => '- ' + k + '：' + v))
  out.push('', '## 用户发言（行号可回查原文）')
  for (const m of d.userMessages.slice(0, 30)) out.push('- L' + m.line + ' · seq ' + m.seq + '：' + m.text)
  out.push('', '## wish 调用时间线')
  for (const w of d.wishCalls) out.push('- L' + w.line + ' · seq ' + w.seq + '：' + w.action + (w.id ? ' · ' + w.id : '') + (w.ticketId ? ' · ' + w.ticketId : '') + (w.pass === undefined ? '' : w.pass ? ' · pass:true' : ' · pass:false'))
  out.push('', '## 最长的轮次（前 5）', ...(d.longestTurns.length ? d.longestTurns.map(t => '- turn ' + t.turn + '：' + fmt(t.ms)) : ['- 无数据']))
  out.push('', '## 重复的相同调用（同一工具、同一参数 ≥2 次）')
  if (!d.repeatedCalls.length) out.push('- 没有')
  for (const s of d.repeatedCalls) out.push('- ' + s.count + ' 次 · ' + s.name + ' · 行 ' + s.lines.slice(0, 8).map(n => 'L' + n).join('、') + ' · 参数：' + s.sample)
  out.push('', '## 失败迹象（非零退出码或错误开头的工具结果）')
  if (!d.failures.length) out.push('- 没有')
  for (const f of d.failures) out.push('- L' + f.line + ' · ' + f.tool + (f.callLine ? '（调用 L' + f.callLine + '）' : '') + '：' + f.snippet)
  return out.join('\n')
}
if (require.main === module) {
  const argv = process.argv.slice(2)
  const get = (n) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : undefined }
  try {
    const file = pickSession({ root: get('root') || sessionsRoot(), id: get('session'), file: get('file') })
    const d = digest(file)
    console.log(argv.includes('--json') ? JSON.stringify(d, null, 2) : render(d))
  } catch (e) { console.error(String(e && e.message || e)); process.exit(1) }
}
module.exports = { sessionsRoot, listSessions, pickSession, readEvents, digest, render }
