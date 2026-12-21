# Java / C#

加载条件：`.java` 或 `.cs`。来源见文末。

## Java

### 语法

传统 Javadoc 是 `/** */`；JDK 23+ 支持 Markdown Javadoc `///`，同一仓库保持一种。行内注释 `//`。

### JC1 传统 Javadoc

```java
/**
 * ⟨Multiple lines of Javadoc text are written here,
 * wrapped normally...⟩
 */
public ⟨int⟩ ⟨method⟩(⟨String p1⟩) { ... }
```

整体能放进一行且没有 block tag 时，可写单行 `/** ⟨Short text.⟩ */`。

### JC2 Markdown Javadoc（JDK 23+）

```java
/// ⟨Javadoc text is written here,
/// wrapped normally...⟩
public ⟨int⟩ ⟨method⟩(⟨String p1⟩) { ... }
```

段落用空行分隔，tag 续行缩进两空格。

### JC3 完整方法模板（block tag 顺序固定）

```java
/**
 * ⟨Summary fragment: a noun or verb phrase, capitalized and punctuated
 * as a sentence.⟩
 *
 * ⟨Longer description.⟩
 *
 * @param ⟨p1⟩ ⟨description⟩
 * @return ⟨description⟩
 * @throws ⟨Exception⟩ ⟨when⟩
 * @deprecated ⟨use ⟨replacement⟩ instead⟩
 */
```

顺序是 `@param` → `@return` → `@throws` → `@deprecated`，四类描述都不许为空。`@return the customer ID` 是官方反例，写 `Returns the customer ID.`。每个可见类与成员至少有 Javadoc；`getFoo()` 这类显而易见的成员可豁免，覆写方法只写特有的信息。

### JC6 包文档、内联标签与转义

包文档写在 `package-info.java`：

```java
/**
 * ⟨Provides ⟨...⟩ for ⟨domain⟩. Not thread-safe unless noted.⟩
 */
package com.example.⟨pkg⟩;
```

正文是 HTML：`<`、`>`、`&` 必须写成 `&lt;`、`&gt;`、`&amp;`。代码与标识符用 `{@code ⟨literal⟩}` 包住，交叉链接用 `{@link ⟨Class#member⟩}`，还有 `{@literal}`、`{@value}`、`@since`、`@see`。`@author` 是否保留跟随仓库现状。

### JC4 TODO

```java
// TODO: ⟨crbug.com/12345678⟩ - ⟨Remove this after the 2047q4 compatibility window expires.⟩
```

用可追踪的 bug 编号或链接，不用 `// TODO: @yourusername - ...` 这类只有人名的形式。

### Java 承重

文件头的 license boilerplate 禁删；Google Style 新文件一般不加 author line，是否删除 author line 跟随仓库现状。`@SuppressWarnings` 是注解，不动。

## C#

### 语法

XML 文档注释 `///`，编译器校验：XML 必须良构，`<param name="...">` 必须与签名匹配并覆盖全部参数，`cref` 必须存在，错配会产生编译告警。重写时参数名照抄签名。

### JC5 方法 / 类型

```csharp
/// <summary>
/// ⟨Complete sentences ending with full stops.⟩
/// </summary>
/// <param name="⟨p1⟩">⟨description⟩</param>
/// <returns>⟨description⟩</returns>
/// <exception cref="⟨ExceptionType⟩">⟨when⟩</exception>
public ⟨...⟩ ⟨Method⟩(⟨...⟩) { ... }
```

`<summary>` 是最低要求，官方建议文档化所有公开可见类型与成员。`<remarks>` 写细节，`<example>` 与 `<code>` 给示例，`<see cref/href>` 与 `<seealso>` 做链接，`<paramref name="...">` 引用参数，泛型用 `<typeparam name="⟨T⟩">`。角括号写 `&lt;`、`&gt;`。继承文档用 `<inheritdoc />`，不复制父类文本。

行内注释 `// ⟨sentence⟩`；TODO 用 `// TODO: ⟨bug/link⟩ - ⟨what⟩`。

### C# 承重

`#region` / `#endregion` 是预处理指令，默认保留；`[SuppressMessage(...)]` 是特性，不动。

## 来源

google.github.io/styleguide/javaguide.html §7 与 §4.8.6.2；docs.oracle.com 的 Javadoc 指南；learn.microsoft.com 的 C# XML 文档推荐标签。
