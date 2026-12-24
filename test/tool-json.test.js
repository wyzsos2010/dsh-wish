// 回归：DSH 要求工具返回无损 JSON；显式 undefined 会被判为无效输出，即使 JSON.stringify 会把它丢掉。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'

function nonLossless(value) {
  const bad = []
  JSON.stringify(value, (key, v) => {
    if (v === undefined || typeof v === 'function' || typeof v === 'symbol') { bad.push(key); return null }
    if (typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0))) { bad.push(key); return null }
    return v
  })
  return bad
}

test('open 成功返回的值可无损 JSON 化，不夹带 undefined', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-json-'))
  let tool
  apply({
    systemPrompt: { context() {} },
    get: (k) => k === 'skills' ? { register() {} } : k === 'workingDirectory' ? { get: () => cwd } : undefined,
    userQuestions: { ask: async (req) => ({ answers: [{ id: req.questions[0].id, selected: ['暂时拿不准，先按你的建议'] }] }) },
    tools: { register: (t) => { tool = t } },
    inject: () => {},
  })
  const session = { id: 's-json', snapshotEvents: () => [{ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '许愿做一个测试' }] }, seq: 1 }] }
  const res = await tool.execute({
    action: 'open', title: '无损 JSON 回归', wish: '验证工具返回值', goal: '返回值能被 DSH 校验通过',
    plans: [{ name: '网页' }, { name: '命令行' }],
    cases: [{ id: 'form', question: '在哪里用？', risk: 1, options: [{ label: '网页', rule: '浏览器打开' }, { label: '命令行', rule: '终端运行' }], outcomes: [0, 1] }],
  }, { agent: { session }, signal: new AbortController().signal })
  assert.equal(res.status, 'deferred')
  assert.deepEqual(nonLossless(res), [])
  assert.equal('revised' in res, false, '没有修订时不带 revised 字段')
  const opened = JSON.parse(fs.readFileSync(path.join(cwd, '.wish', res.id, 'wish.json'), 'utf8'))
  assert.equal(opened.sessionId, 's-json')
})
