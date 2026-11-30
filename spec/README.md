# spec 目录

这个目录放 DIL 的规范文本（`syntax.md`、`latex.md`、`repair.md`）、组件目录的快照（`components.json`）与编译器行为的验收样本（`fixtures/`）。

## 五项内容各管什么

| 文件 | 管什么 | 证据级别 |
| --- | --- | --- |
| `syntax.md` | 词法层、降级层、表达式层、宿主约定层四层规则，以及本项目与原生 DIL 的取舍 | 每条规则标注 `tri` / `single` / `own` |
| `latex.md` | 两种公式定界符、`$` 是普通文字、定界符与反斜杠转义的先后关系、宿主渲染要求 | 整体 `single`（来自用户提供的原生行为截图） |
| `repair.md` | 渲染降级三级判定（hard / soft / weak）、弱诊断角标与自动修复请求协议 | `own`（本项目协议设计） |
| `components.json` | 目录的可读快照：每个组件的文档、子节点约束、属性描述，以及四个 token 尺度的键名 | 由 `npm run spec` 从 `catalog/` 生成 |
| `fixtures/` | 编译器行为的验收样本，每个 `.dil` 配一份 `.json` 期望 | 期望值是真实编译输出 |

`syntax.md` 与 `latex.md` 描述的都是**已经实现**的行为。规范与代码冲突时以代码为准，规范随之修订。

`components.json` 是生成物，**不要手改**：它是目录的镜像，改了会在 `packages/cli/test/spec-artifact.test.mjs` 里被判为漂移。目录变了就跑一次 `npm run spec`。

`README.md` 本身不承载规则。

## fixtures 怎么跑

通过 CLI 运行（在 `dil/` 根目录）：

```sh
node packages/cli/src/main.js fixtures --dir spec/fixtures
# 或通过根目录校验脚本一并运行全部单元测试与 fixtures：
npm run verify
```

CLI 会逐个编译、逐字段比对、打印每个样本的 `stats` 与 `diagnostics` 摘要，任一样本不符则以非零退出码结束。

如果要在不经由 CLI 的情况下直接调用 `dil-core` 校验，等价脚本如下（在 `dil/` 根目录运行）：

```sh
node -e 'import("./packages/core/src/emit/index.js").then((m)=>{const fs=require("fs");const dir="spec/fixtures";let fails=0;for(const f of fs.readdirSync(dir).filter((n)=>n.endsWith(".dil"))){const base=f.slice(0,-4);const r=m.compileDil(fs.readFileSync(dir+"/"+f,"utf8"));const e=JSON.parse(fs.readFileSync(dir+"/"+base+".json","utf8"));const bad=[];for(const [k,v] of Object.entries(e.stats||{})){if(r.stats[k]!==v)bad.push("stats."+k+" expected "+v+" got "+r.stats[k])}if(e.diagnostics!==undefined&&JSON.stringify(e.diagnostics)!==JSON.stringify(r.diagnostics))bad.push("diagnostics");const cs=(e.constantsContains||[]).filter((s)=>!Object.values(r.constants).some((x)=>x.includes(s)));if(cs.length)bad.push("constantsContains "+cs.join(" | "));const cc=(e.codeContains||[]).filter((s)=>!r.code.includes(s));if(cc.length)bad.push("codeContains "+cc.join(" | "));if(bad.length)fails++;console.log(base.padEnd(14)+(bad.length?"FAIL "+bad.join(" ; "):"ok")+"   nodes="+r.stats.nodes+" constants="+r.stats.constants+" statements="+r.stats.statements+" math="+r.stats.math+" diagnostics="+(r.diagnostics.length?r.diagnostics.map((d)=>d.code).join(","):"none"))}if(fails){console.error(fails+" fixture(s) failed");process.exit(1)}})'
```

## fixture 的写法

每个样本两个文件，同名不同扩展：

- `xxx.dil`：输入原文，故意写得短，一个样本只演示一件事；

- `xxx.json`：期望值，只放**稳定的**结果，不放大段 `code`。

`.json` 认得四个字段，全部可选：

| 字段 | 含义 |
| --- | --- |
| `stats` | 按名比对的统计项，只写关心的那几个 |
| `diagnostics` | 期望的完整诊断数组，按顺序逐项全等；写 `[]` 表示必须没有诊断 |
| `constantsContains` | 常量表里必须出现的子串，顺序不限 |
| `codeContains` | 生成代码里必须出现的子串，用于盯住组态方式而不粘整段代码 |

`stats` 可用的键：`nodes`（组件节点数）、`constants`（常量条数）、`statements`（进函数体的语句数）、`expressions`（表达式子节点数）、`math`（公式节点数）、`bytes`（生成代码的字符数）。`bytes` 与 `constants` 容易随无关改动漂移，样本里默认不写，只有要盯住常量表形态时才写。

### 现有样本

| 样本 | 覆盖 |
| --- | --- |
| `basic` | 标题、段落、行内粗体 |
| `state` | 两个 `DIL.useState` 自动注入 key、派生值 `__dilSafe` 包裹、滑块绑定 |
| `latex-inline` | 行内 `\(…\)` 公式，同时验证 `$29` 不被当作公式 |
| `latex-display` | 独占一行的 `\[…\]` 公式，源码进常量表 |
| `markdown` | 列表、引用、围栏、分隔线 |
| `composite` | `statRow` 与 `choiceCard` 两个复合组件 |
| `partial` | 未闭合标签、未完成插值、未完成语句三种截断，期望无异常、诊断齐全 |
| `invalid` | 未知组件、错误属性类型、未知属性，期望有诊断且界面仍可渲染 |

## 改期望值的规矩

`.json` 里的每一个值都必须来自真实编译输出。流程是：改或新增 `.dil`；跑一次编译导出 `stats`、`diagnostics`、`constants`、`code`；从真实输出里挑稳定的几项写进 `.json`；重跑比对确认零差异。

诊断对象整体比对，因此新增诊断会立刻让样本失败。这是刻意的：诊断是对外的契约，不该悄悄变化。

## 与 core 的关系

fixtures 只读 `packages/core/src/emit/index.js` 的公开入口（`compileDil`，需要时加 `compileComposite`、`fallbackMarkdown`）。样本不依赖渲染、不依赖宿主。