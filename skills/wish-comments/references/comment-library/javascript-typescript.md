# JavaScript / TypeScript

加载条件：`.js` `.jsx` `.ts` `.tsx` `.mjs` `.cjs`。来源见文末。

## 语法

行注释 `//`，块注释 `/* */`，文档注释 `/** */`（JSDoc / TSDoc）。JSX 里注释写作 `{/* ⟨...⟩ */}`，直接写 `//` 是常见错误。

## 文档注释

### J1 函数（JSDoc）

```js
/**
 * ⟨Summary sentence.⟩
 * @param {⟨type⟩} ⟨name⟩ - ⟨description⟩
 * @param {⟨type⟩} [⟨opt⟩] - ⟨optional param⟩
 * @returns {⟨type⟩} ⟨description⟩
 * @throws {⟨ErrorType⟩} ⟨when⟩
 */
```

可选参数写作 `{string} [p3]`（JSDoc）或 `{string=} p2`（Closure），同一仓库保持一种。

### J2 弃用

```js
/**
 * @deprecated ⟨Use ⟨replacement⟩ instead.⟩
 */
```

`@deprecated` 在 JS 与 TS 里都会被编辑器识别。

### J3 TypeScript 项目

`.ts` 文件的类型写在签名里，文档注释只写散文：用途、约束、示例、警告，不重复类型信息。TSDoc 用 `/** */` 加 `@param ⟨name⟩ - ⟨desc⟩`，类型不带花括号。

`.js` 文件被类型检查时（checkJs 或 `// @ts-check`），JSDoc 承载类型语义：

```js
/**
 * @param {string} ⟨p1⟩ - A string param.
 * @returns {string} ⟨result⟩
 */
```

此时 JSDoc 是语义信息，删除或改错会改变类型检查结果，按承重处理。

### J4 文件头

```js
/**
 * @file ⟨One-line purpose of the file, plus cross-file constraints.⟩
 */
```

`@fileoverview` 与 `@overview` 是同义词；TSDoc 生态用 `@packageDocumentation`。按仓库习惯二选一，不混用。

### J5 类型定义（checkJs 与 .js 库）

```js
/**
 * @typedef {Object} ⟨Person⟩
 * @property {string} ⟨name⟩ - ⟨Full name.⟩
 * @property {number} [⟨age⟩] - ⟨Optional age.⟩
 */
```

```js
/**
 * @callback ⟨RequestHandler⟩
 * @param {⟨Request⟩} ⟨req⟩ - ⟨The incoming request.⟩
 * @returns {Promise<⟨Response⟩>} ⟨The response.⟩
 */
```

TS 官方支持 `@type`、`@param`、`@returns`、`@typedef`、`@callback`、`@template`、`@satisfies`、`@public`、`@private`、`@readonly`、`@override`；`@async` 不在支持列表，别引入。

### J6 TSDoc 扩展标签（TS 库工程）

```ts
/**
 * ⟨Summary.⟩
 * @remarks ⟨Longer context: contracts, performance notes.⟩
 * @defaultValue ⟨false⟩
 * @example
 * ```ts
 * ⟨usage snippet⟩
 * ```
 */
```

`@alpha`、`@beta`、`@experimental`、`@public`、`@internal` 是发布标签；`@internal` 会被 API Extractor 从公开 API 面剥离，改了等于改可见性口径，承重。

## 行内注释

`//` 后一个空格（ESLint spaced-comment），完整句时大写开头。why 型与 workaround 型模板同 Python，注释符换成 `//`；workaround 必须带 issue 链接。

## 任务标记

```js
// TODO: ⟨bug or link⟩ - ⟨what⟩
// FIXME: ⟨context⟩ - ⟨what⟩
```

ESLint 的 `no-warning-comments` 默认盯 todo、fixme、xxx。生态里 `// TODO(⟨owner⟩):` 与裸 `// TODO:` 并存，沿用仓库既有形式。

## 抑制指令（全部承重）

| 写法 | 作用 |
| --- | --- |
| `// @ts-expect-error ⟨-- reason⟩` | 抑制下一行错误；无错误时自身报错，优先于 `@ts-ignore` |
| `// @ts-ignore` | 无条件抑制下一行；底层错误已修时上报建议替换，不自动改 |
| `// @ts-nocheck` | 整文件关闭类型检查 |
| `// @ts-check` | 开启 .js 类型检查 |
| `/* eslint-disable ⟨rules⟩ */` … `/* eslint-enable ⟨rules⟩ */` | 区间抑制 |
| `// eslint-disable-next-line ⟨rules⟩ -- ⟨reason⟩` | 行抑制，官方 `--` 描述语法 |
| `⟨code⟩ // eslint-disable-line ⟨rules⟩` | 同行抑制 |
| `/* prettier-ignore */` | 跳过下一次格式化 |
| `// deno-lint-ignore ⟨rule⟩` | Deno 抑制 |

开启 `reportUnusedDisableDirectives` 的仓库里，确认失效的指令上报，不自动删。

## 工具约束

ESLint 的 `spaced-comment`、`no-inline-comments`、`capitalized-comments`、`lines-around-comment`、`no-warning-comments`：改写后保持通过。prettier 不重排注释文本，折行沿用仓库 printWidth 习惯。

## 来源

jsdoc.app Getting Started；TypeScript Handbook 的 JSDoc Reference 与 Type Checking JavaScript Files；TSDoc（tsdoc.js.org）；ESLint 规则页。
