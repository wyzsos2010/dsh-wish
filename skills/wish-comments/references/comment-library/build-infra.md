# 构建与基础设施文件

加载条件：`CMakeLists.txt` `Makefile` `*.mk` `*.tf` `*.hcl` `*.gradle` `BUILD` `*.bzl` `nginx.conf` `httpd.conf` `.gitignore` `.dockerignore` `.editorconfig` 等。来源见文末。

总原则：构建与基础设施文件里的注释经常直接关联行为或被工具读取。每个文件先过一遍承重候选，改写默认保守。

## CMake

```cmake
# ⟨Line comment.⟩
#[[ Bracket comment:
    spans multiple lines; may contain # and unbalanced quotes. ]]
```

行注释 `#`；括号注释 `#[[ ... ]]` 用 `=` 数量控制嵌套级别。生成文件标记与 `cmake_minimum_required` 上方的说明保留。

## Makefile

```make
# ⟨Comment outside recipes: stripped by make.⟩
VAR := value      # ⟨Comment after a variable line.⟩

define ⟨BLOCK⟩
# ⟨Preserved in the variable value.⟩
endef

target:
	@echo running      # ⟨Passed to the SHELL.⟩
	echo literal \# ok
```

recipe 行（tab 开头）里的 `#` 连同其后文本交给 shell，是否算注释由 shell 决定。字面 `#` 用 `\#` 转义；行尾反斜杠会把注释延续到下一行。`define` 块里的注释保留在变量值内，展开时才解释，改写会改变结果，默认不动。注释不能出现在变量引用或函数调用内部。

## Terraform / HCL

```hcl
# ⟨Primary single-line style.⟩
// ⟨Also accepted.⟩
/* ⟨Multi-line
     comment.⟩ */
```

三种写法都合法，同一文件保持一种，默认 `#`。`terraform fmt` 不重排注释文本。资源上方的取值理由保留。

## Nginx

```nginx
# ⟨comment⟩
listen 80;  # ⟨why this port⟩
```

`#` 到行尾，没有块注释。`.conf` 里的注释多是调参依据，保留。

## Apache httpd

```apache
# ⟨comment⟩
Listen 80
```

注释行以 `#` 开头，不允许出现在指令同一行，`Listen 80  # port` 会报错。反斜杠续行的注释行整体算注释。

## .gitignore / .dockerignore

```gitignore
# ⟨Build output⟩
/build/
!\#file
```

`#` 只在行首才是注释，`\#` 与 `\!` 转义字面量，`!` 是否定模式。模式行的尾随空格默认被剥离，需要时用 `\` 保留，不要机械清理行尾空白。存疑时用 `git check-ignore -v ⟨path⟩` 验证。

## .editorconfig

`#` 或 `;` 注释（INI 风格）。

## Gradle / Bazel

Groovy 与 Kotlin DSL 用 `//` 与 `/* */`，没有文档注释机制，按通用 why 规则处理。Bazel 的 `BUILD` 与 `*.bzl` 用 `#` 注释；`# buildifier: disable=⟨tag⟩` 是工具指令，承重。BUILD 文件里解释非显然目标的注释保留。

## 来源

cmake-language(7) 的 Comments；GNU Make Manual 的 §3.1 与 §5.1；developer.hashicorp.com 的 HCL 原生语法；nginx.org 文档；httpd.apache.org 的 configuring 页面；git-scm.com 的 gitignore 文档；editorconfig.org；bazel.build 与 buildifier 文档。
