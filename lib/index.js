import * as core from './core.js'
import * as store from './store.js'
import * as floor from './floor.js'
import { loadSkills } from './skill-files.js'
import { lintAcceptance, lintText } from './acceptance.js'
import { randomUUID } from 'node:crypto'

export const name = 'wish'
export const inject = ['tools', 'userQuestions', 'systemPrompt']

const guidance = '许愿式实现：用户表达愿望时，先用 wish 工具 open（一句话目标、1-5 个候选做法、具体场景选择题，可附用户故事与测试接缝，可用 mode 标任务类型：feature/bug/refactor/migration/prototype/investigation/perf/visual/docs/deploy），只问用户能凭结果判断的取舍，能靠实验定下来的技术岔路自己验证，不拿技术问题问用户；工具会自动弹一张卡并按风险×分歧排题，用户自己写的补充优先于选项。动手造东西或引入依赖前先做复用调研：去 GitHub、npm、官方 starter/模板搜有没有现成的，用 wish {action:"reuse", id, need, searched, found?, decision:"adopt"|"adapt"|"build", why} 记下搜了什么、找到了什么、为什么采用或自己写；搜不到也写“已搜索，无现成方案”。复杂度高或不可逆的任务开工前用 wish {action:"premortem", id, risks:[{kind,what,why,signal}×3]} 写下技术、产品、工程各一个失败场景与第一个预警信号。界面类愿望（新页面、改版、界面修复）动手前加载 wish-design 技能，按审美方向→参考提取→设计规范走，并用 wish {action:"design", id, direction, signature, tokens, references?, avoid?} 把方向、签名元素与设计令牌记进 WISH.md；做完必须真的渲染看截图，按六维审计（配色、字体、间距布局、组件、AI slop、可访问性）打分，RED 清零再评审。选择只定需求、不是开工许可：只有用户明确说“开始做”才 wish authorize。动工前用 skill 加载 wish-flow 读完整打法（模式对应的剧本→规格→带 blockedBy 依赖和 kind 类型的纵向切片，每片用 covers 认领它落地的规则 rule:<场景id>、用户故事 story:<第几条>、测试接缝 seam:<第几条>→先写失败的检查→最小实现→wish evidence 记真实输出）；同一片连续失败两次先停下核对共同前提；关键取舍与踩坑结论用 wish note 追加留痕，反复出现的错误用 wish lesson 记成项目级结构约束。开工前若这是一件值得做大的事，用 wish aim 定野心档（2x/5x/10x/100x）：把估算除以 30，问用户如果成本降到 1/30 想做的更大版本是什么、第一个真正拦住他的是什么；10x/100x 必须先在 open 里给出测试接缝。agent 试过但暂时没做到的任务，用 wish impossible 记进项目 .wish/IMPOSSIBLE.md（task、tried、failedCheck、cause），换模型或补好检查后用 op:"retest" 复测。别用放松检查的方式让证据变绿：新增 @ts-ignore、eslint-disable、istanbul ignore、nosemgrep 等抑制注释，跳过或删掉测试、抽走断言，留下未完成的桩、空 catch 或 TODO，或在 CONSTRAINTS.md 里加例外、调松阈值，都会被质量线守护从授权时的提交扫到当前改动抓出来（wish floor 查看）；确属必要的用 wish {action:"floor", id, op:"waive", rule, file, reason} 记下理由，未豁免前不能评审和验收。全部切片通过后进入待验收：先不带 ticketId 记一条整体回归（通常是全量测试）的真实结果，并保证每条生效规则、用户故事、测试接缝都有切片认领，再用 wish review 逐轴记录最终评审（规格、规范、影响范围），之后再有新 evidence 会自动清空旧评审；三轴通过不等于完成，要把证据和结论给用户看、请用户验收，只有用户明确说验收通过才 wish accept（有暂按建议的规则时带 confirmAssumptions:true），那时才是已验收。开工（authorize）时工具会冻结验收契约：目标、已定规则、故事、测试接缝、前提与每片 check 的指纹；之后每片的 check 实现者不能单方面改，改判据要先用 wish open 修订、让用户重新确认后再 authorize。你自己拍板的前提用 open 的 premises 写出来，别藏在对话里。全部切片通过、整体回归之后按 wish-flow 做一轮功能走查（3–5 条主路径，至少一条错误路径）并记 evidence；交付前用 wish closeout 清点过程件，删掉自己生成的临时文件后重跑检查。项目里的 shortcut:/ponytail: 取舍用 wish debt 列台账。同一片连续三次未通过就停手交回用户，不换写法续命。长时间离开或换会话前用 wish handoff 写交接单。愿望单存在项目 .wish/ 下，续做先 wish status，它给出当前续做点。不向用户复述编号和内部字段。'
// 模型会把“任务简单”“省事”“可能打扰用户”当成跳过许愿的理由；这里把入口写死成硬约束。
const gate = '许愿式实现是显式入口，不是自动流程。只有两种情况才启用并调用 `wish`：一是用户在前端点击「许愿」框许下愿望（消息会以「使用dsh-wish：」开头）；二是用户在当前消息中明确写了「使用dsh-wish」或「许愿做一个」。其他任何说法（包括“帮我做个…”“加功能”“修 bug”“改造一下”）都不得调用 `wish`、不得弹许愿卡，直接按普通任务完成，不受许愿流程限制。只有当前会话已有未作废的愿望单时，才继续按流程调用 next / ready / evidence 等。若可用工具里没有 `wish`，不要假装走过流程，先明确告诉用户 dsh-wish 尚未加载或未注入，再询问是否直接继续。'
// 触发词与前端许愿框发送时加的前缀（client.js sendWish 同款）。
const WISH_TRIGGER = /使用\s*dsh-wish|许愿做一个/i
const feedbackLimit = 500
const LATER = '暂时拿不准，先按你的建议'
// 提问界面把选项末尾的「（推荐）」渲染成角标，回传的 selected 是剥掉后缀的标签；这里两种写法都认。
const stripRecommended = (s) => String(s).replace(/\s*(?:\((?:recommended|推荐)\)|（(?:recommended|推荐)）)\s*$/i, '')
const matchOption = (options, pick) => {
  const exact = options.findIndex(o => o.label === pick)
  if (exact >= 0) return exact
  const stripped = stripRecommended(pick)
  return options.findIndex(o => stripRecommended(o.label) === stripped)
}
const KIND_START = {
  feature: '先写会失败的验收检查，再最小实现。',
  bug: '先在真实入口复现：写一个能重现问题的失败检查并记 pass:false 证据，再修根因。',
  refactor: '先跑现有测试记基线证据，只改结构保持行为不变；用删除测试判断模块该不该加深。',
  migration: '面向终态：先扩展新路径，再迁移所有调用方，最后删旧 API；旧 API 没删不算完。',
  prototype: '只回答一个实验问题：先写下要比较的假设和指标，原型用完即弃，不合并进生产。',
}

// 只读事件元数据，不把消息内容抄进提示。注入的 user/message（来源不是 user）不算用户发言。
function latestTurn(session) {
  try {
    const events = session?.snapshotEvents?.()
    for (let i = (events?.length ?? 0) - 1; i >= 0; i--) {
      const e = events[i]
      if (e.type !== 'user/message') continue
      const kind = (e.data?.source ?? e.payload?.source)?.kind
      if (kind && kind !== 'user') continue
      const turn = e.seq ?? e.id
      if ((typeof turn === 'number' && Number.isSafeInteger(turn)) || (typeof turn === 'string' && turn.length > 0)) return turn
      return undefined
    }
  } catch { /* 有些宿主不暴露会话日志 */ }
}

// 当前用户消息全文（只取来源为 user 的注入消息）；取不到返回空串。
function lastUserText(session) {
  try {
    const events = session?.snapshotEvents?.() ?? []
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i]
      if (e.type !== 'user/message') continue
      const kind = (e.data?.source ?? e.payload?.source)?.kind
      if (kind && kind !== 'user') continue
      const content = e.data?.content ?? e.data?.message?.content ?? e.payload?.content ?? []
      const text = Array.isArray(content) ? content.filter(c => c?.type === 'text').map(c => c.text || '').join('\n').trim() : ''
      if (text && !text.startsWith('<')) return text
    }
  } catch { /* 取不到原话就用空串 */ }
  return ''
}

