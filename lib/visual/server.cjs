#!/usr/bin/env node
// 许愿视觉伴侣：零依赖本地小服务。代理往 screen_dir 写 HTML 片段，用户在浏览器看并点选，点击写进 state/events.jsonl。
// 用法：node visual/server.cjs --project-dir <项目目录> [--port 52341] [--idle-minutes 240]
'use strict'
const http = require('http')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const projectDir = path.resolve(arg('project-dir', process.cwd()))
const sessionDir = path.join(projectDir, '.wish', 'visual')
const contentDir = path.join(sessionDir, 'content')
const stateDir = path.join(sessionDir, 'state')
const eventsFile = path.join(stateDir, 'events.jsonl')
const infoFile = path.join(stateDir, 'server-info')
const host = arg('host', '127.0.0.1')
const idleMs = Math.max(1, Number(arg('idle-minutes', '240')) || 240) * 60 * 1000
const token = crypto.randomBytes(16).toString('hex')
const port = Number(arg('port', '0')) || 0
let lastActivity = Date.now()
let lastServed = null

fs.mkdirSync(contentDir, { recursive: true })
fs.mkdirSync(stateDir, { recursive: true })

const CSS = `
:root{color-scheme:light dark;--bg:#f6f7f9;--fg:#1c1f24;--muted:#667085;--card:#fff;--line:#d9dee5;--accent:#0f766e;--soft:#e6f4f1}
@media (prefers-color-scheme:dark){:root{--bg:#14171b;--fg:#e8eaed;--muted:#98a2b3;--card:#1d2128;--line:#333a44;--accent:#5eead4;--soft:#12312d}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 system-ui,-apple-system,"Segoe UI","Microsoft YaHei UI",sans-serif}
.wrap{max-width:980px;margin:0 auto;padding:22px 20px 48px}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;color:var(--muted);font-size:12px}
.brand{font-weight:650;letter-spacing:.4px;color:var(--fg)}
.dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#22c55e;margin-right:5px;vertical-align:1px}.dot.off{background:#ef4444}
h2{margin:0 0 4px;font-size:22px;line-height:1.3}h3{margin:0 0 4px;font-size:15px}
.subtitle{margin:0 0 16px;color:var(--muted)}
.section{margin:0 0 18px}.label{display:block;margin-bottom:6px;color:var(--muted);font-size:11px;font-weight:650;letter-spacing:.6px;text-transform:uppercase}
.options,.cards{display:grid;gap:10px}
.option,.card{display:flex;gap:12px;padding:13px 14px;border:1px solid var(--line);border-radius:12px;background:var(--card);cursor:pointer;transition:border-color .12s,background .12s}
.option:hover,.card:hover{border-color:var(--accent)}
.option.selected,.card.selected{border-color:var(--accent);background:var(--soft);box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 25%,transparent)}
.option:focus-visible,.card:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.letter{flex:none;width:26px;height:26px;border-radius:8px;display:grid;place-items:center;font-weight:650;color:var(--accent);background:var(--soft)}
.option .content,.card .card-body{min-width:0;flex:1}.option p,.card p{margin:0;color:var(--muted);font-size:13px}
.cards .card{flex-direction:column;padding:0;overflow:hidden}.card-image{display:flex;flex-direction:column;gap:6px;min-height:140px;padding:14px;background:var(--bg);border-bottom:1px solid var(--line);align-items:stretch}.card-image img,.card-image svg{align-self:center;max-width:100%}.card-body{padding:12px 14px}
.mockup{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--card)}.mockup-header{padding:8px 12px;font-size:12px;color:var(--muted);border-bottom:1px solid var(--line);background:var(--bg)}.mockup-body{padding:14px}
.split{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}
.pros-cons{display:grid;grid-template-columns:1fr 1fr;gap:12px}.pros,.cons{padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card)}.pros h4,.cons h4{margin:0 0 6px;font-size:12px}.pros h4{color:#16a34a}.cons h4{color:#dc2626}.pros ul,.cons ul{margin:0;padding-left:18px}
.mock-nav{display:flex;gap:10px;padding:8px 12px;border:1px solid var(--line);border-radius:8px;background:var(--card);font-size:13px;margin-bottom:8px;flex-wrap:wrap}
.mock-sidebar,.mock-content{padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--card)}.mock-sidebar{flex:0 0 30%;color:var(--muted)}.mock-content{flex:1}
.mock-button{display:inline-block;padding:6px 14px;border-radius:999px;background:var(--accent);color:#fff;font-size:13px;border:0}.mock-input{display:block;width:100%;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--fg);margin:6px 0}
.placeholder{display:grid;place-items:center;min-height:90px;border:1px dashed var(--line);border-radius:8px;color:var(--muted);font-size:12px}
`
const HELPER = `
(function(){
  function post(ev){ try{ fetch('api/event',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(ev)}).catch(function(){}); }catch(e){} }
  window.toggleSelect=function(el){
    var box=el.closest('[data-multiselect]');
    if(box){ el.classList.toggle('selected'); }
    else { var all=el.parentElement?el.parentElement.querySelectorAll('.selected'):[]; for(var i=0;i<all.length;i++) all[i].classList.remove('selected'); el.classList.add('selected'); }
    var txt=(el.innerText||'').replace(/\\s+/g,' ').trim().slice(0,160);
    post({type:'click',choice:el.getAttribute('data-choice')||'',text:txt,timestamp:Date.now()});
  };
  document.addEventListener('keydown',function(e){
    if(e.key!=='Enter'&&e.key!==' ') return;
    var t=e.target; if(t&&t.matches&&t.matches('.option,.card')){ e.preventDefault(); toggleSelect(t); }
  });
  var start=null, dot=document.getElementById('wish-dot');
  function poll(){
    fetch('api/version',{cache:'no-store'}).then(function(r){return r.json()}).then(function(j){
      if(dot) dot.classList.remove('off');
      if(start===null) start=j.v; else if(j.v!==start) location.reload();
    }).catch(function(){ if(dot) dot.classList.add('off') });
  }
  setInterval(poll,700);
})();
`
function page(body) {
  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>许愿 · 视觉伴侣</title><style>' + CSS + '</style></head><body><div class="wrap"><div class="top"><span class="brand">许愿 · 视觉伴侣</span><span><i id="wish-dot" class="dot"></i>实时同步</span></div>' + body + '</div><script>' + HELPER + '</script></body></html>'
}
const WAITING = '<h2>等代理推一张画面过来…</h2><p class="subtitle">在对话里告诉代理你的想法；新画面出现后这里会自动刷新。</p>'

