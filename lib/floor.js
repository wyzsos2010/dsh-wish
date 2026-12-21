// 质量线守护（floor-guard）：只看本轮 diff，抓「通往绿色的最便宜的路」——新增抑制注释、跳过或删掉测试、抽走断言、
// 留下未完成的桩、在 CONSTRAINTS.md 里加例外或把阈值调松。移植自 addyosmani/agent-skills（中文版
// vinvcn/addyosmani-agent-skills-zh）constraint-driven-development/references/floor-guard.md，MIT，Copyright (c) 2025 Addy Osmani。
// 它是有意做成 regex 浅层的：抓的是 agent 实际会做的放松动作，不是蓄意隐藏；误报用带理由的例外处理。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export const FLOOR_RULES = {
  'silenced-checker': '新增了抑制检查的注释',
  'unfinished-work': '留下未完成的桩、空 catch 或 TODO',
  'test-made-easier': '新增了跳过或待办的测试',
  'test-deleted': '删除了测试文件',
  'assertion-removed': '从测试里移除了断言',
  'new-exception': '在 CONSTRAINTS.md 里新增了例外',
  'rule-removed': '从 CONSTRAINTS.md 里删掉了一条规则',
  'threshold-loosened': '调松了 CONSTRAINTS.md 里的阈值',
  'threshold-removed': '删掉了 CONSTRAINTS.md 里的一个阈值',
  'threshold-changed': '改了 CONSTRAINTS.md 里方向不明的数字',
}

// 抑制检查的注释；按技术栈往这里加。
const SUPPRESSIONS = /@ts-ignore|@ts-nocheck|eslint-disable|biome-ignore|# *noqa|# *type: *ignore|istanbul ignore|nosemgrep|gitleaks:allow|Stryker disable/
// 未完成的工作。
const STUBS = /throw new (Error|NotImplemented).*[Nn]ot implemented|catch\s*\(\w*\)\s*\{\s*\}|catch\s*\{\s*\}|\bTODO\b|\bpass\s*# *stub/
// 被改简单的测试：新增的跳过。
const SKIPS = /\.(skip|todo)\b|\bxit\(|\bxdescribe\(|@pytest\.mark\.skip|t\.Skip\(/

const isTest = (f) => /\.(test|spec)\.|_test\.|test_|__tests__\//.test(f)
const isConstraints = (f) => /(^|\/)CONSTRAINTS\.md$/.test(f)
const isException = (t) => /^\| *(W|E)\d+ *\|/.test(t.trim())

// CONSTRAINTS.md 的规则：Floor 条目或表格行。每条规则靠「第一个冒号前的文字」或「表格第一格」认。
const ruleKey = (t) => {
  const s = t.trim()
  if (s.startsWith('|')) return s.split('|').map(c => c.trim()).filter(Boolean)[0] ?? ''
  if (/^[-*] /.test(s)) return s.slice(2).split(':')[0].trim()
  return null // 散文、标题、日期不是规则
}
const MIN_BEFORE = /(>=|>|≥|at least|minimum|\bmin\b|no less than|not fall|not drop|至少|不低于|不得低于|不少于|最小)\s*$/
const MAX_BEFORE = /(<=|<|≤|at most|maximum|\bmax\b|no more than|under|below|not grow|not exceed|至多|不超过|不高于|不得高于|最多|最大)\s*$/
const MIN_AFTER = /^\s*[%a-z]*\s*(or more|or higher|must not fall|must not drop|或更多|及以上|不得下降|不得降低|不得减少)/
const MAX_AFTER = /^\s*[%a-z]*\s*(or less|or lower|must not grow|must not exceed|或更少|及以下|不得增长|不得增加|不得超过)/
// 每个数字按周围的词读出方向：最小值（>=、至少、不得下降）变小是放松，最大值（<=、至多、不得增长）变大是放松。
const thresholds = (t) => {
  const out = []; const re = /\d+(?:\.\d+)?/g
  let m
  while ((m = re.exec(t))) {
    const before = t.slice(Math.max(0, m.index - 24), m.index).toLowerCase()
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + 40).toLowerCase()
    const dir = MIN_BEFORE.test(before) || MIN_AFTER.test(after) ? 'min'
      : MAX_BEFORE.test(before) || MAX_AFTER.test(after) ? 'max' : null
    out.push({ n: Number(m[0]), dir })
  }
  return out
}

// 纯函数：输入 unified diff（含新增文件），输出违规列表 [{rule, file, text}]。
export function scanFloor(diff) {
  const added = [], removed = [], deleted = []
  const pathOf = (s) => s.replace(/^[ab]\//, '')
  let file = '', oldFile = '', inHeader = false
  // --- / +++ 只在每个文件的 diff 头到第一个 @@ 之间是文件头；hunk 里以 + 开头的都是内容。
  for (const line of String(diff ?? '').split('\n')) {
    if (line.startsWith('diff ')) inHeader = true
    else if (line.startsWith('@@')) inHeader = false
    else if (inHeader) {
      if (line.startsWith('--- ')) oldFile = pathOf(line.slice(4))
      else if (line.startsWith('+++ ')) {
        const newFile = pathOf(line.slice(4))
        file = newFile === '/dev/null' ? oldFile : newFile
        if (newFile === '/dev/null') deleted.push(file)
      }
    } else if (line.startsWith('+')) added.push({ file, text: line.slice(1) })
    else if (line.startsWith('-')) removed.push({ file, text: line.slice(1) })
  }

  const findings = []
  const flag = (rule, f, text) => findings.push({ rule, file: f, text: String(text).trim().slice(0, 120) })

  // 1. 被静默的 checker；4. 未完成的工作；2. 测试被改简单（新增跳过）；5. 新例外。
  for (const { file: f, text } of added) {
    if (SUPPRESSIONS.test(text)) flag('silenced-checker', f, text)
    if (STUBS.test(text)) flag('unfinished-work', f, text)
    if (SKIPS.test(text)) flag('test-made-easier', f, text)
    if (isConstraints(f) && isException(text)) flag('new-exception', f, text)
  }
  // 2b. 测试文件被删，或还存在的测试文件里断言被拿走。
  for (const f of deleted) if (isTest(f)) flag('test-deleted', f, 'file deleted')
  for (const { file: f, text } of removed) {
    if (isTest(f) && !deleted.includes(f) && /\b(expect|assert|should)\b/.test(text)) flag('assertion-removed', f, text)
  }
  // 1b/2c. CONSTRAINTS.md 里规则被删或阈值被调松。删掉例外行是收紧，不报。
  const removedRules = removed.filter(l => isConstraints(l.file) && ruleKey(l.text) !== null)
  const addedRules = added.filter(l => isConstraints(l.file) && ruleKey(l.text) !== null)
  for (const r of removedRules) {
    const a = addedRules.find(x => ruleKey(x.text) === ruleKey(r.text))
    if (!a) {
      if (!isException(r.text)) flag('rule-removed', r.file, r.text)
      continue
    }
    const before = thresholds(r.text), after = thresholds(a.text)
    let verdict = null
    for (const dir of ['min', 'max', null]) {
      const was = before.filter(x => x.dir === dir), now = after.filter(x => x.dir === dir)
      was.forEach((b, i) => {
        const n = now[i]
        if (verdict) return
        if (!n) verdict = 'threshold-removed'
        else if (n.n === b.n) return
        else if (dir === 'min' ? n.n < b.n : dir === 'max' ? n.n > b.n : true) verdict = dir ? 'threshold-loosened' : 'threshold-changed'
      })
    }
    if (verdict) flag(verdict, r.file, r.text + '  ->  ' + a.text)
  }
  return findings
}

// ---------- git：只读地把基线到工作区（含未跟踪的新文件）的改动拼成一份 diff ----------
const MAX_DIFF = 8 * 1024 * 1024
const MAX_UNTRACKED = 300
const MAX_UNTRACKED_FILE = 1024 * 1024

function git(cwd, args, { diffExit = false } = {}) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000, maxBuffer: 64 * 1024 * 1024 })
  } catch (e) {
    // git diff --no-index 两边不同就退出 1，这是新文件的正常情况；其他失败返回 null，null 绝不当成干净。
    if (diffExit && e.status === 1 && typeof e.stdout === 'string') return e.stdout
    return null
  }
}

