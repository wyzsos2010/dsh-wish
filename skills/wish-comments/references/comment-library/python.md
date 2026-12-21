# Python

加载条件：`.py`。来源见文末。

## 语法

行注释 `#`；文档注释就是 docstring，三引号起止同行或分块，PEP 257 规定位置与收尾。`# -*- coding: utf-8 -*-` 是编码声明，旧文件保留。

## 文档注释

### P1 单行 docstring（默认首选）

```python
def kos_root():
    """Return the pathname of the KOS root directory."""
```

祈使句开头（Return / Compute / Parse），句号结尾，不复述函数签名。

### P2 多行 docstring 加 Google 分节（仓库无一致风格时默认）

```python
def ⟨func⟩(⟨param1⟩, ⟨param2⟩=None):
    """⟨Summary line: imperative, fits on one line.⟩

    ⟨Elaborate description.⟩

    Args:
        ⟨param1⟩ (⟨int⟩): ⟨description⟩
        ⟨param2⟩ (⟨str, optional⟩): ⟨description⟩

    Returns:
        ⟨bool⟩: ⟨True if successful, False otherwise.⟩

    Raises:
        ⟨ValueError⟩: ⟨If ⟨condition⟩.⟩
    """
```

收尾 `"""` 独占一行；生成器用 `Yields:` 代替 `Returns:`。

### P3 NumPy 风格（仓库统一使用这种时）

```python
def ⟨func⟩(⟨param1⟩, ⟨param2⟩):
    """⟨Summary line.⟩

    Parameters
    ----------
    ⟨param1⟩ : ⟨type⟩
        ⟨description⟩

    Returns
    -------
    ⟨type⟩
        ⟨description⟩
    """
```

节名下划线宽度与节名相同。

### P4 reST / Sphinx 风格（仓库使用这种时）

```python
def ⟨func⟩(⟨param1⟩):
    """⟨Summary line.⟩

    :param ⟨param1⟩: ⟨description⟩
    :type ⟨param1⟩: ⟨type⟩
    :returns: ⟨description⟩
    :rtype: ⟨type⟩
    :raises ⟨ValueError⟩: ⟨when⟩
    """
```

### P5 类 docstring

```python
class ⟨Class⟩:
    """⟨Summary of the class.⟩

    Attributes:
        ⟨attr1⟩ (⟨str⟩): ⟨description⟩
    """
```

类 docstring 之后空一行再写第一个方法。

### P6 模块 docstring

```python
"""⟨One-line summary of the module.⟩

⟨Longer description: purpose, constraints, entry points.⟩
"""
```

### P10 属性与字段

```python
class ⟨Config⟩:
    @property
    def ⟨retries⟩(self) -> int:
        """int: ⟨Current retry limit.⟩"""
```

property 的 docstring 写在 getter 上；`int:` 前缀是官方推荐的简写。dataclass 与 pydantic 的字段描述属于代码语义，不动。

### P11 Sphinx 指令节

```python
def ⟨legacy⟩():
    """⟨Summary.⟩

    .. deprecated:: ⟨2.3⟩
       ⟨Use ⟨new_func⟩ instead.⟩
    """
```

`.. versionadded::`、`.. versionchanged::`、`.. note::`、`.. warning::` 同理，缩进是语法的一部分。

## 行内注释

```python
x = x + 1  # Compensate for border
```

PEP 8 正例。反例 `# Increment x` 是复述代码，禁止。

```python
# ⟨Invariant or constraint sentence.⟩
⟨code⟩
```

```python
# Work around ⟨upstream bug⟩ ⟨URL⟩. Remove when ⟨condition⟩.
⟨code⟩
```

块注释与代码同缩进，每行 `# ` 开头；段落之间用单独一行 `#` 分隔；行内注释与语句间隔至少两个空格。

## 任务标记

```python
# TODO: ⟨bug ID or link⟩ - ⟨what to do⟩
```

无追踪号可挂时用 `# TODO(⟨owner⟩): ⟨what⟩`。多行 TODO 每行 `# `。PEP 8 不规定格式，沿用仓库既有形式。

## 抑制与魔法注释（全部承重）

| 写法 | 来源 | 作用 |
| --- | --- | --- |
| `# type: ignore[code]` | mypy | 抑制类型错误 |
| `# type: ⟨T⟩` | mypy | 无注解时的类型来源 |
| `# noqa` / `# noqa: ⟨code⟩` | flake8 / ruff | 抑制单行告警 |
| `# pylint: disable=⟨msg⟩` | pylint | 抑制检查 |
| `# pragma: no cover` | coverage | 排除覆盖率 |
| `# fmt: off` / `# fmt: on` | black / ruff | 格式化岛 |
| `# ruff: noqa`、`# isort: skip_file` | ruff / isort | 文件级指令 |
| `# pyright: ⟨rule⟩=false` | pyright | 文件级配置，须在文件头 |
| `# mypy: ignore-errors` | mypy | 整文件关闭类型检查 |
| `#!/usr/bin/env python3` | shebang | 解释器选择 |
| `>>> ⟨expr⟩` 与期望输出 | doctest | 会被执行，等同测试 |

无 reason 的抑制指令补 reason，写法是上一行 `# ⟨reason⟩`。

## 工具约束

pydocstyle / flake8-docstrings / ruff 的 D1xx、D2xx、D4xx 规则族：仓库启用时改写后要保持通过；未启用也不主动给私有符号补文档。black 与 ruff 会重排缩进，`# fmt: off/on` 区间内保持原样。

## 来源

PEP 8 §Comments 与 §Documentation Strings；PEP 257；sphinxcontrib-napoleon 的 Google / NumPy 示例；mypy、flake8、coverage.py、black 官方文档。
