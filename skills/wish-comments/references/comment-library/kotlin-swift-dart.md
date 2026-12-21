# Kotlin / Swift / Dart

加载条件：`.kt` `.kts` `.swift` `.dart`。来源见文末。

## Kotlin

### 语法

文档注释是 KDoc `/** */`，内容是 Markdown，由 Dokka 渲染；行注释 `//`。KDoc 沿用 Javadoc 的 block tag 习惯，但正文是 Markdown 而不是 HTML。

### K1 KDoc 函数

```kotlin
/**
 * ⟨Validates the user request before it reaches the handler.⟩
 *
 * ⟨Longer description: contracts, thread-safety, cross-references.⟩
 *
 * @param ⟨request⟩ ⟨the request to validate⟩
 * @return ⟨the validation result, never null⟩
 * @throws ⟨ValidationException⟩ ⟨if the request is malformed⟩
 */
fun ⟨validate⟩(⟨request⟩: ⟨Request⟩): ⟨Result⟩
```

标准标签：`@param`、`@return`、`@throws`、`@constructor`、`@property ⟨name⟩`、`@receiver`、`@sample ⟨path.to.function⟩`、`@see`、`@since`。链接写 `[⟨Foo⟩]`、`[⟨Foo⟩.⟨bar⟩]`，外链写 `[⟨text⟩](⟨url⟩)`。`@suppress` 让 Dokka 排除该声明，改了等于改文档可见性，承重。

### K2 类与属性

```kotlin
/**
 * ⟨A queue that supports atomic drain of all pending items.⟩
 *
 * ⟨Concurrency contract: safe for concurrent use.⟩
 */
class ⟨DrainableQueue⟩ {
    /**
     * ⟨Current number of buffered elements. Never negative.⟩
     */
    val ⟨size⟩: Int
}
```

### K3 弃用与抑制（用注解）

```kotlin
@Deprecated("⟨Use ⟨newFunc⟩ instead.⟩", ReplaceWith("⟨newFunc⟩(⟨...⟩)"))
@Suppress("⟨WARNING_NAME⟩")
```

注释里可以写原因与迁移注意事项，但弃用标记本身必须是注解；只有注释没有注解，按缺弃用标记处理。

## Swift

### 语法

文档注释 `///`（首选）或 `/** */`，由 Xcode Quick Help 渲染，支持 Markdown；行注释 `//`。

### S1 函数

```swift
/// Parses ⟨a date string into a Date⟩.
///
/// - Parameters:
///   - ⟨input⟩: ⟨The raw string. Must be UTF-8.⟩
///   - ⟨format⟩: ⟨The expected format.⟩
/// - Returns: ⟨The parsed date, or nil when the string doesn't match.⟩
/// - Throws: ⟨ParseError⟩ ⟨when the format is unknown⟩
func ⟨parse⟩(⟨input⟩: String, ⟨format⟩: String) throws -> Date?
```

单参数可写 `- Parameter ⟨input⟩: ⟨desc⟩`；没有异常或返回值就不写对应行。Quick Help 的字段标签包括 Parameter(s)、Returns、Throws、Precondition、Invariant、Complexity、Postcondition、Important、Note、Warning、SeeAlso、Tag。

### S2 类型与属性

```swift
/// ⟨A thread-safe in-memory cache.⟩
///
/// ⟨Eviction policy and concurrency contract.⟩
final class ⟨Cache⟩ {
    /// ⟨Maximum number of entries; must be positive.⟩
    let ⟨capacity⟩: Int
}
```

行首 `⟨Word⟩:` 形态会被渲染成 callout，普通散文不要写成这种形状。

## Dart

### 语法

文档注释 `///`（Effective Dart 要求），dartdoc 渲染 Markdown；行注释 `//`。

### D1 函数与类

```dart
/// Splits [⟨input⟩] into tokens.
///
/// ⟨Longer description. References: [⟨Token⟩], [⟨tokenizeMany⟩].⟩
List<String> ⟨tokenize⟩(String ⟨input⟩) {}
```

首段是概览，句号结尾；用 `[⟨symbol⟩]` 生成链接；代码块标注 `dart`。不写 This function，不复述签名。

## 任务标记

三种语言都没有统一的官方 TODO 格式，沿用 Google 系：`// TODO: ⟨bug/link⟩ - ⟨what⟩`。

## 承重注释与指令

| 写法 | 作用 |
| --- | --- |
| `@suppress`（KDoc） | Dokka 排除声明 |
| `@Deprecated`、`@Suppress`、`@file:Suppress`（Kotlin） | 注解，不动 |
| `// swiftlint:disable[:next] ⟨rule⟩` … `// swiftlint:enable ⟨rule⟩` | SwiftLint 抑制 |
| `// swiftformat:disable:next ⟨rule⟩` | SwiftFormat 抑制 |
| `// ktlint-disable ⟨rule⟩` … enable | ktlint 抑制 |
| `// ignore: ⟨lint⟩`、`// ignore_for_file: ⟨lint⟩` | Dart 分析器抑制，后者须在文件头 |
| `// dart format off` / `on` | dart_style 格式化岛 |
| doc comment 里的代码块 | 与文档一体，整块改写不删示例 |

## 工具约束

ktlint、detekt、SwiftLint、dart analyzer 的注释相关规则要过。Dokka 与 dartdoc 会解析 `[⟨symbol⟩]`，指向不存在的符号会告警，链接照抄声明名。

## 来源

kotlinlang.org 的 Kotlin Doc；Apple 的 Markup Formatting Reference；dart.dev 的 Effective Dart: Documentation；SwiftLint、SwiftFormat、ktlint、dart analyzer 官方文档。
