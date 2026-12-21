# 注释：写什么、怎么写

注释是给人看的约束说明，不是执行过程的记录。这份标准与 `wishcoding-handoff` 的清理规则配套：那边管删、改、留的判定与幂等验收，这里管写与改的形态。

范本形态参考 `somnifex/RepoMeld.skills` 的 `references/comment-library/`（MIT），语言约定转引自各语言官方风格指南。

## 先判要不要写

缺注释本身不是问题。只有五种情况补注释。

- [ ] 公开或导出 API 缺文档注释，库代码默认要求，应用与脚本跟随仓库惯例。公开性拿不准时按目录语义判断（`include/`、`public/`、`pkg/`、导出关键字），仍拿不准就上报
- [ ] 非显然约束、不变量、哨兵值无解释，例如 `-1` 表示未知
- [ ] 活跃 workaround 缺上游 issue 链接与解除条件
- [ ] 抑制指令缺 reason，而该语言支持写 reason
- [ ] 公开弃用缺弃用标记

其余不补：复述签名、私有实现细节、生成或 vendored 代码的文档、投机性「将来可能有用」的便签。

## 写什么

耐久知识九类：业务规则、协议与互操作约束、安全推理、兼容性 workaround、性能取舍、顺序与幂等要求、运维注意事项、对常见模式的有意偏离、「为什么不是更简单的写法」的取舍理由。

workaround 带两个槽，缺一个就等于留下一句无法兑现的话。

```
# Work around ⟨upstream bug⟩ ⟨URL⟩. Remove when ⟨condition⟩.
# 绕过 ⟨上游缺陷⟩⟨链接⟩，⟨解除条件⟩到了就删。
```

不写过程。阶段编号、任务叙事（「接下来我们需要」）、步骤旁白、只复述下一行代码的解释、教程式 docstring、变更日志与署名日期、注释掉的代码，都不进注释。版本控制承担历史。

## 怎么写

**先选模板，再填槽。** 新增与改写都从下面「语言模板」挑一个，填 `⟨...⟩` 槽位，结构、标点、缩进、标签顺序照模板，不即兴发明风格。仓库已有主导风格时用仓库风格，模板让位。

**整块改写，不做逐词修补。** 单位是一个逻辑注释单元：同一个声明上方的完整注释块，或同一条语句上下的连续行注释。半新半旧的混合块比旧的更糟。

**事实指认。** 每个槽位的事实都要能在代码里指出：参数与返回值照签名抄，约束取自代码行为或上下文证据，链接确实存在。指认不出来的事实删掉或上报，不填「待补充」这类占位。

**过时的注释比没有注释更糟。** 代码改了，注释跟着改或删，不修补。同一单元上出现矛盾注释，以代码实际行为为准合并；两句都无法从代码证实时上报，不猜。

## 语言模板

范本按语言拆成独立文件，收在 [`comment-library/`](comment-library/index.md)。先查索引表选文件，通常只加载项目实际用到的一到三个。

- [python.md](comment-library/python.md)、[javascript-typescript.md](comment-library/javascript-typescript.md)、[go.md](comment-library/go.md)、[rust.md](comment-library/rust.md)
- [java-csharp.md](comment-library/java-csharp.md)、[c-cpp.md](comment-library/c-cpp.md)、[kotlin-swift-dart.md](comment-library/kotlin-swift-dart.md)
- [shell-dynamic.md](comment-library/shell-dynamic.md)、[markup-config.md](comment-library/markup-config.md)、[schema-protocol.md](comment-library/schema-protocol.md)、[build-infra.md](comment-library/build-infra.md)

每份都有文档注释、why 型行内、workaround、任务标记与抑制指令的模板。没有对应文件时照仓库既有文件写，不自创风格。

注释语言跟随仓库，没有一致语言时按 PEP 8 用英语。行宽跟随 formatter（black、ruff、prettier、gofmt、rustfmt、clang-format），超限只折行不改结构。同一文件已有同种注释时沿用其风格，新写的注释也一样。

## 承重注释不动

许可证与版权头、生成文件标记、构建与编译指令、抑制指令、可执行文档（doctest、doc test）、运行时魔法注释（shebang、`# frozen_string_literal`）、fallthrough、运行前置条件、`#region`。删了它们 lint 会重报、构建行为会变、测试会消失。疑似失效也上报，不自动删。

## 改写配方

| 现象 | 处理 |
| --- | --- |
| 里程碑标签加理由 | 去掉编号与叙事，留下约束与上游理由 |
| 步骤旁白 | 整块删除；公开 API 缺文档时改补模板化文档注释 |
| 教程式 docstring | 无额外信息就删，有信息压成一行；判断标准是删了会不会丢签名之外的信息 |
| 注释掉的代码 | 删掉，历史在版本控制里；夹在其中的耐久说明单独留下 |
| 变更日志与署名日期 | 删掉；关键 bug 编号并进文档注释的引用槽 |
| 中英混杂描述同一件事 | 选定一种语言合并成一个块，不留混合块 |
| 抑制指令缺 reason | 补 reason；推断不出就上报 |
| 空洞文档注释 | 按代码事实重写整个摘要；写不出就上报，不写废话 |
| 陈旧或已完成的 TODO | 先判完成度：未完成的原样保留并进「未处理」清单，已完成且代码证实就删，属于历史理由则转成耐久注释；判不定就上报 |
| 同一单元的矛盾注释 | 以代码为准合并；无法判定就上报 |

## 验收

- [ ] 同一套规则跑第二遍零 diff
- [ ] 只改注释行，未改任何代码行
- [ ] 没有引入新的过程元数据
- [ ] 每条补充的事实都能在代码里指认
- [ ] 与同文件既有风格一致
- [ ] 注释改动单独成批，不与功能改动混在同一份 diff

清理与风险分级见 `wishcoding-handoff`，文档的声明绑定见 `wishcoding-prove`。
