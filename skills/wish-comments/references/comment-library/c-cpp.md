# C / C++

加载条件：`.c` `.cc` `.cpp` `.h` `.hpp`。来源见文末。

## 语法

`//` 与 `/* */` 都可以，Google C++ 只要求一致；Linux kernel 只用 `/* */`。跟随仓库或模块的既有风格，不引入第二种。

## 文档注释

### CC1 Doxygen（仓库已启用时）

```cpp
/**
 * ⟨Brief description (first sentence).⟩
 *
 * ⟨Detailed description.⟩
 *
 * @param ⟨a⟩ ⟨an integer argument.⟩
 * @return ⟨The test results⟩
 */
⟨ret⟩ ⟨f⟩(⟨...⟩);
```

等价风格跟随仓库现状：`/*! ... */`（Qt）、`///`（C++）、`//!`（成员）；Javadoc 风格用 `@param`，Qt 风格用 `\param`。成员后置注释写 `int ⟨var⟩; ///< ⟨description⟩`。开启 `JAVADOC_AUTOBRIEF` 时首句就是 brief。不在新注释里混用仓库未使用的命令集。

### CC2 类注释（Google C++ 示例）

```cpp
// Iterates over the contents of a ⟨GargantuanTable⟩.
// Example:
//    std::unique_ptr<⟨GargantuanTableIterator⟩> iter = ⟨table⟩->NewIterator();
class ⟨GargantuanTableIterator⟩ { ... };
```

写用途、最小用法示例、同步与多线程假设。接口注释讲用法，实现文件注释讲操作。

### CC3 函数声明

```cpp
// Returns an iterator for this table, positioned at the first entry
// lexically greater than or equal to `start_word`. If there is no
// such entry, returns a null pointer.
std::unique_ptr<Iterator> GetIterator(absl::string_view start_word) const;
```

隐含主语是 This function，动词短语开头（Opens the file，不是 Open the file）。写清输入输出、指针能否为空、输出参数的状态语义、性能影响、是否保留引用。简单 accessor 可豁免，`.cc` 里的私有函数不豁免。

### CC4 变量（哨兵值）

```cpp
// Used to bounds-check table accesses. -1 means
// that we don't yet know how many entries the table has.
int num_total_entries_;
```

类型与名字已自解释的不写；全局变量都应有注释。

### CC5 文件头

license boilerplate 必须保留。多抽象集合的文件可加文件级概述，单个抽象的细节写在抽象旁边。

### CC6 弃用与 TODO（按优先序）

```cpp
// DEPRECATED: ⟨use ⟨X⟩ instead⟩
// TODO: ⟨bug 12345678⟩ - ⟨Remove this after the 2047q4 compatibility window expires.⟩
// TODO: ⟨example.com/my-design-doc⟩ - ⟨what⟩
// TODO(⟨bug 12345678⟩): ⟨what⟩
```

带时间要求的 TODO 写明确日期或明确事件，例如 Fix by November 2005、Remove this code when all clients can handle XML responses。人名形式放在最后，仅在无追踪号可挂时用。

## 行内注释

```cpp
// Process "element" unless it was already processed.
if (std::find(v.begin(), v.end(), element) != v.end()) {
  Process(element);
}
```

官方反例是 `// Find the element in the vector.`，复述代码。自描述代码不需要注释，注释提供更高层的为什么。

## Kernel 风格（仓库是 kernel 风格时）

```c
/*
 * This is the preferred style for multi-line
 * comments in the Linux kernel source code.
 */
```

官方原文要求不要用注释解释代码怎么工作，把代码写到显然。注释讲做什么与为什么，放在函数头。数据结构重点注释，API 函数用 kernel-doc，不复述签名。

### CC7 kernel-doc

```c
/**
 * ⟨func_name⟩() - ⟨Brief description of function.⟩
 * @⟨arg1⟩: ⟨description of arg1⟩
 *
 * ⟨Longer description: context, constraints, locking rules.⟩
 *
 * Return: ⟨description of the return value⟩
 */
```

首行是 `函数名() - 简述`，参数行 `@名:`，节标题独立成行。已有的 kernel-doc 块不改写成 Doxygen 风格。

## 承重注释

| 写法 | 作用 |
| --- | --- |
| `/* fall through */`、`/* FALLTHRU */` | GCC 的 fallthrough 识别，不规范化拼写 |
| `// clang-format off/on` | 格式化岛 |
| `// NOLINT`、`// NOLINTNEXTLINE(⟨check⟩)` | clang-tidy 抑制 |
| `// IWYU pragma: keep` | include-what-you-use 指令 |
| `/* SPDX-License-Identifier: ⟨MIT⟩ */` | 许可证标识 |
| Doxygen 块（启用时） | 文档语义 |

## 来源

google.github.io/styleguide/cppguide.html 的 Comments 一节；kernel.org 的 coding-style 第 8 节；doxygen.nl 的 docblocks；spdx.dev 的许可证标识指南。
