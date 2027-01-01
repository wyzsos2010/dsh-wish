# dsh-wish · 许愿式实现

用户说人话，AI 负责把它变成能验收的实物。把 [DSH-Parallax](https://github.com/misakadengdeng/DSH-Parallax) 的"用具体场景问清愿望"，接上 [mattpocock/skills](https://github.com/mattpocock/skills) 的"规格 → 纵向切片 → 先写失败的检查 → 三轴评审"，再用 [pstack](https://github.com/backnotprop/pstack) 的"最小改动、实证收尾、不拿能自己验证的事烦用户、失败两次就回头查前提"落地。

## 三个来源各拿了什么

| 来源 | 拿来的东西 | 在插件里是什么 |
| --- | --- | --- |
| Parallax | 候选方案 × 具体场景选择题；按风险 × 方案分歧排序，一次只弹一张卡；用户自己写的补充优先；拿不准记为假设 | `wish open / next`，答案由工具直接向用户弹卡并记下 |
| mattpocock/skills | `ask-matt` / `grilling` / `grill-me` / `grill-with-docs` 的压力测试与文档产出；`to-spec` / `to-tickets` / `to-questionnaire` / `triage`；`tdd` / `implement` / `implement-spec` / `prototype`；`code-review` 的规格、规范与影响范围；`diagnosing-bugs` 的复现、二分假设与根因；`handoff` 交接；`retro` 复盘；`wait-what` / `teach` / `domain-modeling` / `wayfinder` / `wizard` / `pr` / `writing-*` | `wish ready` 写 `WISH.md`；`wish tickets` 支持 `blockedBy`、`kind`、`safety`；`wish evidence` 记真实命令与输出；`wish review` 逐轴记评审；`wish handoff` 写交接单；`wish lesson` 记复盘教训；`wish status` 返回续做点 |
| pstack / poteto-mode 等 | 22 个剧本按任务类型分流（feature、bug-fix、refactoring、perf-issue、investigation、prototype、visual-parity、autonomous-run、pause-safely、session-pickup 等）；24 条原则（先删后加、数据形状优先、证明它有效、解释数字、失败两次核对前提、把教训落成结构等）；`correct` / `reflect` / `show-me-your-work` / `blast-radius` / `interrogate` / `arena` / `swarm` / `benchmark-checklist` / `create-verification-skill` 等配合技能 | `wish open` 的 `mode` 与按模式给出的开工/评审提示；`wish note` 只追加决策记录；`wish lesson` 项目级 `.wish/lessons.json`；`wish handoff` 写 `HANDOFF.md`；`blockedBy` 与 `stalled` 门禁；`wish-flow` v6 的完整能力路由表与按模式实战手册 |

## 版本变更

### v0.17.0：任务连续性（flow），并给显式触发收尾

- 新增选项 `flow`（只记在当前会话内存里，不落盘、不授予授权）：`start` 开始记录；`continue` 带 `taskId` 继续同一目标，已选过的不再问；`revise` 只复问指定的那一项，其余决定保留；`close` 收尾这份记录，不影响愿望单本身。适配自 [DSH-ParallaxWish](https://github.com/misakadengdeng/DSH-ParallaxWish)（MIT，commit 80c02b25）的 `decisions.js`，见 `lib/continuity.js`。
- 连续性只保存每个场景的选择短标签（单任务最多 4 个、最多 8 项、标签 80 字以内）；存不下或超限时返回 `continuity.saved:false`，并如实提示模型不要承诺「下次还记得」。复问后用户改选“暂时拿不准”时，旧决定作废、只记假设，并从任务选择里移除。`config.continuity === false` 可整体关闭。
- 续做同一目标但目标文字对不上、`taskId` 已关闭或不在当前会话、`revise` 指向未选或已移除的项时，一律返回 `deferred`，不弹卡、不沿用旧选择。
- 显式触发的收尾：wish 引导改用 `systemPrompt.section`，只在系统提示里下发一次，不再每轮作为 runtime context 重复注入；授权前的写操作门禁放行网络类工具（`web_`、`mcp__`、`bcdp_` 前缀）；工具描述精简为显式触发说明。
- 旧测试的假 ctx 跟上 `systemPrompt.section`，并新增 `test/continuity.test.js`；全量自检 141 项全部通过。
- 说明：任务连续性已由假 ctx 集成测试覆盖；真实 DSH 桌面会话里的点卡实测尚未完成（当前桌面宿主仍加载旧插件，需重启后补测）。

### v0.16.4：改为显式触发，不再自动进入许愿流程

- 只有两种情况启用 dsh-wish：用户在前端点击「许愿」框许愿（发送消息带前缀「使用dsh-wish：」）；或用户当前消息里含「使用dsh-wish」/「许愿做一个」。
- 未触发时：系统提示不再要求模型调用 wish；模型自行调用会被 `wish` 工具直接拒绝（`triggered:false`）；宿主门禁不拦截写操作、不弹许愿卡。
- 已触发的会话在愿望单未作废期间可继续调用 wish（next / ready / authorize / evidence 等），不必每轮重复触发词。
- 自检 136 项全部通过。

### v0.16.3：宿主侧硬门禁，标准模式授权前写操作一律拦截并强制弹许愿卡

- 修复 `wish open` 返回值带显式 `undefined` 被 DSH 判为 `value is not lossless JSON` 的问题（新增 `test/tool-json.test.js`）。
- 新增宿主侧门禁：只对能看到 `wish` 工具的根会话生效（目前是标准模式）。本会话没有已授权（`authorization`）的愿望单时，除 `wish`、`ask_user_question` 和只读工具外的调用一律在执行前被拒绝，返回 `WISH_GATE` 原因；子代理与看不到 `wish` 的预设不受影响。
- 模型第一次要写东西时，插件自己通过 `userQuestions.ask` 弹出「许愿 · 动手前先确认」卡片（最小可用版本 / 完整做好 / 只是问问先别动手 + 自写补充），用用户原话建立愿望单并记下回答；同一会话并行写调用只弹一张卡，用户关掉卡片则本轮不再重复弹。授权开工后放行，愿望单作废后自动重新上锁。新增 `test/gate.test.js`。
- 开工授权不再听模型一面之词：`wish authorize` 本身会弹出「许愿 · 确认开工」卡片，用户亲自点「开始做」才写入 `authorization.confirmed=true` 并放行写操作；用户点「先别开始」、关掉卡片或写了补充都不算授权（写补充会交回模型修订愿望单）。看板上的「开始做」按钮本身就是用户本人点击，同样记为已确认。实机上发现模型会在 `ready` 后不经用户明确同意就自行 `authorize`，故补上这道机械确认；旧记录里没有 `confirmed` 的授权会被要求重新确认一次。
- 修复自定义技能加载报 `source must be a string`：向 `skills.register` 传入 `source: 'runtime'` 与 `provider: 'dsh-wish'`。
- 修复点选带「（推荐）」后缀的选项被当作「回答不明确」的问题：提问界面回传的是剥掉后缀的标签，`wish next` 与强制许愿卡现在两种写法都能匹配到原选项。

> 说明：各版本条目里的文件路径是当时的布局；当前布局见下面的「目录结构」。

### v0.16.2：撤回运行时改写预设，恢复宿主级注册并加硬约束

实测发现 v0.16.1 的 `force-presets` 并不能让新会话立刻用上 wish：它会退役正在使用的预设代并异步重建，模型仍可用「任务简单」为由跳过许愿。此版删除运行时改写 `agentPresets` 的做法，回到 DSH 的工具注册表继承（宿主注册一次，各预设的根注册表动态可见）；另在许愿指引末尾加一段硬约束，明确不得以任务简单、省事或怕打扰为由跳过，工具不在可用列表时如实告知用户。

### v0.16.1：愿望单按会话隔离、界面可放弃当前愿望

1. **新开的愿望单记住所属会话**：`wish open` 新建时把当前会话 id 写进 `sessionId`；看板与「开始做」只认本会话的活跃愿望单，新会话不再显示上一个会话的愿望。升级前没有 `sessionId` 的旧记录不跨会话展示。
2. **界面放弃愿望**：许愿条 ⋯ 菜单新增「放弃这个愿望…」，二次确认后调用 `POST /api/wish/close`，只作废当前会话的愿望单并请模型停下；记录与已写进项目的文件保留，看板清空后输入区重新出现「许个愿」。
3. ~~所有预设强制带上 dsh-wish~~：运行时改写 `agentPresets` 的做法已在 v0.16.2 撤回，原因见上。

### v0.16.0：学习 Tommy1Tang/dsh-wish——可机械检查的验收条目、EARS 句式、反例与状态覆盖

通读了 [Tommy1Tang/dsh-wish](https://github.com/Tommy1Tang/dsh-wish)（MIT，判档 router + 对焦 focus + 契约检查 contract_lint 的许愿式编程）后，把与我们互补的验收契约思想接进状态机，没有引入它的 Python 内核与多角色交付链：

1. **`wish open` 新增可选 `acceptance` 与 `states`**：
   - `acceptance` 是最多 12 条验收条目，每条 `{ criterion, counterexample? }`：criterion 是判定方式，要只有一种读法、带可观测对象；counterexample 是「能通过字面但我不满意」的反例。`states` 是状态枚举，声明后每个状态都必须出现在至少一条验收条目里。
   - 新模块 [lib/acceptance.js](lib/acceptance.js) 用 JS 重写契约检查：E0 无条目、E1 缺反例、E2 缺判定方式、E3 模糊词（友好/合理/尽量/快速/美观/流畅/稳定…）、E4 无可观测对象（数字+单位、文件名、引号内名称、界面元素、数量关系、标识或时间）、E7 涉及状态或异常却没用 EARS 句式（When/While/If/Where 或 当/在/如果/若/一旦）、E8 声明了状态却没被任何验收条目覆盖、S1「本次不做」为空；W1 单类可观测对象、W2 软模糊词只是提示。
   - 写入 WISH.md 的「验收条目（每条只有一种读法；机械检查：PASS/FAIL）」与「状态枚举」，看板「范围与验收」里可展开查看每条 AC 与反例；`wish status` 带出 `acceptanceCriteria`、`states` 与 `acceptanceLint`。
2. **机械门禁**：提供过 acceptance 的愿望单，`wish ready` 与 `wish authorize` 会自动跑同一套检查，有阻断项就返回 `blocked` 并逐条说明怎么改；新增 `wish { action:"lint", id }` 可随时单独检查。**检查通过不等于用户批准**，仍要用户确认 WISH.md 并明确说「开始做」。没有提供 acceptance 的旧愿望单行为完全不变（记录字段叫 `acceptanceCriteria`，与原有的用户验收记录 `acceptance` 不冲突）。
3. **新同伴技能 `wish-acceptance`**（[skills/wish-acceptance/SKILL.md](skills/wish-acceptance/SKILL.md)）：三条硬规则（只有一种读法+反例、本次不做不能为空、状态/异常用 EARS）、EARS 五种句式与好坏对照、模糊词表、状态覆盖、dropped 放弃条款的固定理由码（not-reproducible / obsolete / already-exists / out-of-scope + 确认人），以及四个防跑偏杠杆。
4. **wish-flow 补进它的经验**：三档投入之外的第三个维度「紧迫度」（线上故障先止血→当场记录→48 小时内补契约与回归，救火不许不留痕）；工作类型优先于技术分层（前端 bug 按 fix 走、存量改造按 refactor 走、运维不进开发流程、数据迁移不可逆至少中档）；提问预算按档位（轻档不问、中档最多 3 问、重档访谈；事实自己查、取舍问人且带推荐答案）；四个防跑偏杠杆（AC 示例化、反向判据、10 分钟假交付物让用户指认、没参与实现的人只看验收条目重建关键 E2E）。

**没有搬的部分及原因**：它的 `router.py` 确定性判档（L0/L1/L2 + 10 种 profile）与我们的 mode + 三档投入重叠，再引入一套分数规则会形成两套分诊；Python 判据内核与 Node 插件双形态、`vendor/agent-delivery-gate` 的多角色交付链与 19 份文档模板对 dsh-wish 过重，且当前插件是纯 ESM、零运行时依赖；`focus.py` 的 answers.md 问答文件已被 `wish next` 的场景卡与 premises 覆盖。只取验收契约的可机械检查部分，用 JS 接进现有 open/ready/authorize/lint。

自检：新增 [test/acceptance.test.js](test/acceptance.test.js) 5 项（合格样例与软提示、E0–E4/E7/E8/S1 各自命中、中英文 EARS 与可观测对象只看判定方式、状态覆盖与 Markdown 渲染、normalizeOpen 形状校验）；`test/index.test.js` 新增 1 项端到端（不合格验收被 ready 挡住、lint 返回逐条发现、修订后 ready 通过并写进 WISH.md/status/board）；`structure.test.js` 技能清单纳入 wish-acceptance。十一个测试文件共 122 项通过。

### v0.15.9：目录规整——实现收进 lib/、测试收进 test/、根目录只留入口与清单

参照 [DSH-WishCoding](https://github.com/somnifex/DSH-WishCoding) 的插件布局，把散在根目录的源码与测试归位，对外入口保持不变：

- **根目录只留**：`index.js`（Cordis 入口，薄薄一层再导出 `lib/index.js` 的 `name` / `inject` / `apply`）、`client.js`（浏览器入口，宿主按 `exports["./client"]` 加载，位置不动）、`package.json`、`cordis.patch.yml`、`icon.svg`、`README.md`、`LICENSE`、`THIRD-PARTY-NOTICES.md`、`.gitignore`，以及 `lib/`、`skills/`、`locale/`、`test/` 四个目录。
- **`lib/`**：`index.js`（注册提示、技能、`wish` 工具与路由）、`core.js`、`store.js`、`floor.js`、`skill-files.js`、`visual/server.cjs`、`diagnose/scan.cjs`。`skill-files.js` 的默认技能目录相应改为 `../skills/`。
- **`test/`**：十个测试文件全部从根目录移入，相对导入改为 `../lib/…` 与 `../index.js`；`npm test` 改成显式列出 `test/*.test.js`。`structure.test.js` 增加根目录白名单断言：根目录只允许入口、清单、文档与四个目录，不再散放测试。
- **清理**：把遗留的 `package.json.bak-before-ui-20261220` 备份移出仓库到工作区 `tmp/`；`package.json` 的 `files` 收敛为 `index.js`、`client.js`、`lib/`、`skills/`、`locale/*.json`、`icon.svg`、`cordis.patch.yml`、`README.md`、`LICENSE`、`THIRD-PARTY-NOTICES.md`。
- 技能正文里指向工具的路径同步为 `lib/visual/server.cjs`、`lib/diagnose/scan.cjs`。

自检：十个测试文件 116 项通过，`npm pack --dry-run` 确认只带规整后的 `lib/`、`skills/` 等文件，安装副本同步后同样 116 项通过。

### v0.15.8：学习 somnifex/DSH-WishCoding——技能落成标准 SKILL.md、注释与清理标准、证据与评审补强

通读 [somnifex/DSH-WishCoding](https://github.com/somnifex/DSH-WishCoding)（MIT，8 个技能 + 方法论/清单/评测/校验工具）后，把与 dsh-wish 不冲突、不冗余的部分融进来：

1. **技能从 JS 字符串迁成包内真实的 `skills/<name>/SKILL.md`**：wish-flow、wish-design、wish-visual、wish-diagnose 四个技能现在各有带 YAML frontmatter（name / description / whenToUse）的 Markdown 文件，正文可按需编辑；新增零依赖加载器 [skill-files.js](lib/skill-files.js)（frontmatter 解析思路取自 WishCoding 的 `lib/frontmatter.js`，MIT）：只接受单行标量，坏技能单独跳过并告警，启动时由 [index.js](lib/index.js) 读取注册。删除了原来的 `skill.js` / `design-skill.js` / `visual-skill.js` / `diagnose-skill.js` 四个模板字符串模块；`package.json` 的 `files` 加入 `skills/` 与 `skill-files.js`。
2. **新增同伴技能 `wish-comments`（注释与过程清理标准）**：只补五种注释（公开 API 文档、非显然约束与哨兵值、带链接与解除条件的 workaround、带 reason 的抑制指令、公开弃用标记）；耐久知识九类；不写阶段编号/任务叙事/变更日志；承重注释不动；改写配方；清理风险分级 L0–L5 与幂等验收线；未完成 TODO 保留五要素。正文在 [skills/wish-comments/SKILL.md](skills/wish-comments/SKILL.md)，并随包附带 11 份语言注释范本与完整判定（`references/comment-rules.md`、`references/comment-library/`，取自 WishCoding / RepoMeld，MIT，已在正文注明来源）。
3. **wish-flow 补进 WishCoding 的硬经验**：
   - 三档投入（轻/中/重）的交付物与升降档规则；
   - **证据五规则**：留下首次失败、退出码取原进程不经管道、快照用完整相对路径、区分真实运行与模拟、绑定被测版本；「完成」排除 intent / 已落盘 / CLI 退出 0；交付分实现状态、验证结果（通过/失败/未运行/受阻/待人工核验）、需要人的决定；文档断言证不出写 UNKNOWN，机械未验完 ≠ 待人审 ≠ 通过；
   - 评审发现写位置/影响/依据/违反项/建议/关闭条件，关闭附证据；对抗性审查配反制（再问风险是否真实、复杂度是否值得）与奥卡姆剃刀；AI 评审、CI、人工评审互不替代；
   - 并行前三个前提（接口已固定、验证器可靠、估过成本）、批量改动先拿两三个目标试跑、纠正两次不收敛就换干净会话并把约束补进提示词、压缩或换会话后先重读约束与状态；
   - 交接前核对未提交改动与进程终态，历史结论标明适用版本与替代关系；清理注释或过程残留时加载 wish-comments。
4. **新增结构自检 [structure.test.js](test/structure.test.js)**（思路参考 WishCoding 的 `tools/verify-plugin.mjs`）：清单版本与 README 顶部版本一致、零运行时依赖、`files` 含技能目录、每个 SKILL.md frontmatter 合法且与目录同名、运行时加载器读出同名同正文、正文里引用的 `references/…` 与相对链接都真实存在且不越出技能目录、frontmatter 解析边界（BOM/CRLF/引号内冒号/拒绝块标量/拒绝名字与目录不符）。

**没有搬的部分及原因**：WishCoding 的八个 `wishcoding-*` 技能各自成篇，与 dsh-wish 的 clarify/ready/tickets/build/evidence/review/handoff 状态机大面积重叠，整包并入会形成两套并行流程；其「变更单/开发包索引/交接摘要」等模板已被 wish.json + WISH.md + HANDOFF.md 覆盖；其行为评测 `evals/run.mjs` 依赖外部 Codex CLI 与模型账号，不适合作为插件自检；它本身也没有 MCP。只取其中 dsh-wish 没有的判据与范本。

自检：新增 `structure.test.js` 4 项；`index.test.js` 的技能清单更新为 5 个并断言 wish-comments 指向的范本索引存在；`package.json` 测试脚本纳入 `structure.test.js`，十个测试文件共 116 项通过。

### v0.15.7：第二批与第三批——切片接口与评审重点、按片轻量评审、wish-visual 视觉伴侣、wish-diagnose 会话诊断

承接 v0.15.6 从 obra/superpowers 融入的第一批，这次把剩余两批一起落地：

**第二批（小 schema + 流程文本）**
- **`wish open` 新增可选 `reviewFocus`**：评审重点——规格暗示、但没有切片测试覆盖、最可能伤到真实用户的输入或失败模式，最多 8 条、每条 300 字以内。存进记录，写进 WISH.md 的「评审重点」章节，看板「范围与验收」里多一项计数与展开内容，`wish status` 带出 `reviewFocus`。旧记录没有这个字段时按空数组处理。
- **`wish tickets` 新增可选 `interfaces: { consumes?, produces? }`**：每片声明对外产出的精确签名（函数名、参数、返回类型或导出名）和消费的别人产出的签名，各最多 8 条、每条 200 字以内。写进 WISH.md 的「产出接口 / 消费接口」，看板切片行下多一行接口说明，`board()` 带出 `interfaces` 与 `interfaceWarnings`。
- **共享接口预检**：`core.interfaceWarnings(record)` 按原样字符串精确比对，返回软警告（消费了没有任何切片产出的接口、多个切片声明产出同一个名字、只消费自己产出的东西）；`wish tickets` 的返回值与 `next` 提示里都会带出，不阻断登记。旧切片没有 interfaces 时预检结果为空。
- **顺带修一个真问题**：以前在 ready 阶段登记切片不会重写 WISH.md，导致用户确认的愿望单里看不到切片；现在 `tickets` 每次都重写 WISH.md。
- **切片级只读评审（按需，写入 wish-flow）**：切片交给子代理实现、或带 safety 的高风险切片，在记 pass:true evidence 之前派没参与实现的只读评审者，只给本片说明、diff 与已跑输出，按「规格符合 + 质量」两道门回报，Critical/Important 先修再记，Minor 留终审；发现写进 note。终审三轴与用户验收不因此省略。

**第三批（两个新的按需同伴技能，纯零依赖 Node，不新增第三方依赖）**
- **`wish-visual` 视觉伴侣**：`lib/visual/server.cjs` 是一个零依赖本地 HTTP 服务（`node lib/visual/server.cjs --project-dir <项目目录>`），启动后在 stdout 与 `<项目>/.wish/visual/state/server-info` 打印 `{port, url, screen_dir, state_dir, events_file}`。代理往 `screen_dir` 写 HTML 片段（或完整文档），用户在浏览器看到最新画面并用鼠标或键盘点选；点击通过 `POST /api/event` 写进 `state/events.jsonl`，代理下一轮读取。带随机会话密钥（`?key=` 或 HttpOnly cookie，页面与写接口都要校验，无密钥 403）、`/api/version` 轮询自动刷新、新画面自动清空上一屏事件、空闲超时退出、SIGINT/SIGTERM 优雅关闭。页面自带 `.options/.option`、`.cards/.card`、`.mockup/.split/.pros-cons`、线框积木等样式与深浅色主题，不含任何遥测或外部资源。技能文本说明何时用、怎么开、循环怎么走、密钥与清理守则；不替代场景卡、设计规范与审批门。
- **`wish-diagnose` 会话诊断**：`lib/diagnose/scan.cjs` 只读解压 `~/.dsh/sessions/<目录>/session-<id>/session.v4.jsonl.zstd`（Node 22.15+ 的 `zlib.zstdDecompressSync`），输出带行号的摘要：会话标题与时长、各工具调用次数、用户发言、wish 调用时间线、最长轮次、重复的相同调用、非零退出或错误开头的工具结果。`--session <id 或后缀>` / `--file <路径>` / `--latest` / `--root <目录>` / `--json`。技能文本给出七维度诊断法（动作时间线、计划遵循、重复工作、卡顿、质量证据、请求冲突、成本时间）与硬规则（只读、只引用真实用户发言、不编数字、只报告不施工）。已在本机真实会话上跑通扫描（只读）。

自检：新增 `visual.test.js`（真起服务验证无密钥 403、画面可见、页面同步点由服务生成并被脚本引用、点击落盘、新画面清空事件）与 `diagnose.test.js`（合成 zstd 会话验证计数、行号、重复调用、失败识别）；`index.test.js`、`board.test.js` 补了 reviewFocus / interfaces / 预检警告 / ready 阶段写回 WISH.md / 旧格式记录读改写回兼容的断言。`package.json` 的测试脚本纳入两个新文件，九个测试文件共 112 项通过；`files` 增加 `visual/`、`visual-skill.js`、`diagnose/`、`diagnose-skill.js`。

### v0.15.6：从 obra/superpowers 融入第一批方法论（纯技能文本，不改状态机与接口）

通读了 [obra/superpowers](https://github.com/obra/superpowers) v7.1.0（MIT）的 15 个技能后，只把 dsh-wish 里确实缺、且不与现有流程冲突的六段纪律写进 [skill.js](skill.js) 的 wish-flow，工具动作、数据结构和看板均未改动：

1. **成单读回（builder check）**：复杂愿望在 draft 之后、ready 之前可选派一个全新只读子代理，只给 WISH.md 路径，让它扮演没看过对话的建造者，只回报「不问会猜错且猜错影响做法」的问题；主代理分成文档已答 / 可自行决定 / 只有用户能答三堆，只带最后一堆问用户一次。没条件起子代理时自己隔开时间自查并注明。
2. **测试卫生**：写测试前先说清它抓哪个生产改动；期望值手算，不写镜像断言；不写只测常量或文案的变更探测器；mock 不配拥有断言；回归测试要绿→撤回修复看红→恢复再绿的反证；跑全量并在报告里点名看到的红；用条件等待替代任意 sleep。
3. **按难度选模型**：机械实现用便宜快的，集成/判断/调试用标准档，架构与终审用最强档，修复循环后段升级模型；派活显式写模型；轮次数比单价更影响总成本；同形小改合并一次派发。
4. **评审者的两条要求**：交「不判清单」（考虑过但决定不判的行为逐条列理由，执行者逐条裁决）；规格是愿景文档不是枚举清单，规格没写的输入按合理用户期待判、按实际影响定级；评审只读、不再派子代理、不重复跑已贴出输出的测试。
5. **收到评审意见**：先读完整、不清楚先问；逐条对照代码核实，机器人意见同样核实、可凭证据驳回；不表演式认同；按阻断→简单→复杂逐个修、逐个测，一轮后重跑回归并重记 evidence 再重评。
6. **收尾清理与集成的安全线**：从未提交的文件不在任何分支和历史里，清理前先列出并逐个问用户，用户没回答就保留；只有明确要求并输入确认词才强删；合并 / 推送开 PR / 保留三选一由用户决定，合并后重跑测试；只清理自己创建的 worktree，push 被拒不强推。

未搬入的部分及原因：brainstorming 主流程、TDD 铁律、verification-before-completion、requesting-code-review 主体、dispatching-parallel-agents 与 dsh-wish 现有场景卡、先红后绿、evidence/floor、三轴+对抗评审、派活并发原则重叠，本机 DSH 也已装有 tdd、systematic-debugging、verification-before-completion、dispatching-parallel-agents、writing-skills 等技能；executing-plans / subagent-driven-development 的 ledger 与 bash 脚本会和 wish.json + WISH.md 形成双账本，不搬。第二批（切片 Interfaces / Review Focus、按片轻量只读评审）与第三批（Visual Companion、会话诊断）尚未开始。

自检：`index.test.js` 新增 1 项，校验六段指导与关键规则都在注册的 wish-flow 内容里且原有结构未丢；七个测试文件共 108 项通过。

### v0.15.5：分屏窄栏两行布局、看板约束到会话窗格、刷新失败提示

三处前端体验改动，仍只动 [client.js](client.js) 和它的自检：

1. **分屏/窄栏下许愿条改为两行布局**：`.dshw-wrap` 启用 `container-type: inline-size`；容器宽度 ≤ 560px 时，`.dshw-main` 允许换行、`.dshw-info`（图标 + 标题 + 阶段标签 + 摘要 + 进度）独占第一行，主操作和 ＋/… 按钮自然落到第二行右侧；摘要改为最多两行换行显示，不再被挤成「下…」。宽栏（> 560px）样式完全不变，DOM 与焦点逻辑未动。
2. **看板遮罩只盖当前会话窗格**：`Sheet` 打开时从本插件许愿条往上找 DSH 真实的 `[data-conversation-content]` 容器（源码核对过：`dsh-client-ui-conversation` 的 `ConversationContent.tsx` 把该属性挂在会话内容根节点上），把它的矩形写进遮罩的 `--dshw-pane-top/left/width/height`，右侧面板不再被遮罩压暗；`window.resize` 时重算。量不到窗格、宽高小于 240px 或不在视口内时退回 CSS 默认的 `inset:0` 全窗口，不会让看板消失。看板 `max-height` 改为相对遮罩的 `min(86%, 760px)`。
3. **看板刷新/轮询失败提示**：读取失败时保留上次的看板数据不关窗，在状态卡上方显示「读取失败，正在显示上次结果」（`role="status"`、`data-wish-stale="1"`），下一次读取成功自动消失；首次加载失败仍走原有「许愿状态读取失败，点此重试」胶囊。

自检：`client.test.js` 新增 3 项（遮罩按真实窗格写变量与无窗格回退、轮询失败保留旧数据并显示/隐藏提示、窄栏容器查询与遮罩 CSS 规则），七个测试文件共 107 项通过。

### v0.15.4：范围与验收区块、焦点管理修复，以及菜单悬空的第二个入口

继续在真实桌面端里点、按键盘测出来的问题，仍只改 [client.js](client.js) 和它的自检：

1. **修 bug：「…」菜单开着时点标题打开看板，菜单没收起**。看板遮罩把菜单盖住看不出来，但点「关闭」或点遮罩关掉看板后，菜单又原样悬在许愿条上方。现在点标题打开看板前先 `setMenu(false)`，关掉看板后不会再冒出菜单；自检补了完整路径。
2. **修 bug：键盘焦点进出弹层/看板不对**。之前 Esc 关掉许愿弹层或点 × 后焦点丢失；看板打开后焦点还留在许愿条上，按 Tab 会在遮罩后的底层按钮间游走，关掉后也不回到原来的按钮。现在：弹层用 Esc、× 或再点胶囊关闭时焦点回到「许个愿」胶囊（点外面关闭不抢焦点）；「…」菜单按 Esc 收起时焦点回到「…」；看板打开时焦点移进对话框（`tabIndex=-1`、无轮廓），Tab / Shift+Tab 在对话框内的按钮间循环，关闭后焦点还给打开它的标题按钮。Dossier/Scope 展开后新增的按钮自动加入循环。
3. **新功能：看板新增「范围与验收」区块**。后端 `board()` 本来就带 `stories`、`testing`、`nonGoals`，但看板只显示了场景、切片和证据，用户确认愿望时看不到「究竟承诺做什么、怎么算做对了、明确不做什么」。现在在「愿望底稿」下面多一行可折叠区块，摘要显示 `用户故事 N 条 · 测试接缝 N 条 · 非目标 N 条`；展开后分段列出用户故事、测试接缝（注明在哪一层、通过什么接口观察、什么结果算对）和这次明确不做的事。三类都为空时不显示；旧记录行为不变。这一块只用现有 `board()` 数据，不用重启宿主。

自检：`client.test.js` 新增 2 项（菜单开着点标题开看板后无悬空菜单、范围与验收的收起/展开/旧记录不显示），七个测试文件共 104 项通过。

### v0.15.3：看板内直接执行下一步、时间信息、证据统计，以及实测修出的悬空菜单

这版只改 [client.js](client.js)（还有它的自检），重启后实测 v0.15.2 的愿望底稿已正常显示，并顺手修了一个真实交互 bug、补了三处显示/操作：

1. **修 bug：点「＋」后「…」菜单悬空不收起**。真实桌面端里先点开「…」菜单、再点旁边的「＋」起草新愿望时，文字进了输入框、提示也出来了，但菜单还挂在上面（因为 ＋ 在菜单的点击忽略区 `data-wish-menu` 里，原先只有菜单项的 `menuAction` 会收起它）。现在 `draftNewWish` 自己先 `setMenu(false)`，两处入口共用都正确收起；自检里补了这条回归。
2. **新功能：看板头部直接执行下一步**。看板标题栏右侧、刷新/关闭之前新增主操作按钮：待开工是「▶ 开始做」，实现中是「继续做下一片」，待评审是「去评审」，全部通过是「验收通过」，卡住时是「先核对前提」。点了以后先关掉看板，再走和许愿条完全相同的逻辑：授权类调用 `/api/wish/authorize`，其余只把一句话填进输入框等用户按发送；看板里不再只能看不能动。失败态（连续失败）时按钮跟警示红，不用常规青色。
3. **新功能：看板显示关键时间**。目标下面多一行小字：`创建 MM-DD HH:mm · 授权 MM-DD HH:mm · 验收 MM-DD HH:mm`，没发生过的节点不显示。
4. **新功能：证据记录标题带统计**。从 `证据记录 5 条` 变成 `证据记录 5 条 · 通过 4 · 失败 1`，不用展开就知道整体通过情况；空记录仍是 `0 条`。

自检：`client.test.js` 新增 1 项（看板主操作关闭看板并执行三种语气 + 时间信息）并扩展了 ＋ 按钮与证据统计断言，七个测试文件共 102 项通过。v0.15.2 的愿望底稿在重启后的桌面端里逐项点开核对过。

### v0.15.2：证据折叠、主按钮语气，以及看板新增「愿望底稿」

接 v0.15.1 的第 5、6 项，并补一个把后端已有信息摊给用户看的新区块：

1. **证据记录默认折叠**：看板底部「证据记录」超过 3 条时只显示最近 3 条，下面一行「展开全部 N 条」可展开、再点收起；条数少时没有多余按钮，旧行为不变。
2. **主按钮的两个语气问题**：空输入时「许下愿望」禁用态不再是半透明青色，而是中性灰底、 tertiary 文字、`not-allowed` 光标；`:hover`/`:active` 只作用于可用按钮。连续失败的许愿条里，主按钮跟随警示色用 `state-error-primary`，不再是整条粉红里唯一的青色按钮。
3. **新功能：愿望底稿**：[core.js](core.js) 的 `board()` 新只读带出 `premises`、`ambition`、`reuse`、`premortem`、`design`（含中文标签，深拷贝数组，改返回值不影响记录；旧记录这些字段给空值或空数组）。看板在状态卡下方多出「愿望底稿」区块，默认收起，标题右侧摘要显示「前提 N 条 · 风险 N 条 · 复用调研 N 条 · 设计规范 · 野心 5x」；展开后按记录情况显示：野心档与更大的版本/第一个瓶颈、前提与假设（注明不是用户的要求）、事前验尸三类失败场景与第一个预警信号、复用调研的决策/理由/搜了什么/找到了什么、设计规范的方向/签名元素/令牌/避开项。没有任何底稿的旧愿望不显示这个区块。

自检：`board.test.js` 新增 1 项（底稿只读带出、标签与深拷贝）；`client.test.js` 新增 3 项（证据折叠与展开、底稿摘要与展开内容、禁用/失败态主按钮 CSS），七个测试文件共 101 项通过。

### v0.15.1：前端打磨（看板进度勾、弹层防溢出、看板头部与状态卡语气、新愿望入口）

在真实 DSH 桌面端里逐状态看过后做的四处小改，都只在 [client.js](client.js)：

1. **完成步骤的勾看得见了**：看板六步进度里已完成步骤原来用 `state-success-secondary` 当底色，与勾的颜色 `state-success-primary` 在浅色主题下几乎同色，实心绿点里看不到 ✓。改为 16% 浅绿底配深绿勾。
2. **弹层不再容易顶出右边界**：默认改为右对齐到「许个愿」胶囊向右展开——实测原来 `left:-8px` 时弹层离 1603px 窗口的右边缘只剩 25px，窗口一窄就溢出。打开时用 `getBoundingClientRect` 计算位置：偏右的胶囊右对齐、偏左的胶囊左对齐、两侧都放不下时夹在视口内，箭头始终指向胶囊中线；窗口 resize 会重新计算。量不到布局时沿用 CSS 默认右对齐。
3. **看板头部按钮和状态卡统一语气**：右上角「刷新」「关闭」从直角小方框换成与弹层一致的圆角描边胶囊；看板里的状态卡按状态上浅色底（与上方许愿条同一套 tone：brand / warn / success / error），不再是中性灰底加一个彩点。
4. **有愿望时也看得见「新愿望」入口**：许愿条右侧、主操作与「…」之间多了一个圆形「＋」按钮，点一下在输入框里起草新愿望（输入框已有草稿或附件时不覆盖，并说明原因）；「…」菜单里的「新愿望」保留。

自检：`client.test.js` 新增 3 项（弹层定位的四种边界、完成态勾的底色与看板按钮/状态卡语气、「新愿望」按钮起草与不覆盖草稿），七个测试文件共 97 项通过。顺带一提，桌面宠物等其它插件的悬浮层仍可能盖住右下角区域，那不在本插件控制范围内。

### v0.15：界面设计同伴技能 wish-design、设计规范动作，以及架构审查、深度展开、对抗攻击与回退路由

v0.14 把复用调研、事前验尸、上线发布模式接进来之后，再逐项对照 hlvibes-skills 的 38 个文件，补上仍然缺的界面设计方法与几处只在文字里提过、没有落点的规则。许可证仍按上一条处理：只用自己的话提炼，不复制原文。

1. **新同伴技能 `wish-design`**（[design-skill.js](design-skill.js)，由插件注册为独立 skill，只在界面类愿望动手前按需加载，不替代 `wish-flow`）：发现偏好（11 个审美方向或让用户给参考，不接受“好看就行”）→ 先复用现有设计系统与组件（shadcn/ui、21st.dev 等）→ 从参考提取六维设计原子（配色、字体、间距、圆角、阴影、图标，提取规则不照抄数值）→ 用真实数据做 2–3 张方向稿并看截图 → 设计规范（把大胆花在一个签名元素上，其余克制；三个高频 AI 陈词滥调自问是否没想就选；排版/色彩/间距/触控尺寸基线；按产品类型选骨架）→ 渲染后六维审计（配色、字体、间距布局、组件、AI slop、可访问性，各 0–4 分，RED/YELLOW/GREEN 三档每条带文件行）→ 四个 UX 问题（信息层级、操作清晰度、情感感受、认知负荷）→ 打磨只改样式不改逻辑，改完重新截图复评，分数不升就回滚，最多两轮，剩余 slop 记为已知问题。评审时把审计结论与截图指针记进 `wish review axis:"visual"`。
2. **新动作 `wish design`**（`core.recordDesign`）：`direction`（审美方向，≤80 字）、`signature`（唯一签名元素，≤200 字）、`tokens`（1–12 条设计令牌，每条 ≤200 字）、可选 `references`（≤5 条）、`avoid`（≤8 条）。写进 WISH.md 的「设计规范（界面类愿望）」与交接单；`wish status` 返回 `design`；待验收阶段修改设计规范会清空旧评审并要求重评；已验收或作废后不再修改。`wish-flow` 的界面/`visual` 行、常驻提示与工具说明都指向它。
3. **`wish-flow` 补齐的规则**：
   - 深度展开（DEEPEN）：对每个 P0 功能逐个过交互流程、状态机（默认/加载中/空/错误可恢复/成功/边界）、边界与异常、1–2 条验收标准（前置、操作、预期结果）；复杂任务四维全过，简单任务至少前两维。
   - 满意度追问与回退路由：给用户看草稿时问“哪里还不够深”，可陪用户深挖最多三轮；后置阶段发现前提错了用 `open` 修订回退，不带病往下做。
   - 架构审查清单（wish-architect 的 GAUNTLET）：安全与数据归属、数据完整性、存储选型、不过度设计、成本、对齐溯源、不多做、可回滚、类型与边界、部署路径、可观测，共 11 项。
   - 对抗审查的五种攻击：输入、状态、顺序、并发、权限；每条失败报告写清触发条件、预期与实际、文件行或实跑证据。
4. 自检：`hlvibes.test.js` 从 4 项增到 6 项（设计规范校验与渲染、待验收改规范清空评审、工具层 `design` 动作），`index.test.js` 断言同时注册了 `wish-design` 与 `wish-flow`；七个文件共 94 项通过。
5. 仍然没拿的：hlvibes 的入口路由与新手教程、六个 `vibe-*` 技能外壳、`.vibe/doc/` 文档布局（与 WISH.md 重复）；八路并行审查与 A/B/C 满意度门禁的流程壳（三轴 + 可选轴 + 独立审查 + 用户验收已覆盖，只取五类攻击清单）；Vercel/Supabase 等厂商专属部署向导与成本估算数字（与具体平台绑定，部署模式只保留通用门禁、验证、回滚与成本透明原则）。

### v0.14：复用调研、事前验尸、上线发布模式，以及 hlvibes-skills 的方法论

通读了 [Cashmeran/hlvibes-skills](https://github.com/Cashmeran/hlvibes-skills) 的 38 个文件（2 份 README、1 个入口 `hlvibes`、6 个 `vibe-*` 技能、29 份 references）。它是一套面向非程序员的完整许愿流水线：澄清（四问、空转词、盲点、认知偏差、杠杆点、现实校验、第一天测试）→ 设计（审美方向、AI slop 目录、设计令牌）→ 架构（Boring Stack、交叉咨询、架构审查清单）→ 构建（就绪检查、Walking Skeleton、事前验尸、复用调研、风险门禁、TDD、假代码审计、E2E）→ 审查（八路并行、严重度矩阵、辩论、收敛循环）→ 部署（G1–G7 门禁、成本透明、回滚）。它的 README 写 MIT，但仓库没有 LICENSE 文件、GitHub 未识别出许可证，所以这里只用自己的话提炼规则，没有复制原文或目录表。

**新增到工具里的三样：**

1. **`wish reuse`（复用调研，避免造轮子）**：`addReuse` 记下要造的能力 `need`、搜了哪里与关键词 `searched`、候选 `found`（最多 5 条，每条 `name`、`url`、`fit`: direct 直接可用 / adapt 需要适配 / reference 仅作参考）、结论 `decision`（adopt 直接采用 / adapt 适配后采用 / build 自己实现）和理由 `why`。`adopt` 或 `adapt` 必须至少一条来源；`build` 可以没有候选，表示“已搜索，无现成方案”。写进 WISH.md 的「复用调研（避免造轮子）」一节，`wish status` 返回 `reuse`。验收或作废后不再补记。
2. **`wish premortem`（事前验尸）**：`recordPremortem` 要求正好 3 条失败场景，`kind` 为 `technical`（性能、并发、数据一致性）、`product`（体验、需求偏差、复杂度膨胀）、`engineering`（维护性、外部依赖）各一条；每条必须有 `what`（具体哪个组件或结果会失败）、`why`（失败的机制或根因）、`signal`（第一个可观察的早期预警信号）。空泛、缺项、维度重复都会被拒绝。写进 WISH.md 的「事前验尸」与交接单的「事前验尸的预警信号」，`wish status` 返回 `premortem`。
3. **`mode: "deploy"`（上线发布）**：新增的愿望模式，开工提示要求先过部署门禁（构建、类型检查、无硬编码密钥、`.env` 不入库、未解决的评审问题清零、回滚路径确认），上线后逐项验证（HTTP 200、登录、P0 主路径、数据持久化、环境变量生效），评审侧重部署门禁有真实输出、回滚可执行、成本与遗留讲清楚。

**写进 `wish-flow` 的按需文字**（第 1、2、5、6、7、9 节）：

- 澄清：FOUR TESTS（可指物性、可否证性、真终点、成功信号）；三道防线（认知偏差只追问不纠正、12 杠杆点式根因追问、现实校验三档并给退一步方案）；第一天测试与 P0/P1/P2；新品类先做竞品/替代品检查；术语卡片、给信息不给结论、不接受“差不多”。
- 复用调研与选型：先搜 GitHub / npm / PyPI / 官方 starter 与模板，中英文都搜，能直接用就引入、需适配就适配、只作参考不照搬；搜不到也留结论；默认挑无聊但成熟的栈，每个技术选择对应一条需求，P1/P2 不进架构。
- 事前验尸与高风险纪律：90 天后失败的三个原因；高风险切片（认证、支付、删数据、改权限）先写五分钟内可执行的回滚办法，用户可见的高风险改动默认藏在开关后，交付前清理开关。
- 评审：预设代码有罪；CRITICAL / WARNING / SUGGESTION 严重度与升级需两个独立视角共识；收敛循环（只复审本轮改动、最多 5 轮）；界面必须真的渲染看截图，对照 AI 审美病（紫色渐变、通篇 Inter、全圆角加阴影、emoji 图标、口号文案）与排版克制规则。
- 部署：G1–G7 硬门禁、上线后五项验证、成本与回滚讲清楚、需要用户操作的步骤写成向导。
- 走偏清单补了五条（重复造轮子、只在脑子里想失败、觉得能跑就部署、界面凭感觉、假代码）。

**刻意没拿的**：`hlvibes` 总入口与新手教程（dsh-wish 已有 `wish open` / `next` 路由）、`vibe-*` 六个技能本身（另一条完整流水线与 `wish-flow` 冲突）、`.vibe/doc/` 的六份文档布局（WISH.md 已覆盖）、八路并行审查与 A/B/C 满意度门禁的流程壳（三轴 + 可选轴 + 独立审查 + 用户验收已覆盖），以及所有 references 原文（许可证状态不清，改为提炼）。

自检：新增 `hlvibes.test.js` 4 项（复用调研校验与渲染、事前验尸校验与渲染、deploy 模式提示、工具层全流程与错误参数），七个测试文件共 92 项通过；真实 DSH 会话里尚未实测。

### v0.13：验收契约冻结、前提、三振、现场清点、技术债台账与五套打法的文字融入

取自五个许愿式编程项目，只拿 dsh-wish 里还没有的东西：

| 来源 | 拿来的精髓 | 在插件里落在哪 |
| --- | --- | --- |
| [2huy4n/stop-wishing](https://github.com/2huy4n/stop-wishing)（AGPL-3.0，只借思想与文字纪律，未复制代码） | 证据或它没发生；交付三行（改动 / 验证 / 残留）加「跳过 / 未验证 / 风险」；交付后现场要干净；`shortcut:` 注释是记录在案的取舍而非缺陷，带上限与升级条件 | `wish debt` 只读列出项目里的 `shortcut:` / `ponytail:` 标记；`wish closeout` 清点过程件；交付格式与证据纪律写进 `wish-flow` |
| [Liuary/OpenFeel](https://github.com/Liuary/OpenFeel)（MIT） | 状态外化在文件里而不是靠记忆；失败可回到重定方案；提示词瘦身、流程入工具；强制门禁加 `--force` 留痕放行 | 这些 dsh-wish 已有对应物（`.wish/` 落盘、`reopenDependents`、工具化状态机、`floor waive`），本轮只借它的「三视角独立审查」进文字，未新增结构 |
| [bingyi0321/dsh-wishcoder-devteam](https://github.com/bingyi0321/dsh-wishcoder-devteam)（MIT） | 验收指纹：实现段只读判据，改判据要重新授权；只读验收子代理与实现者隔离；验收绿不等于可用，要功能走查一轮（含错误路径）；三振交回用户；交付前清点并删除过程件，删后重跑；记忆三档、无证据不进候选 | `authorize` 冻结验收契约（见下）；`wish evidence` 拒收判据被改后的通过；第三次连续失败返回 `takeover`；`wish closeout` 只报告不删除；`wish lesson` 的 `evidence` 改为必填；验收子代理、功能走查、三视角自查写进 `wish-flow` |
| [thelonekite/wish-driven-engineering](https://github.com/thelonekite/wish-driven-engineering)（MIT） | 需求确认后冻结，实现段不再问；停机条件；难回退的技术决定做交叉盲测；按任务规模分级；两层交付 | `open` 新增 `premises`（自己拍板的前提，写进 WISH.md 与契约）；契约冻结；停机条件、分级、交叉盲测、两层交付写进 `wish-flow` |
| [Cashmeran/hlvibes-skills](https://github.com/Cashmeran/hlvibes-skills)（仓库未声明许可证，只借思想，未复制文本） | 空转词去掉测试；需求盲点速查；假代码八种模式；独立审查从开发 / 用户 / 维护者三视角找缺口，不能三句都是「没问题」 | 空转词、盲点、假代码清单、三视角自查写进 `wish-flow`；判据冻结、三振、closeout 是它们在工具里的硬落点 |

结构改动只有四处，其余是 `wish-flow` 的按需文字：

1. **验收契约冻结**（`core.js` 的 `freezeContract` / `contractDrift` / `contractSnapshot`）：`authorize`（含界面上的「开始做」）时给目标、非目标、已定规则、用户故事、测试接缝、前提与每片 `check` 算 SHA-256 指纹存进 `record.contract`。授权后才登记的切片，在 `tickets` 登记那一刻把它的 `check` 冻结进去。之后改某片的 `check` 再记 `pass:true` 会被直接拒绝并点名原判据与新判据；改判据本身照旧会把切片重新打开，失败证据 `pass:false` 照记。改回原判据即可继续；原判据确实错了要 `wish open` 修订（退回定稿、清空契约），用户重新确认后重新 `authorize` 冻结新契约。`wish status` 返回 `contract: { sha, at, rules, drift }`；`review` / `accept` 在契约漂移时挡住；WISH.md 状态里显示契约指纹与「授权后被改动的判据」。
2. **前提 `premises`**：`wish open` 可带最多 12 条自己拍板的前提（用户没说、但方案依赖它成立），写进 WISH.md、交接单和契约；修订时可改。`wish-flow` 要求把只问三类红线问题、其余自己拍板的前提写在这里，不藏在对话里。
3. **三振**：同一片连续失败第 2 次仍是 `stalled`（停下核对共同前提）；第 3 次起返回 `takeover: true`，`next` 要求停手交回用户——给原始错误、还站得住的假设、要用户定的事，不换写法续命。
4. **`wish closeout` 与 `wish debt`**：`closeout` 用 `git status --porcelain -uall` 列出未跟踪且像过程件的文件（`*.log`、`*.bak`、`*.orig`、`*.tmp`、`*.swp`、`scratch/`、`.tmp-*` 等），只报告不删除；`accept` 的结果里也带一份并在 `next` 提醒。`debt` 用 `git grep` 列出 `shortcut:` / `ponytail:` 标记及文件行。两者不在 git 仓库里时 `checked:false` 并说明原因。
5. **`wish lesson` 的 `evidence` 改为必填**：没有证据指针的教训不进项目约束（旧的 `lessons.json` 仍能读，坏条目照旧跳过）。
6. 自检：`contract.test.js` 新增 7 项（前提校验与渲染、契约冻结与漂移、判据被改后拒收通过、工具层全流程、三振、closeout/debt、非 git 仓库如实说没检查），原有 `index.test.js` 里「改 check 重新打开」一项按新规则更新。六个测试文件共 88 项通过。真实 DSH 会话里尚未实测。
7. 没做的：没有把五套技能全部装进插件，没有做 OpenFeel 式的多代理调度、指标看板、阶段归档或强制功能走查门禁（走查仍靠 `wish-flow` 纪律与整体回归 evidence）；closeout 不自动删除任何文件；debt 不做上限/升级条件的语义解析。

### v0.12：质量线守护（floor guard），以及怀疑协议与访谈要点

取自 addyosmani/agent-skills 中文版（vinvcn/addyosmani-agent-skills-zh，MIT）的 `constraint-driven-development`、`doubt-driven-development`、`interview-me`。前两个是结构，第三个只是文字。

1. **质量线守护**（`floor.js`，移植自该仓库 `constraint-driven-development/references/floor-guard.md` 的参考实现）：`wish authorize`（含界面上的「开始做」）时记下当时的 git 提交作为基线；之后每次 `wish evidence`、`wish status`、`wish floor` 都从基线扫到当前工作区（已提交、已暂存、未暂存、未跟踪的新文件都算，`.wish/` 不算改动），抓「通往绿色的最便宜的路」：新增抑制检查的注释（`@ts-ignore`、`@ts-nocheck`、`eslint-disable`、`biome-ignore`、`noqa`、`type: ignore`、`istanbul ignore`、`nosemgrep`、`gitleaks:allow`、`Stryker disable`）；新增跳过或待办的测试（`.skip`、`.todo`、`xit(`、`xdescribe(`、`@pytest.mark.skip`、`t.Skip(`）；删除测试文件；从还存在的测试里移除断言；留下「未实现」的桩、空 `catch` 或 `TODO`；以及在项目根 `CONSTRAINTS.md` 里新增例外行、删规则、把阈值调松（最小值调低、最大值调高；方向读不出的数字一变就报）。判定规则和中文方向词（至少 / 至多 / 不得下降等）在 `floor.js` 顶部，可按技术栈扩展。
2. **接到门禁上**：有未豁免的放松动作时，`wish review` 与 `wish accept` 直接拒绝并点名文件与类型；`wish evidence` 照常记录真实输出，但返回 `floor` 与 `next` 警告，并在该条证据上留下当时的守护快照（WISH.md 里有「质量线守护记录」一节）。把动作改回去，下一次扫描就干净；确属必要的用 `wish { action:"floor", id, op:"waive", rule, file, reason }` 记例外，`reason` 必填且 300 字以内，写进 WISH.md 的「质量线例外」并在验收结果里列出；`op:"check"`（默认）随时查看当前发现与已豁免项。只补认领、改标题不会触发；验收后不再加例外。
3. **不在 git 仓库里不算干净**：没有基线或不在 git 仓库时 `floor.checked` 为 `false` 并给出原因，不产生误报也不挡流程；`status` / `evidence` / `accept` 的结果里如实标出「没检查」，验收的 `next` 提醒交付时说明这一项没验证到。已知限制：旧愿望单没有基线，会在下一次 `evidence` / `status` 时以当时的 HEAD 补记，只能覆盖此后的改动；超过 300 个未跟踪文件或单个超过 1MB 的未跟踪文件不扫并在 `note` 里说明；整体 diff 超过 8MB 时返回未检查。
4. **怀疑协议写进 `wish-flow`**（doubt-driven-development）：高风险切片、跨模块、断言编译器验不了的性质、不可逆改动，在大改前用全新上下文的审查者只拿 ARTIFACT + CONTRACT 去证伪，不传自己的 CLAIM；发现按「误读契约 / 真问题 / 真但可接受的取舍 / 噪声」归类；最多 3 轮；两轮都有实质发现却零 actionable 视为怀疑表演。只是文字协议，没有新增工具动作。
5. **访谈要点写进 `wish-flow`**（interview-me）：识别「应该想要」式的背诵答案（要可扩展、按业界惯例、应该干净架构），换具体场景再问；定稿前用用户自己的话五行复述（结果、给谁、为什么现在、怎么算成功、绑死的限制），要一个明确的“对”。
6. 自检：`core.test.js`、`index.test.js`、`board.test.js`、`client.test.js`、`floor.test.js` 共 81 项通过，其中 floor 的 7 项含在真实临时 git 仓库里走完整流程（检测、改回去、带理由豁免、写进 WISH.md、验收结果带出、非 git 仓库如实说没检查）。真实 DSH 会话里尚未实测。

### v0.11：野心阶梯与 IMPOSSIBLE 清单（取自 Addy Osmani《Your Ambition is your Agent's Bottleneck》）

文章说：用今天的模型，把目标定得比“感觉合理”的版本大 10 到 100 倍往往更可行；瓶颈会从生产移到验证、决定和止损；可以跳级，但不能跳过检查；试过没做到的事要记进 IMPOSSIBLE.md，等模型或检查变好后重跑。落到两个新动作：

1. **`wish aim`（开工前定野心档）**：传 `multiplier`（`2x` 同样的事做得更快 / `5x` 做得更多 / `10x` 换一种做法 / `100x` 换一个问题）、`bigger`（成本降到 1/N 时想做的更大版本，写成用户能看到的结果）、`bottleneck`（第一个真正拦住它的是什么）。只在 clarify / draft / ready 阶段可定，定了不等于开工；写进 WISH.md 与交接单的「野心与瓶颈」一节，`status` 详情带出。档位只是自述，不改变任何既有门禁；唯一的硬规则是文章那句「可以跳级，不能跳过检查」——`10x` 与 `100x` 要求愿望单里已有至少一条 `testing` 测试接缝，否则拒绝。目标改了（修订时 `goal` 变化）旧的野心档自动作废，要重新定；修订后若 10x/100x 的愿望单不再有测试接缝，评审与验收会被挡住，提示补回。常驻提示与 `wish-flow` 增加「乘数问题」的提问方式（把估算除以 30；不要写死步骤，给大目标、护栏、完成定义和检查）。
2. **`wish impossible`（项目级「暂时做不到」清单）**：`op:"add"` 记下 `task`（想做成什么）、`tried`（当时的提示、上下文、材料、做法）、`failedCheck`（哪条检查没过或为什么没法确认）、可选 `cause`（`model` 模型暂时做不到 / `spec` 目标没说清 / `check` 缺能验证的检查 / `other`）；`op:"retest"` 带 `entry` 与 `outcome`（`still` / `solved` / `changed`，`solved` 必须写真实 `observed`）复测，`solved` 的条目留作记录、不再复测；`op:"list"` 列出。数据存 `.wish/impossible.json`，同步渲染 `.wish/IMPOSSIBLE.md`；坏文件改名留底再开新文件，坏条目跳过。`wish status` 不带 id 时带出清单；交接单指向 `.wish/IMPOSSIBLE.md`。思路是很多“不可能”只是目标没说清或缺了能验证的检查。
3. 自检：四个测试文件共 74 项通过。没做的：文章里的回滚率 / 证据到决定时长 / 按时杀掉比例等度量、以及实验的“先写指标与止损日期、到期默认杀掉”的流程没有进代码——那会改变任务生命周期，等有真实使用数据再定；界面没有为野心档新增展示。

### v0.10：验收态、要求覆盖清单、整体回归闸门（后端第一波）

「完成」从前只是模型自己说切片全过，现在分成了可核对的几道门禁：

1. **阶段改名，新增验收态**：`done` 改为 `verify`（待验收），新增终态 `accepted`（已验收）。切片全过只进入待验收；只有新增的 `wish accept` 才进入已验收，代表用户明确认可了结果。看板、愿望单、交接单里的阶段文案同步改为「待验收 / 已验收」。旧记录里的 `done` 读入时按 `verify` 对待，磁盘文件不被改写，下次写入才升级。验收后任何新证据都会让它退回待验收，验收记录和旧评审一并作废；只改切片标题或补认领不影响已验收，改了检查则切片重开、回到实现中。
2. **整体回归闸门**：最后一条证据必须是不带 `ticketId` 且通过的整体检查（通常是全量测试），才算整体回归通过；之后再记任何切片证据都会让它失效。没通过时 `wish review` 直接拒绝并说明原因，`accept` 的 blockers 里也会列出。规格修订会记下当时已有几条证据，修订前跑的整体回归不再作数，要按新规格重跑。
3. **要求覆盖清单（covers）**：切片可带 `covers: ['rule:billing', 'story:1', 'seam:2']`，认领它落地的已拍板/假设规则（`rule:<场景id>`）、用户故事（`story:<第几条>`，从 1 数）与测试接缝（`seam:<第几条>`）。登记时校验编号必须存在且规则已定；非目标不是可认领的要求，写进来直接拒绝；重复编号自动去掉。`tickets` 返回值、`status` 详情和 `wish` 的续做提示都会列出还没被认领的要求；WISH.md 增加「要求落点」清单。最终评审与验收要求每条生效规则、用户故事、测试接缝都至少被一片认领。只补 `covers` 不改检查不会重开已通过的切片；修订时被删掉的场景、或改过的故事/接缝对应的认领会自动清掉，要按新愿望单重新认领。
4. **验收要用户确认暂按建议的规则**：`wish accept` 要求以上门禁全部通过；愿望单里还有用户当时拿不准的假设，或低风险没定过、按默认值走的场景时，第一次调用会返回 `blocked` 和清单，必须先把这些规则逐条告诉用户，用户认可后带 `confirmAssumptions: true` 再调用。`summary` 可记用户验收原话；验收记录带时间和当时的用户消息序号。
5. **提示与文档同步**：常驻提示、工具说明、`wish-flow` 技能正文改为「整体回归 → 要求认领 → 三轴评审 → 用户验收」，`status` 详情带 `acceptance`、`coverage`、`finalRegressionFresh`。

自检：`core.test.js`、`index.test.js`、`board.test.js`、`client.test.js` 共 69 项通过。升级影响：旧愿望单如果已经通过却还没验收，要补一次整体回归并给切片补上 `covers` 才能评审与验收。真实会话里由模型走完整流程仍未实测。

### v0.9.1：前置被重开时，整条下游一起重开

修复一个与切片登记顺序有关的漏判：A → B → C 三片都已通过时，只改 A 的检查（或 A 记了一条失败证据），旧逻辑只扫一遍列表，登记顺序为 C、B、A 时 C 会留在「已通过」。现在 `mergeTickets` 与 `recordEvidence` 共用同一个 `reopenDependents`，反复重开到不再变化：前置不再是 done，压在上面的已通过切片一律回到待办，阶段回到实现中，旧的最终评审作废，只有最上游可开工。回归测试覆盖三种登记顺序与「已通过后记失败证据」两条触发路径（共 62 项通过）。

### v0.9：点「许个愿」弹出就地写愿望的卡片

按选定的「A · 就地说愿」方向，把入口按钮从“只聚焦输入框”换成真正的许愿弹层（还没有愿望、输入框工具行里显示「✦ 许个愿」时可用）：

- **点一下弹出卡片**：标题「许个愿」、一句说明（DSH 会先问几道场景题，再写成愿望单）、可直接打字的输入框（Enter 许下、Shift+Enter 换行、最多 200 字、实时字数）、三条可点的示例句（「做个记账小工具」「登录一直转圈，帮我查查」「把旧接口都换成新的」）、「许下愿望」按钮。再点一次按钮、点右上角 ×、按 Esc、点卡片外面都会收起；输入法组字中的 Enter 和 Shift+Enter 不触发发送。
- **「它是怎么工作的？」**：可展开的三步说明（说一句愿望 → 回答场景题 → 你说“开始做”才动工），默认收起，不占地方。
- **示例句**：点一下填进输入框并接着改；发送键在内容为空或只有空白时禁用。
- **许下愿望**：走宿主的会话发送入口 `conversation.send(text)` 把去掉首尾空白的整句作为一条用户消息发进当前会话；不动下面输入框里已经写的草稿。成功后卡片收起、内容清空；发送中按钮显示「正在许下…」并禁用，连点或按 Enter 不会重复发。
- **发送失败**：卡片不关、愿望留在框里、下方用红字说明原因并可再试；当前环境没有会话发送入口时直接说明，请用户在下面输入框里写。
- 已有愿望单时入口按钮让位给上方的许愿条（v0.8），弹层不再出现。
- 自检：`core.test.js`、`index.test.js`、`board.test.js`、`client.test.js` 共 61 项通过（`node --test core.test.js index.test.js board.test.js client.test.js`）。真实 DSH 界面里的位置、观感和发送链路仍需重启后确认。

### v0.8：输入区的许愿条，一键「开始做」

把许愿控件搬进输入区（方向来自一次性原型里选定的「许愿条 + 冷启动小按钮」）：

- **没有愿望时**：输入框工具行（`＋` 与模式之间）出现「✦ 许个愿」小按钮，点一下把焦点交给输入框，不动草稿、不替用户发消息；状态读取失败或还没读到时什么都不显示。
- **有愿望时**：工具行按钮让位，输入卡片正上方（`conversation.input.dock`，与输入卡片同宽）出现一条许愿条：✦、愿望标题、阶段徽标、一句现状（如「还有 2 个场景没定」「下一片：能扣款」「评审还差 3 项」），有切片时带 1/2 进度。点标题或「⋯ → 查看完整看板」打开完整看板弹层（Esc、点遮罩、关闭按钮都能收起）。
- **主操作跟着现状走**：澄清中「继续回答」/「生成愿望单」，定稿后「开始做」，实现中「继续做下一片」（有切片连续失败时改成「先核对前提」），最终评审「去评审」/「去修复」，三轴通过后「收尾交付」。
- **只有「开始做」直接执行**：点下后 Host 的 `POST /api/wish/authorize` 记下授权时间、把阶段转到实现中、刷新 `WISH.md`，再把「开始做。」作为用户消息交给当前会话的模型继续（每会话一次，重复点击不重复催）。没定稿、没有愿望单、模型通道不可用时不落授权；已落授权但通知失败时如实提示请在对话里说“开始做”，下次轮询会看到阶段已经变化。
- **其余主操作只填草稿**：把对应的一句话（如「继续做下一片。」）通过宿主的会话输入框接口填进输入框并聚焦，由用户按发送。只有草稿和附件都为空且不在发送中才填；已有内容一律不覆盖，并提示原本要发的话。
- **⋯ 菜单**：查看完整看板、新愿望（填「我想再许一个新的愿望。」）、写交接单（填「帮我写一份交接单。」）。
- 数据仍只来自 `.wish/`：每会话一个轮询（页面可见时每 2.5 秒、切回窗口也刷新），工具行按钮与许愿条共用；原来的输入框下方胶囊被这条输入区控件取代。
- 自检：`core.test.js`、`index.test.js`、`board.test.js`、`client.test.js` 共 52 项通过（`node --test core.test.js index.test.js board.test.js client.test.js`）。真实 DSH 界面里的观感仍需重启后确认。

### v0.7：输入框下的许愿看板

不用翻对话就能看到当前项目的许愿进度。项目里没有 `.wish/` 时不显示；有愿望单时输入框下方出现一枚胶囊：标题、任务模式、阶段、切片进度（如 `2/5 片`）。点开是完整看板：当前卡在哪一句话、六步阶段条（问清愿望 → 定稿愿望单 → 开工授权 → 切片实现 → 最终评审 → 交付）、场景决定（已定 / 假设 / 待定）、纵向切片及其验收命令、前置依赖、最近一次证据、连续失败停手提醒、证据记录、决策留痕、评审结论和项目教训。只读，不能在这里替你选答案或授权。

- Host 新增只读接口 `GET /api/wish/board?sessionId=…`，按会话推出项目目录，只返回展示用数据，不带模型续做提示；看板每 2.5 秒在页面可见时重读一次 `.wish/`，切回窗口也会刷新。
- 新增文件：`client.js`（浏览器端，注册到 `conversation.composer.dock`）、`board.test.js`、`client.test.js`；`package.json` 增加 `./client` 导出与 `dsh.client` 声明，版本 0.7.0。
- 升级后需要重启 DSH，让 Host 路由和浏览器端模块重新加载。

### v0.6：修复评审状态漏洞，可选加评轴与按模式实战手册

修复上一版检视发现的全部问题并补回归测试：

1. **修订需求作废旧评审**：`wish open` 带同一 id 修订时清空 `reviews`；重新 `authorize` 时若所有切片已通过，直接回到 `done` 并提示按当前愿望单复核、重做三轴，不再卡在没有可开工切片的 `build`。
2. **原样重发切片不再误清评审**：只有新增或重开切片（状态变成 `todo`）才清空最终评审。
3. **坏教训文件留底并过滤**：`lessons.json` 解析失败时 `wish lesson` 先把坏文件改名为 `lessons.json.corrupt-<时间>` 再写新文件，不静默覆盖；数组里缺少字符串 `mistake`/`fix` 的坏条目在读取时跳过，不再让写入报错。
4. **澄清与草稿阶段也提醒项目教训**：`resumeHint` 在所有阶段都会带出项目教训提醒。
5. **文档数字修正**：pstack 实际提供 22 个 playbook。

新增能力：

6. **可选加评轴**：`wish review` 除核心三轴外接受 `adversarial`（对抗评审）、`security`（安全与权限）、`accessibility`（可访问性）、`performance`（性能）、`visual`（视觉还原）、`migration`（迁移完整性）。它们不是交付前置，不替代核心三轴；但任何轴记了 `issues` 同样清空其他轴并要求修完重跑，三轴都 pass 且没有任何轴留着 issues 才交付。
7. **`wish-flow` 升到 v6**：新增设计树压力测试协议（grilling / grill-me / grill-with-docs / ask-matt），以及按模式的实战手册——feature 的四维吞吐检查、bug 的复现与运行时/trace 取证、refactor 的行为契约、prototype 的逻辑/界面两条分支、perf 的冻结测量与爬坡、visual 的截图基线、docs 写作、长跑退出谓词、开 PR 与 babysit/shipping、盲测评测、worktree 清理。第 8 节能力地图保留。

### v0.5：任务模式、项目教训、交接单与两仓能力地图

1. **任务模式 `mode`**：`wish open` 可传 `mode`，默认 `feature`；可选 `bug` / `refactor` / `migration` / `prototype` / `investigation` / `perf` / `visual` / `docs`。模式写进愿望单，`authorize`、`tickets` 的开工提示与最终评审提示按模式给出侧重（如 bug 先复现、refactor 先钉行为、perf 先测基线、visual 以截图差异判定），不改变任何门禁。
2. **项目级教训 `wish lesson`**：把反复出现的错误转成结构约束——`mistake`（什么错反复出现）、`fix`（改了什么断言/测试/类型/lint/删除让它不再发生）、可选 `evidence`。只追加，存到 `<项目>/.wish/lessons.json`（最多 200 条）。之后每次 `wish status`/`resumeHint` 都提示先对照教训，写入 `WISH.md` 与交接单的"项目教训（防复发）"一节。
3. **交接单 `wish handoff`**：为当前愿望单生成 `.wish/<id>/HANDOFF.md`：目标、模式、接手先做什么、非目标、已拍板规则与假设、切片现状（含类型、阻塞与安全事实）、最近决策记录与证据、评审状态、项目教训、相关文件。暂停、换会话、交给别人时一份文件就够。
4. **`wish status` 更完整**：详情多返回 `mode` 与项目 `lessons`；不带 `id` 时列出全部愿望及项目教训。
5. **`wish-flow` 升到 v5**：把两仓能力按流程路由——分诊提问、调研理解、规格切分、写代码、修 bug、性能、迁移重构、验证、评审、留痕续做、交付运行、配置元技能，每格写清 matt / pstack 的技能名与在本流程的落点；补充一个人戴多顶帽子的角色纪律（产品、架构、实现、测试、评审、交付）、并行/竞标/对抗评审/长跑的派活规则，以及 pstack 全部 24 条原则的速查。
6. **没有照搬技能包**：不新增依赖，不捆绑几十份 `SKILL.md`；能落成状态机规则的写进代码，其余按需加载或按 `wish-flow` 做。装了 pstack 与 matt 技能包时可按名配合，没装也能走通。

### v0.4：类型化切片、三轴最终评审与复盘

1. **切片带类型与安全事实**：`wish tickets` 每片可传 `kind`（`feature` 功能 / `bug` 修缺陷 / `refactor` 重构 / `migration` 迁移 / `prototype` 原型，默认 `feature`）和 `safety`（≤400 字，写下这片改动所依赖的关键事实）。登记后返回的 `next` 按类型给出开工提示：修缺陷先复现并记失败证据，重构先记基线，迁移面向终态并同波删旧，原型用完即弃，功能先写失败检查。
2. **三轴最终评审**：全部切片通过后进入 `done`，`next` 提示按 `code-review` 做规格轴（对照愿望单）、规范轴（对照仓库约定）、影响范围轴（对照安全事实与调用方）评审，并用新动作 `wish review` 逐轴记录结论（`verdict`: `pass` / `issues`，必须写 `summary`）。三轴都 `pass` 才闭环交付。
3. **评审会被新证据作废**：记 `issues` 时清空其他轴的旧评审，只保留本条；修完后重跑检查、记附加 `evidence`，任何新的 `evidence` 都会清空全部旧评审，需要针对当前 diff 重新评。`wish status` 返回 `reviews` 与还缺哪几轴。
4. **复盘提示**：三轴通过后 `next` 提示交付并做 `retro` 复盘，把可自动化的经验落成断言、测试、类型或 lint 检查；`wish note` 的说明也提示同类错误两次以上要转成结构约束。
5. **`wish-flow` 升到 v4**：新增 `wait-what` 复述对齐、先删后加、把重复检查做成可重跑命令、`triage` 类型分诊、`to-questionnaire` 待确认清单、迁移同波删旧、复盘转自动检查；派活时必须带 `kind` / `safety` 并守卫上下文；常见走偏新增类型化开工、评审后改代码沿用旧评审、只做单轴。

### v0.3：愿望单更完整，推进有刹车

1. **愿望单带上用户故事与测试接缝**：`wish open` 可传 `stories`、`testing`（各最多 12 条、每条不超过 300 字），写进 `WISH.md` 的"用户故事""测试接缝与验收方式"两节，实现时优先在行为接缝上验证。
2. **关键取舍留痕**：`wish note`，动工后（`build` / `done`）才能用，必须写 `decision` 和 `why`，`evidence`、`result`、`ticketId` 可选；只追加不覆盖，同时刷新 `WISH.md` 的"实现决策记录"。
3. **同一片连续失败两次判为卡住**：`wish evidence` 记 `pass:false` 时返回 `stalled: true` 与 `consecutiveFailures`，提示停手核对共同前提、用 `wish note` 写下假设再验证；该切片暂不计入可开工前沿，通过一次即清零。`wish status` 的 `stalled` 列出卡住的切片。
4. **续做点**：`wish status` 和 `wish evidence` 的 `next` 按阶段给出下一步——还差哪些场景没定、等你说"开始做"、还没登记切片、现在能开工哪几片、哪片卡住了、全部通过后做三轴最终评审并复盘。
5. **`wish-flow` 升到 v3**：吸收 poteto-mode 的 feature / bug-fix / prototype / pause-safely / session-pickup、`show-me-your-work`、`attack-the-premise`、`fix-root-causes`、`prove-it-works`、`test-behavior-not-implementation`、`encode-lessons-in-structure`、`boundary-discipline`，以及 matt 的 `code-review`、`diagnosing-bugs`、`domain-modeling`、`grilling`、`research`、`retro`、`implement-spec` 等技能的思想；技能名只作为可选配合，没装也能按内置结构走。
6. **仍然没有照搬技能包**：不塞几十个 `SKILL.md`，不新增依赖，只把能落成状态机规则的写进代码，其余写进按需加载的 `wish-flow`。停手、评审、复盘是提示与状态提醒，不是强制拦截。

## 用法

直接对模型说愿望即可，例如"我想做个订阅收银台，能收钱就行"。模型会：

1. `wish open`：先分诊任务模式（`feature` / `bug` / `refactor` / `migration` / `prototype` / `investigation` / `perf` / `visual` / `docs`，默认 `feature`），复述目标，给出候选做法和场景选择题；你每答一题它就记一条规则。可同时给出用户故事和打算在哪一层测试。
2. `wish ready`：把所有拍板的规则、暂按的建议写成 `<项目>/.wish/<id>/WISH.md` 给你确认。
3. 你说"开始做"后 `wish authorize`，再按切片实现：先登记带 `blockedBy`、`kind`、`safety` 的纵向切片，一次只做一片可开工的；每片先写会失败的检查，跑完把真实输出记进 `wish evidence`；关键取舍用 `wish note` 记下。
4. 同一片连续失败两次时工具会提醒停手；全部切片通过后自动 `done`，`next` 提示做三轴最终评审与复盘，用 `wish review` 逐轴记录；评审发现问题就修完重跑检查、记新证据、重新评。
5. 三轴都 `pass` 后交付。复盘时反复出现的问题用 `wish lesson` 记成项目级约束；要暂停或换人，`wish handoff` 写一份交接单。

续做：对模型说"继续上次的愿望"，它用 `wish status` 从磁盘读回，并拿到 `next` 续做点、`available` 可开工切片、`stalled` 卡住切片、已有决策记录与最终评审进度。改需求：模型用 `wish open` 带同一 `id` 修订，仍有效的旧决定保留，旧授权作废。

## 安装

包是纯 host 插件，`cordis.patch.yml` 插入一行 `id: wish, name: dsh-wish`。本机源码在 `~/.dsh/plugins/dsh-wish`，`~/.dsh/profiles/desktop/package.json` 里以 `"dsh-wish": "file:../../plugins/dsh-wish"` 引用，改源码后无需重装。换机器时在插件管理 **Plugins → Add plugin** 选本目录，或调用 `plugin_manager install_bundle` 指向本目录。

## 数据

- `<项目>/.wish/<id>/wish.json`：状态（决定、假设、用户故事、测试接缝、切片及其 `blockedBy`/`kind`/`safety`/状态、证据、授权时间、决策记录 `notes`、最终评审 `reviews`）。
- `<项目>/.wish/<id>/WISH.md`：人看的愿望单，`ready` 时写入，登记切片/记证据/记决策/记评审/完成/重开时刷新。
- `<项目>/.wish/<id>/HANDOFF.md`：按需生成的交接单。
- `<项目>/.wish/lessons.json`：项目级教训，跨愿望单共享，最多 200 条。
- 不联网，不写项目外目录。

## 限制（请知悉）

- **"选择 ≠ 授权"靠提示和状态机约束，不是权限系统**：模型若无视规则自行调用 `authorize`，插件无法验证你是否真的说过"开始做"（只记录当时的对话位置和时间）。`evidence` 同理，记录的是模型报告的真实输出，不是插件亲自重跑命令。
- `blockedBy`、`stalled`、`review` 只影响工具层的证据登记、可开工前沿与闭环状态；模型仍可能先改代码再补前置、无视停手提示继续叠补丁、或评审后改代码却沿用旧结论。检查是否真跑过、是否真的停下来核对前提、评审是否针对当前 diff，仍靠 `wish-flow` 与人工验收。
- 三轴评审、复盘、子代理派活、一轮最多两题都是打法约定，代码只保证状态与提示；`wish review` 要求 `done` 阶段并填写 verdict 与 summary，不校验评审是否真实发生；`issues` 只清空其他轴，不会自动把已完成的切片改回未完成。
- `kind` 只决定开工提示与展示，不改变门禁；`safety` 只是记录的关键事实，不做自动影响分析。
- `mode` 与 `kind` 一样只影响提示与展示，不改变门禁；`wish lesson` 只校验必填与长度，不校验这个错误是否真的复发、结构约束是否真的落地；`wish handoff` 只是把当前状态渲染成 Markdown，不保证接手者照做。
- 一个人的团队纪律（角色帽子、并行/竞标/对抗评审/长跑边界、形态化验证）全部写在 `wish-flow` 里，是打法约定，代码不强制；`wish-flow` 里的技能名按需加载，仓库未安装对应技能时按正文做。
- `wish-flow` 里的 poteto-mode、to-spec、to-tickets、tdd、code-review、handoff、retro 等是可选配合的方法名，不依赖它们一定可加载；pstack 子代理只有在其插件启用时可用，否则退回自己按切片做。
- 低风险场景（risk 0）不弹卡，按 `options[0]` 记为默认并在愿望单里标为"暂按建议"。
- 已验证：39 项自检通过（`node --test core.test.js index.test.js`），覆盖完整许愿流程、blockedBy 门禁与重开、用户故事与测试接缝、决策留痕、连续失败提醒与续做点、kind/safety 与三轴评审闭环、mode 提示、项目教训写入与续做提示、交接单生成、修订需求清空旧评审、重新授权保持 done、原样重发切片保留评审、坏教训文件留底与过滤、可选加评轴。未验证：在真实会话里由模型发起并等你点选卡片的整轮交互、本机运行时热更新后新提示与新技能正文的生效情况，以及真实项目里从许愿到交付的成品质量。

## 目录结构

```text
dsh-wish/
├─ index.js                 Cordis 入口（薄层，再导出 lib/index.js）
├─ client.js                浏览器端入口（许个愿、许愿条、看板）
├─ lib/
│  ├─ index.js              注册提示、技能、wish 工具；弹卡与动作分发
│  ├─ core.js               纯状态逻辑与愿望单渲染
│  ├─ store.js              .wish/ 原子读写
│  ├─ floor.js              质量线守护、closeout、debt
│  ├─ skill-files.js        读取 skills/*/SKILL.md 的零依赖加载器
│  ├─ acceptance.js         验收条目的机械检查（反例/可观测对象/EARS/状态覆盖）
│  ├─ visual/server.cjs     视觉伴侣本地服务
│  └─ diagnose/scan.cjs     DSH 会话扫描器
├─ skills/                  6 个技能，各自 SKILL.md（YAML frontmatter + 正文）
│  ├─ wish-flow/            许愿式实现完整打法
│  ├─ wish-acceptance/      验收条目写法与 EARS 句式（配 wish lint）
│  ├─ wish-design/          界面设计规范与审计
│  ├─ wish-visual/          视觉伴侣
│  ├─ wish-diagnose/        会话诊断
│  └─ wish-comments/        注释与过程清理标准（含 references/comment-library/）
├─ locale/                  zh.json / en.json
├─ test/                    10 个测试文件（node --test test/*.test.js）
├─ package.json  cordis.patch.yml  icon.svg
└─ README.md  LICENSE  THIRD-PARTY-NOTICES.md  .gitignore
```

## 开发

```bash
npm test
# 或只跑某几组：
node --test test/core.test.js test/structure.test.js
```

- `lib/core.js`：纯状态逻辑（校验、风险×熵排题、决定/假设、切片依赖/类型/安全事实与重开、证据门禁、决策记录、卡住判定、续做提示、三轴评审状态、愿望单渲染）。
- `lib/store.js`：`.wish/` 原子读写。
- `lib/index.js`：注册提示、技能、`wish` 工具；弹卡与动作分发。
- `lib/floor.js`：质量线守护、closeout 清点与技术债台账。
- `lib/skill-files.js` 与 `skills/*/SKILL.md`：技能正文是 Markdown 文件，改完无需动 JS。
- `lib/acceptance.js`：验收条目的机械检查（`wish lint` 与 ready/authorize 门禁共用）。
- `lib/visual/server.cjs`、`lib/diagnose/scan.cjs`：两个同伴技能用到的零依赖 Node 工具。
- `test/`：`structure.test.js` 校验目录、清单版本、SKILL.md 元数据与引用；其余覆盖状态机、路由、客户端与工具。
