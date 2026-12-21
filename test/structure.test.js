// 结构自检：技能是包内真实的 skills/<name>/SKILL.md（frontmatter + 正文），清单、版本、引用与运行时读取一致。
// 检查思路参考 somnifex/DSH-WishCoding 的 tools/verify-plugin.mjs（MIT）。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSkills, readSkill, splitFrontmatter, parseScalars } from '../lib/skill-files.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8')
const EXPECTED = ['wish-acceptance', 'wish-comments', 'wish-design', 'wish-diagnose', 'wish-flow', 'wish-visual']

test('清单、版本、发布文件与技能目录一致', () => {
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/)
  assert.ok(readme.includes('### v' + pkg.version + '：'), 'README 版本变更顶部应有当前版本 ' + pkg.version)
  for (const dep of ['dependencies', 'optionalDependencies', 'peerDependencies']) assert.equal(Object.keys(pkg[dep] ?? {}).length, 0, '零运行时依赖：' + dep)
  for (const f of ['lib/', 'skills/', 'index.js', 'client.js']) assert.ok(pkg.files.includes(f), 'package.json files 缺 ' + f)
  // 根目录只留入口、清单、文档与 skills/locale/lib/test 五个目录，测试都在 test/ 下。
  const rootNames = fs.readdirSync(root).filter(n => !n.startsWith('.') && n !== 'node_modules').sort()
  assert.deepEqual(rootNames, ['LICENSE', 'README.md', 'THIRD-PARTY-NOTICES.md', 'client.js', 'cordis.patch.yml', 'icon.svg', 'index.js', 'lib', 'locale', 'package.json', 'skills', 'test'].sort())
  for (const f of ['index.js', 'core.js', 'store.js', 'floor.js', 'skill-files.js']) assert.ok(fs.existsSync(path.join(root, 'lib', f)), 'lib/' + f)
  assert.ok(!fs.readdirSync(root).some(n => n.endsWith('.test.js')), '根目录不再散放测试')
  const dirs = fs.readdirSync(path.join(root, 'skills'), { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name).sort()
  assert.deepEqual(dirs, EXPECTED)
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')
  assert.ok(fs.existsSync(path.join(root, 'cordis.patch.yml')))
})

test('每个 SKILL.md 有合法 frontmatter，运行时加载器读出同名同正文', () => {
  const warnings = []
  const loaded = loadSkills(undefined, w => warnings.push(w))
  assert.deepEqual(warnings, [], '加载不应跳过任何技能')
  assert.deepEqual(loaded.map(s => s.name).sort(), EXPECTED)
  for (const skill of loaded) {
    const file = path.join(root, 'skills', skill.name, 'SKILL.md')
    assert.equal(skill.file, file)
    const raw = fs.readFileSync(file, 'utf8')
    const { frontmatter, body } = splitFrontmatter(raw)
    assert.ok(frontmatter, skill.name + ' 有 frontmatter')
    const meta = parseScalars(frontmatter)
    assert.equal(meta.get('name'), skill.name)
    assert.equal(meta.get('description'), skill.description)
    assert.ok(skill.description.length > 10)
    assert.equal(skill.content, body.trimStart())
    assert.match(skill.content, /^# \S/, skill.name + ' 正文以一级标题开头')
  }
  assert.match(loaded.find(s => s.name === 'wish-flow').content, /证据五规则/)
  assert.match(loaded.find(s => s.name === 'wish-flow').content, /wish-comments/)
  assert.match(loaded.find(s => s.name === 'wish-comments').content, /承重注释不动/)
})

test('技能正文里引用的文件与脚本都真实存在，且不越出技能目录', () => {
  for (const name of EXPECTED) {
    const dir = path.join(root, 'skills', name)
    const seen = new Set()
    const inspect = (markdown, from) => {
      const prose = markdown.replace(/^\s*`{3,}[^\n]*\n[\s\S]*?^\s*`{3,}[^\s]*$/gm, '')
      const targets = []
      for (const m of prose.matchAll(/`(references\/[^`\s]+)`/g)) targets.push([dir, m[1]])
      for (const m of prose.matchAll(/\]\(([^()\s]+)\)/g)) {
        const t = m[1].split('#')[0]
        if (t && !/^(?:[\w+.-]+:|\/\/|⟨)/.test(t)) targets.push([path.dirname(from), t])
      }
      for (const [base, target] of targets) {
        const loc = path.resolve(base, target)
        const rel = path.relative(dir, loc)
        assert.ok(rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel), `${name}: 引用越出技能目录 ${target}`)
        if (seen.has(loc)) continue
        seen.add(loc)
        assert.ok(fs.existsSync(loc), `${name}: 引用不存在 ${rel}`)
        if (fs.statSync(loc).isFile() && loc.endsWith('.md')) inspect(fs.readFileSync(loc, 'utf8'), loc)
      }
    }
    inspect(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'), path.join(dir, 'SKILL.md'))
  }
  assert.ok(fs.existsSync(path.join(root, 'lib', 'visual', 'server.cjs')))
  assert.ok(fs.existsSync(path.join(root, 'lib', 'diagnose', 'scan.cjs')))
  assert.ok(fs.existsSync(path.join(root, 'skills', 'wish-comments', 'references', 'comment-library', 'index.md')))
})

test('frontmatter 解析：BOM/CRLF/引号内冒号正常，块标量被拒绝，名字与目录不符被拒绝', () => {
  const { frontmatter, body } = splitFrontmatter('\uFEFF---\r\nname: wish-demo # 注释\r\ndescription: "Use when: #tag" # 尾注\r\n---\r\n# Body')
  const meta = parseScalars(frontmatter)
  assert.equal(body, '# Body')
  assert.equal(meta.get('name'), 'wish-demo')
  assert.equal(meta.get('description'), 'Use when: #tag')
  assert.throws(() => parseScalars('description: >\n  multiline'), /single-line/)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-skill-'))
  try {
    fs.writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: other\ndescription: "x"\n---\n# Body\n')
    assert.throws(() => readSkill(dir, 'wish-demo'), /does not match directory/)
    fs.writeFileSync(path.join(dir, 'SKILL.md'), '# 没有 frontmatter\n')
    assert.throws(() => readSkill(dir, 'wish-demo'), /frontmatter is required/)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
