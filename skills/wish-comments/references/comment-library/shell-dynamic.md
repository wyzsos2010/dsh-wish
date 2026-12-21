# Shell 与脚本语言

加载条件：`.sh` `.bash` `.rb` `.php` `.ps1` `.psm1` `.bat` `.cmd` `.pl` `.r` `.lua` 等。来源见文末。

## Shell

### 文件头

```bash
#!/usr/bin/env bash
# ⟨script-name⟩ — ⟨one-line purpose.⟩
#
# ⟨Usage / constraints / required environment.⟩
```

shebang 必须是第一行，承重。紧贴其后的 shellcheck 指令作用于整个文件。

### 行内注释

`# ⟨sentence⟩`。why、约束与 workaround 的写法同 Python，把注释符换成 `#`。

### ShellCheck 指令（承重）

```bash
# shellcheck disable=SC2059
printf "\x$1"
```

多码写 `disable=SC2086,SC2059`，范围写 `SC1000-SC9999`，方言写 `# shellcheck shell=bash`。理由有两种官方写法：

```bash
# this is intentional because of reasons
# shellcheck disable=SC1234
⟨statement⟩
```

```bash
# shellcheck disable=SC1234 # this is intentional
⟨statement⟩
```

文件级配置放 `.shellcheckrc`，不属于注释。

## Ruby

### 魔法注释（承重）

```ruby
# frozen_string_literal: true
```

必须在首个非注释代码行之前，语义注释，禁删禁移。`# typed: strict`（Sorbet）同理。

### YARD 文档

```ruby
# ⟨Sets a value on a key.⟩
#
# @param key [Symbol] ⟨describe key param⟩
# @param value [Object] ⟨describe value param⟩
# @return [⟨Type⟩] ⟨description⟩
# @raise [⟨TypeError⟩] ⟨when⟩
# @deprecated ⟨Use #⟨new_method⟩ instead.⟩
def ⟨set⟩(⟨key⟩, ⟨value⟩)
```

RDoc 是另一套体系，同一仓库只用一种，跟随现状。

### 任务标记

RuboCop 的 `Style/CommentAnnotation` 要求大写关键词加冒号加空格：`# TODO: ⟨...⟩`、`# FIXME: ⟨...⟩`、`# OPTIMIZE:`、`# NOTE:`。

## PHP

### PHPDoc

```php
/**
 * ⟨A summary informing the user what the associated element does.⟩
 *
 * ⟨A description that can span multiple lines.⟩
 *
 * @param string $⟨myArgument⟩ ⟨With a description of this argument.⟩
 *
 * @return void
 */
function ⟨myFunction⟩($⟨myArgument⟩) {}
```

结构固定：Summary 段、Description 段、空行、`@tag` 区。PSR-5 仍是草案，但该语法是社区事实标准。

### 抑制

PHPStan 用注释抑制，例如 `@phpstan-ignore-next-line`；具体写法以仓库现有用法与版本为准，不确定就上报。

## PowerShell

### 注释式帮助（承重）

```powershell
<#
.SYNOPSIS ⟨One-line purpose.⟩
.DESCRIPTION ⟨Longer description.⟩
.PARAMETER ⟨Name⟩ ⟨What it means; one block per parameter.⟩
.EXAMPLE
    PS> ⟨Invoke-Thing -Path C:\x⟩
    ⟨What this example demonstrates.⟩
.NOTES ⟨Caveats, prerequisites.⟩
.LINK ⟨about_... or URI⟩
#>
function ⟨Invoke-Thing⟩ { ... }
```

`.KEYWORD` 必须行首，被帮助系统解析，删除或错位等于删文档。行注释 `#`，块注释 `<# ... #>`。

### `#requires`（承重）

```powershell
#requires -Version ⟨7.4⟩
#requires -Modules ⟨Az.Accounts⟩
```

运行前置条件指令，删除会改变脚本的可运行性。

## Batch

```bat
REM ⟨comment text⟩
:: ⟨comment text⟩
```

`::` 是标签变通，不是注释；出现在 `(` `)` 块（for、if）内会导致解析错误，块内一律用 `REM`。

## 其他语言速查

| 语言 | 行注释 | 文档机制 |
| --- | --- | --- |
| Perl | `#` | POD：`=pod ... =cut`（perldoc 读取，承重） |
| R | `#` | roxygen2：`#' @param ⟨x⟩ ⟨desc⟩`（生成 Rd，承重） |
| Lua | `--` | LDoc：以 `---` 起始的块 |
| MATLAB | `%` | 无 |
| Fortran | `!` | 无 |
| VHDL | `--` | 无 |
| Haskell | `--` | Haddock：以 `--` 加竖线开头的前置注释、`{-| ... -}` 块（承重） |

这些写法之外，优先沿用仓库内既有文件；仍不足就上报。

## 来源

shellcheck wiki 的 Directive；YARD 的 Tags 文档；phpDocumentor 的 DocBlock 说明；RuboCop 的 Style/CommentAnnotation；roxygen2、Haddock、perlpod 官方文档；Microsoft Learn 的 about_Comment_Based_Help 与 about_Requires；cmd 的 REM 与标签语义。
