// 愿望单落盘：<cwd>/.wish/<id>/wish.json + WISH.md，重启后还在。
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { brief } from './core.js'

const ID = /^w-[a-f0-9]{8}$/

export function newId() { return 'w-' + randomUUID().slice(0, 8) }

function paths(cwd, id) {
  if (typeof id !== 'string' || !ID.test(id)) throw Error('愿望编号不合法')
  const d = path.join(cwd, '.wish', id)
  return { json: path.join(d, 'wish.json'), md: path.join(d, 'WISH.md') }
}

function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, text, 'utf8')
  fs.renameSync(tmp, file)
}

export function save(cwd, record) {
  const p = paths(cwd, record.id)
  writeAtomic(p.json, JSON.stringify(record, null, 2) + '\n')
  return p.json
}

export function load(cwd, id) {
  const p = paths(cwd, id)
  let raw
  try { raw = fs.readFileSync(p.json, 'utf8') } catch (e) {
    if (e.code === 'ENOENT') throw Error(`没有找到愿望单 ${id}`)
    throw e
  }
  let r
  try { r = JSON.parse(raw) } catch { throw Error(`愿望单 ${id} 文件损坏`) }
  if (r?.version !== 1 || r.id !== id) throw Error(`愿望单 ${id} 版本不符`)
  return r
}

export function writeBrief(cwd, record) {
  const p = paths(cwd, record.id)
  writeAtomic(p.md, brief(record))
  return path.relative(cwd, p.md).split(path.sep).join('/')
}

export function list(cwd) {
  let names
  try { names = fs.readdirSync(path.join(cwd, '.wish')) } catch (e) {
    if (e.code === 'ENOENT') return []
    throw e
  }
  const out = []
  for (const n of names) {
    if (!ID.test(n)) continue
    try {
      const r = load(cwd, n)
      out.push({ id: r.id, title: r.title, phase: r.phase, updatedAt: r.updatedAt, tickets: r.tickets.length, done: r.tickets.filter(t => t.status === 'done').length })
    } catch { /* 损坏的单子不拖垮列表 */ }
  }
  return out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
}
