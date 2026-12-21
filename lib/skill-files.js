// 从包内 skills/<name>/SKILL.md 读取技能：YAML frontmatter 只取单行标量，正文按需注册。
// frontmatter 解析思路参考 somnifex/DSH-WishCoding 的 lib/frontmatter.js（MIT），保持零依赖。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const FRONTMATTER = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function splitFrontmatter(text) {
  const match = FRONTMATTER.exec(text)
  return match === null ? { frontmatter: null, body: text } : { frontmatter: match[1], body: text.slice(match[0].length) }
}

export function parseScalars(frontmatter) {
  const scalars = new Map()
  for (const line of frontmatter.split(/\r?\n/)) {
    if (/^\s*(?:#.*)?$/.test(line)) continue
    const field = /^([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(line)
    if (!field) throw new Error('frontmatter requires top-level single-line scalars')
    const [, key, raw] = field
    if (scalars.has(key)) throw new Error('duplicate frontmatter key: ' + key)
    scalars.set(key, parseScalar(raw.trimEnd()))
  }
  return scalars
}

function parseScalar(raw) {
  if (raw === '>' || raw === '|' || raw.startsWith('>') || raw.startsWith('|')) throw new Error('frontmatter only supports single-line scalars')
  if (raw.startsWith('"')) {
    const match = /^("(?:[^"\\]|\\.)*")(?:[ \t]+#.*)?$/.exec(raw)
    if (!match) throw new Error('invalid double-quoted frontmatter value')
    return JSON.parse(match[1])
  }
  if (raw.startsWith("'")) {
    const match = /^'((?:[^']|'')*)'(?:[ \t]+#.*)?$/.exec(raw)
    if (!match) throw new Error('invalid single-quoted frontmatter value')
    return match[1].replaceAll("''", "'")
  }
  if (raw.startsWith('#')) return ''
  return raw.replace(/[ \t]+#.*$/, '').trimEnd()
}

export function readSkill(dir, directoryName) {
  const file = path.join(dir, 'SKILL.md')
  const text = fs.readFileSync(file, 'utf8')
  const { frontmatter, body } = splitFrontmatter(text)
  if (frontmatter === null) throw new Error('frontmatter is required')
  const scalars = parseScalars(frontmatter)
  const name = (scalars.get('name') ?? directoryName).trim()
  const description = (scalars.get('description') ?? '').trim()
  const whenToUse = (scalars.get('whenToUse') ?? '').trim()
  if (!SKILL_NAME.test(name)) throw new Error(`invalid skill name "${name}" (expected kebab-case)`)
  if (name !== directoryName) throw new Error(`frontmatter name "${name}" does not match directory "${directoryName}"`)
  if (!description) throw new Error('frontmatter description is required')
  return { name, description, ...(whenToUse ? { whenToUse } : {}), content: body.trimStart(), file }
}

// 一个坏技能只跳过它自己并告警，不拖垮其他技能。
export function loadSkills(skillsDir = fileURLToPath(new URL('../skills/', import.meta.url)), warn = () => {}) {
  let entries
  try { entries = fs.readdirSync(skillsDir) } catch (e) { warn('cannot read skills directory: ' + e.message); return [] }
  const found = []
  for (const entry of entries.sort()) {
    if (entry.startsWith('.')) continue
    const dir = path.join(skillsDir, entry)
    try {
      if (!fs.statSync(dir).isDirectory()) continue
      found.push(readSkill(dir, entry))
    } catch (e) { warn(`skipped skill "${entry}": ${e.message}`) }
  }
  return found
}