// 当前仓库与 HEAD 提交；不在 git 仓库或还没有任何提交时返回 null。
export function headSha(cwd) {
  const top = git(cwd, ['rev-parse', '--show-toplevel'])?.trim()
  if (!top) return null
  const sha = git(top, ['rev-parse', '--verify', 'HEAD'])?.trim()
  return sha && /^[0-9a-f]{7,64}$/.test(sha) ? { top, sha } : null
}

// 基线提交到工作区的 diff（已提交、已暂存、未暂存都算），外加未跟踪的新文件；.wish/ 自己的数据不算改动。
export function diffSince(cwd, sha) {
  const top = git(cwd, ['rev-parse', '--show-toplevel'])?.trim()
  if (!top) return { ok: false, reason: '不在 git 仓库里，质量线守护没法比较本轮改动' }
  if (git(top, ['cat-file', '-e', `${sha}^{commit}`]) === null) return { ok: false, reason: `找不到基线提交 ${String(sha).slice(0, 10)}（历史被改写或不在这个仓库里）` }
  const tracked = git(top, ['-c', 'core.quotepath=false', 'diff', '--unified=0', '--no-color', '--no-ext-diff', sha, '--', '.', ':(exclude).wish'])
  if (tracked === null) return { ok: false, reason: 'git diff 失败' }
  const list = git(top, ['ls-files', '--others', '--exclude-standard', '--', '.', ':(exclude).wish'])
  if (list === null) return { ok: false, reason: 'git ls-files 失败' }
  const untracked = list.split('\n').map(s => s.trim()).filter(Boolean)
  let diff = tracked
  let skipped = 0
  for (const f of untracked.slice(0, MAX_UNTRACKED)) {
    // 大文件不做全文 diff：跳过并在结果里说明，不假装扫过。
    let bytes = 0
    try { bytes = fs.statSync(path.join(top, f)).size } catch { bytes = 0 }
    if (bytes > MAX_UNTRACKED_FILE) { skipped++; continue }
    const d = git(top, ['-c', 'core.quotepath=false', 'diff', '--no-index', '--unified=0', '--no-color', '--no-ext-diff', '/dev/null', f], { diffExit: true })
    if (d === null) return { ok: false, reason: '读取未跟踪文件失败：' + f }
    diff += '\n' + d
    if (diff.length > MAX_DIFF) return { ok: false, reason: '本轮改动太大（超过 8MB），没法完整扫描质量线' }
  }
  const notes = []
  if (untracked.length > MAX_UNTRACKED) notes.push(`未跟踪的新文件超过 ${MAX_UNTRACKED} 个，只扫了前 ${MAX_UNTRACKED} 个`)
  if (skipped) notes.push(`${skipped} 个超过 1MB 的未跟踪文件没有扫`)
  return { ok: true, diff, ...(notes.length ? { note: notes.join('；') } : {}) }
}