function latestScreen() {
  let best = null
  for (const name of fs.readdirSync(contentDir)) {
    if (name.startsWith('.') || !name.endsWith('.html')) continue
    const file = path.join(contentDir, name)
    let st
    try { st = fs.statSync(file) } catch { continue }
    if (!st.isFile()) continue
    if (!best || st.mtimeMs > best.mtimeMs) best = { name, file, mtimeMs: st.mtimeMs }
  }
  return best
}
function versionOf(screen) { return screen ? screen.name + ':' + Math.round(screen.mtimeMs) : 'waiting' }
function authorized(req, url) {
  if (url.searchParams.get('key') === token) return true
  const cookie = req.headers.cookie || ''
  return cookie.split(';').some(c => c.trim() === 'wishvisual-key=' + token)
}
function json(res, code, body) { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) }

const server = http.createServer((req, res) => {
  lastActivity = Date.now()
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'))
  if (!authorized(req, url)) { res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }); res.end('需要会话密钥：请使用启动时输出的完整链接（含 ?key=）。'); return }
  if (url.pathname === '/api/version') { json(res, 200, { v: versionOf(latestScreen()) }); return }
  if (url.pathname === '/api/event' && req.method === 'POST') {
    let raw = ''
    req.on('data', c => { raw += c; if (raw.length > 4096) req.destroy() })
    req.on('end', () => {
      try { const ev = JSON.parse(raw || '{}'); if (typeof ev.choice !== 'string' || ev.choice.length > 80) throw Error('bad'); fs.appendFileSync(eventsFile, JSON.stringify({ type: String(ev.type || 'click').slice(0, 20), choice: ev.choice, text: String(ev.text || '').slice(0, 200), timestamp: Date.now() }) + '\n'); json(res, 200, { ok: true }) }
      catch { json(res, 400, { ok: false }) }
    })
    return
  }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    const screen = latestScreen()
    if (screen && screen.name !== lastServed) { lastServed = screen.name; try { fs.writeFileSync(eventsFile, '') } catch { /* 清事件失败不挡看画面 */ } }
    let html
    try { html = screen ? fs.readFileSync(screen.file, 'utf8') : '' } catch { html = '' }
    const full = /^\s*(<!doctype|<html)/i.test(html)
    const body = !html.trim() ? WAITING : full ? html.replace(/<\/body>/i, '<script>' + HELPER + '</script></body>') : '<div class="section">' + html + '</div>'
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'set-cookie': 'wishvisual-key=' + token + '; HttpOnly; SameSite=Strict; Path=/' })
    res.end(full && html.trim() ? (body.includes('<script>' + HELPER) ? body : body + '<script>' + HELPER + '</script>') : page(body))
    return
  }
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('not found')
})

function shutdown(reason) {
  try { fs.writeFileSync(path.join(stateDir, 'server-stopped'), JSON.stringify({ reason, at: new Date().toISOString() }) + '\n') } catch { /* 记不下也无妨 */ }
  try { fs.unlinkSync(infoFile) } catch { /* 已不在 */ }
  console.log(JSON.stringify({ type: 'server-stopped', reason }))
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 500).unref()
}

server.on('error', (err) => { console.error(JSON.stringify({ type: 'server-error', message: err.message })); process.exit(1) })
server.listen(port, host, () => {
  const bound = server.address().port
  const info = { type: 'server-started', port: bound, url: 'http://localhost:' + bound + '/?key=' + token, screen_dir: contentDir, state_dir: stateDir, events_file: eventsFile, idle_timeout_ms: idleMs }
  console.log(JSON.stringify(info))
  try { fs.writeFileSync(infoFile, JSON.stringify(info) + '\n', { mode: 0o600 }) } catch { /* 写不了 server-info 也不挡使用 */ }
})
setInterval(() => { if (Date.now() - lastActivity > idleMs) shutdown('idle timeout') }, 30000).unref()
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