const parameters = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['open', 'next', 'draft', 'ready', 'aim', 'authorize', 'tickets', 'reuse', 'premortem', 'design', 'evidence', 'note', 'review', 'accept', 'lesson', 'impossible', 'floor', 'closeout', 'debt', 'handoff', 'status', 'lint', 'close'], description: '要做的动作。' },
    id: { type: 'string', description: '愿望编号。open 新建时可省略，从返回值取；其余动作必填。' },
    title: { type: 'string', description: 'open：一句话标题。' },
    wish: { type: 'string', description: 'open：用户原话，尽量照抄。' },
    goal: { type: 'string', description: 'open：你复述的目标，一句话。' },
    nonGoals: { type: 'array', items: { type: 'string' }, description: 'open：明确不做什么。' },
    mode: { type: 'string', enum: ['feature', 'bug', 'refactor', 'migration', 'prototype', 'investigation', 'perf', 'visual', 'docs', 'deploy'], description: 'open：愿望模式，默认 feature。决定开工提示与评审侧重：bug 先复现、refactor 先钉行为、migration 面向终态同波删旧、prototype 用完即弃、investigation 只读可证伪、perf 带基线数字、visual 以截图差异为准、docs 示例可跑、deploy 先过部署门禁再上线并验证回滚。' },
    stories: { type: 'array', items: { type: 'string' }, description: 'open 可选：用户故事，写成“作为谁，我想怎样，以便得到什么”。' },
    testing: { type: 'array', items: { type: 'string' }, description: 'open 可选：测试接缝与验收方式——在哪一层、通过什么接口观察行为、什么结果算对。' },
    premises: { type: 'array', items: { type: 'string' }, description: 'open 可选：你自己拍板的前提与假设（用户没说、但你的方案依赖它成立），最多 12 条。会写进 WISH.md 和验收契约；哪条不成立要先告诉用户，不能悄悄改。' },
    reviewFocus: { type: 'array', items: { type: 'string' }, description: 'open 可选：评审重点——规格暗示、但没有切片测试覆盖、最可能伤到真实用户的输入或失败模式，最多 8 条，每条 300 字以内；写进 WISH.md，终审时逐条核对。' },
    acceptance: { type: 'array', description: 'open 可选：验收条目，最多 12 条。每条 { criterion, counterexample? }：criterion 是判定方式，写成只有一种读法、带可观测对象（数字+单位、文件名、引号内名称、界面元素、数量关系等）的句子；涉及状态或异常分支的用 EARS 句式开头（When/While/If/Where 或 当/在/如果/若/一旦）。counterexample 是反例：一个能通过字面但你不满意的场景；写不出反例说明这条还没钉住。提供 acceptance 后，ready 与 authorize 会跑机械检查，有阻断项不许定稿；写不出可先调 wish {action:"lint", id} 看缺什么。', items: { type: 'object', properties: { criterion: { type: 'string', description: '判定方式，400 字以内' }, counterexample: { type: 'string', description: '反例：能通过但你不满意的场景，400 字以内' } }, required: ['criterion'] } },
    states: { type: 'array', items: { type: 'string' }, description: 'open 可选：状态枚举（如 待支付、已取消、超时），最多 12 个；声明后每个状态都必须出现在至少一条验收条目里。' },
    need: { type: 'string', description: 'reuse：要解决的能力或要造的东西是什么，200 字以内。' },
    searched: { type: 'string', description: 'reuse：搜了哪些地方、用了什么关键词（GitHub、npm、官方 starter/模板、文档），300 字以内；搜不到也照实写“已搜索，无现成方案”。' },
    found: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, url: { type: 'string', description: 'http(s) 链接' }, fit: { type: 'string', enum: ['direct', 'adapt', 'reference'], description: '可复用度：direct 直接可用 / adapt 需要适配 / reference 仅作参考，默认 reference' } }, required: ['name', 'url'] }, description: 'reuse：找到的候选，最多 5 条；决定 adopt 或 adapt 时至少给一条。' },
    decision: { type: 'string', enum: ['adopt', 'adapt', 'build'], description: 'reuse：adopt 直接采用现成的 / adapt 适配后采用 / build 自己实现（含搜过但没有合适的）。' },
    why: { type: 'string', description: 'reuse：为什么这样定，500 字以内（许可证、维护活跃度、匹配度、改造成本）。' },
    direction: { type: 'string', description: 'design：审美方向，如极简克制、温暖亲近、科技锋利、工业实用，或自定义方向的清晰描述（80 字以内）。先加载 wish-design 按参考提取，不靠 AI 猜。' },
    signature: { type: 'string', description: 'design：把大胆花在一个地方的签名元素——反常规字体、激进留白、独特色彩对比、破格布局、纹理等，只选一个，200 字以内，其余保持克制。' },
    tokens: { type: 'array', items: { type: 'string' }, description: 'design：1-12 条设计令牌，每条一个维度带具体值，如“配色：主色 #5E6AD2；背景 #0D0D0D”“正文 15px / 行高 1.5”“间距 4/8/12/16/24/32”“圆角：按钮 6 卡片 8”“图标：Phosphor 线性 1.5px”。' },
    references: { type: 'array', items: { type: 'string' }, description: 'design 可选：参考来源（网址、截图或产品名），最多 5 条。' },
    avoid: { type: 'array', items: { type: 'string' }, description: 'design 可选：明确避开的做法，最多 8 条（如“不要紫蓝渐变”“不要通篇 Inter”）。' },
    risks: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string', enum: ['technical', 'product', 'engineering'], description: 'technical 技术（性能、并发、数据一致性）/ product 产品（体验、需求偏差、复杂度膨胀）/ engineering 工程（维护性、外部依赖）' }, what: { type: 'string', description: '具体哪个组件或结果会失败，不是“项目失败”' }, why: { type: 'string', description: '失败的机制或根因，不是“没做好”' }, signal: { type: 'string', description: '第一个可观察的早期预警信号，不是“用户不满意”' } }, required: ['kind', 'what', 'why', 'signal'] }, description: 'premortem：正好 3 条失败场景，technical / product / engineering 各一条；每条回答“如果 90 天后失败了，最可能的 3 个原因是什么”。' },
    plans: {
      type: 'array',
      description: 'open：1-5 个合理的候选做法。',
      items: { type: 'object', properties: { name: { type: 'string' }, summary: { type: 'string' } }, required: ['name'] },
    },
    cases: {
      type: 'array',
      description: 'open：最多 8 个具体场景选择题。options[0] 是你的推荐；risk 0 小事/1 一般/2 重大。',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '小写字母开头的英文/数字/下划线，如 billing。' },
          question: { type: 'string', description: '具体的人遇到具体的事，要哪种结果。' },
          risk: { type: 'integer', minimum: 0, maximum: 2 },
          options: {
            type: 'array',
            items: { type: 'object', properties: { label: { type: 'string' }, rule: { type: 'string', description: '选它意味着什么规则。' }, preview: { type: 'string', description: '可选：140 字内的样稿或实际效果。' } }, required: ['label', 'rule'] },
          },
          outcomes: { type: 'array', items: { type: 'integer' }, description: '每个候选方案各会选到哪个选项下标。' },
        },
        required: ['id', 'question', 'options', 'outcomes'],
      },
    },
    tickets: {
      type: 'array',
      description: 'tickets：纵向切片，每片独立可验收。blockedBy 列出必须先通过的前置切片编号；kind 标类型（默认 feature），safety 写这片改动安全所依赖的关键事实；covers 写这片认领的愿望单要求编号：rule:<场景id>（已拍板或记为假设的规则）、story:<第几条用户故事，从 1 数>、seam:<第几条测试接缝>。验收前每条生效规则、用户故事、测试接缝都要至少被一片认领，非目标不能认领。已有的同 id 切片保留进度，但改了 check 或新增了未完成的前置会重新打开。',
      items: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, check: { type: 'string', description: '能跑的验收命令或能看到的信号。' }, kind: { type: 'string', enum: ['feature', 'bug', 'refactor', 'migration', 'prototype'], description: '切片类型：feature 新功能（默认）、bug 修缺陷、refactor 重构、migration 迁移、prototype 一次性原型。' }, safety: { type: 'string', description: '可选：这片改动安全所依赖的一两个关键事实，以及怎么用真实代码或运行证实它（blast radius）。' }, interfaces: { type: 'object', description: '可选：本片对外的接口契约。produces 写这片之后别的切片可以直接用的精确签名（函数名、参数、返回类型或导出的名字）；consumes 写这片用到的、由别的切片产出的精确签名。各最多 8 条、每条 200 字以内，按原样字符串精确匹配做预检。', properties: { consumes: { type: 'array', items: { type: 'string' } }, produces: { type: 'array', items: { type: 'string' } } } }, blockedBy: { type: 'array', items: { type: 'string' }, description: '必须先通过的前置切片编号，可省略。' }, covers: { type: 'array', items: { type: 'string' }, description: '可选：这片认领的要求编号，如 rule:billing、story:1、seam:2。生效规则、故事、测试接缝在验收前必须全部被认领。' } }, required: ['id', 'title', 'check'] },
    },
    ticketId: { type: 'string', description: 'evidence / note：对应的切片编号，可省略。' },
    check: { type: 'string', description: 'evidence：实际跑的命令或检查。' },
    observed: { type: 'string', description: 'evidence：实际看到的输出或结果，不要编。impossible retest（outcome 为 solved 时必填）：这次复测实际看到的、能证明做到了的输出。' },
    pass: { type: 'boolean', description: 'evidence：是否通过。' },
    decision: { type: 'string', description: 'note：选了什么或做了什么，一句话，300 字以内。' },
    why: { type: 'string', description: 'note：为什么这么选，500 字以内。' },
    evidence: { type: 'string', description: 'note 或 lesson 可选：证据指针（命令、文件、提交或一句结果），300 字以内，不要抄整段输出。' },
    result: { type: 'string', description: 'note 可选：结果或后续影响，300 字以内。' },
    mistake: { type: 'string', description: 'lesson：反复出现的错误是什么，300 字以内。' },
    fix: { type: 'string', description: 'lesson：改什么结构让这个错误不再发生（断言、测试、类型、lint 或删除），300 字以内。' },
    axis: { type: 'string', enum: ['spec', 'standards', 'blast_radius', 'adversarial', 'security', 'accessibility', 'performance', 'visual', 'migration'], description: 'review：评审轴。核心三轴（交付前必须全 pass）：spec 规格轴（对照愿望单查多做/少做/偷改需求）、standards 规范轴（对照仓库约定查重复、过长、含糊命名、浅模块）、blast_radius 影响范围轴（改动安全依赖的事实、调用方、数据与未验证项）。可选加评轴（按需用，不强制）：adversarial 对抗评审（interrogate：找反例、边界、并发、失败路径）、security 安全与权限、accessibility 可访问性、performance 性能、visual 视觉还原、migration 迁移完整性。任何轴记 issues 都要修完重跑重评。' },
    verdict: { type: 'string', enum: ['pass', 'issues'], description: 'review：这一轴的结论。pass 通过；issues 发现了必须修的问题。' },
    summary: { type: 'string', description: 'review：评审看到了什么，2000 字以内；通过写理由，发现问题要带文件行或实跑证据。accept 可选：用户验收时的原话或备注，2000 字以内。' },
    confirmAssumptions: { type: 'boolean', description: 'accept：愿望单里有暂按建议的规则（用户当时拿不准的假设，或低风险没定过、按推荐默认值走的场景）时，确认已把这些规则逐条告诉用户且用户认可，才传 true。没收到的暂按建议项会让 accept 停在 blocked 并列出清单。' },
    multiplier: { type: 'string', enum: ['2x', '5x', '10x', '100x'], description: 'aim：野心档位——如果成本降到现在的 1/N，你想做的更大版本是哪一档。2x 同样的事做得更快；5x 做得更多，开始要协调；10x 换一种做法，瓶颈是验证；100x 换一个问题，瓶颈是产品与判断。只记录，不改变其他门禁；10x/100x 要求愿望单里已有至少一条 testing 测试接缝。' },
    bigger: { type: 'string', description: 'aim：如果成本降到现在的 1/N，你想做的更大版本是什么，300 字以内，写成用户能看到的结果，不要写“更快地做现在这些”。' },
    bottleneck: { type: 'string', description: 'aim：做到这个更大的版本，第一个真正拦住你的是什么（验证、做决定、协调、分发、信任……），300 字以内。找瓶颈本身就是目的。' },
    op: { type: 'string', enum: ['add', 'retest', 'list', 'check', 'waive'], description: 'impossible：add 记一条试过但没做到的事；retest 复测已有条目；list（默认）列出全部。floor：check（默认）看本轮改动里有哪些放松质量线的动作；waive 带 rule、file、reason 把其中一条记为例外。' },
    rule: { type: 'string', enum: ['silenced-checker', 'unfinished-work', 'test-made-easier', 'test-deleted', 'assertion-removed', 'new-exception', 'rule-removed', 'threshold-loosened', 'threshold-removed', 'threshold-changed'], description: 'floor waive：要豁免的违规类型，和 wish {action:"floor", id} 返回的 rule 一致。silenced-checker 新增抑制注释（@ts-ignore、eslint-disable、istanbul ignore、nosemgrep…）；unfinished-work 桩、空 catch 或 TODO；test-made-easier 新增跳过或待办测试；test-deleted 删除测试文件；assertion-removed 从测试移除断言；new-exception / rule-removed / threshold-loosened / threshold-removed / threshold-changed 是 CONSTRAINTS.md 被放松。' },
    file: { type: 'string', description: 'floor waive：违规所在的文件路径（仓库相对路径），和 wish {action:"floor", id} 返回的 file 一致。' },
    reason: { type: 'string', description: 'floor waive：为什么这一处可以放松质量线，300 字以内。会写进 WISH.md 并在验收时给用户看；说不清理由就改回去。' },
    task: { type: 'string', description: 'impossible add：想让它做成什么，300 字以内。' },
    tried: { type: 'string', description: 'impossible add：试过的做法——当时的提示、上下文、给了什么材料、用的什么模型或方法，800 字以内。' },
    failedCheck: { type: 'string', description: 'impossible add：哪条检查没过，或为什么没法确认它成了，300 字以内。' },
    cause: { type: 'string', enum: ['model', 'spec', 'check', 'other'], description: 'impossible add 可选：你判断卡在哪。model 模型暂时做不到；spec 目标没说清；check 缺能验证的检查；other 其他。很多“不可能”其实是后两种。' },
    entry: { type: 'string', description: 'impossible retest：要复测的条目编号（add/list 的返回值里有，形如 i-xxxxxxxx）。' },
    outcome: { type: 'string', enum: ['still', 'solved', 'changed'], description: 'impossible retest：这次复测的结果。still 仍没做到；solved 做到了（必须带 observed）；changed 结果变了但还没确认。' },
  },
  required: ['action'],
  additionalProperties: false,
}

