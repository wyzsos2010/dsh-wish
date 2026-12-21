// 验收条目的机械检查：反例、可观测对象、模糊词、EARS 句式、状态枚举覆盖与「本次不做」。
// 规则口径取自 Tommy1Tang/dsh-wish 的 contract_lint.py（MIT），用 JS 重写并接进愿望单；不引入其 Python 内核。

export const VAGUE_WORDS = ['友好', '合理', '尽量', '快速', '适当', '较好', '完善', '优化一下', '简洁', '美观', '流畅', '稳定', '高效', '满意', '良好', '易用', '好用', '顺畅', '顺手', '差不多', '足够好', '一次到位']
export const SOFT_VAGUE_WORDS = ['及时', '准确', '更好', '更快', '更准', '更稳定', '体验好', '友好些']

// 可观测对象：任意一条命中即算说得具体。只检查判定方式本身，不把反例里的具体性算进来。
const OBSERVABLE = [
  [/\d+(?:\.\d+)?\s*(?:秒|毫秒|ms|条|行|个|次|%|元|字|px|MB|KB)/i, '数字+单位'],
  [/[A-Za-z_][A-Za-z0-9_-]*\.(?:xlsx|csv|json|md|txt|pdf|log|yaml|yml)/i, '文件名'],
  [/[「『"“][^」』"”]{2,}[」』"”]/, '引号内具体名称'],
  [/(?:第[一二三四五六七八九十\d]+列|表头|字段名|列名|按钮|输入框|下拉|页签|标签|页面|列表|弹窗)/, '界面元素'],
  [/(?:=|==|等于|大于|小于|不超过|不少于|≥|≤|>|<)/, '数量关系'],
  [/(?:AC-\d+|\d{4}-\d{2}-\d{2}|\d{2}:\d{2})/, '标识或时间'],
]
const EARS_PREFIX = /^\s*(?:\*\*)?(When|While|If|Where|Complex|当|在|如果|若|一旦)/i
const EARS_REQUIRED_HINT = /(状态|流转|期间|超时|失败|不足|冲突|不存在|重复|越界|为空|已取消|已完成)/
const PLACEHOLDER = /\{\{[^}]*\}\}/

function textOf(v) { return typeof v === 'string' ? v.trim() : '' }

export function lintAcceptance({ acceptance = [], states = [], nonGoals = [] } = {}) {
  const errors = []
  const warnings = []
  const add = (list, rule, where, message) => list.push({ rule, where, message })
  const items = Array.isArray(acceptance) ? acceptance : []
  if (!items.length) {
    add(errors, 'E0', '文档', '还没有验收条目。每条用「判定方式 + 反例」写成只有一种读法的句子')
    return { ok: false, acCount: 0, errors, warnings }
  }
  items.forEach((raw, i) => {
    const where = 'AC-' + String(i + 1).padStart(2, '0')
    const criterion = textOf(raw?.criterion).replace(PLACEHOLDER, '')
    const counter = textOf(raw?.counterexample).replace(PLACEHOLDER, '')
    if (!counter) add(errors, 'E1', where, '缺反例。举一个「能通过但我不满意」的场景；举不出来说明这条还没钉住')
    if (!criterion) add(errors, 'E2', where, '缺判定方式')
    const body = criterion + '\n' + counter
    const vague = VAGUE_WORDS.filter(w => body.includes(w))
    if (vague.length) add(errors, 'E3', where, '出现模糊词：' + vague.join('、'))
    const soft = SOFT_VAGUE_WORDS.filter(w => body.includes(w))
    if (soft.length) add(warnings, 'W2', where, '出现偏主观的说法：' + soft.join('、') + '（已有具体数字就忽略）')
    if (criterion) {
      const markers = OBSERVABLE.filter(([re]) => re.test(criterion)).map(([, label]) => label)
      if (!markers.length) add(errors, 'E4', where, '没有任何可观测对象（数字+单位、文件名、引号内名称、界面元素、数量关系、标识或时间）')
      else if (markers.length === 1) add(warnings, 'W1', where, '只有一类可观测对象（' + markers[0] + '），可能仍不够具体')
      if (EARS_REQUIRED_HINT.test(criterion) && !EARS_PREFIX.test(criterion)) {
        add(errors, 'E7', where, '涉及状态或异常分支，判定方式要以 EARS 句式开头（When/While/If/Where，或 当/在/如果/若/一旦），否则有多种读法')
      }
    }
  })
  const stateList = (Array.isArray(states) ? states : []).map(textOf).filter(Boolean)
  if (stateList.length) {
    const hay = items.map(x => textOf(x?.criterion) + '\n' + textOf(x?.counterexample)).join('\n')
    const missing = stateList.filter(s => !hay.includes(s))
    if (missing.length) add(errors, 'E8', '状态枚举', '这些状态没有任何验收条目覆盖：' + missing.join('、') + '（漏状态不会让测试变红，只会让需求缺一块）')
  }
  if (!Array.isArray(nonGoals) || !nonGoals.map(textOf).filter(Boolean).length) {
    add(errors, 'S1', '范围', '「本次不做」为空。这是防范围蔓延最便宜的一招，必须写')
  }
  return { ok: errors.length === 0, acCount: items.length, errors, warnings }
}

export function renderAcceptance(acceptance = []) {
  const out = []
  acceptance.forEach((a, i) => {
    const id = 'AC-' + String(i + 1).padStart(2, '0')
    out.push(`### ${id}`, `- **判定方式**：${textOf(a?.criterion)}`)
    if (textOf(a?.counterexample)) out.push(`> 反例：${textOf(a?.counterexample)}`)
    out.push('')
  })
  return out
}

export function lintText(lint) {
  const lines = [`验收检查：${lint.ok ? 'PASS' : 'FAIL'}`, `AC 条数：${lint.acCount}`]
  for (const e of lint.errors) lines.push(`  ✗ [${e.rule}] ${e.where}：${e.message}`)
  for (const w of lint.warnings) lines.push(`  ! [${w.rule}] ${w.where}：${w.message}`)
  if (!lint.errors.length && !lint.warnings.length) lines.push('  无问题')
  return lines.join('\n')
}