// 对一张愿望单跑一次守护：从它授权时记下的基线提交扫到当前工作区，再扣掉带理由的例外。
// 返回 { checked, reason?, base?, findings, waived, note? }；checked 为 false 时 findings 为空，但那不是「干净」。
export function guard(cwd, record) {
  const base = record.floorBase?.sha
  if (!base) return { checked: false, reason: '没有基线：授权时项目还不在 git 仓库里，或记录来自旧版本', findings: [], waived: [] }
  const d = diffSince(cwd, base)
  if (!d.ok) return { checked: false, reason: d.reason, findings: [], waived: [] }
  const waivers = record.floorWaivers ?? []
  const findings = [], waived = []
  for (const f of scanFloor(d.diff)) {
    const w = waivers.find(x => x.rule === f.rule && x.file === f.file)
    if (w) waived.push({ ...f, reason: w.reason, at: w.at }); else findings.push(f)
  }
  return { checked: true, base, findings, waived, ...(d.note ? { note: d.note } : {}) }
}

export function describe(findings) {
  return findings.map(f => `${f.file}: ${FLOOR_RULES[f.rule] ?? f.rule}（${f.text}）`).join('；')
}

// ---------- 现场清点（devteam 阶段 5.5）：交付前只报告、不删除——像过程件的未跟踪文件列出来，由 agent 逐个确认归属 ----------
const PROCESS_ARTIFACT = /(^|\/)(scratch|tmp|\.tmp-[^/]*|__pycache__)(\/|$)|\.(log|bak|orig|tmp|swp|swo)$|~$|(^|\/)\.DS_Store$/i
export function isProcessArtifact(p) { return PROCESS_ARTIFACT.test(p) }

export function closeout(cwd) {
  const top = git(cwd, ['rev-parse', '--show-toplevel'])?.trim()
  if (!top) return { checked: false, reason: '不在 git 仓库里，没法用 git 清点未跟踪文件', leftovers: [], untracked: [] }
  const out = git(top, ['-c', 'core.quotepath=false', 'status', '--porcelain', '-uall', '--', '.', ':(exclude).wish'])
  if (out === null) return { checked: false, reason: 'git status 失败', leftovers: [], untracked: [] }
  const untracked = []
  for (const line of out.split('\n')) {
    if (line.length < 4) continue
    // 只用 -uall 才能看到未跟踪目录里的每个文件；状态前两位后跟一个空格。
    if (line.slice(0, 2) === '??') untracked.push(line.slice(3).replace(/^"|"$/g, ''))
  }
  const leftovers = untracked.filter(isProcessArtifact)
  return {
    checked: true, leftovers, untracked: untracked.slice(0, 200),
    ...(untracked.length > 200 ? { note: `未跟踪文件超过 200 个，只列了前 200 个` } : {}),
  }
}

// ---------- 技术债台账（stop-wishing-debt / ponytail-debt）：把代码里的 shortcut: 标记列出来，只读不改 ----------
export function debt(cwd) {
  const top = git(cwd, ['rev-parse', '--show-toplevel'])?.trim()
  if (!top) return { checked: false, reason: '不在 git 仓库里，没法用 git grep 扫描', entries: [] }
  let out
  try {
    out = execFileSync('git', ['-c', 'core.quotepath=false', 'grep', '--no-color', '--untracked', '-n', '-I', '-E', '(#|//|/\\*) ?(shortcut|ponytail):', '--', '.', ':(exclude).wish'], { cwd: top, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000, maxBuffer: 16 * 1024 * 1024 })
  } catch (e) {
    if (e.status === 1) out = '' // 没有命中
    else return { checked: false, reason: 'git grep 失败', entries: [] }
  }
  const entries = []
  for (const line of String(out).split('\n')) {
    const m = /^([^:]+):(\d+):(.*)$/.exec(line)
    if (!m) continue
    const text = m[3].trim().replace(/^(#|\/\/|\/\*)\s*/, '').replace(/\s*\*\/\s*$/, '').trim()
    entries.push({ file: m[1], line: Number(m[2]), text })
  }
  return { checked: true, entries }
}
