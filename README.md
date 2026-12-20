# dsh-wish · 许愿式实现

用户说人话，AI 负责把它变成能验收的实物。把 [DSH-Parallax](https://github.com/misakadengdeng/DSH-Parallax) 的"用具体场景问清愿望"，接上 [mattpocock/skills](https://github.com/mattpocock/skills) 的"规格 → 纵向切片 → 先写失败的检查 → 三轴评审"，再用 [pstack](https://github.com/backnotprop/pstack) 的"最小改动、实证收尾、不拿能自己验证的事烦用户、失败两次就回头查前提"落地。

## 三个来源各拿了什么

| 来源 | 拿来的东西 | 在插件里是什么 |
| --- | --- | --- |
| Parallax | 候选方案 × 具体场景选择题；按风险 × 方案分歧排序，一次只弹一张卡；用户自己写的补充优先；拿不准记为假设 | `wish open / next`，答案由工具直接向用户弹卡并记下 |
| mattpocock/skills | `ask-matt` / `grilling` / `grill-me` / `grill-with-docs` 的压力测试与文档产出；`to-spec` / `to-tickets` / `to-questionnaire` / `triage`；`tdd` / `implement` / `implement-spec` / `prototype`；`code-review` 的规格、规范与影响范围；`diagnosing-bugs` 的复现、二分假设与根因；`handoff` 交接；`retro` 复盘；`wait-what` / `teach` / `domain-modeling` / `wayfinder` / `wizard` / `pr` / `writing-*` | `wish ready` 写 `WISH.md`；`wish tickets` 支持 `blockedBy`、`kind`、`safety`；`wish evidence` 记真实命令与输出；`wish review` 逐轴记评审；`wish handoff` 写交接单；`wish lesson` 记复盘教训；`wish status` 返回续做点 |
| pstack / poteto-mode 等 | 22 个剧本按任务类型分流（feature、bug-fix、refactoring、perf-issue、investigation、prototype、visual-parity、autonomous-run、pause-safely、session-pickup 等）；24 条原则（先删后加、数据形状优先、证明它有效、解释数字、失败两次核对前提、把教训落成结构等）；`correct` / `reflect` / `show-me-your-work` / `blast-radius` / `interrogate` / `arena` / `swarm` / `benchmark-checklist` / `create-verification-skill` 等配合技能 | `wish open` 的 `mode` 与按模式给出的开工/评审提示；`wish note` 只追加决策记录；`wish lesson` 项目级 `.wish/lessons.json`；`wish handoff` 写 `HANDOFF.md`；`blockedBy` 与 `stalled` 门禁；`wish-flow` v6 的完整能力路由表与按模式实战手册 |

## 版本变更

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

## 开发

```bash
node --test core.test.js index.test.js
```

- `core.js`：纯状态逻辑（校验、风险×熵排题、决定/假设、切片依赖/类型/安全事实与重开、证据门禁、决策记录、卡住判定、续做提示、三轴评审状态、愿望单渲染）。
- `store.js`：`.wish/` 原子读写。
- `index.js`：注册提示、技能、`wish` 工具；弹卡与动作分发。
- `skill.js`：`wish-flow` v6 打法正文（含两仓能力地图与按模式实战手册）。
