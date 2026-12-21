// 愿望单落盘：<cwd>/.wish/<id>/wish.json + WISH.md，重启后还在。
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { brief, handoffDoc, lessonBrief, impossibleDoc, recordImpossibleRetest } from './core.js'

const ID = /^w-[a-f0-9]{8}$/

export function newId() { return 'w-' + randomUUID().slice(0, 8) }
export function newImpossibleId() { return 'i-' + randomUUID().slice(0, 8) }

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
  // 旧版把「切片全过」记成 done 并显示为已完成；那只是待验收，读进来时改名，旧文件在下一次写入时自然升级。
  if (r.phase === 'done') r.phase = 'verify'
  return r
}

export function writeBrief(cwd, record) {
  const p = paths(cwd, record.id)
  const lessons = loadLessons(cwd)
  writeAtomic(p.md, brief(record) + (lessons.length ? '\n' + lessonBrief(lessons) : ''))
  return path.relative(cwd, p.md).split(path.sep).join('/')
}

export function writeHandoff(cwd, record, lessons = [], now) {
  const p = paths(cwd, record.id)
  const md = p.md.replace(/WISH\.md$/, 'HANDOFF.md')
  writeAtomic(md, handoffDoc(record, lessons, now))
  return path.relative(cwd, md).split(path.sep).join('/')
}

// 项目级教训存在 <cwd>/.wish/lessons.json。
const lessonsFile = (cwd) => path.join(cwd, '.wish', 'lessons.json')

// 只认带 mistake/fix 字符串的条目：手改坏的条目跳过，不让一条坏数据卡死所有写入。
function parseLessons(raw) {
  const arr = JSON.parse(raw)
  if (!Array.isArray(arr)) throw Error('lessons.json 不是数组')
  return arr.filter(l => l && typeof l.mistake === 'string' && typeof l.fix === 'string')
}

export function loadLessons(cwd) {
  let raw
  try { raw = fs.readFileSync(lessonsFile(cwd), 'utf8') } catch (e) { if (e.code === 'ENOENT') return []; throw e }
  try { return parseLessons(raw) } catch { return [] }
}

export function addLesson(cwd, lesson) {
  const file = lessonsFile(cwd)
  let raw = null
  try { raw = fs.readFileSync(file, 'utf8') } catch (e) { if (e.code !== 'ENOENT') throw e }
  let old = []
  if (raw !== null) {
    try { old = parseLessons(raw) } catch {
      // 坏文件先改名留底再开新文件，不静默覆盖。
      fs.renameSync(file, `${file}.corrupt-${Date.now()}`)
    }
  }
  const all = [...old, lesson].slice(-200)
  writeAtomic(file, JSON.stringify(all, null, 2) + '\n')
  return all.length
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
      out.push({ id: r.id, title: r.title, phase: r.phase, updatedAt: r.updatedAt, sessionId: r.sessionId, tickets: r.tickets.length, done: r.tickets.filter(t => t.status === 'done').length })
    } catch { /* 损坏的单子不拖垮列表 */ }
  }
  return out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
}

// 项目级 IMPOSSIBLE 清单：<cwd>/.wish/impossible.json 为准，同时渲染一份 .wish/IMPOSSIBLE.md 给人看。
const impossibleFile = (cwd) => path.join(cwd, '.wish', 'impossible.json')
const IMPOSSIBLE_ID = /^i-[a-f0-9]{8}$/

function parseImpossible(raw) {
  const arr = JSON.parse(raw)
  if (!Array.isArray(arr)) throw Error('impossible.json 不是数组')
  return arr.filter(e => e && typeof e.id === 'string' && IMPOSSIBLE_ID.test(e.id) && typeof e.task === 'string' && typeof e.tried === 'string' && typeof e.failedCheck === 'string')
    .map(e => ({ ...e, status: e.status === 'solved' ? 'solved' : 'open', retests: Array.isArray(e.retests) ? e.retests : [] }))
}

export function loadImpossible(cwd) {
  let raw
  try { raw = fs.readFileSync(impossibleFile(cwd), 'utf8') } catch (e) { if (e.code === 'ENOENT') return []; throw e }
  try { return parseImpossible(raw) } catch { return [] }
}

function saveImpossible(cwd, entries) {
  writeAtomic(impossibleFile(cwd), JSON.stringify(entries, null, 2) + '\n')
  writeAtomic(path.join(cwd, '.wish', 'IMPOSSIBLE.md'), impossibleDoc(entries))
}

export function addImpossible(cwd, entry) {
  const file = impossibleFile(cwd)
  let raw = null
  try { raw = fs.readFileSync(file, 'utf8') } catch (e) { if (e.code !== 'ENOENT') throw e }
  let old = []
  if (raw !== null) {
    try { old = parseImpossible(raw) } catch {
      // 坏文件先改名留底再开新文件，不静默覆盖（和 lessons.json 同一规则）。
      fs.renameSync(file, `${file}.corrupt-${Date.now()}`)
    }
  }
  const saved = { id: newImpossibleId(), ...entry, status: 'open', retests: [], updatedAt: entry.at }
  const all = [...old, saved].slice(-200)
  saveImpossible(cwd, all)
  return saved
}

export function retestImpossible(cwd, entryId, update, now) {
  if (typeof entryId !== 'string' || !IMPOSSIBLE_ID.test(entryId)) throw Error('没有这个条目编号：' + String(entryId))
  const all = loadImpossible(cwd)
  const entry = all.find(e => e.id === entryId)
  if (!entry) throw Error('没有这个条目：' + entryId + '；用 wish impossible op:"list" 看现有条目')
  recordImpossibleRetest(entry, update, now)
  saveImpossible(cwd, all)
  return entry
}
