# 接口、协议与数据定义语言

加载条件：`.graphql` `.gql` `.proto` `.json` `.jsonc` `.json5` 与 OpenAPI、JSON Schema 文件。来源见文末。

总原则：这些语言里注释分两层。给人看的注释可以按通用规则处理；被工具读取的正式描述（description）属于 API 语义，会出现在内省结果、生成代码与文档站里，只能按文档标准整块改写，不能当普通注释清理。

## GraphQL

### Q1 描述（承重）

```graphql
"""
⟨A human-readable summary of this type.⟩

⟨Longer description.⟩
"""
type ⟨Invoice⟩ {
  """⟨Total amount in minor units. Never negative.⟩"""
  total: Int!
}
```

`"""..."""` 是 schema 的正式文档，通过 introspection 暴露，客户端代码生成器会带进生成代码。描述可以出现在 schema、type、field、argument、enum value、directive 上。

### Q2 行注释与弃用

```graphql
# ⟨note for maintainers⟩
⟨definition⟩
```

`#` 注释只说给人听，可以按通用规则清理；`"""` 描述不行。弃用是指令而不是注释：`@deprecated(reason: "⟨Use ⟨newField⟩ instead.⟩")`，承重。

## Protocol Buffers

### Q3 消息与字段

```proto
// Invoice represents a billed order.
//
// Amounts are minor units to avoid float rounding.
message ⟨Invoice⟩ {
  // Total in minor units. Never negative; -1 means unknown (legacy rows).
  int64 total = 1;
}
```

`//` 与 `/* */` 都可用；样式指南要求 file、message、field、enum、service、rpc 都有注释。前置注释会被部分 protoc 插件转成目标语言的文档注释，protoc-gen-doc 与 buf 等文档工具直接读取，按文档标准整块写。弃用是选项：`deprecated = true`。

## JSON 家族

### Q4 严格 JSON 没有注释

`.json` 里出现 `//` 或 `/* */` 是解析风险。先确认解析器接受（VS Code 配置、tsconfig 等实际是 JSONC），否则上报，不清理也不补写，注释在这里可能是坏数据。

### Q5 JSONC / JSON5

`//` 与 `/* */` 都可用，注释解释为什么是这个值，保守保留。

### Q6 JSON Schema

```json
{
  "$comment": "⟨Why this constraint exists.⟩",
  "description": "⟨User-facing description; shown by generators and editors.⟩"
}
```

`$comment` 是规范关键字，供维护者注记；`title` 与 `description` 是文档面，改写等同文档变更。弃用写 `"deprecated": true`（2020-12）。

## OpenAPI / AsyncAPI

文档职责由 `description` 与 `summary` 字段承担，不是注释。字段里出现流程残留按文档改写处理，字段本身保留；弃用用 `deprecated: true`。

## 来源

spec.graphql.org 的 Descriptions 与 @deprecated；protobuf.dev 的样式指南与语言指南；JSON Schema Specification 的 `$comment`、`description`、`deprecated`；OpenAPI Specification。
