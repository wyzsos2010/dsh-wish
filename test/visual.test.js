// 视觉伴侣自检：真起一个本地服务，验证密钥、画面、点击回流与新画面清空事件。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const server = fileURLToPath(new URL('../lib/visual/server.cjs', import.meta.url))
function start(projectDir) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [server, '--project-dir', projectDir], { stdio: ['ignore', 'pipe', 'pipe'] })
    let buf = ''
    const timer = setTimeout(() => { child.kill(); reject(Error('server start timeout: ' + buf.slice(0, 300))) }, 8000)
    child.stdout.on('data', d => {
      buf += d
      const line = buf.split('\n').find(l => l.includes('"server-started"'))
      if (line) { clearTimeout(timer); resolve({ child, info: JSON.parse(line) }) }
    })
    child.stderr.on('data', d => { buf += d })
    child.on('exit', code => { clearTimeout(timer); reject(Error('server exited ' + code + ': ' + buf.slice(0, 300))) })
  })
}

test('视觉伴侣：无密钥被拒、写片段后可见、点击写进 events、新画面清空事件', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-visual-'))
  const { child, info } = await start(dir)
  try {
    assert.ok(info.port > 0 && info.url.includes('?key='))
    assert.ok(info.url.startsWith('http://localhost:'))
    assert.ok(info.screen_dir.includes(path.join('.wish', 'visual', 'content')))
    assert.ok(fs.existsSync(path.join(info.state_dir, 'server-info')), '启动后写 server-info')
    const base = 'http://127.0.0.1:' + info.port
    const key = new URL(info.url).searchParams.get('key')
    assert.equal((await fetch(base + '/')).status, 403, '不带密钥看不到画面')
    assert.equal((await fetch(base + '/api/version?key=wrong')).status, 403)

    const waiting = await (await fetch(info.url)).text()
    assert.match(waiting, /等代理推一张画面/)

    fs.writeFileSync(path.join(info.screen_dir, 'layout.html'), '<h2>选布局</h2><div class="options"><div class="option" data-choice="a" tabindex="0" onclick="toggleSelect(this)"><div class="letter">A</div><div class="content"><h3>单栏</h3><p>专注阅读</p></div></div></div>')
    const page = await (await fetch(info.url)).text()
    assert.ok(page.includes('选布局') && page.includes('toggleSelect(this)'), '片段被套进带交互脚本的页面')
    assert.ok(page.includes('id="wish-dot"') && page.includes("getElementById('wish-dot')"), '同步状态点由页面生成并被脚本取到')
    assert.ok(page.includes('toggleSelect') && page.includes('api/version'), '页面带交互与同步脚本')

    const v1 = await (await fetch(base + '/api/version?key=' + key)).json()
    assert.match(v1.v, /^layout\.html:/)

    const bad = await fetch(base + '/api/event', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ choice: 'a' }) })
    assert.equal(bad.status, 403, '写事件同样要密钥')
    const ok = await fetch(base + '/api/event?key=' + key, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'click', choice: 'a', text: 'A 单栏' }) })
    assert.equal(ok.status, 200)
    const lines = fs.readFileSync(info.events_file, 'utf8').trim().split('\n')
    assert.equal(lines.length, 1)
    const ev = JSON.parse(lines[0])
    assert.equal(ev.choice, 'a')
    assert.equal(ev.text, 'A 单栏')
    assert.equal(typeof ev.timestamp, 'number')

    fs.writeFileSync(path.join(info.screen_dir, 'layout-v2.html'), '<h2>第二版</h2>')
    const page2 = await (await fetch(info.url)).text()
    assert.ok(page2.includes('第二版'), '自动显示最新一张')
    assert.equal(fs.readFileSync(info.events_file, 'utf8').trim(), '', '新画面清空上一屏的事件')
    const v2 = await (await fetch(base + '/api/version?key=' + key)).json()
    assert.notEqual(v2.v, v1.v)
  } finally {
    child.kill()
    await new Promise(r => setTimeout(r, 250))
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