export function apply(ctx, config = {}) {
  const busy = new WeakSet()
  if (config.guide !== false && ctx.systemPrompt) {
    ctx.systemPrompt.context({ name: 'wish:guide', order: 450, text: guidance + '\n\n' + gate })
  }
  // 技能都在包内 skills/<name>/SKILL.md（标准 frontmatter + 正文），这里只注册、正文按需读。
  // 界面类愿望的设计规范、许愿完整打法、视觉伴侣、会话诊断、注释与清理标准，各自独立、不抢彼此路由。
  const registry = ctx.get?.('skills')
  if (registry) {
    for (const skill of loadSkills(undefined, (msg) => ctx.logger?.warn?.('dsh-wish: ' + msg))) {
      // dsh-skill 读取时要求 source 与 provider 都是字符串；缺了会让加载技能报 source must be a string。
      registry.register({ name: skill.name, description: skill.description, ...(skill.whenToUse ? { whenToUse: skill.whenToUse } : {}), source: 'runtime', provider: 'dsh-wish', content: skill.content })
    }
  }

  const workdir = (session) => ctx.get?.('workingDirectory')?.get?.(session) || process.cwd()
  const stamp = () => new Date().toISOString()
  const inflight = new Set()

  // 用户明确授权开工：写授权、转阶段、刷新愿望单。工具 authorize 与看板上的「开始做」共用这一处。
  // confirmed 只由两条用户本人的动作给出：看板上点「开始做」，或在插件弹出的确认卡上选「开始做」。模型转述不算。
  const grant = (cwd, record, turn, now, confirmed = false) => {
    record.authorization = { at: now, turn: turn ?? null, confirmed: confirmed === true }
    // 授权那一刻冻结验收契约：目标、已定规则、故事、测试接缝、前提与每片检查命令的指纹。之后改判据必须用户重新授权。
    core.freezeContract(record, now)
    // 记下开工时的提交作为质量线守护的基线；不在 git 仓库里就留空，守护会如实说没检查，不假装干净。
    if (!record.floorBase?.sha) { const h = floor.headSha(cwd); if (h) record.floorBase = { sha: h.sha, at: now } }
    const allDone = record.tickets.length > 0 && record.tickets.every(t => t.status === 'done')
    // 切片早已全过的单子（修订后重新授权）先进待验收，整体回归与三轴评审都要按新需求重做。
    record.phase = allDone ? 'verify' : 'build'; record.updatedAt = now
    store.save(cwd, record)
    return store.writeBrief(cwd, record)
  }
  // 当前改动里还没豁免的放松动作。没有基线时先记下此刻的 HEAD（旧记录或开工时还不是 git 仓库）。
  const guardOf = (cwd, record, now) => {
    if (!record.floorBase?.sha) { const h = floor.headSha(cwd); if (h) record.floorBase = { sha: h.sha, at: now } }
    return floor.guard(cwd, record)
  }
  const floorNote = (g) => g.findings.length
    ? `质量线守护：本轮改动里有 ${g.findings.length} 处放松质量线的动作——${floor.describe(g.findings)}。改回去，或确属必要的用 wish {action:"floor", id, op:"waive", rule, file, reason} 记下理由；未处理前不能评审和验收。`
    : ''
  // 验收条目的机械检查：只有提供过 acceptance 的愿望单才启用，旧愿望单行为不变。
  const acceptanceLint = (record) => lintAcceptance({ acceptance: record.acceptanceCriteria ?? [], states: record.states ?? [], nonGoals: record.nonGoals ?? [] })
  const acceptanceGate = (record) => record.acceptanceCriteria?.length ? acceptanceLint(record) : null
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
  // 每个会话只看自己开的愿望单；旧记录没有 sessionId 时不跨会话认领。
  const activeWish = (cwd, sessionId) => store.list(cwd).find(w => w.phase !== 'closed' && w.sessionId === sessionId)
  // 是否允许进入许愿流程：当前用户消息带触发词，或本会话有一张尚未验收/作废的愿望单（流程进行中）。
  const wishTriggered = (agent) => {
    const session = agent?.session
    if (!session) return false
    if (WISH_TRIGGER.test(lastUserText(session))) return true
    try {
      const w = activeWish(workdir(session), session.id)
      return Boolean(w) && w.phase !== 'accepted'
    } catch { return false }
  }

  // 看板只读接口：项目目录只从会话推出，不接受路径参数。客户端每次刷新重新读 .wish/。
  ctx.inject?.(['connection'], (scope) => {
    scope.effect(() => scope.connection.fetch.register({
      path: '/api/wish/board', methods: ['GET'], requestBody: 'buffered',
      fetch: (request) => {
        try {
          const sessionId = new URL(request.url).searchParams.get('sessionId')
          if (!sessionId) return json({ ok: false, error: '缺少 sessionId' }, 400)
          const session = ctx.get?.('sessions')?.get?.(sessionId)
          if (!session) return json({ ok: false, error: '会话不存在或已关闭' }, 404)
          const cwd = workdir(session)
          const picked = activeWish(cwd, sessionId)
          if (!picked) return json({ ok: true, board: null })
          return json({ ok: true, board: core.board(store.load(cwd, picked.id), store.loadLessons(cwd)) })
        } catch (e) {
          return json({ ok: false, error: e?.message || String(e) }, 500)
        }
      },
    }), 'wish: board')
    // 「开始做」一键授权：只认已定稿的当前愿望单；授权后把“开始做。”作为用户消息交给模型继续。
    scope.effect(() => scope.connection.fetch.register({
      path: '/api/wish/authorize', methods: ['POST'], requestBody: 'buffered',
      fetch: async (request) => {
        try {
          let body
          try { body = await request.json() } catch { return json({ ok: false, error: '请求格式不正确' }, 400) }
          const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : ''
          if (!sessionId) return json({ ok: false, error: '缺少 sessionId' }, 400)
          const session = ctx.get?.('sessions')?.get?.(sessionId)
          if (!session) return json({ ok: false, error: '会话不存在或已关闭' }, 404)
          const cwd = workdir(session)
          const picked = activeWish(cwd, sessionId)
          if (!picked) return json({ ok: false, error: '当前项目还没有愿望单' }, 409)
          const record = store.load(cwd, picked.id)
          if (record.phase === 'build' || record.phase === 'verify' || record.phase === 'accepted') return json({ ok: true, already: true, phase: record.phase })
          if (record.phase !== 'ready') return json({ ok: false, error: '愿望单还没定稿，先确认愿望单再开始做。' }, 409)
          const controller = ctx.get?.('sessionController')
          if (typeof controller?.prompt !== 'function') return json({ ok: false, error: '当前运行环境不支持从界面直接开工，请在对话里说“开始做”。' }, 503)
          if (inflight.has(sessionId)) return json({ ok: false, error: '正在处理上一次点击，请稍候。' }, 409)
          inflight.add(sessionId)
          try {
            const file = grant(cwd, record, latestTurn(session), stamp(), true)
            try {
              await controller.prompt({
                requestId: 'wish-ui-' + randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: '开始做。' }],
              }, new AbortController().signal)
            } catch (e) {
              return json({ ok: false, authorized: true, phase: record.phase, error: '已记下开工授权，但没能通知模型：' + (e?.message || String(e)) + '。请在对话里说“开始做”。' }, 502)
            }
            return json({ ok: true, authorized: true, phase: record.phase, file })
          } finally {
            inflight.delete(sessionId)
          }
        } catch (e) {
          return json({ ok: false, error: e?.message || String(e) }, 500)
        }
      },
    }), 'wish: authorize')
    // 放弃当前会话的愿望：标记作废并尽量通知模型停下；旧记录与已写的文件保留在项目里。
    scope.effect(() => scope.connection.fetch.register({
      path: '/api/wish/close', methods: ['POST'], requestBody: 'buffered',
      fetch: async (request) => {
        try {
          let body
          try { body = await request.json() } catch { return json({ ok: false, error: '请求格式不正确' }, 400) }
          const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : ''
          if (!sessionId) return json({ ok: false, error: '缺少 sessionId' }, 400)
          const session = ctx.get?.('sessions')?.get?.(sessionId)
          if (!session) return json({ ok: false, error: '会话不存在或已关闭' }, 404)
          const cwd = workdir(session)
          const picked = activeWish(cwd, sessionId)
          if (!picked) return json({ ok: false, error: '当前会话没有可放弃的愿望' }, 409)
          const record = store.load(cwd, picked.id)
          record.phase = 'closed'
          record.updatedAt = stamp()
          store.save(cwd, record)
          let notified = false
          let warning
          const controller = ctx.get?.('sessionController')
          if (typeof controller?.prompt === 'function') {
            try {
              await controller.prompt({
                requestId: 'wish-ui-' + randomUUID(), sessionId, mode: 'queue',
                content: [{ type: 'text', text: '这个愿望我已经放弃了，请停下与它有关的工作，不要再继续。' }],
              }, new AbortController().signal)
              notified = true
            } catch (e) {
              warning = '已放弃愿望，但没能通知模型停下：' + (e?.message || String(e)) + '。请在对话里说一声不要继续了。'
            }
          } else {
            warning = '已放弃愿望，但没能通知模型停下，请在对话里说一声不要继续了。'
          }
          return json({ ok: true, closed: true, id: record.id, notified, ...(warning ? { warning } : {}) })
        } catch (e) {
          return json({ ok: false, error: e?.message || String(e) }, 500)
        }
      },
    }), 'wish: close')
  })

  // 弹当前最该问的一题并记下答案。一轮只问一题，由模型决定要不要 next。
  async function askNext(cwd, record, exec) {
    const c = core.topCase(record)
    if (!c) {
      return {
        id: record.id, phase: record.phase, status: 'clear', remaining: 0,
        next: record.phase === 'clarify' || record.phase === 'draft'
          ? '所有场景都定了。调用 wish {action:"ready", id} 生成愿望单给用户确认；想先给草稿就 draft。'
          : '没有未定场景。',
      }
    }
    const base = { id: record.id, phase: record.phase, pending: c.id, question: c.question, remaining: core.remaining(record).length }
    const session = exec.agent?.session
    if (exec.signal?.aborted) return { ...base, status: 'unanswered', reason: '已取消' }
    if (!exec.agent) return { ...base, status: 'no_user_channel', reason: '当前没有可提问的用户通道' }
    if (busy.has(session)) return { ...base, status: 'busy', reason: '同一会话已有一张卡在等回答' }
    const turn = latestTurn(session)
    if (turn === undefined) return { ...base, status: 'no_user_channel', reason: '无法确认当前用户消息，先不弹卡' }

    const options = c.options.map(o => (o.preview ? { label: o.label, description: o.preview } : { label: o.label }))
    options.push({ label: LATER })
    busy.add(session)
    let answers
    try {
      const res = await ctx.userQuestions.ask({
        agent: exec.agent, signal: exec.signal,
        questions: [{ id: c.id, header: '许愿 · 看看这个场景', question: c.question, options, multiSelect: false }],
      })
      answers = res?.answers
    } catch (e) {
      if (exec.signal?.aborted || e?.code === 'ASK_ABORTED') return { ...base, status: 'unanswered', reason: '已取消' }
      throw e
    } finally {
      busy.delete(session)
    }
    if (latestTurn(session) !== turn) return { ...base, status: 'unanswered', reason: '对话已经往前走，旧回答不采用' }
    const a = Array.isArray(answers) && answers.length === 1 && answers[0]?.id === c.id ? answers[0] : null
    if (!a || !Array.isArray(a.selected)) return { ...base, status: 'unanswered', reason: '未取得有效回答' }
    const custom = typeof a.custom === 'string' ? a.custom.trim() : ''
    const now = stamp()
    if (custom && !a.selected.length) {
      if (custom.length > feedbackLimit) return { ...base, status: 'unanswered', reason: `补充太长（上限 ${feedbackLimit} 字），本轮不再弹卡` }
      core.decide(record, c.id, { custom }, now)
    } else if (!custom && a.selected.length === 1) {
      const pick = a.selected[0]
      const idx = matchOption(c.options, pick)
      if (pick === LATER) core.assume(record, c.id, now)
      else if (idx >= 0) core.decide(record, c.id, { index: idx }, now)
      else return { ...base, status: 'unanswered', reason: '回答不明确' }
    } else {
      return { ...base, status: 'unanswered', reason: '回答不明确：既选了项又写了补充' }
    }
    store.save(cwd, record)
    const left = core.remaining(record)
    const d = record.decisions.find(x => x.caseId === c.id)
    const assumed = record.assumptions.find(x => x.caseId === c.id)
    return {
      id: record.id, phase: record.phase,
      status: d ? (d.custom ? 'reframed' : 'decided') : 'deferred',
      caseId: c.id, question: c.question,
      choice: d ? d.label : LATER, rule: d ? d.rule : assumed.rule,
      remaining: left.length,
      next: d
        ? (d.custom ? '用户自己写了规则，按它来，优先于你给的选项。' : '按用户选的规则来。') + (left.length ? '先用一句话向用户确认你听到的意思；还有未定场景，需要时调用 wish {action:"next", id}。' : '没有未定场景了，调用 wish {action:"ready", id} 生成愿望单给用户确认。')
        : '用户拿不准：这一项记为假设，暂按你的推荐（options[0]），不替用户拍板，也不再追问这一项。' + (left.length ? '还有未定场景可 next。' : '调用 wish {action:"ready", id} 生成愿望单。'),
    }
  }

  ctx.tools.register({
    name: 'wish',
    description: '许愿式实现的状态入口，愿望单持久化在项目 .wish/<id>/ 下，重启后仍在。动手造东西前用 reuse 记复用调研（避免造轮子），高风险任务用 premortem 写事前验尸。界面类愿望用 design 记设计规范并加载 wish-design 技能。阶段：clarify 澄清 → ready 定稿等用户说开始做 → build 实现中 → verify 待验收（切片全过）→ accepted 用户已验收；closed 作废。authorize 时冻结验收契约：每片的 check 判据实现者不能单方面改，改判据要用户重新确认并重新授权；自己拍板的前提用 open 的 premises 写明。动作：open 新建（或带 id 修订）愿望——目标、1-5 个候选做法、具体场景选择题，可附用户故事 stories、测试接缝 testing 与任务模式 mode（feature 新功能、bug 修缺陷、refactor 重构、migration 迁移、prototype 原型、investigation 调查、perf 性能、visual 界面还原、docs 文档，默认 feature），工具会按风险×分歧自动向用户弹当前最该问的一题并记下答案；next 继续问下一题；draft 给草稿、ready 定稿并写入 WISH.md；aim 在开工前记下野心档（multiplier：2x 同样的事更快、5x 做得更多、10x 换做法、100x 换问题；bigger 写成本更低时想做的更大版本，bottleneck 写第一个真正拦住它的是什么）——只记录并写进 WISH.md，不改变其他门禁，但 10x/100x 要求愿望单里已有 testing 测试接缝（可以跳级，不能跳过检查）；authorize 只在用户明确说“开始做”后调用；tickets 登记纵向切片（每片带可执行的 check，可用 kind 标 feature/bug/refactor/migration/prototype，safety 写安全所依赖的关键事实，blockedBy 标出必须先通过的前置切片，covers 认领它落地的愿望单要求：rule:<场景id>、story:<第几条>、seam:<第几条>；返回值里有 coverage 缺口清单）；evidence 记录真实检查命令与实际输出，被前置阻塞的切片不能记通过，同一片连续失败两次会返回 stalled 提醒核对共同前提，全部切片通过后进入 verify（待验收，不是完成），新 evidence 会清空旧的最终评审、已验收的会退回 verify；不带 ticketId 的 evidence 是整体检查，最后一条 evidence 必须是通过的整体检查（通常是全量测试）才算整体回归通过，否则不能 review、不能 accept；note 追加一条实现决策记录（选了什么 decision、为什么 why、可选证据指针 evidence 与结果 result），只追加不改写；review 只在 verify 阶段且整体回归通过、所有要求都被切片认领后，记录最终评审的一轴（核心三轴 axis：spec 规格、standards 规范、blast_radius 影响范围，必须全 pass 才算评审闭环；可选加评轴 adversarial 对抗评审、security 安全与权限、accessibility 可访问性、performance 性能、visual 视觉还原、migration 迁移完整性，按需记录，记了 issues 同样要修完重评；verdict：pass 或 issues；summary 写真实结论），任一处改代码重跑检查后需重评；accept 只在全部切片通过、整体回归是最后一条通过的证据、要求全覆盖、三轴评审通过且没有任何轴留着 issues 后调用，代表用户已明确验收通过（不是模型自判完成）；有暂按建议的规则时先逐条告诉用户，用户认可后带 confirmAssumptions:true；返回 blocked 时按 blockers/assumptions 补齐，不要对用户说已经完成；summary 可写用户验收原话；lesson 把反复出现的错误记成项目级结构约束（mistake 错在哪、fix 改什么结构让它不再发生、可选 evidence），写进 .wish/lessons.json 并在之后的续做提示与愿望单里带出；impossible 维护项目级“暂时做不到”清单 .wish/IMPOSSIBLE.md（与 .wish/impossible.json 同步）：op add 记下 task 想做成什么、tried 试过的提示与上下文、failedCheck 没过的检查或为什么无法确认、可选 cause（model 模型暂时做不到 / spec 目标没说清 / check 缺能验证的检查 / other）；op retest 带 entry 与 outcome（still 仍没做到 / solved 做到了且必须带 observed 真实输出 / changed 结果变了但未确认）复测已有条目，solved 的条目留作记录；op list 列出全部——模型或检查变好后应当主动重跑；floor 跑质量线守护（默认 op:"check"）：默认 op:"check" 列出从授权时提交到当前改动的放松动作（新增抑制注释、跳过/删除测试、抽走断言、未完成的桩或 TODO、CONSTRAINTS.md 加例外或调松阈值）与已豁免项；op:"waive" 带 rule、file、reason 把其中一条记为例外（理由写进 WISH.md，验收时给用户看）；evidence 与 status 会带出守护结果，有未豁免的放松动作时 review 与 accept 直接拒绝，不在 git 仓库或没有基线时 checked 为 false 并如实说明没验证到；closeout 只报告不删除：列出像过程件的未跟踪文件（*.log、*.bak、*.orig、*.tmp、scratch/、.tmp-* 等），由你确认归属后自己删，删完重跑检查；debt 列出项目里 shortcut:/ponytail: 技术债标记；handoff 写一份交接单 .wish/<id>/HANDOFF.md，供换会话或他人接手；status 看进度（带 id 看详情、覆盖与验收缺口、当前可开工的切片与续做点 next），不带 id 时列出全部愿望与项目教训；close 作废。选择只代表偏好，authorize 之前不动实现代码。每个场景的 options[0] 视为你的推荐；outcomes 给每个候选方案一个选项下标；risk 0 小事/1 一般/2 重大；选项可带 preview（140 字内）展示实际效果。',
    parameters,
    output: { schema: {}, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    async execute(args, exec = {}) {
      const fail = (message, extra = {}) => ({ status: 'error', message, ...extra })
      // 没有 agent 的内部调用（测试/诊断）保留原有 no_user_channel 语义；真实调用都带 agent。
      if (exec.agent && !wishTriggered(exec.agent)) return fail('未触发 dsh-wish：只有用户点击「许愿」框，或在消息里写了「使用dsh-wish」或「许愿做一个」时才启用。不要主动调用 wish，请直接完成当前任务。', { triggered: false })
      const cwd = workdir(exec.agent?.session)
      const now = stamp()
      try {
        switch (args?.action) {
          case 'open': {
            const spec = core.normalizeOpen(args)
            let record
            if (args.id) {
              record = store.load(cwd, args.id)
              if (record.phase === 'closed') return fail('这张愿望单已作废，新开一张')
              core.revise(record, spec, now)
            } else {
              record = core.newRecord(spec, { id: store.newId(), now })
              const sid = exec.agent?.session?.id
              if (sid) record.sessionId = sid
            }
            store.save(cwd, record)
            const res = await askNext(cwd, record, exec)
            const mode = core.WISH_MODES[record.mode ?? 'feature']
            return {
              ...res, mode: record.mode ?? 'feature', modeStart: mode.start,
              lessons: store.loadLessons(cwd).length,
              ...(record.acceptanceCriteria?.length ? { acceptanceLint: acceptanceLint(record) } : {}),
              ...(Boolean(args.id) && record.phase === 'clarify' && !record.authorization && record.evidence.length + record.tickets.length > 0 ? { revised: '需求有改动：旧授权失效，切片和证据保留' } : {}),
            }
          }
          case 'next': {
            const record = store.load(cwd, args.id)
            if (record.phase === 'closed') return fail('这张愿望单已作废')
            return await askNext(cwd, record, exec)
          }
          case 'draft': {
            const record = store.load(cwd, args.id)
            if (record.phase === 'closed') return fail('这张愿望单已作废')
            if (record.phase === 'clarify') { record.phase = 'draft'; record.updatedAt = now; store.save(cwd, record) }
            return {
              id: record.id, phase: record.phase, status: 'draft', brief: core.brief(record),
              remaining: core.remaining(record).map(c => c.id),
              next: '把愿望单给用户看：要什么、已按他选的定了哪些、哪些暂按你的建议、哪些还没定。请他确认或只改一处；确认后调用 wish {action:"ready", id}。',
            }
          }
          case 'ready': {
            const record = store.load(cwd, args.id)
            if (record.phase === 'closed') return fail('这张愿望单已作废')
            if (record.phase === 'build' || record.phase === 'verify' || record.phase === 'accepted') return { id: record.id, phase: record.phase, status: 'already', next: '已经开始实现了，不再退回定稿。' }
            const left = core.remaining(record)
            if (left.length) {
              return { id: record.id, phase: record.phase, status: 'blocked', remaining: left.map(c => c.id), reason: `还有 ${left.length} 个场景未定`, next: '调用 wish {action:"next", id} 继续问；低风险的可先用 draft 给用户看，用户说“先按你的建议”的项记为假设。' }
            }
            const lint = acceptanceGate(record)
            if (lint && !lint.ok) {
              return { id: record.id, phase: record.phase, status: 'blocked', lint, text: lintText(lint), reason: `验收条目没通过机械检查（${lint.errors.length} 项阻断）`, next: '验收条目不合格，还不能定稿。按 lint 的每条改 acceptance / states / nonGoals（缺反例就补一个「能通过但我不满意」的场景；缺可观测对象就写成看得见的东西；涉及状态或异常就用 EARS 句式；模糊词换成具体指标；「本次不做」不能为空），改完再 ready。' }
            }
            record.phase = 'ready'; record.updatedAt = now
            store.save(cwd, record)
            const file = store.writeBrief(cwd, record)
            return { id: record.id, phase: 'ready', status: 'ready', file, brief: core.brief(record), next: `愿望单已写入 ${file}。给用户确认这份单子；只有用户明确说开始做，才调用 wish {action:"authorize", id}。确认前不要写实现代码。` }
          }
          case 'aim': {
            const record = store.load(cwd, args.id)
            const ambition = core.setAmbition(record, args, now)
            store.save(cwd, record)
            const file = store.writeBrief(cwd, record)
            const level = core.AMBITION_LEVELS[ambition.multiplier]
            return {
              id: record.id, phase: record.phase, status: 'aimed', ambition, file,
              next: `已记下野心档：${level.label}。这一档通常撞的是「${level.wall}」——${ambition.bottleneck ? `用户说的第一个瓶颈是：${ambition.bottleneck}。` : ''}把它写进愿望单给用户确认；定了档不等于开工，仍要用户明确说开始做才 authorize。${record.phase === 'ready' ? '' : `场景都定了之后再 ready。`}`,
            }
          }
          case 'authorize': {
            const record = store.load(cwd, args.id)
            const started = record.phase === 'build' || record.phase === 'verify' || record.phase === 'accepted'
            if (started && record.authorization?.confirmed === true) return { id: record.id, phase: record.phase, status: 'already', next: record.phase === 'accepted' ? '这张愿望单已经通过用户验收。' : '已经获得过授权，继续按切片实现或等待验收。' }
            if (!started && record.phase !== 'ready') return { id: record.id, phase: record.phase, status: 'blocked', reason: record.phase === 'clarify' || record.phase === 'draft' ? '愿望单还没定稿' : '这张愿望单已作废', next: '先 wish {action:"ready", id} 生成并让用户确认愿望单。' }
            const lint = acceptanceGate(record)
            if (lint && !lint.ok) {
              return { id: record.id, phase: record.phase, status: 'blocked', lint, text: lintText(lint), reason: `验收条目没通过机械检查（${lint.errors.length} 项阻断），不能开工`, next: '先按 wish {action:"lint", id} 的发现改验收条目（acceptance / states / nonGoals），通过后再请用户确认并 authorize。' }
            }
            // 开工只能由用户在插件自己弹出的卡片上点「开始做」；模型转述“用户同意了”不作数。
            const session = exec.agent?.session
            if (!exec.agent || !session || typeof ctx.userQuestions?.ask !== 'function') {
              return { id: record.id, phase: record.phase, status: 'blocked', reason: '开工必须由用户在确认卡上亲自点「开始做」，当前没有可提问的用户通道', next: '如实告诉用户现在弹不出确认卡，不要写实现代码。' }
            }
            if (busy.has(session)) return { id: record.id, phase: record.phase, status: 'busy', reason: '同一会话已有一张卡在等回答' }
            const turn = latestTurn(session)
            // 同一轮里用户刚点过「先别开始」就不再重复弹卡，避免模型反复追问问烦人。
            if (turn !== undefined && authDeclined.get(session) === turn) {
              return { id: record.id, phase: record.phase, status: 'not_authorized', authorized: false, reason: '用户这一轮已经点了「先别开始」，不要重复请求授权，也不要写实现代码', next: '停止动手，把愿望单和已定内容告诉用户，等用户说“开始做”再调用 wish {action:"authorize", id}。' }
            }
            busy.add(session)
            let answers
            try {
              const res = await ctx.userQuestions.ask({
                agent: exec.agent, signal: exec.signal,
                questions: [{
                  id: 'authorize', header: '许愿 · 确认开工',
                  question: `愿望单「${record.title}」已定稿：${record.goal} 要现在开始实现吗？`,
                  options: [{ label: '开始做' }, { label: '先别开始' }], multiSelect: false,
                }],
              })
              answers = res?.answers
            } catch (e) {
              if (exec.signal?.aborted || e?.code === 'ASK_ABORTED') return { id: record.id, phase: record.phase, status: 'not_authorized', reason: '确认卡被关掉了，用户没有确认开工，未授权', next: '不要写实现代码；问用户是否现在开始做。' }
              throw e
            } finally {
              busy.delete(session)
            }
            if (turn !== undefined && latestTurn(session) !== turn) return { id: record.id, phase: record.phase, status: 'not_authorized', reason: '对话已经往前走，确认卡的旧回答不采用，未授权', next: '不要写实现代码；重新请用户确认。' }
            const a = Array.isArray(answers) && answers.length === 1 && answers[0]?.id === 'authorize' ? answers[0] : null
            const selected = Array.isArray(a?.selected) ? a.selected : []
            const custom = typeof a?.custom === 'string' ? a.custom.trim() : ''
            if (!a || custom || selected.length !== 1 || selected[0] !== '开始做') {
              if (turn !== undefined && a && !custom) authDeclined.set(session, turn)
              return {
                id: record.id, phase: record.phase, status: 'not_authorized', authorized: false,
                ...(a ? { answer: { selected, ...(custom ? { custom } : {}) } } : {}),
                reason: '用户没有在确认卡上点「开始做」，未授权开工，不能写实现代码',
                next: custom ? `用户写了补充：${custom}。用 wish {action:"open", id:"${record.id}", ...} 修订愿望单并重新 ready，再请用户确认。` : '不要写实现代码；等用户明确说开始做后再调用 wish {action:"authorize", id}，会重新弹出确认卡。',
              }
            }
            const file = grant(cwd, record, turn, stamp(), true)
            const allPassed = record.phase === 'verify'
            return { id: record.id, phase: record.phase, status: 'authorized', file, next: allPassed
              ? `已重新获得授权。已有切片都已通过，但需求修订过：先对照新愿望单复核这些切片是否仍然成立（改了就补记真实 evidence，会自动重开并清空旧评审），补齐每片的 covers 认领，再跑整体回归、重做三轴评审，最后请用户验收。${core.reviewHint(record)}`
              : `开始实现。已冻结验收契约（${record.contract.sha.slice(0, 12)}）：从这一刻起每片的 check 判据实现者不能单方面改；原判据确实写错了要向用户说明、重新确认愿望单并重新授权。本单模式「${core.WISH_MODES[record.mode ?? 'feature'].label}」：${core.WISH_MODES[record.mode ?? 'feature'].start} 先按 wish-flow 把愿望单落成规格和纵向切片（blockedBy 标出真正拦住它的前置，covers 认领它落地的 rule:<场景id>、story:<第几条>、seam:<第几条>），用 wish {action:"tickets", id, tickets} 登记；从可开工的切片开始，每片先写会失败的检查，再最小实现，跑完用 wish {action:"evidence", ...} 记录真实输出；关键取舍、方向调整和踩坑后的结论用 wish {action:"note", ...} 留痕，反复出现的错误用 wish {action:"lesson", ...} 记成结构约束。全部切片通过后还要跑整体回归、过三轴评审，并由用户说验收通过才算完成。` }
          }
          case 'tickets': {
            const record = store.load(cwd, args.id)
            if (record.phase !== 'ready' && record.phase !== 'build' && record.phase !== 'verify' && record.phase !== 'accepted') return fail(record.phase === 'closed' ? '这张愿望单已作废' : '先把愿望单 ready，再登记切片', { phase: record.phase })
            const beforeDone = new Set(record.tickets.filter(t => t.status === 'done').map(t => t.id))
            core.mergeTickets(record, args.tickets, now)
            store.save(cwd, record)
            store.writeBrief(cwd, record) // ready 阶段登记的切片也要立刻进 WISH.md，用户确认的是含切片的愿望单
            const reopened = record.tickets.filter(t => beforeDone.has(t.id) && t.status !== 'done').map(t => t.id)
            const ready = core.availableTickets(record).map(t => t.id)
            const tips = [...new Set(record.tickets.filter(t => ready.includes(t.id)).map(t => KIND_START[t.kind ?? 'feature']))]
            const cov = core.coverage(record)
            const missing = cov.filter(x => x.tickets.length === 0).map(x => ({ ref: x.ref, label: x.label }))
            const ifaceWarnings = core.interfaceWarnings(record)
            const ifaceNote = ifaceWarnings.length ? ` 接口预检提醒：${ifaceWarnings.join('；')}。` : ''
            return {
              id: record.id, phase: record.phase, status: 'tickets', tickets: record.tickets, ready,
              coverage: { total: cov.length, covered: cov.length - missing.length, missing },
              ...(ifaceWarnings.length ? { interfaceWarnings: ifaceWarnings } : {}),
              ...(reopened.length ? { reopened } : {}),
              next: (record.phase === 'build'
                ? (ready.length ? `可以开工的切片：${ready.join('、')}。一次只做一片：先写会失败的检查，再最小实现，跑完记 evidence。${tips.join(' ')}` : '当前没有可开工的切片：都已通过，或都被未完成的前置阻塞。') + (missing.length ? ` 还有 ${missing.length} 条要求没有切片认领：${missing.map(x => x.ref).join('、')}，记得补 covers。` : '')
                : record.phase === 'verify' || record.phase === 'accepted' ? core.reviewHint(record)
                  : '切片已登记。用户明确说开始做后 authorize，再逐片实现。') + ifaceNote,
            }
          }
          case 'reuse': {
            const record = store.load(cwd, args.id)
            const entry = core.addReuse(record, args, now)
            store.save(cwd, record)
            const file = store.writeBrief(cwd, record)
            const d = core.REUSE_DECISIONS[entry.decision]
            return {
              id: record.id, phase: record.phase, status: 'reuse', entry, total: record.reuse.length, file,
              next: entry.decision === 'build'
                ? `已记下复用调研：${d}。${entry.found.length ? '有候选但没采用，理由已留痕。' : '已搜索，无现成方案——把这个结论写进交付说明，别让下一个人再搜一遍。'}`
                : `已记下复用调研：${d}（${entry.found.map(f => f.name).join('、')}）。引入前核对许可证与维护活跃度；在切片里写清复用了什么、怎么接进来的。`,
            }
          }
          case 'premortem': {
            const record = store.load(cwd, args.id)
            const p = core.recordPremortem(record, args, now)
            store.save(cwd, record)
            const file = store.writeBrief(cwd, record)
            return {
              id: record.id, phase: record.phase, status: 'premortem', premortem: p, file,
              next: '事前验尸已写进 WISH.md：三条预警信号要在实现和交付时真的去看——信号出现就按对应失败场景处理，别等 90 天后才发现。',
            }
          }
          case 'design': {
            const record = store.load(cwd, args.id)
            const hadReviews = (record.reviews ?? []).length > 0
            const d = core.recordDesign(record, args, now)
            store.save(cwd, record)
            const file = store.writeBrief(cwd, record)
            const cleared = hadReviews && record.reviews.length === 0
            return {
              id: record.id, phase: record.phase, status: 'design', design: d, file,
              next: `设计规范已写进 WISH.md：方向「${d.direction}」，签名元素「${d.signature}」。动手前先按 wish-design 渲染方向稿；做完必须真的渲染看截图，按六维审计（配色、字体、间距布局、组件、AI slop、可访问性）打分，RED 清零后用 wish {action:"review", id, axis:"visual", verdict, summary} 把结论和截图指针记进 visual 轴。${cleared ? '设计规范变了，旧评审已清空，需要重评。' : ''}`,
            }
          }
          case 'evidence': {
            const record = store.load(cwd, args.id)
            const e = core.recordEvidence(record, args, now)
            const g = guardOf(cwd, record, now)
            e.floor = { checked: g.checked, ...(g.reason ? { reason: g.reason } : {}), findings: g.findings, waived: g.waived }
            store.save(cwd, record)
            const file = store.writeBrief(cwd, record)
            const done = record.tickets.filter(t => t.status === 'done').length
            const ready = core.availableTickets(record).map(t => t.id)
            const fails = e.ticketId ? core.consecutiveFailures(record, e.ticketId) : 0
            const stalled = !e.pass && fails >= 2
            const takeover = !e.pass && fails >= 3
            const warn = floorNote(g)
            const next = record.phase === 'verify' || record.phase === 'accepted'
              ? core.reviewHint(record)
              : e.pass
                ? (ready.length ? `这一片通过。下一片可做：${ready.join('、')}；先写会失败的检查，再最小实现。别忘向用户简短报告改了什么、跑了什么、看到什么。` : '这一片通过。继续下一片；别忘向用户简短报告改了什么、跑了什么、看到什么。')
                : stalled
                  ? takeover
                    ? `这一片已连续 ${fails} 次未通过（三振）：停手交回用户。说明试过的做法、原始错误、现在还站得住的假设、需要用户定的事（改验收、换路线，或由用户接手），不要再换个写法试同一做法。结论用 wish {action:"note", ...} 记下。`
                    : `这一片已连续 ${fails} 次未通过：停手。先写下这些失败共同假设的那句话，再做一个能证伪它的观察（读真实错误、日志或状态）；确认根因再改，别继续叠补丁。把结论用 wish {action:"note", ...} 记下。`
                  : '这一片没通过：读真实错误、找根因，修好重跑，再记一条 evidence。'
            return {
              id: record.id, phase: record.phase, status: 'recorded', pass: e.pass, ticketId: e.ticketId, file,
              progress: { done, total: record.tickets.length }, ready,
              floor: { checked: g.checked, base: record.floorBase?.sha ?? null, ...(g.reason ? { reason: g.reason } : {}), findings: g.findings, waived: g.waived },
              ...(stalled ? { stalled: true, consecutiveFailures: fails } : {}),
              ...(takeover ? { takeover: true } : {}),
              next: next + (warn ? ' ' + warn : ''),
            }
          }
          case 'floor': {
            const record = store.load(cwd, args.id)
            if (record.phase === 'closed') return fail('这张愿望单已作废')
            const op = args.op ?? 'check'
            if (op === 'check') {
              const g = guardOf(cwd, record, now)
              return {
                id: record.id, phase: record.phase, status: 'floor', checked: g.checked, ...(g.reason ? { reason: g.reason } : {}),
                base: record.floorBase?.sha ?? null, findings: g.findings, waived: g.waived, ...(g.note ? { note: g.note } : {}),
                next: g.findings.length
                  ? `本轮改动里有 ${g.findings.length} 处放松质量线的动作：${floor.describe(g.findings)}。改回去，或确属必要的用 wish {action:"floor", id, op:"waive", rule, file, reason} 记下理由。`
                  : g.checked
                    ? (g.waived.length ? `质量线干净；有 ${g.waived.length} 条已豁免的动作（会在交付物里列出）。` : '质量线干净：本轮改动没有放松检查的动作。')
                    : `质量线守护这次没能检查：${g.reason}。这不等于干净；向用户说明这一项没验证到。`,
              }
            }
            if (op === 'waive') {
              if (record.phase === 'accepted') return fail('已经验收，不再加质量线例外；要改先记一条新的 evidence 退回待验收')
              if (!Object.hasOwn(floor.FLOOR_RULES, args.rule)) return fail(`rule 只能是 ${Object.keys(floor.FLOOR_RULES).join('、')}`)
              if (typeof args.file !== 'string' || !args.file.trim()) return fail('file 必填：违规所在的文件路径，和 wish {action:"floor", id} 返回的 file 一致')
              if (typeof args.reason !== 'string' || !args.reason.trim() || args.reason.length > 300) return fail('reason 必填：为什么这一处可以放松质量线，300 字以内；会写进愿望单并在验收时给用户看')
              const file = args.file.trim()
              const g = guardOf(cwd, record, now)
              if (!g.checked) return fail(`质量线守护现在跑不了，没法核对这条违规：${g.reason}`)
              if (!g.findings.some(f => f.rule === args.rule && f.file === file)) return fail(`当前改动里没有这条未豁免的违规：${args.rule} @ ${file}。用 wish {action:"floor", id} 看现有发现`)
              const w = { rule: args.rule, file, reason: args.reason.trim(), at: now }
              record.floorWaivers = [...(record.floorWaivers ?? []), w]
              record.updatedAt = now
              store.save(cwd, record)
              const after = guardOf(cwd, record, now)
              return {
                id: record.id, phase: record.phase, status: 'waived', waiver: w, findings: after.findings, waived: after.waived,
                next: `已记为例外（${floor.FLOOR_RULES[w.rule]} @ ${file}）。它会写进 WISH.md，验收时给用户看。${after.findings.length ? `还剩 ${after.findings.length} 处未豁免。` : '现在质量线没有未豁免的动作了。'}`,
              }
            }
            return fail('op 只能是 check 或 waive')
          }
          case 'closeout': {
            const record = store.load(cwd, args.id)
            if (record.phase === 'closed') return fail('这张愿望单已作废')
            const c = floor.closeout(cwd)
            if (!c.checked) return { id: record.id, status: 'closeout', checked: false, reason: c.reason, leftovers: [], next: `现场清点这次没做成：${c.reason}。交付时如实说明这一项没验证到；自己检查有没有留下临时日志、备份或草稿，别把过程件交给用户。` }
            return {
              id: record.id, status: 'closeout', checked: true, leftovers: c.leftovers, untracked: c.untracked, ...(c.note ? { note: c.note } : {}),
              next: c.leftovers.length
                ? `发现 ${c.leftovers.length} 个像过程件的未跟踪文件：${c.leftovers.join('、')}。逐个确认是不是本轮自己生成的：是就删掉，用户原有文件、判据脚本（验收命令要用的）、测试报告和源码不要删；删完重跑一遍整体检查并重记一条 evidence（会清空旧评审），交付时写一句删了什么、留了什么。`
                : '没发现像过程件的未跟踪文件（*.log、*.bak、*.orig、*.tmp、scratch/、.tmp-* 等）。交付时把判据脚本和报告留下，别把草稿或日志交给用户。',
            }
          }
          case 'debt': {
            const d = floor.debt(cwd)
            if (!d.checked) return { status: 'debt', checked: false, reason: d.reason, entries: [], next: `技术债台账这次没扫成：${d.reason}。` }
            return {
              status: 'debt', checked: true, count: d.entries.length, entries: d.entries,
              next: d.entries.length
                ? `扫到 ${d.entries.length} 条 shortcut/ponytail 标记：它们是记录在案的取舍，不是缺陷。逐条说明简化了什么、上限在哪、什么条件下要升级；说不清上限或升级条件的，在清理时补上或把它变成真正的实现。`
                : '没扫到 shortcut: 或 ponytail: 标记：项目里没有记录在案的临时简化。',
            }
          }
          case 'note': {
            const record = store.load(cwd, args.id)
            const n = core.addNote(record, args, now)
            store.save(cwd, record)
            const file = store.writeBrief(cwd, record)
            return { id: record.id, phase: record.phase, status: 'noted', at: n.at, ticketId: n.ticketId, file, next: '决策已追加到 WISH.md。只记关键取舍、方向调整、踩坑后的教训；证据写指针，不抄整段输出。' }
          }
          case 'review': {
            const record = store.load(cwd, args.id)
            // 质量线守护先于评审：改动里还有没豁免的放松动作，评审直接挡住。
            if (record.phase === 'verify') {
              const g = guardOf(cwd, record, now)
              if (g.findings.length) return fail(`本轮改动里有 ${g.findings.length} 处放松质量线的动作，先改回去或记为例外再评审：${floor.describe(g.findings)}。用 wish {action:"floor", id} 查看；确属必要的用 wish {action:"floor", id, op:"waive", rule, file, reason} 记下理由。`)
            }
            const r = core.recordReview(record, args, now)
            store.save(cwd, record)
            const file = store.writeBrief(cwd, record)
            const missing = core.reviewState(record).filter(s => !s.review).map(s => s.axis)
            return {
              id: record.id, phase: record.phase, status: 'reviewed', axis: r.axis, verdict: r.verdict, file, missing,
              next: r.verdict === 'issues'
                ? '这一轴发现了问题：修掉后重跑整套检查并记一条附加 evidence（会清空旧评审），再重新评审三轴。'
                : core.reviewHint(record),
            }
          }
          case 'lesson': {
            const lesson = core.normalizeLesson(args, now)
            const total = store.addLesson(cwd, lesson)
            return { status: 'lesson', at: lesson.at, total, file: '.wish/lessons.json', next: '教训已记下，之后每次续做提示和愿望单都会带出它。只记反复出现、并且已经改成结构约束（断言、测试、类型、lint、删除）的错误；一次性的取舍用 note。' }
          }
          case 'impossible': {
            const op = args.op ?? 'list'
            if (op === 'list') {
              const entries = store.loadImpossible(cwd)
              const open = entries.filter(e => e.status !== 'solved')
              return {
                status: 'impossible', open: open.length, total: entries.length, entries, file: '.wish/IMPOSSIBLE.md',
                next: entries.length
                  ? `共 ${entries.length} 条，${open.length} 条还没做到。模型或检查变好后用 wish {action:"impossible", op:"retest", entry, outcome, observed} 复测；很多“不可能”只是目标没说清或缺少能验证的检查。`
                  : '还没有记录。当 agent 试过但暂时没做到时，用 wish {action:"impossible", op:"add", task, tried, failedCheck, cause} 记下来。',
              }
            }
            if (op === 'add') {
              const entry = store.addImpossible(cwd, core.normalizeImpossible(args, now))
              return {
                status: 'impossible', op: 'add', entry, file: '.wish/IMPOSSIBLE.md',
                next: `已记下（${entry.id}）。模型或检查变好后用 wish {action:"impossible", op:"retest", entry:"${entry.id}", outcome, observed} 复测；下次复测换个更清楚的输入或补一条检查。`,
              }
            }
            if (op === 'retest') {
              const entry = store.retestImpossible(cwd, args.entry, { outcome: args.outcome, observed: args.observed }, now)
              return {
                status: 'impossible', op: 'retest', entry, file: '.wish/IMPOSSIBLE.md',
                next: entry.status === 'solved'
                  ? '这次做到了，之前失败的条件和尝试都留在记录里。可以把它变成一条 wish lesson 或新愿望单，下次别再低估。'
                  : `已记下这次复测（${args.outcome}）。条目保持未解决；补好它卡住的那一环（更清楚的输入、检查或换模型）后再复测。`,
              }
            }
            return fail('op 只能是 add、retest 或 list')
          }
          case 'accept': {
            const record = store.load(cwd, args.id)
            if (record.phase === 'accepted') return { id: record.id, phase: 'accepted', status: 'already', acceptance: record.acceptance, next: '这张愿望单已经通过用户验收，直接交付即可。' }
            if (record.phase === 'closed') return fail('这张愿望单已作废')
            if (record.phase !== 'verify') {
              return {
                id: record.id, phase: record.phase, status: 'blocked',
                reason: record.phase === 'build' ? '切片还没全部通过' : '还没开工或还没定稿',
                next: '验收只能在全部切片通过之后进行。先把切片做完并记真实 evidence。',
              }
            }
            // 质量线守护：改动里还有没豁免的放松动作，验收直接挡住。
            const g = guardOf(cwd, record, now)
            if (g.findings.length) {
              const blockers = [`本轮改动里有 ${g.findings.length} 处放松质量线的动作：${floor.describe(g.findings)}；改回去，或确属必要的用 wish {action:"floor", id, op:"waive", rule, file, reason} 记下理由`]
              return { id: record.id, phase: record.phase, status: 'blocked', blockers, next: '现在还不能验收：' + blockers.join('；') + '。补完再来找用户确认；不要对用户说已经完成。' }
            }
            const res = core.acceptWish(record, { confirmAssumptions: args.confirmAssumptions, note: args.summary, turn: latestTurn(exec.agent?.session) }, now)
            if (res.already) return { id: record.id, phase: 'accepted', status: 'already', acceptance: record.acceptance, next: '这张愿望单已经通过用户验收，直接交付即可。' }
            if (res.blocked && res.blocked.length) {
              return { id: record.id, phase: record.phase, status: 'blocked', blockers: res.blocked, next: '现在还不能验收：' + res.blocked.join('；') + '。补完再来找用户确认；不要对用户说已经完成。' }
            }
            if (res.assumptions) {
              return {
                id: record.id, phase: record.phase, status: 'blocked', assumptions: res.assumptions,
                next: `验收前要把这几条暂按建议的规则逐条告诉用户，用户认可后才带 confirmAssumptions:true 再调用 accept：${res.assumptions.map(g => `${g.question} → ${g.rule}`).join('；')}。`,
              }
            }
            store.save(cwd, record)
            const file = store.writeBrief(cwd, record)
            const c = floor.closeout(cwd)
            return {
              id: record.id, phase: 'accepted', status: 'accepted', acceptance: record.acceptance, file,
              floor: { checked: g.checked, waived: g.waived, ...(g.reason ? { reason: g.reason } : {}) },
              closeout: { checked: c.checked, ...(c.reason ? { reason: c.reason } : {}), leftovers: c.leftovers },
              next: '用户已验收，这张愿望单才算完成。交付时给出愿望单与 WISH.md 路径、每片证据、三轴评审结论、用户验收时确认的暂按建议项、没验证到的部分；再用一句复盘：哪里绕了路、下次怎么用检查或结构避免。'
                + (g.waived.length ? ` 这次交付里有 ${g.waived.length} 处质量线例外（${g.waived.map(w => `${w.file}：${w.rule}`).join('；')}），交付时一并告诉用户。` : '')
                + (g.checked ? '' : ` 注意：质量线守护这次没能检查（${g.reason}），交付时如实说明这一项没验证到。`)
                + (c.checked && c.leftovers.length ? ` 交付前清点现场：还有 ${c.leftovers.length} 个像过程件的未跟踪文件（${c.leftovers.join('、')}）；逐个确认归属，本轮自己生成的删掉，用户原有文件、判据脚本和报告不要删。` : ''),
            }
          }
          case 'handoff': {
            const record = store.load(cwd, args.id)
            if (record.phase === 'closed') return fail('这张愿望单已作废')
            const file = store.writeHandoff(cwd, record, store.loadLessons(cwd), now)
            return { id: record.id, phase: record.phase, status: 'handoff', file, next: `交接单已写入 ${file}。换会话、暂停或交给别人时把路径同步出去；接手的人先读这一份，再 wish {action:"status", id} 续做。` }
          }
          case 'lint': {
            const record = store.load(cwd, args.id)
            if (record.phase === 'closed') return fail('这张愿望单已作废')
            const lint = acceptanceLint(record)
            return {
              id: record.id, phase: record.phase, status: 'lint', ok: lint.ok, lint, text: lintText(lint),
              next: lint.ok
                ? '验收条目通过机械检查。规则只能挡住明显的空话和歧义，最终仍要用户确认这是不是他要的结果；定稿用 ready，开工仍要用户明确说开始做。'
                : `验收条目还有 ${lint.errors.length} 项阻断：按上面每条改 acceptance / states / nonGoals，改完再 lint 或 ready。`,
            }
          }
          case 'status': {
            const lessons = store.loadLessons(cwd)
            const impossible = store.loadImpossible(cwd)
            if (!args.id) return { status: 'ok', dir: '.wish', wishes: store.list(cwd), lessons, impossible: { open: impossible.filter(e => e.status !== 'solved').length, entries: impossible, file: '.wish/IMPOSSIBLE.md' } }
            const r = store.load(cwd, args.id)
            const cov = core.coverage(r)
            const g = guardOf(cwd, r, now)
            const note = floorNote(g)
            return {
              id: r.id, title: r.title, goal: r.goal, phase: r.phase, mode: r.mode ?? 'feature', file: `.wish/${r.id}/WISH.md`,
              authorization: r.authorization, acceptance: r.acceptance ?? null, ambition: r.ambition ?? null, remaining: core.remaining(r).map(c => ({ id: c.id, question: c.question, risk: c.risk })),
              contract: r.contract ? { sha: r.contract.sha, at: r.contract.at, rules: r.contract.rules, drift: core.contractDrift(r) } : null,
              decisions: r.decisions, assumptions: r.assumptions, tickets: r.tickets, available: core.availableTickets(r).map(t => t.id), evidence: r.evidence,
              coverage: cov.map(x => ({ ref: x.ref, label: x.label, tickets: x.tickets })),
              finalRegressionFresh: core.finalRegressionFresh(r),
              floor: { checked: g.checked, base: r.floorBase?.sha ?? null, ...(g.reason ? { reason: g.reason } : {}), findings: g.findings, waived: g.waived, ...(g.note ? { note: g.note } : {}) },
              reuse: r.reuse ?? [], premortem: r.premortem ?? null, design: r.design ?? null, reviewFocus: r.reviewFocus ?? [],
              acceptanceCriteria: r.acceptanceCriteria ?? [], states: r.states ?? [], acceptanceLint: r.acceptanceCriteria?.length ? acceptanceLint(r) : null,
              notes: r.notes ?? [], reviews: r.reviews ?? [], stalled: core.stalledTickets(r), lessons, next: core.resumeHint(r, lessons) + (note ? ' ' + note : ''),
            }
          }
          case 'close': {
            const record = store.load(cwd, args.id)
            record.phase = 'closed'; record.updatedAt = now
            store.save(cwd, record)
            return { id: record.id, phase: 'closed', status: 'closed', next: '这张愿望单已作废，新话题新开一张。' }
          }
          default:
            return fail('未知动作。可用：open, next, draft, ready, aim, authorize, tickets, reuse, premortem, design, evidence, note, review, accept, lesson, impossible, floor, closeout, debt, handoff, status, close')
        }
      } catch (e) {
        return fail(e?.message || String(e))
      }
    },
  })

  // 宿主侧硬门禁（只作用于已触发许愿的、能看到 wish 工具的根会话）：
  // 触发方式只有前端许愿框前缀或用户消息里的触发词；未触发时完全放行，不弹卡不拦写。
  const gateAllow = new Set(['wish', 'ask_user_question', 'read', 'read_image', 'read_mcp_resource', 'list_mcp_resources', 'list_mcp_resource_templates', 'glob', 'grep', 'skill', 'web_search', 'web_fetch', 'get_goal', 'todo_write', 'cordis_inspect'])
  const gateCase = {
    id: 'scope', question: '动手前先确认：你想要的结果更接近哪种？', risk: 2,
    options: [
      { label: '先做个最小可用版本（推荐）', rule: '先交付能跑通核心用途的最小版本，其余以后再说' },
      { label: '完整做好', rule: '按完整需求全部做完再交付' },
      { label: '只是问问，先别动手', rule: '只要回答，不要改文件也不要实现' },
    ],
    outcomes: [0, 1, 2],
  }
  const gatePlans = [{ name: '先做个最小可用版本' }, { name: '完整做好' }, { name: '只是问问，先别动手' }]
  const gateBusy = new WeakSet()
  const gateDeclined = new WeakMap() // 会话 → 用户关掉卡片时的那条用户消息序号，同一轮不再重复弹
  const authDeclined = new WeakMap() // 会话 → 用户在确认开工卡上点「先别开始」时的那条用户消息序号
  const isSubagent = (agent) => { try { return agent?.session?.header?.origin === 'subagent' } catch { return false } }
  const wishVisible = (agent) => {
    try { return Boolean(ctx.tools.getAll?.(agent)?.some(t => t?.name === 'wish') ?? ctx.tools.get?.('wish', agent)) } catch { return false }
  }
  const gateState = (agent) => {
    try {
      const cwd = workdir(agent.session)
      const hit = activeWish(cwd, agent.session.id) // list() 只给摘要；授权、回答都在完整记录里
      return { cwd, w: hit ? store.load(cwd, hit.id) : undefined }
    } catch { return { cwd: undefined, w: undefined } }
  }
  // allow：放行；need-popup：需要先弹卡；deny / answer-only：拒绝。
  const gateVerdict = (exec) => {
    const agent = exec?.agent
    if (!agent || isSubagent(agent) || gateAllow.has(exec.name) || !wishVisible(agent)) return 'allow'
    if (!wishTriggered(agent)) return 'allow'
    const { w } = gateState(agent)
    if (w?.authorization?.confirmed === true) return 'allow'
    if (!w) return 'need-popup'
    const scope = w.decisions?.find(d => d.caseId === gateCase.id)
    if (scope && scope.label === gateCase.options[2].label) return 'answer-only'
    return 'deny'
  }
  const gateReason = (exec) => {
    const { w } = gateState(exec.agent)
    if (!w) return `写操作已拦截：本会话还没有愿望单。请先调用 wish {action:"open", ...} 让卡片问清需求；用户说“开始做”并 wish authorize 后才可写入。`
    const scope = w.decisions?.find(d => d.caseId === gateCase.id)
    if (scope && scope.label === gateCase.options[2].label) return `用户选择“只是问问，先别动手”：请直接回答，不要调用 ${exec.name}，也不要修改任何文件。`
    if (w.authorization) return `写操作已拦截：愿望单 ${w.id} 的开工还没有得到用户本人确认。请调用 wish {action:"authorize", id:"${w.id}"}，插件会弹出确认卡；用户在卡上点「开始做」之后才会放行写操作。`
    if (w.gate) return `写操作已拦截：已为用户弹出许愿卡并建好愿望单 ${w.id}（当前 ${w.phase}）。请调用 wish {action:"status"} 查看用户刚才的回答，再用 wish {action:"open", id:"${w.id}", ...} 补全目标与其余场景（cases 里保留 scope 场景可保住这题的回答），之后继续 next / ready；只有用户明确说“开始做”并 wish authorize 后才可写入。`
    return `写操作已拦截：愿望单 ${w.id} 还没开工（当前 ${w.phase}）。继续许愿流程（next / ready），只有用户明确说“开始做”并 wish authorize 后才可写入。`
  }
  const gatePopup = async (exec) => {
    const agent = exec.agent, session = agent.session
    if (gateBusy.has(session)) return
    const turn = latestTurn(session)
    if (turn !== undefined && gateDeclined.get(session) === turn) return
    gateBusy.add(session)
    let answers
    try {
      const options = gateCase.options.map(o => ({ label: o.label }))
      options.push({ label: LATER })
      const res = await ctx.userQuestions.ask({ agent, signal: exec.signal, questions: [{ id: gateCase.id, header: '许愿 · 动手前先确认', question: gateCase.question, options, multiSelect: false }] })
      answers = res?.answers
    } catch {
      if (turn !== undefined) gateDeclined.set(session, turn)
      return
    } finally {
      gateBusy.delete(session)
    }
    const a = Array.isArray(answers) && answers.length === 1 && answers[0]?.id === gateCase.id ? answers[0] : null
    if (!a) return
    const { cwd, w } = gateState(agent)
    if (!cwd || w) return
    const text = lastUserText(session) || '（用户没有留下文字）'
    const now = stamp()
    try {
      const spec = core.normalizeOpen({
        title: text.replace(/\s+/g, ' ').slice(0, 30), wish: text.slice(0, 2000), goal: `用户想要：${text}`.slice(0, 500),
        plans: gatePlans, cases: [gateCase], mode: 'feature',
      })
      const record = core.newRecord(spec, { id: store.newId(), now })
      record.sessionId = session.id
      record.gate = { via: 'forced-card', at: now }
      const custom = typeof a.custom === 'string' ? a.custom.trim() : ''
      const selected = Array.isArray(a.selected) ? a.selected : []
      if (custom && !selected.length) core.decide(record, gateCase.id, { custom: custom.slice(0, feedbackLimit) }, now)
      else if (!custom && selected.length === 1) {
        const pick = selected[0]
        const idx = matchOption(gateCase.options, pick)
        if (pick === LATER) core.assume(record, gateCase.id, now)
        else if (idx >= 0) core.decide(record, gateCase.id, { index: idx }, now)
        else return
      } else return
      store.save(cwd, record)
    } catch (e) {
      ctx.logger?.warn?.('dsh-wish: 强制许愿卡保存失败 ' + (e?.message || String(e)))
    }
  }
  ctx.tools.guard?.((exec) => {
    const v = gateVerdict(exec)
    if (v === 'allow') return undefined
    return { reason: gateReason(exec), info: { code: 'WISH_GATE', verdict: v } }
  })
  ctx.on?.('tools/pre-execute', async (exec, next) => {
    if (gateVerdict(exec) === 'need-popup') await gatePopup(exec)
    return next()
  })
}
