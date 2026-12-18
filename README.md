# dsh-wish · 许愿式实现

用户说人话，AI 负责把它变成能验收的实物。把 [DSH-Parallax](https://github.com/misakadengdeng/DSH-Parallax) 的"用具体场景问清愿望"，接上 matt-pocock-skills 的"规格 → 纵向切片 → 先写失败的检查"，再用 pstack 的"最小改动、实证收尾"落地。

## 三条来源各拿了什么

| 来源 | 拿来的东西 | 在插件里是什么 |
| --- | --- | --- |
| Parallax | 候选方案 × 具体场景选择题；按风险 × 方案分歧（熵）排序，一次只弹一张卡；用户自己写的补充优先；拿不准记为假设 | `wish open / next`，答案由工具直接向用户弹卡并记下，不靠模型转述 |
| matt-pocock-skills | 需求先成单（spec）再切片（tickets）；每片端到端可验收、标依赖 | `wish draft / ready` 写 `WISH.md`；`wish tickets` 登记纵向切片，每片必须带可执行的 `check` |
| pstack | 先复述目标、最小改动；先证明再声称（show-me-your-work）；独立活可派子代理 | `wish evidence` 记录真实命令与输出，全部切片通过才自动 `done`；`wish-flow` 打法说明何时派 `pstack_subagent` |

## 用法

直接对模型说愿望即可，例如"我想做个订阅收银台，能收钱就行"。模型会：

1. `wish open`：复述目标，给出候选做法和场景选择题；你每答一题它就记一条规则。
2. `wish ready`：把所有拍板的规则、暂按的建议写成 `<项目>/.wish/<id>/WISH.md` 给你确认。
3. 你说"开始做"后 `wish authorize`，再按切片实现，每片先写会失败的检查，跑完把真实输出记进 `wish evidence`。
4. 全部切片通过自动 `done`，`WISH.md` 里带上每片的检查与证据。

续做：对模型说"继续上次的愿望"，它用 `wish status` 从磁盘读回。改需求：模型用 `wish open` 带同一 `id` 修订，仍有效的旧决定保留，旧授权作废。

## 安装

包是纯 host 插件，`cordis.patch.yml` 插入一行 `id: wish, name: dsh-wish`。本机已装为链接：`~/.dsh/profiles/desktop/package.json` 里是 `"dsh-wish": "link:D:/wyz_test/default-workspace/dsh-wish"`，改源码后无需重装。换机器时在插件管理 **Plugins → Add plugin** 选本目录，或调用 `plugin_manager install_bundle` 指向本目录。

## 数据

- `<项目>/.wish/<id>/wish.json`：状态（决定、假设、切片、证据、授权时间）。
- `<项目>/.wish/<id>/WISH.md`：人看的愿望单，`ready` 时写入，登记切片/记证据/完成时刷新。
- 不联网，不写项目外目录。

## 限制（请知悉）

- **"选择 ≠ 授权"靠提示和状态机约束，不是权限系统**：模型若无视规则自行调用 `authorize`，插件无法验证你是否真的说过"开始做"（只记录当时的对话位置和时间）。`evidence` 同理，记录的是模型报告的真实输出，不是插件亲自重跑命令。
- `wish-flow` 里的 to-spec / to-tickets / tdd 是方法名，不依赖它们一定可加载；pstack 子代理只有在其插件启用时可用，否则退回自己按切片做。
- 一次只问一题、一轮最多两题是打法约定，代码只保证"每次 `open/next` 至多弹一张卡"。
- 低风险场景（risk 0）不弹卡，按 `options[0]` 记为默认并在愿望单里标为"暂按建议"。
- 已验证：17 项自检通过（含假 ctx 的完整流程：弹卡→记规则→定稿→授权→切片→证据→自动完成）；装进本机后常驻提示已注入、`wish-flow` 已出现在技能目录。未验证：在真实会话里由模型发起并等你点选卡片的整轮交互，以及真实项目里从许愿到交付的成品质量。

## 开发

```bash
node --test core.test.js index.test.js
```

- `core.js`：纯状态逻辑（校验、风险×熵排题、决定/假设、切片与证据、愿望单渲染）。
- `store.js`：`.wish/` 原子读写。
- `index.js`：注册提示、技能、`wish` 工具；弹卡与动作分发。
- `skill.js`：`wish-flow` 打法正文。
