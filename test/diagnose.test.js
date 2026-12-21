// 会话诊断扫描器自检：用合成的 DSH session.v4.jsonl.zstd 验证摘要、行号与重复/失败识别。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { listSessions, pickSession, digest, render } = require('../lib/diagnose/scan.cjs')

function makeSession(root, id, events) {
  const dir = path.join(root, '--D-demo--', id)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, 'session.v4.jsonl.zstd')
  fs.writeFileSync(file, zlib.zstdCompressSync(Buffer.from(events.map(e => JSON.stringify(e)).join('\n') + '\n', 'utf8')))
  return file
}

test('诊断扫描：数出轮次、wish 动作、重复调用、非零退出，并给出可回查的行号', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-diagnose-'))
  try {
    const t0 = 1797673300000
    const events = [
      { type: 'session', version: 4, id: 'session-demo0001', createdAt: t0, cwd: 'D:\\demo' },
      { type: 'session/title', seq: 1, time: t0 + 10, data: { title: '演示会话' } },
      { type: 'user/message', seq: 2, time: t0 + 100, data: { content: [{ type: 'text', text: '给周报加导出按钮' }] } },
      { type: 'turn/start', seq: 3, time: t0 + 1000, data: { turn: 1 } },
      { type: 'tool/call', seq: 4, time: t0 + 1100, data: { turn: 1, step: 1, callId: 'c1', name: 'wish', arguments: JSON.stringify({ action: 'open', title: '导出', wish: '一键导出', goal: '加导出按钮', plans: [{ name: 'A' }], cases: [] }) } },
      { type: 'tool/result', seq: 5, time: t0 + 1200, data: { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: '{"id":"w-1"}' }] } } },
      { type: 'tool/call', seq: 6, time: t0 + 2000, data: { turn: 1, step: 2, callId: 'c2', name: 'pwsh', arguments: JSON.stringify({ command: 'npm test' }) } },
      { type: 'tool/result', seq: 7, time: t0 + 3000, data: { turn: 1, step: 2, message: { role: 'tool', toolCallId: 'c2', content: [{ type: 'text', text: '2 failed\n[exit code: 1]' }] } } },
      { type: 'tool/call', seq: 8, time: t0 + 4000, data: { turn: 1, step: 3, callId: 'c3', name: 'pwsh', arguments: JSON.stringify({ command: 'npm test' }) } },
      { type: 'tool/result', seq: 9, time: t0 + 5000, data: { turn: 1, step: 3, message: { role: 'tool', toolCallId: 'c3', content: [{ type: 'text', text: '2 failed\n[exit code: 1]' }] } } },
      { type: 'tool/call', seq: 10, time: t0 + 6000, data: { turn: 1, step: 4, callId: 'c4', name: 'wish', arguments: JSON.stringify({ action: 'evidence', id: 'w-1', ticketId: 'T1', check: 'npm test', observed: '2 failed', pass: false }) } },
      { type: 'tool/result', seq: 11, time: t0 + 6100, data: { turn: 1, step: 4, message: { role: 'tool', toolCallId: 'c4', content: [{ type: 'text', text: '{"status":"recorded"}' }] } } },
      { type: 'turn/end', seq: 12, time: t0 + 7000, data: { turn: 1, reason: { kind: 'completed' } } },
      { type: 'user/message', seq: 13, time: t0 + 8000, data: { content: [{ type: 'text', text: '继续' }] } },
      { type: 'turn/start', seq: 14, time: t0 + 9000, data: { turn: 2 } },
      { type: 'tool/call', seq: 15, time: t0 + 9500, data: { turn: 2, step: 1, callId: 'c5', name: 'pwsh', arguments: JSON.stringify({ command: 'git status' }) } },
      { type: 'tool/result', seq: 16, time: t0 + 9600, data: { turn: 2, step: 1, message: { role: 'tool', toolCallId: 'c5', content: [{ type: 'text', text: 'Error: not a git repository' }] } } },
      { type: 'turn/end', seq: 17, time: t0 + 12000, data: { turn: 2, reason: { kind: 'completed' } } },
    ]
    const file = makeSession(root, 'session-demo0001', events)
    assert.equal(listSessions(root).length, 1)
    assert.equal(pickSession({ root, id: 'demo0001' }), file)
    assert.equal(pickSession({ root }), file)
    const d = digest(file)
    assert.equal(d.sessionId, 'session-demo0001')
    assert.equal(d.title, '演示会话')
    assert.equal(d.counts.turns, 2)
    assert.equal(d.counts.userMessages, 2)
    assert.equal(d.counts.toolCalls, 5)
    assert.equal(d.durationMs, 12000, '从会话创建到最后一个 turn/end')
    assert.deepEqual(d.wishCalls.map(w => [w.line, w.action, w.pass]), [[5, 'open', undefined], [11, 'evidence', false]])
    assert.deepEqual(d.evidence, { pass: 0, fail: 1 })
    assert.equal(d.failures.length, 3, '两次非零退出加一次 Error 开头的工具结果')
    assert.equal(d.failures[0].line, 8)
    assert.equal(d.failures[0].tool, 'pwsh')
    assert.equal(d.failures[0].callLine, 7)
    const rep = d.repeatedCalls.find(r => r.name === 'pwsh' && r.count === 2)
    assert.ok(rep && rep.lines.join(',') === '7,9', '重复的 npm test 被识别')
    assert.equal(d.longestTurns[0].turn, 1)
    const md = render(d)
    for (const part of ['会话扫描摘要', '演示会话', 'L5 · seq 4：open', 'L11 · seq 10：evidence', '重复的相同调用', 'npm test', '失败迹象', 'L8 · pwsh']) assert.ok(md.includes(part), '摘要缺：' + part)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
