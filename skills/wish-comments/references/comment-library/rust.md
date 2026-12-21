# Rust

加载条件：`.rs`。来源见文末。

## 语法

`///` 是外部文档注释，作用于其后的声明；`//!` 是内部文档注释，作用于所在模块或 crate（`lib.rs` 与 `main.rs` 的首页）。rustdoc 渲染 CommonMark 加扩展。

## 文档注释

### RS1 crate 与模块

```rust
//! ⟨Fast and easy queue abstraction.⟩
//!
//! ⟨Overview paragraph.⟩
//!
//! [`⟨Easy⟩`]: ⟨http://thatwaseasy.example.com⟩
```

### RS2 条目结构（官方推荐顺序）

```rust
/// ⟨Short sentence explaining what it is, ending with a period.⟩
///
/// ⟨More detailed explanation.⟩
///
/// # Examples
///
/// ```
/// ⟨at least one copy-pasteable example⟩
/// ```
```

首个空行前的内容用于搜索与模块概览，保持一行、句号结尾。不在散文里复述类型，不写 This function。示例用 `?` 而不是 `unwrap`，因为常被原样拷贝。`#` 开头的行参与编译但不在文档里显示，可作示例脚手架。

### RS3 `# Errors`、`# Panics`、`# Safety`

```rust
/// # Errors
///
/// ⟨If this function encounters ⟨condition⟩, an error variant will be returned.⟩
```

```rust
/// # Panics
///
/// ⟨Panics if ⟨condition⟩.⟩
```

```rust
/// # Safety
///
/// ⟨All invariants that the caller is responsible for upholding.⟩
```

返回 `Result` 的公开函数写 `# Errors`；可能 panic 的公开函数写 `# Panics`；`unsafe fn` 必须写 `# Safety`，trait 方法也一样。

## 行内注释

### RS4 SAFETY

```rust
// SAFETY: ⟨why this unsafe block is sound⟩
unsafe { ... }
```

std 惯例，clippy 的 `undocumented_unsafe_blocks` 会检查。删除等于丢健全性论证，承重。

### RS5 why、约束、workaround

```rust
// ⟨sentence⟩
⟨code⟩
```

workaround 带上游 issue 链接与解除条件。

## 任务标记

无官方格式，沿用仓库惯例；缺省 `// TODO: ⟨context⟩ - ⟨what⟩`。

## 抑制与属性（Rust 用属性，不用注释）

| 写法 | 性质 |
| --- | --- |
| `#[allow(⟨lint⟩)]`、`#[allow(clippy::⟨lint⟩)]` | 语义属性；注释式 `// allow(...)` 无效，见到按残留处理 |
| `#[deprecated(note = "⟨...⟩")]` | 弃用用属性，doc comment 里可另写说明 |
| `#[doc(hidden)]` | 从 rustdoc 隐藏，可见性口径，承重 |
| `#[doc(alias = "⟨name⟩")]` | 搜索别名 |
| `#[doc = "⟨...⟩"]` | `///` 的属性形式，宏内生成文档只能用它 |
| doc test 标注 `no_run`、`ignore`、`compile_fail`、`should_panic` | 改变测试行为，承重 |

`///` 里的代码块会被 `cargo test` 编译执行，删改 doc test 等于删改测试。

## 工具约束

rustfmt 的 `wrap_comments`、`normalize_comments`、`comment_width` 决定注释是否折行与归一化，改写前看 rustfmt.toml。clippy 启用 `missing_docs` 时，公开条目按 RS2 补写。

## 来源

doc.rust-lang.org/rustdoc 的 how-to-write-documentation；Rust API Guidelines 的 C-EXAMPLE、C-FAILURE、C-QUESTION-MARK；std 的 SAFETY 注释惯例。
