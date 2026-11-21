# dil-plugin 在独立 DSH profile 中的装载验证

验证日期：2026-11-21。dsh 版本：0.2.2-rc.5。目标 profile：dil-test（本次新建）。
本文只记录实际执行过的命令与原始输出；未成功的环节如实标注，不补写结果。

## 0. 结论摘要

| 环节 | 结果 |
| --- | --- |
| profile dil-test 是否存在（步骤 1） | 不存在，直接使用；不需要 dil-test2 |
| 用 web 模板建 profile（步骤 2） | 成功，配置可取 |
| dsh plugin add 安装（步骤 3 首选路径） | 成功，未被 minimumReleaseAge 拒绝 |
| --dump-config 确认装载（步骤 4） | 成功，插件行存在，无解析失败 |
| 起服务、插件被加载（步骤 5 前半） | 成功，日志无 fiberPhase: failed，插件页显示已启用 |
| 发含 dil 围栏的消息 | 消息发出并从模型拿到合法围栏回复，但围栏未渲染成卡片，仍是代码块 |
| 清理进程（步骤 6） | 完成，3098 与 3099 均已释放 |

围栏不渲染的根因已定位到仓库内一个清单错误，见第 6 节。

## 1. 确认 profile 名可用

命令：

```powershell
$p = "$env:USERPROFILE\.dsh\profiles"
Get-ChildItem $p -Directory | Select-Object -ExpandProperty Name
foreach($n in @("dil-test","dil-test2")){ if(Test-Path (Join-Path $p $n)){ "$n : EXISTS" } else { "$n : absent" } }
dsh --version
```

原始输出：

```
=== profiles dir: C:\Users\xincy\.dsh\profiles ===
acp
desktop
ds-bot
headless
node_modules
qqbot
web
=== dil-test exists? ===
dil-test : absent
dil-test2 : absent
=== dsh version ===
0.2.2-rc.5
```

结论：dil-test 不存在，采用 dil-test；既有六个 profile 均未改动。

## 2. 用 web 模板建 profile

命令：

```powershell
dsh --profile dil-test --from-default-profile web --dump-config
```

exit code 0，输出 1290 行组合后的 profile 树（首行为注释行 # == @deepseek-ai/dsh-base）。生成的 profile 目录：

```
dil-test\cordis.yml            223
dil-test\cordis.patch.yml      217
dil-test\package.json          212
dil-test\pnpm-workspace.yaml    61
```

package.json 内容：

```json
{
  "name": "dsh-profile-dil-test",
  "private": true,
  "dependencies": {},
  "dsh": { "profile": { "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app"] } }
}
```

结论：模板创建成功。端口未写入，webserver.port 取自 ctx.webStartup.port ?? 3080；web profile 未覆盖该值，实际用 3080。

## 3. 安装插件（首选路径直接成功）

命令：

```powershell
$abs = "C:\Users\xincy\Documents\projects\others\dsh-plugins\intelligence-ui\dil\packages\plugin"
dsh plugin --profile dil-test add $abs
```

原始输出：

```
Already up to date

dependencies:
+ dil-plugin 0.1.0 <- ..\..\..\Documents\projects\others\dsh-plugins\intelligence-ui\dil\packages\plugin

Done in 584ms using pnpm v11.28.5
```

未被 minimumReleaseAge 拒绝，因此没有走「在 patch 层加本地绝对路径」的备选方案。

装完后 package.json 自动把 dil-plugin 加进 dsh.profile.bundles：

```json
"dependencies": {
  "dil-plugin": "link:C:/Users/xincy/Documents/projects/others/dsh-plugins/intelligence-ui/dil/packages/plugin"
},
"dsh": { "profile": { "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "dil-plugin"] } }
```

结论：安装成功。插件自身 dsh.bundle.patch 由宿主按 bundle 展开，无需手写 insert 行。

## 4. --dump-config 确认装载

命令：

```powershell
$lines = @(dsh --profile dil-test --dump-config 2>&1)
$lines | Select-String -Pattern "dil-plugin" -SimpleMatch | ForEach-Object { "L$($_.LineNumber): $($_.Line)" }
```

原始输出：

```
total lines: 1290
L1288: # == dil-plugin
L1289: - id: dil-plugin
L1290:   name: dil-plugin
```

结论：插件行被装载，解析无报错，位于组合树末尾（patch 层之后），优先级正确。

## 5. 起服务验证

### 5.1 端口选择

web profile 的 webserver.port 是 !!js ctx.webStartup.port ?? 3080，web profile 未覆盖该值，实际走 3080；实测 3080 free。dil-test 因此显式指定 3099（先确认 3099 free），与 web 的 3080 不同。

### 5.2 首轮启动与模型调用（失败环节）

命令：

```powershell
dsh --profile dil-test --port 3099 --no-open
```

启动正常：

```
dsh web: http://127.0.0.1:3099/?token=xaX9AJ6m2LKWuoTYGSJjS2s4i2-1lQcWXzSwxzoWd3E
3099 listening
```

在 UI 新会话发出含 dil 围栏的消息后，模型调用失败：

```
本轮运行失败  DeepSeek Messages transport failed
```

会话日志（~/.dsh/sessions/--C-Users-xincy-Documents-projects-others-chore--/session-f296edcd-.../session.v4.jsonl.zstd）里连续 5 次重试后 turn/end 失败：

```json
{"type":"request/header","data":{"header":{"config":{"provider":"deepseek-official","model":"deepseek-flash","maxTokens":256000,"reasoningEffort":"high"}}}}
{"type":"assistant/attempt","data":{"stream":[{"chunk":{"type":"finish","reason":{"kind":"error","failure":{"message":"DeepSeek Messages transport failed","code":"TRANSPORT"}}}}]}}
{"type":"assistant/attempt","data":{"stream":[{"chunk":{"type":"finish","reason":{"kind":"error","failure":{"message":"DeepSeek Messages request failed (550)","code":"SERVER","status":550}}}}]}}
{"type":"turn/end","data":{"turn":1,"reason":{"kind":"error","error":{"message":"DeepSeek Messages transport failed","code":"TRANSPORT"}}}}
```

原因：web 模板新建的 profile 默认走 deepseek-official / deepseek-flash，该档位在本机没有可用凭据（同一时刻 https://api.deepseek.com/models 也返回 HTTP 401）。

修正：在 dil-test/cordis.patch.yml 追加与 web profile 一致的 provider 配置。

```yaml
- id: llm-pi-ai
  name: "@deepseek-ai/dsh-llm-pi-ai"
  config:
    providers:
      opendesign:
        apiKeyEnv: OPENDESIGN_API_KEY
        api: openai-completions
        baseURL: https://amr-link.open-design.ai/v1
        models:
          - id: deepseek-v4.1-flash
            name: Deepseek-V4.1-Flash
            input:
              - text
              - image
            reasoningEfforts:
              low: low
              medium: medium
              high: high
              xhigh: xhigh
              max: max
- id: agent-default-model
  name: "@deepseek-ai/dsh-agent-default-model"
  config:
    provider: opendesign
    model: deepseek-v4.1-flash
    reasoningEffort: high
```

复核：

```
L52: - id: agent-default-model
L55:     provider: opendesign
L56:     model: deepseek-v4.1-flash
L80: - id: llm-pi-ai
L84:       opendesign:
L85:         apiKeyEnv: OPENDESIGN_API_KEY
```

端点本身可用（直接打接口验证）：

```
GET  https://amr-link.open-design.ai/v1/models            -> 200，含 deepseek-v4.1-flash
POST https://amr-link.open-design.ai/v1/chat/completions  -> 200，{"prompt_tokens":32,...,"total_tokens":45}
```

### 5.3 重启后对话成功、围栏未渲染

重启后 UI 新会话发出同一条消息，模型回复成功：

```
[t:940] text "已完成"
[t:941] button "已完成，用时 3秒"
[t:950] button "用量 12K tok"
```

会话日志里确认收到的是合法 dil 围栏：

```
FIRST_TICKS_AT=0
SNIPPET="`dil\n## 测试卡片\n\n{@body const [n, setN] = "
```

但 UI 用普通代码块渲染它（无障碍树里是 text "代码块" 加 text "## 测试卡片 {@body const [n, setN] = DIL.useState(3)} ..."），没有变成 DIL 卡片。

插件页确认插件处于启用状态：

```
[t:239] button "查看 dil-plugin"
[t:242] switch "启用 dil-plugin" (checked)
```

## 6. 已定位的根因（仓库清单错误，未修改仓库）

### 6.1 证据

插件包 packages/plugin/package.json：

```json
"exports": {
  ".": "./lib/index.js",
  "./client": "./src/client.js",
  "./cordis.patch.yml": "./cordis.patch.yml",
  "./package.json": "./package.json"
}
```

src/client.js（7390 字节）含三条未内联的静态导入：

```js
import { compileDil } from 'dil-core'
import { RUNNER_SOURCE } from './generated/runner-source.js'
import { createSandbox } from './sandbox.js'
import { decodeBatch, renderBatch } from './render.js'
```

宿主按 dsh.client.platform: web 把这个文件原样编进浏览器分组包。实测服务端返回的分组包里，该段落就是未转换的源文本：

```
served has esbuild catalog const: false
served has src-only comment: true
import { compileDil } from 'dil-core'
import { RUNNER_SOURCE } from './generated/runner-source.js'
```

同一分组包里其它模块都是已打包形式：

```
window.__ModuleLoader__.load({id:"@deepseek-ai/dsh-client-ui-settings-shell",factory:require=>{var module={exports:{}};...})
window.__ModuleLoader__.load({id:"@deepseek-ai/dsh-api-remotes",factory:require=>{var module={exports:{}};...})
```

浏览器里裸 import 解析不到 dil-core（页面的 require 表没有该条目），模块整体不执行，围栏层因此从未注册。

### 6.2 隔离验证

把同一份源码修好后（./client 改指 ./lib/client.js，dil-core 用 junction）只放进 profile 目录，不动仓库：

```
dil-test/fix/dil-plugin/package.json  -> exports["./client"] = "./lib/client.js"
dil-test/fix/dil-plugin/node_modules/dil-core  -> junction 指向 dil/packages/core
```

用真实浏览器跑独立 harness（静态服务 3098，不是 DSH 页面）加载这份 bundle：

```
registrations=1 ids=dil-plugin
exports=inject,apply,FenceLayer,compileCached,SLOT,KEY
injected=conversation.chat.markdown.fence
registered=conversation.chat.markdown.fence|dil|dil-plugin/fence
RESULT=CARD after 268ms type=div kids=1
```

沙箱 worker 在 harness 里也正常启动并回传批次：

```
TRACE in> {"t":"lockdown"}
TRACE out< {"t":"locked","removed":["fetch","XMLHttpRequest","WebSocket","EventSource","importScripts","setTimeout","setInterv...
```

再用 React 钩子桩（useRef / useState 分槽存储，模拟真实渲染器）驱动 FenceLayer，也得到卡片：

```
RESULT=CARD after 268ms type=div kids=1
INNER="[object Object],[object Object]"
```

### 6.3 修正后真实 DSH 里仍是代码块

把 exports["./client"] 改指 ./lib/client.js 后重装到 dil-test，服务端分组包变成已打包形式：

```
has built banner: true
has raw src import: false
load calls: 18
```

在真实 DSH 页面注入探针（探针改的是 profile 目录内的副本，仓库文件未动）：

```
TITLE="DIL-FENCE-10"      <-- FenceLayer 在真实页面被调用了 10 次
```

说明围栏层已经注册并被调用，但仍走 fallback 分支（state.element 为空时返回 children）。后续尝试用 DOM 探针面板输出 state.element / state.error，探针脚本多次因转义问题引入语法错误，全部在写入前被 node -e "new Function(...)" 拦下（SYNTAX_ERROR），最终改回干净 bundle。

这一步没有拿到结论：既可能是沙箱 worker 在真实页面里未回传批次，也可能是 decodeBatch / renderBatch 在真实 catalog 下失败。未验证。

### 6.4 值得注意的旁证

生产代码里同槽位的两个内置层用的是解构 props：

```js
function MathFenceLayer({code,streaming,children}){...}
function DiffFenceLayer({lang,code,streaming,t}){...}
```

而插件用 function FenceLayer(props) 读取 props.code / props.children。渲染器的 HOC 链签名是 renderHocContent=(_owner,children)=>children，即 owner 与 children 是两个独立 props。若传参形态如此，则 props.code 恒为 undefined，卡片必然走 fallback。此点与 6.3 现象一致，但未做最终确认。

## 7. 清理

```powershell
$c = Get-NetTCPConnection -State Listen -LocalPort 3099 -ErrorAction SilentlyContinue
Stop-Process -Id $c.OwningProcess -Force
# 3098 的静态服务同样处理
```

原始输出：

```
stopped pid 29268
3098 free
3099 free
```

未留下任何后台服务。

## 8. 变更文件清单

只改动下列位置。acp / desktop / ds-bot / headless / qqbot / web 六个既有 profile 未触碰；web profile 的 cordis.yml、cordis.patch.yml、package.json 修改时间保持验证前的值。

1. C:\Users\xincy\.dsh\profiles\dil-test\（新建）：cordis.yml、cordis.patch.yml（追加 provider 行）、package.json、pnpm-lock.yaml、pnpm-workspace.yaml、server.log。
2. dil-test\fix\（新建，验证用副本）：dil-plugin\（./client 改指 ./lib/client.js，node_modules\dil-core 为 junction）、harness\（探针页与静态服务）。
3. 本文件 dil/docs/profile-test.md。

仓库源码未修改：packages/plugin/package.json 仍是 "./client": "./src/client.js"。对照参考：@zephinel/dsh-intelligent-ui 的 exports 是 "./client": "./lib/client.js"。

## 9. 暴露的问题

1. packages/plugin/package.json 的 exports["./client"] 指向 ./src/client.js，导致 DSH 把未打包源码当浏览器模块塞进分组包，浏览器端整段模块不执行。应改为 ./lib/client.js，与 main 指向 lib/index.js 的做法一致。
2. 围栏层读取 props 的方式与生产层不一致：内置层用 {code, streaming, children} 解构，插件整体读 props。跨过第 1 条后真实页面里 FenceLayer 被调用 10 次仍未出卡片，怀疑由此引起（未最终确认）。
3. 模板 profile 的默认模型不可用：--from-default-profile web 建出来的 profile 不带 provider 配置，默认 deepseek-official / deepseek-flash 在本机无凭据，首轮对话即 TRANSPORT 失败。用于验证前需补 provider patch。
4. 沙箱 worker 在真实 DSH 页面里的行为未验证完：独立 harness 里正常，真实页面里 FenceLayer 已注册但未产出元素，最后一层缺诊断数据。

## 10. 追加验证（2026-11-21 18:30）：围栏层已接通，崩在渲染层

这一节记录修复两个围栏 bug 之后的真实页面验证。结论与第 5.3、6.3 节相反：围栏层不再走 fallback，它拿到了 code 并且真的进入了渲染，只是第一帧就崩溃。

### 10.1 被测对象

```
commit      44db1ef chore: fail when the built bundle is older than its sources
client.js   356 453 字节
sha256      eb6c144209850fa9c9185a57d2547ecd60511ab400cdf935378f5a6cc38f9c6c
lib/index.js 39 024 字节
fresh       true（lib/client.js 不早于 src/** 中最新者，staleBy 0）
```

上一轮记录的旧指纹是 337 970 字节 / e23b4b2b…9eee693，两者不同，说明测的确实是新构建。dil-test profile 通过 junction 读到的是同一份文件，字节数与 sha256 一致。

### 10.2 执行方式

串行、单端口、四套风格各自独立起停，一次只有一个 DSH 进程。风格切换用临时 `--patch` 覆盖件完成，不改 profile 的 `cordis.patch.yml`：

```powershell
dsh --profile dil-test --patch <overlay.yml> --port 3099 --no-open
```

覆盖件内容只有插件自己的配置：

```yaml
- id: dil-plugin
  config:
    style: soft
```

浏览器用 headless Chrome 经 CDP 驱动：`Input.insertText` 写入 composer、`Input.dispatchKeyEvent` 发真实 Enter，然后读 DOM 判定。不用 `element.innerText = …` 合成赋值——composer 是 Lexical contenteditable（`data-composer-input`、`role=textbox`），Enter 走 `KEY_ENTER_COMMAND`，合成赋值不可靠。

### 10.3 走通的步骤

```
start server                  ok
server ready                  http://127.0.0.1:3099/?token=<redacted>
navigated                     ok
composer mounted              ok
text inserted                 1034 of 1034 characters
enter dispatched              ok
user message rendered         true
assistant reply rendered      true
```

消息发出、模型回复、围栏文本进入页面，全部正常。失败发生在渲染。

### 10.4 崩溃原文（Runtime.consoleAPICalled，未经改写）

```
Error: Minified React error #137; visit https://reactjs.org/docs/error-decoder.html?invariant=137&args[]=input for the full message or use the non-minified dev environment for full errors and additional helpful warnings.
    at Rd (http://127.0.0.1:3099/assets/index-Ciz7DZxv.js:56:7894)
    at Mx (http://127.0.0.1:3099/assets/index-Ciz7DZxv.js:59:17621)
    at Mm (http://127.0.0.1:3099/assets/index-Ciz7DZxv.js:59:40324)
    at Nm (http://127.0.0.1:3099/assets/index-Ciz7DZxv.js:59:40213)
    at Ux (http://127.0.0.1:3099/assets/index-Ciz7DZxv.js:59:40080)
    at Kc (http://127.0.0.1:3099/assets/index-Ciz7DZxv.js:59:39933)
    at g0 (http://127.0.0.1:3099/assets/index-Ciz7DZxv.js:59:36242)
    at zm (http://127.0.0.1:3099/assets/index-Ciz7DZxv.js:59:35190)
    at D (http://127.0.0.1:3099/assets/index-Ciz7DZxv.js:44:1623)
    at MessagePort.ee (http://127.0.0.1:3099/assets/index-Ciz7DZxv.js:44:1996)

slot entry crashed in 'conversation.chat.markdown.fence': Error: Minified React error #137; visit https://reactjs.org/docs/error-decoder.html?invariant=137&args[]=input ...
```

### 10.5 这两行日志为什么是正面证据

第二行 `slot entry crashed in 'conversation.chat.markdown.fence'` 是槽位自己的崩溃上报，它只在**该槽位的条目已经被调用、并且在渲染中抛错**时出现。对照第 6.3 节当时的现象——FenceLayer 被调用 10 次却始终返回 `children`，没有任何槽位错误——现在的情形完全不同：

| 环节 | 第 6.3 节（旧） | 本次 |
| --- | --- | --- |
| 分组包是否执行 | 未验证 | 是（槽位错误由槽位系统自己报出） |
| 围栏层是否注册 | 是（打过探针） | 是 |
| 围栏层是否被调用 | 是，10 次 | 是 |
| 是否读到 props.owner.code | 未确认，现象像 undefined | 是（否则不会渲染出 slider） |
| 结果 | 静默 fallback 到代码块 | 渲染中崩溃 |

也就是说，第 6.4 节怀疑的「读 props.code 永远是 undefined」这条已经排除：卡片元素确实被构造出来了，崩溃发生在更后面的一步。两次 bug 修复都是有效的。

### 10.6 React #137 的含义

react.dev/errors/137 的原文：

```
%s is a void element tag and must neither have `children` nor use `dangerouslySetInnerHTML`.
```

本次的 `%s` 是 `input`。

### 10.7 根因

`packages/plugin/src/render/dom.js` 的元素工厂：

```js
export function el(ctx, tag, options, children, key) {
  const props = options === undefined || options === null ? {} : options
  const merged = key === undefined ? props : Object.assign({}, props, { key })
  const list = Array.isArray(children) ? children : [children]
  return ctx.h(tag, merged, list)
}
```

它总是传第三个参数，于是空数组也成了 children。而 `slider`、`checkbox`、`radio`、`input` 四个组件都写成 `el(ctx, 'input', {...}, [])`。React 对 void element 的规则是「一个 children 都不能有」，空数组同样违规。

`demo.dil` 的第一个组件块里就有 `<slider .../>`，所以第一帧渲染即崩溃，整张卡片消失。

### 10.8 隔离复现（不加载 DSH）

用仓库自带的 react 18.3.1 与 react-dom/server 直接验证，排除 DSH 与 profile 的一切因素：

```
react version: 18.3.1
THROW input with []              -> input is a self-closing tag and must neither have `children` ...
OK    input with no children arg -> <input type="range"/>
THROW img with []                -> img is a self-closing tag ...
OK    div with []                -> <div></div>
```

结论：`[]` 算 children，React 拒绝；不传才算合法。这条与 `lib/client.js` 的构建产物一致——`el(ctx, "input", {...}, [])` 原样出现在 bundle 里。

### 10.9 为什么 139 个测试没抓到这个缺陷

`renderBatch` 的单元测试用假的 `h` 工厂驱动，假工厂把 `(tag, props, kids)` 原样收下，不校验真实 React 对 void element 的 children 规则。于是测试全绿，第一帧就崩。

这是测试替身与真实运行时的语义差，不是某条用例写错。缺的是一道「用真 React 渲染一遍」的关口：`react-dom/server` 的 `renderToStaticMarkup` 就够，不需要浏览器。

### 10.10 处理状态

本次验证只做测量，未修改任何插件代码。缺陷已单独立项修复，修完需重新构建，再按第 10.1 节的三个门槛（fresh、字节数变化、sha256 变化）复验。在下一次实测之前，第 10 节的结论是：**围栏已接通，卡片渲染失败**。

### 10.11 踩到的命令行坑

`dsh` 的 `--patch` 是启动器自己的选项，必须写在 app 参数之前：

```powershell
# 正确
dsh --profile dil-test --patch <overlay.yml> --port 3099 --no-open

# 错误
dsh --profile dil-test --port 3099 --no-open --patch <overlay.yml>
# error: unknown option '--patch'
```

原因是 `--profile`、`--patch` 由启动器解析，而 `--port`、`--no-open` 属于 web app，写在其后的参数一律原样透传给 app。顺序写反时启动器看不到 `--patch`，app 又会把它当未知选项拒绝。

### 10.12 本次验证的边界

- 未修改 `packages/` 下任何源码。
- 未修改 dil-test profile 的配置文件；风格切换全部通过临时 `--patch` 覆盖件完成。
- acp / desktop / ds-bot / headless / qqbot / web 六个既有 profile 未触碰。
- 每轮结束都确认 3099 端口释放，无残留进程。
- 中间结果写在系统临时目录，未落进仓库。

## 11. 复验（2026-11-21 19:10）：崩溃已修复，卡片渲染成功

### 11.1 被测对象

```
commit      5260b89 fix(render): stop passing children to void and value tags
client.js   357 065 字节
sha256      1be8b0f665bb38bc71709faa24a6c0147c62b17067e524bd31c50f8e1ea4da8f
lib/index.js 39 024 字节
fresh       true（staleBy 0）
```

与第 10 节记录的 356 453 字节 / `eb6c1442…9c6c` 不同，是新的构建。dil-test profile 通过 junction 读到的是同一份文件。

### 11.2 修复内容

`packages/plugin/src/render/dom.js` 增加 `VOID_TAGS` 与 `VALUE_TAGS`，`el()` 对这两类不再传 children：

```js
if (VOID_TAGS.has(tag)) return ctx.h(tag, merged)
if (VALUE_TAGS.has(tag)) return vacant(children) ? ctx.h(tag, merged) : ctx.h(tag, merged, children)
```

改动只在 `el()` 内部，四个调用点未动。同时新增 `packages/plugin/test/react-contract.test.mjs`，用 `react-dom/server` 的 `renderToStaticMarkup` 把全部 66 个组件各渲染一遍——第 10.9 节记录的「假工厂看不见真 React 规则」这个缺口，从此有一道测试守住。

### 11.3 主结论

**第 10 节记录的崩溃已消除。** 四套风格各跑一轮，全部 `outcome=card`，控制台零错误、零异常、零 log 错误。

| 风格 | outcome | 卡片 | `pre code` | themeBytes | 控制台 | 端口释放 |
| --- | --- | --- | --- | --- | --- | --- |
| soft | card | 有 | 0 | 85 127 | 0 / 0 / 0 | 是 |
| neo | card | 有 | 0 | 85 127 | 0 / 0 / 0 | 是 |
| glass | card | 有 | 0 | 85 127 | 0 / 0 / 0 | 是 |
| lively | card | 有 | 0 | 85 127 | 0 / 0 / 0 | 是 |

四轮截图在验证过程的临时目录，卡片高度 766px，含标题、滑块、三格统计与折线图，与 `docs/demo.dil` 的内容一致。

判定口径见第 10.5 节与第 12 节：`.dil-fence` 存在、`pre code` 里不再有 demo 正文、页面无任何 `pre` 元素，三条同时满足才记 `card`。

### 11.4 已知缺陷一：交互全部失效（handler 未解码）

**现象。** 滑块拖不动，数字不变。程序化设值同样无效：

```
before:  { value: '8',  valueText: '8 人' }
set:     { before: '8', afterSet: '30', tracked: '8' }
after:   { value: '8',  valueText: '8 人', statNumbers: ['2784','348','348'] }
```

`afterSet` 为 30 说明原生 setter 生效，但 `tracked`（React 记录的 value）仍是 8：元素受控，React 立刻把它压回。真实鼠标拖动还会产生两个 `isTrusted` 的 `input` 事件（value 25、46），同样被压回。**模拟拖拽与程序化设值结果一致，因此这不是测试手法的问题。**

**根因定位到解码层，不是 React，也不是 DOM。** 页面里取到的 slider React props 有 `onChange` 键，但 `typeof props.onChange === 'undefined'`。离线隔离（不加载 DSH）逐层验证：

```
renderBatch(batch, { h, nodes, onHandler })   -> onHandler 调用 0 次，onChange 为 undefined
decodeBatch(batch, nodes, { onHandler })       -> onHandler 调用 0 次，onChange 为 undefined
decodeBatch(batch WITH batch.onHandler)        -> onHandler 调用 1 次，onChange 是函数
core decodeTree(..., { onHandler })            -> onHandler 调用 1 次（core 本身正确）
```

`render/index.js` 的 `renderBatch` 文档声明接受 `options.onHandler`，实际只把 `{ ops: [], strings: [] }` 交给 `decodeBatch`，**没有把 `onHandler` 传下去**；而 `decodeBatch(batch, nodes = new Map())` 的签名里没有第三个参数，`onHandler` 只能从 `batch.onHandler` 取。于是所有 handler 属性在解码阶段变成 `undefined`。

**影响面。** 凡是有 `onChange` / `onClick` 的组件都失效：slider、switch、checkbox、radio、segmented、select、input、textarea、stepper、rating、button、tabs。卡片能读，不能操作。

**处置。** 本条不属本次改动引入，是卡片第一次真正渲染出来之后才可能暴露的既有缺陷。已单独立项，本次只记录。

### 11.5 已知缺陷二：主题配置未生效（数据没到 client）

**现象。** 四轮分别用 `style: soft / neo / glass / lively` 的临时覆盖件启动，卡片根节点的 `data-dil-style` 四轮都是 `soft`。

**根因定位到配置通道，不在 CSS。** 注入的样式表 85 127 字节，四个风格选择器**全部存在**：

```
cssHasSoft  true
cssHasNeo   true
cssHasGlass true
cssHasLively true
```

四种风格的 CSS 是 `[data-dil-style="soft|neo|glass|lively"]` 作用域，样式表齐备，缺的是属性值。前端 `pluginStyle` 变量停在默认 `soft`。

**证据分级（重要，不要过度引用）。**

第 1 环，硬证据：`dsh --profile dil-test --patch <overlay> --dump-config` 的组合树里，dil-plugin 行确实拿到了 `config: {style: glass}`，启动器接受了覆盖件。

第 2 环，硬证据：页面里 `window.__DSH_BOOT__` 顶层的键是 `rev / release / entries / batches`，dil-plugin 的条目是

```json
{ "id": "dil-plugin", "url": "plugins/??dil-plugin/client.js&rev=43c88c0383da", "rev": "43c88c0383da" }
```

条目出现过的键只有 `id / url / rev / inject / immediately / external`，**没有 config 字段**。DSH 自带的 `@deepseek-ai/dsh-client-modules` 里 `BootPluginRow` 接口同样只有 `id / inject / immediately` 三个字段。也就是说，client 半体拿不到配置这件事，在启动图这一层就已经成立。

第 3 环，只有旁证，缺直接观测。我用 `Page.addScriptToEvaluateOnNewDocument` 在插件包执行前包住了 `__ModuleLoader__.load`，试图记录 `apply(ctx, config)` 的第二个参数。结果：卡片渲染成功（说明 `apply` 必然执行过），但记录里 `calls` 是空数组。原因是 DSH 在宿主初始化阶段就把当时已注册的 factory 全部物化了，钩子只赶上了之后的一次 `load`（`@deepseek-ai/dsh-client-modules`）。**我的钩子没能直接观测到 apply 的入参，这一环不算证据。**

旁证指向同一结论：DSH 里同类 client 插件读配置用的是**全局常量**而非 apply 第二个参数——`__DSH_CONTACT_CONFIG__`、`__DSH_SHORTCUTS_CONFIG__`、`__DSH_ACCOUNT_NOTIFICATIONS_CONFIG__`、`__DSH_DOCUMENT_PREVIEW_CONFIG__`，四个都在 `apply` 里用 `Schema` 校验后从 `globalThis` 读。dil-plugin 没有这样的全局量。

**结论的边界。** 「DSH 没有把 config 交给 client」由第 2 环直接支持；「client 半体的 `apply` 收到的第二参数为空」缺直接观测，属推断。将来若要坐实，应在 bundle 里临时插桩（读取时打印），而不是靠外部钩子抢加载时机。

**处置。** 与 11.4 一样，属既有缺陷，本次只记录。

### 11.6 两条缺陷的关系

两条互不相关，共同点是都只能在卡片真正渲染出来之后才暴露：第 10 节的崩溃把一切都挡住了。修复前，任何交互与主题问题都表现为「没有卡片」，无从观察。

### 11.7 本次验证的边界

- 未修改 `packages/` 下任何源码。
- 未修改 dil-test profile 的配置文件；四套风格的切换全部通过临时 `--patch` 覆盖件完成。
- acp / desktop / ds-bot / headless / qqbot / web 六个既有 profile 未触碰。
- 每轮结束都确认 3099 端口释放，无残留进程。
- 机器可读的中间结果全部留在系统临时目录，未落进仓库。

## 12. 复验方法论（长期适用，与具体某次验证解耦）

这一节记的是踩出来的通行做法，不属于第 10 或第 11 节任何一次具体验证。下次复验直接照做，不必重新试错。新增条目时保持同样的粒度：一条做法一段，写清楚「为什么」而不只是「怎么做」。

### 12.1 `--patch` 必须写在 app 参数之前

`dsh` 的启动器只解析 `--profile`、`--patch`、`--from-default-profile` 这类自己的选项；`--port`、`--no-open` 属于被启动的 app。**写在其后的参数一律原样透传给 app**，所以顺序写反时启动器看不到 `--patch`：

```powershell
# 正确
dsh --profile dil-test --patch <overlay.yml> --port 3099 --no-open

# 错误：启动器把 --patch 当成了 app 的参数
dsh --profile dil-test --port 3099 --no-open --patch <overlay.yml>
# error: unknown option '--patch'
```

临时覆盖件是改配置而不碰 profile 的办法：`--patch` 指向一个只含该插件行的 YAML，profile 目录里的 `cordis.patch.yml` 保持原样。覆盖件最小形态：

```yaml
- id: dil-plugin
  config:
    style: glass
```

### 12.2 调试端口不能猜，要向系统要

第一版脚本在固定区间里随机取 CDP 端口（`9210 + random(40)`），撞上了用户自己开的 Chrome：那个进程对 `/json/version`、`/json/list`、`/json/new` 一律返回 404，表现是 `CDP endpoint on 9222 never answered: status 404`，看起来像服务没起来，实际是连到了别人的浏览器。

正确做法是先向系统申请一个空闲端口，再交给 `--remote-debugging-port`：

```js
const server = net.createServer()
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
await new Promise((resolve) => server.close(resolve))
```

并且把实际使用的端口写进结果，不要假设它就是某一轮记住的那个数。同理，被测服务的端口被占用时应当直接退出，不要挂到别人的服务上继续测——那样测到的构建不是本次的构建。

### 12.3 三道门槛：构建必须是新的

实测前必须同时满足，缺一条就停下等重新构建：

1. `lib/client.js` 的 mtime 不早于 `src/**` 中最新者；
2. `lib/client.js` 的字节数与上一轮记录的不同；
3. `lib/client.js` 的 sha256 与上一轮记录的不同。

第 1 条挡的是「源码改了但没构建」，第 2、3 条挡的是「构建了但内容没变」或「拿到的是旧文件」。报告里必须写出被测的 commit 与 client.js 的 sha256，否则结论无法追溯。

### 12.4 先用假页面证明探针本身可用

CDP 链路（连接、取值、截图、控制台捕获）与被测应用是两件事。用一张本地空白页跑一遍，确认输入、事件、console 捕获、截图都正常，再去看应用：否则分不清「脚本坏了」和「应用坏了」。

### 12.5 探针写成文件，不要拼字符串

注入页面执行的探针如果用字符串拼接生成，一个漏掉的引号会让页面抛 `SyntaxError`，而脚本只会报「查不到元素」，看起来像页面没问题。把探针写成 `.js` 文件，先 `node --check` 校验，再整体读进来交给 `Runtime.evaluate`。

### 12.6 探针必须绑在它要测的那一个元素上

这一条先写失败的样子，因为它的教训比任何成功的经验都硬。

**失败的样子。** 每轮验证都在同一个会话里追加消息，页面上于是累积了多张卡片。当时的两个探针各写各的：盒子探针取「视口里第一个 `.dil-range`」，读数探针取 `document.querySelector('.dil-range')`，也就是第一张卡的。拖拽落在其中一张卡上，读数读的是另一张，结果恒为「值没变」。

这个错误的方向是**双向**的：

- 修复其实已经生效，却报成「没修好」；
- 反向同样成立——一次真实的回归，也可能因为拖拽恰好落在一张能动的卡上而被报成「修好了」。

两次读到的数字都很像真的，因为两张卡确实都是正常渲染的卡片。区别只在「读的是哪一张」，而这一点在结果里看不出来。

**做法。** 一个动作只针对一个元素，取元素与读结果必须来自同一个引用。多卡页面里按「本轮新增的那一张」定位，而不是按 DOM 顺序取第一个：

```js
const cards = [...document.querySelectorAll('.dil-fence')]
const card = cards[cards.length - 1]   // 本轮的新卡，历史卡片留在页面上
const range = card.querySelector('.dil-range')
```

并且坐标类交互（CDP 的鼠标事件）用的是**视口坐标**，元素在折叠线以下时点到的完全是别处，所以动鼠标之前先 `scrollIntoView`，再读 `getBoundingClientRect()`。

**判据。** 一次交互是否生效，要看三个层面同时变化，而不只是 DOM 的值：控件自身的值、界面上显示该值的文本、由该值算出来的其他数字。只变一个，说明链路在某处断了。

### 12.7 结果写到临时目录，结论才进仓库

每轮的截图、JSON、日志都留在系统临时目录；仓库里只写结论性的 Markdown 与最终要留档的图片。中途把机器可读结果写进 `docs/` 会污染工作区，也容易和别人的改动混在一起。

## 13. 复验（2026-11-21 20:48）：滑块已修复，主题被 Config 校验阻塞

### 13.1 被测对象

```
commit      e2a11ea fix(client): resolve handler ids while the batch is decoded
client.js   358 179 字节
sha256      324ad03625578c703c556394b5ad77bac2d33ece5bfe8a63bfe2a29bb894d3d0
lib/index.js 39 663 字节
fresh       true（staleBy 0）
```

与第 11 节的 357 065 字节 / `1be8b0f6…da8f` 不同，是新的构建。dil-test profile 通过 junction 读到同一份文件，磁盘与 profile 两侧的字节数与 sha256 一致。

### 13.2 本轮修复内容

两件事，对应第 11.4 与 11.5 记录的两个缺陷：

1. **交互失效**：`decodeBatch` 增加第三个参数承载解析器，`renderBatch` 把它传下去，`client.js` 两处解码点都带上。
2. **主题失效**：`host.js` 通过 `webserver/index-inject` 发布 `__DIL_PLUGIN_CONFIG__`，client 读取它。

### 13.3 主结论：交互已修复，且证明是运行时重算

四套风格各跑一轮，滑块全部可用，控制台全部干净。

| 风格 | 卡片 | dataStyle | 滑块 | 座位数 | 年费 | 控制台 |
| --- | --- | --- | --- | --- | --- | --- |
| soft | card | soft | 通过 | 8 → 43 | 2 784 → 14 964 | 0 / 0 / 0 |
| neo | card | soft | 通过 | 8 → 43 | 2 784 → 14 964 | 0 / 0 / 0 |
| glass | card | soft | 通过 | 8 → 43 | 2 784 → 14 964 | 0 / 0 / 0 |
| lively | card | soft | 通过 | 8 → 43 | 2 784 → 14 964 | 0 / 0 / 0 |

三个层面同时变化，不是只改了 DOM 上的值：

- 控件自身：`input[type=range]` 的 `value` 从 `8` 变成 `43`；
- 显示文本：`.dil-slider-value` 从 `8 人` 变成 `43 人`；
- 派生数字：指标卡「年费 (USD)」从 `2784` 变成 `14964`（另两格是源文件里的字面量 `348`，按设计不变，见 13.4）。

### 13.4 算式核对：数值来自本地重算，不是界面写死

`docs/demo.dil` 里年费的表达式是 `seats * 29 * 12`，而 `29 × 12 = 348` 正好是每人每年的费用，所以「年费」也可以写成 `seats × 348`。两式必然同值：

```
43 × 348    = 14 964
43 × 29 × 12 = 14 964
8 × 29 × 12  =  2 784   （拖动前）
```

与实测的 `8 人 / 2784` → `43 人 / 14964` 逐项对得上。**这说明拖动之后价格是在浏览器内重新算出来的，而不是把显示数字换掉。** 第 11.4 节记录的那条「handler 在解码阶段丢失」的缺陷，已经从根上消除。

需要一并记住的是：`demo.dil` 的三格指标里，只有第一格「年费 (USD)」绑定表达式 `yearly`；另两格「人均年费」「月均」在源文件里就是字面量 `348`，**不随座位数变化**。实测里它们始终停在 `348`，是正确行为，不是没刷新。判据因此只看第一格：数字变了不算数，必须同时满足「拖动后值变」与「第一格数字等于新座位数乘以 348」。

### 13.5 主题仍未生效：阻塞点已定到一行

四轮 `dataStyle` 全部是 `soft`，页面里 `__DIL_PLUGIN_CONFIG__` 不存在。

**根因。** 启动 dil-test 时 stderr 第一条就是：

```
dsh: warning: 1 entry did not activate
dil-plugin (dil-plugin): TypeError: Cannot read properties of undefined (reading 'validate')
    at resolveConfig (.../@deepseek-ai/cordis/lib/index.js:246:45)
    at Fiber.resolveConfig (.../cordis/lib/index.js:666:24)
    at file:///C:/Users/xincy/.dsh/profiles/dil-test/#dil-plugin
```

cordis 的解析器要求插件 `Config` 是 Standard Schema：

```js
function resolveConfig(runtime, config) {
  if (!runtime.Config) return config
  const result = runtime.Config['~standard'].validate(config)
  ...
}
```

而 `host.js` 导出的 `Config` 是普通 JSON Schema 对象，没有 `~standard`，于是 `.validate` 抛错，**整个 dil-plugin host fiber 不激活**。`apply` 的第一行就是 `publishConfig(ctx, config)`，所以监听从未注册，页面拿不到配置，client 停在默认 `soft`。

**旁证：`dil_check` 也不可用。** 工具注册同样写在 `apply` 里。实测在该 profile 里没有 `dil_check`，启动日志里 dil-plugin 只有失败那一条记录。这与「fiber 未激活」一致；如果 `dil_check` 能调，反而说明上面的判断有误。

**隔离验证。** 用一个记录型假 ctx 直接调用真实的 `apply`（绕开 cordis 的配置校验），监听注册与行为都是对的：

```
listeners registered: webserver/index-inject, session/event
after calling the listener, table: [{ kind: 'global', name: '__DIL_PLUGIN_CONFIG__', value: { enabled: true, style: 'glass' } }]
```

即：**逻辑正确，只差 Config 声明这一道门。** 修好 `Config` 之后 `publishConfig` 会正常注册，主题应当随之生效，届时需按第 12.3 节的三道门槛重新构建并复验。

### 13.6 本轮检验了什么、没检验什么

| 项目 | 结论 |
| --- | --- |
| 围栏渲染成卡片 | 通过（四轮） |
| 控制台零错误零异常 | 通过（四轮） |
| 滑块交互与价格重算 | 通过（四轮） |
| 四套主题切换 | **未通过**，阻塞于 Config 校验 |
| `dil_check` 工具 | **不可用**，与主题同一根因 |

### 13.7 本次验证的边界

- 未修改 `packages/` 下任何源码，未修改 profile 配置。
- 四套风格的切换全部通过临时 `--patch` 覆盖件完成。
- acp / desktop / ds-bot / headless / qqbot / web 六个既有 profile 未触碰。
- 每轮结束确认 3099 端口释放，无残留进程。
- 机器可读的中间结果留在系统临时目录。

## 14. 测试层与宿主层之间已知的三处断层

这一节记的是同一类问题的三个实例：**测试全绿，宿主里却不成立**。它们不是某条用例写错，而是测试层的模拟与真实宿主的运行环境之间存在缝隙。分两栏，因为两栏的解决办法不同。

### 14.1 模拟不够真（靠提高保真度解决）

**① 假 `h` 工厂不校验 React 契约。**

渲染层的单元测试用一个假的元素工厂驱动，工厂把 `(tag, props, kids)` 原样收下，于是 React 真实会拒绝的东西它照单全收——例如给 `input` 传一个空数组作为 children。139 个测试因此全绿，卡片却在第一帧崩溃（第 10 节）。

解决办法：用 `react-dom/server` 的 `renderToStaticMarkup` 真渲染一遍，让 React 自己当裁判。`packages/plugin/test/react-contract.test.mjs` 补上了这一层，并遍历全部 66 个组件。

**② cordis 的 Config 校验在模块之外。**

插件的 `apply` 与 `Config` 在模块测试里可以直接调用、直接断言，但真实宿主在调用 `apply` 之前还会先用 `Config` 做一次 schema 校验。那一步不在任何模块测试里，所以 `Config` 声明不合规时，测试照旧全绿，而宿主里 `apply` 从头到尾没有执行（第 13.5 节）。

解决办法：测试里按宿主的契约调用一次——校验 `Config` 是否满足 Standard Schema，再调用 `apply`。这仍是模拟，但比「直接调用 apply」真一层。

### 14.2 契约只在真实宿主里成立（只能靠实测）

**③ `webserver/index-inject` 事件会不会来。**

用一个记录型假 ctx 手动触发监听，可以验证「事件来了之后我把行推对了」——第 13.5 节就是这么做的，也拿到了正确结果。但它验证不了另一半：**真实宿主会不会发出这个事件、什么时候发、发的时候插件是否已经注册了监听。**

这一栏与前两条性质不同。前两条可以靠提高模拟保真度收敛；这一条不行——事件由宿主在渲染页面时触发，模块测试里没有宿主，也就没有事件。唯一可靠的验证是真机实测：起一次真实服务，看页面里那个全局量是否存在。

同理适用于其它「宿主在某个时机调用插件」的契约：工具是否真的注册成功、`ctx.llm` 与 `sessions` 是否真的注入、client 半体的 `apply` 是否真的被调用。这些的正确性证据只能来自运行中的宿主，不能来自模块测试。

### 14.3 写测试时怎么用这三条

新增一个模块时，按下面三问检查，而不是只看测试是否全绿：

1. 这个模块依赖的第三方库有没有「真实环境才检查」的规则？有就让它真跑一遍（对应 ①）。
2. 宿主在调用我的代码之前或之后，会不会还有一步我没在测试里做？有就补一步（对应 ②）。
3. 我的代码依赖宿主「在某个时机通知我」吗？是的话，模块测试只能验证收到通知之后的正确性，收到之前的一半必须留给真机实测，并写进验证记录（对应 ③）。

## 15. 复验（2026-11-21 21:05）：host 半体首次挂载，四套主题全部生效

### 15.1 被测对象

```
commit      2e5f967 fix(config): make Config a Standard Schema so the host fiber mounts
client.js   358 179 字节  sha256 324ad036…894d3d0（未变）
lib/index.js 41 657 字节（上一轮 39 663，本轮 +1 994）
fresh       true（staleBy 0）
```

注意这一轮 **client 半体没变，变的是 host**。这也决定了验收重点：不是前端渲染，而是 host fiber 是否真的挂载。

### 15.2 主结论：host 半体第一次真正运行

三条独立证据，按可靠性从高到低。

**① 启动不再报警。** 上一轮 stderr 第一条是 `dsh: warning: 1 entry did not activate` 加 `resolveConfig` 栈；本轮同一条命令：

```
=== stderr ===
(stderr empty)
=== stdout ===
dsh web: http://127.0.0.1:3099/?token=<redacted>
```

**② `dil_check` 出现在模型请求头里。** 工具由 host 的 `apply` 注册，它出现即证明 `apply` 执行过。取证方法与假阳性见 15.5。

**③ 页面里出现了配置全局量。** `globalThis.__DIL_PLUGIN_CONFIG__` 从不存在变为存在，它由 `publishConfig` 注册的 `webserver/index-inject` 监听写入。

### 15.3 这次修复的分量：在此之前全是死代码

fiber 不激活时，`host.js` 的 `apply` 一行都没执行过，于是下面这些从落地起就没有运行过一次：

| 能力 | 位置 | 依赖点 |
| --- | --- | --- |
| `dil_check` 工具 | `host.js` 的 `ctx.tools.register` | 只在 `apply` 里注册 |
| 配置发布 | `publishConfig` | 只在 `apply` 首行调用 |
| 修复链 | `repair/` 八个文件（chain / coordinator / fences / index / levels / observer / sha256 / trigger） | 由 `apply` 里的 `createRepair(ctx)` 建立 |
| 观测记录 | `repair/observer.js` 的 200 条环形记录 | 由修复链持有 |
| 会话事件订阅 | `ctx.on('session/event', …)` | 只在 `apply` 里注册 |

也就是说，本轮之前的所有实测——第 10 节的崩溃、第 11 与 13 节的渲染与交互——验证的都只是 **client 半体**。host 半体是这次才第一次参与运行。主题能生效只是其中最表面的一项。

### 15.4 四套主题全部生效

四套风格串行、单端口、每轮独立起停。判定同时要求五项，缺一即 FAIL：

| 风格 | 判定 | 卡片 | `dataStyle` | 配置全局量 | 滑块 | 控制台 |
| --- | --- | --- | --- | --- | --- | --- |
| soft | PASS | card | soft | 已发布 | 8→43 | 0 / 0 / 0 |
| neo | PASS | card | neo | 已发布 | 8→43 | 0 / 0 / 0 |
| glass | PASS | card | glass | 已发布 | 8→43 | 0 / 0 / 0 |
| lively | PASS | card | lively | 已发布 | 8→43 | 0 / 0 / 0 |

四轮的 `dataStyle` 各不相同，且与当轮 `--patch` 覆盖件里的 `style` 一一对应。第 11.5 与 13.5 记录的主题失效到此消除。

**关于「配置全局量」的读数。** 不带覆盖件时它是 `{"enabled":true,"style":"soft"}`，那是默认值，**不能**当作主题是否生效的证据。本轮四轮都带覆盖件，判定用的是卡片实际的 `data-dil-style`，与全局量对照。

### 15.5 `dil_check` 的取证：一次真实的假阳性

这一条单独写，因为第一次的取法是错的，而错误的取法看起来完全正确。

**错误取法。** 起服务、跑一轮对话，然后找「最新的 session 文件」解压搜 `dil_check`。结果：

```
dilCheckInSession: true
dilCheckOccurrences: 59
firstHitType: 'tool/ptc-dispatch'
firstHitSnippet: …（task-23 的任务描述文本，里面讨论的正是 dil_check 这个名字）…
```

**为什么是假阳性。** 那次命中的不是被测会话，而是**本 agent 自己的会话**——我这一路都在讨论 `dil_check` 这个词，任务描述、报告、代码片段里到处是它。59 次命中全部来自语料本身，没有一次来自工具注册。这就是 12.1 之外的另一类污染：**搜索词与语料同源**。

这份错误结果曾以 `results/dil-check-session.json` 的形式存在（`dilCheckInSession: true`、`dilCheckOccurrences: 59`、`firstHitType: "tool/ptc-dispatch"`）。**它不再作为任何结论的证据**，保留在这里只为说明错误取法长什么样。有效证据是后一份 `results/dil-check-session2.json`，它按唯一标记定位会话后读的 `request/header`。

**正确取法。** 工具不推送到页面，`/api/tools` 一律 404，所以只能从「模型实际收到了什么」入手：

1. 让被测标签页发一条带**唯一标记**的消息（如 `DILCHK7741`）；
2. 在所有 session 文件里按这个标记反查，定位到真正的被测会话；
3. 解压该文件，读 `request/header` 事件——它是这一轮发给模型的完整请求头；
4. 在请求头里找工具 schema。

```json
{ "name": "dil_check", "description": "Compile the DIL fenced blocks in your latest reply with dil-core …" }
```

**结论。** 「会话里能搜到某个词」不是证据；「模型在这一轮的请求头里收到了这个工具」才是。判定工具是否注册，要读请求，不要读语料。

### 15.6 回归检查

| 项目 | 结果 |
| --- | --- |
| 围栏渲染成卡片 | 四轮通过 |
| 滑块交互 | 四轮通过，8→43，第一格 2 784→14 964 |
| 控制台 | 四轮 0 / 0 / 0 |
| 端口清理 | 每轮释放，无残留进程 |

修 `Config` 没有把渲染或交互弄坏。

### 15.7 本次验证的边界

- 未修改 `packages/` 下任何源码，未修改 profile 配置。
- 风格切换全部通过临时 `--patch` 覆盖件完成。
- acp / desktop / ds-bot / headless / qqbot / web 六个既有 profile 未触碰。
- 机器可读的中间结果留在系统临时目录，仓库只写结论。

### 15.8 三次复验的结论轨迹

| 节 | 被测构建 | 围栏渲染 | 交互 | 主题 | host 半体 |
| --- | --- | --- | --- | --- | --- |
| 第 10 节 | 356 453 | 崩溃 | — | — | 未挂载 |
| 第 11 节 | 357 065 | 通过 | 失效 | 未生效 | 未挂载 |
| 第 13 节 | 358 179 | 通过 | 通过 | 未生效 | 未挂载 |
| 第 15 节 | host 41 657 | 通过 | 通过 | 通过 | **已挂载** |

## 16. 修复链实测（2026-11-21 21:45）：挂载了，但一条也走不通

第 15 节证明 host 半体第一次真正运行。本节问的是另一件事：`packages/plugin/src/repair/` 那八个文件**被真实围栏触发过没有**。

结论先说：**没有触发过，而且按现在的代码也触发不了。** 三个独立的断点，任意一个都足以让修复不发生：

| # | 断点 | 位置 | 实测证据 |
| --- | --- | --- | --- |
| 1 | hard 失败在宿主侧不可见 | `host.js` `inspectReply` + `repair/levels.js` | `classifyReport` 无 `loadErrors` 时 `level=none`，`planRepair` 返回 `problems=0` |
| 2 | soft 走了进去，取 `ctx.llm` 时抛错 | `host.js:416` | `requestRepair THREW: cannot get property "llm" without inject` |
| 3 | 修复结果到不了页面 | `client.js` `setRepairRecords` 无调用者 | 全仓库 grep 只有定义，没有调用 |

以下按证据链逐条记录。

### 16.1 被测对象

| 项目 | 值 |
| --- | --- |
| 仓库 HEAD | `d4b52f8 docs: record the four-style verification and the host mount` |
| `lib/client.js` | 358 179 字节，sha256 `324ad036…` |
| `lib/index.js` | 41 685 字节，sha256 `fdeaf142…` |
| profile | `dil-test`，provider `opendesign/deepseek-v4.1-flash`，`reasoningEffort: high` |
| 端口 | 3099（每轮结束确认释放） |

`lib/index.js` 本轮实测 41 685 字节 / `fdeaf142…`，与任务简报里的 41 657 / `9D654C29…` 不一致。`git status` 只显示 `docs/profile-test.md` 一处修改，`packages/` 与构建产物均未改动，所以这是同一份文件在两次测量之间的差异，不是本轮改了什么。简报那组数字的来源需要核对；本节一律以本轮实测值为准。

### 16.2 三条故意的失败围栏

每条单独发在一个新会话里，用户消息首行带唯一标记（`HARD1…` / `SOFT1…` / `WEAK1…`），用于事后反查是哪个会话文件。

```dil
## 重名声明

{@body const n = 1}
{@body const n = 2}

<box border radius="lg" padding={4} gap={3}>
  <title size="xl">n = ${n}</title>
  <statRow items={[{label:"值", value: n}]}/>
</box>
```

这是 hard 用例。soft 用例把 `statRow` 写成 `statRoww`；weak 用例在正常组件上加一个 `bogus={1}`。

页面读数（三次发送后，每轮各观察 45 秒）：

| 用例 | 卡片数 | 卡片正文 | 45 秒后是否变化 |
| --- | --- | --- | --- |
| hard | 1 | 只剩标题「重名声明」，正文空白 | 无变化 |
| soft | 2 | `DIL: unsupported component <statRoww> not in the dil-core catalog` | 无变化 |
| weak | 3 | 正文正常，`bogus` 被丢弃 | 无变化 |

三者都没有被修复版替换。但「页面没变」有两种可能：没发起修复，或修了但没送到页面。下面分开取证。

### 16.3 修复请求有没有发出去：日志代理

修复调用走 `ctx.llm`，**不产生 Session 事件**，所以会话文件里查不到。为了让它可观测，用一个临时 `--patch` 覆盖件把 `llm-pi-ai` 的 `baseURL` 指到本机日志代理（`127.0.0.1:3199`），代理转发到原上游并记录每个请求。

三次对话共四次模型请求，全部被记录：

| 请求 | 字节 | messages | 说明 |
| --- | --- | --- | --- |
| 第 1 轮 | 51 713 | 6 | 主回复 |
| 会话标题 | 1 225 | 2 | `session-title-first-prompt-llm` |
| 第 2 轮 | 53 498 | 8 | 主回复 |
| 第 3 轮 | 54 364 | 10 | 主回复 |

修复提示词的首句「你刚才的回答里有 DIL 块」在代理日志中出现 **0 次**。

同一批会话文件里 `turn/end` 事件确实存在（3 个），所以不是没等到触发点。请求头里的工具列表有 33 个，`dil_check` 在其中，说明 `apply()` 跑到了 `tools.register`。

### 16.4 断点一：hard 级在宿主侧架构上不可达

先记事实，再记判断。

**事实。**`host.js` 的 `inspectReply` 只调用 `compileSummary`，而编译期诊断对「重名声明」是空的——重名要到**求值**时才炸，编译期看不出来：

```
compileDil(重名块).diagnostics  ->  []
对 compileDil(重名块).code 求值   ->  SyntaxError: Identifier 'n' has already been declared
```

（第二行是本轮在**进程外**的取证，`new Function` 只用了一次，用完即弃，仓库未改；它不是给宿主的建议，原因见下。）

`load_program_failed` 这个 hard 码要靠 `loadErrors` 注入，`planRepair` 的入参里有这一项，而宿主从来没有传过它。所以真实链路里：

```
classifyReport(report)                     ->  level=none, codes=[], repair=[]
classifyReport(report, {loadErrors: Map})  ->  level=hard, codes=[load_program_failed]
planRepair({reply, report})                ->  problems=0, prompt=null
```

`loadErrors` 在 `packages/` 里只出现在类型注释与 `planRepair`/`classifyReport` 的签名上，测试目录 grep `loadErrors` **零命中**。

**判断：这不是「还没接上」，是「按设计接不上」。**

直白的修法是在宿主侧对每个 fence 试求值，把 `SyntaxError` 收成 `Map<index, error>` 再传进 `planRepair`。这条路被仓库的一条硬边界挡住，而那条边界是明文写下的：

| 位置 | 原文 |
| --- | --- |
| `packages/core/src/parse/CONTRACTS.md:25` | 「**从不执行模型代码。** 字面量由 `literal.js` 手写读取，属性、表达式与语句一律以源码文本原样保留。这里没有 `eval`、`new Function`、`Function`。」 |
| `packages/core/src/parse/literal.js:5` | 「read here by hand rather than handed to `new Function`」 |
| `packages/plugin/src/generated/runner-source.js:7` | 「Model-written programs are evaluated here and never in the page.」 |

`host.js` 与 `repair/` 里 `new Function` **0 处**。全仓库其余 4 处调用点逐处核过，没有一处是 **DSH 宿主**把模型写的代码拿去执行：

| 位置 | 作用 | 执行的代码来自 |
| --- | --- | --- |
| `packages/core/src/composite.js:26,138` | `const Instantiate = Function`，加载时把**预置组件**编译成可调用体 | 仓库自带的 `COMPOSITE_SOURCES`（四个内置组件），不是模型输出 |
| `packages/plugin/src/generated/runner-source.js` | 沙箱 runner 的源码字符串，本身是预生成产物 | 在页面沙箱内求值 |
| `packages/cli/src/render.js:189` | `evaluateProgram()`，命令行渲染器执行编译产物 | **模型写的代码**，但只在 CLI 本地渲染路径，不在 DSH 宿主链路 |
| `packages/core/test/composite.test.mjs:34`、`packages/plugin/test/plugin.test.mjs:322` | 断言编译产物是合法函数表达式 | 测试夹具 |

两处需要说明。`composite.js` 的 `instantiate()` 只在 `buildComposites` 里被调用，入参是仓库写死的四个预置组件，与模型写的卡无关。

`cli/render.js` 的 `evaluateProgram()` 确实执行编译产物，但**同样一行 `new Function`，在两个位置的安全含义不同**：CLI 是本机命令行工具，开发者自己决定渲染什么；DSH 宿主接入的是一个模型正在往里写东西的运行环境，被执行的文本可能受提示注入影响。所以这条边界写在「DSH 宿主」这一层，不是「整个仓库」这一层——把两者混为一谈，会得出「仓库无处执行模型代码」的错误结论，也会让「CLI 能做所以宿主也能做」看起来成立。

**结论：hard 级的输入在页面沙箱里产生，宿主既拿不到，也不该为了拿它去打穿那道墙。** 这不是本轮没做，是这条能力在当前架构下不可达；要让它可达，得先有一条从沙箱把「程序加载失败」传回宿主的通道，而那是一条新的设计，不是补一个参数。

因此 spec 写的第一档「必触发修复」，在宿主侧目前没有、也无法在不改架构的前提下得到输入。它应当在 spec 里被标注为依赖沙箱回报，而不是被当作已实现。

### 16.5 断点二：soft 触发了，取 `ctx.llm` 时抛错

在进程内直接驱动 `createRepair(...).trigger.onEvent`，soft 用例能走到发请求这一步：

```
prompt: "你刚才的回答里有 DIL 块没能按原意渲染。…"
results: [{index:0, ok:false, attempt:1, code:null, reason:"request-failed"}]
observer: [{sessionId, index:0, codes:["unknown_component"], attempt:1, level:"soft", durationMs:0, ok:false}]
```

`request-failed` 的原因在真实宿主里拿到了。`host.js` 第 31 行是 `export const inject = ['tools']`，而第 416 行 `requestRepair` 第一句就是 `const llm = ctx.llm`。cordis 对未在 `inject` 里声明的服务属性会抛错。用与 `dil-plugin` 完全相同的声明建探针，在真实的 `turn/end` 回调里读同一个属性：

```
ctx.llm        THREW: cannot get property "llm" without inject
ctx.sessions   THREW: cannot get property "sessions" without inject
ctx.get('llm') -> object, prepareCall=function
延后一个微任务再读 ctx.llm  ->  仍然 THREW（不是时序问题，是访问门控）
```

直接调用 `dil-plugin` 自己的 `requestRepair`，报的是同一条：

```
requestRepair THREW: cannot get property "llm" without inject
```

注释里写的是「`llm` is optional，没有就返回 null」，实际是抛异常而不是返回 `null`。`ctx.sessions` 在本插件里没有被直接访问（`repair/trigger.js` 用的是 `session.snapshotEvents()`），但同一份声明下同样抛错，将来谁去读都会踩。

`apply()` 本身没有因此中断：`ctx.llm` 的读取在 `requestRepair` 内部，只有真正要发修复请求时才执行，所以 `dil_check` 注册、主题配置发布、`session/event` 监听全部正常。这解释了「工具在、修复不在」。

### 16.6 断点三：修复成功也到不了页面

`src/client.js` 里围栏层通过 `recordsOf()` 问「这张卡有没有修复记录」，而这个函数依赖 `setRepairRecords(lookup)` 注入。全仓库 grep 下来，`setRepairRecords` **只有定义，没有调用者**：

| 符号 | 出现处 |
| --- | --- |
| `let repairRecords = null` | `src/client.js:102` |
| `setRepairRecords(lookup)` | `src/client.js:109` |
| 调用 `setRepairRecords(...)` | 无 |

注释称「a host that can hand them over wires it in」，缺口在于宿主没有一条能把 fence 身份（`lang/meta`）与 coordinator 里那批 records 对上的通路。因此即使前两个断点都修好、模型也给了正确的围栏，页面画的仍然是模型原来那段文本。

### 16.7 k=2 与去重：逻辑正确，但宿主里到不了

这两条是纯策略，能在进程内单独验证。k 取 `MAX_ATTEMPTS = 2`，用四次**内容各不相同**的失败，避免去重混进来：

| 第几次 | planProblems | 模型调用 | 说明 |
| --- | --- | --- | --- |
| 1 | 1 | 1 | attempt=1 |
| 2 | 1 | 1 | attempt=2 |
| 3 | 0 | 0 | 已用满 k |
| 4 | 0 | 0 | 已用满 k |

去重单独测，同一条回复连发三次：

| 第几次 | prompt | skipped |
| --- | --- | --- |
| 1 | built | — |
| 2 | null | `["duplicate"]` |
| 3 | null | `["duplicate"]` |

内容改一个字符后 `problems=1`，去重键随之变化，符合「改一个字不算重复」的设计。

**但这两条在真实宿主里一次也没有被执行到**：hard 根本进不来（16.4），soft 在第一次调用就抛错（16.5），第二个 attempt 永远不会出现。因此它们是「单元层面成立、集成层面未被执行」，不能记作本轮的证实。

### 16.8 结论

| 要验证的行为 | 结论 | 依据 |
| --- | --- | --- |
| hard 触发 | **未证实；按架构不可达** | `planRepair` 无 `loadErrors` 时 `problems=0`；`loadErrors` 的输入在页面沙箱里，宿主侧补它需要执行模型代码，而这是仓库明文禁止的（16.4） |
| soft 触发 | **未证实** | 走到了发请求，但 `ctx.llm` 抛错，`request-failed` |
| weak 不触发 | **未证实** | 页面确实没变化、代理日志也确实没有请求，但同一条链在 soft 上就没能走通，无法把「没变化」归因于 weak 分级 |
| k=2 上限 | **单元层成立，集成层未执行** | 进程内 4 次不同失败只调用 2 次；宿主里到不了 |
| 去重 | **单元层成立，集成层未执行** | 同一条回复 3 次只调用 1 次；宿主里到不了 |
| 修复结果填回页面 | **未证实，且有明确断点** | `setRepairRecords` 无调用者 |

「weak 不触发」这一条特别说明：本轮观察到的现象（弱诊断卡正常、无请求、无角标）与规格一致，但**现象一致不等于行为被证实**。要证实它，需要先让 soft 那条链真正跑通，再看 weak 是否安静。本轮没有做到，因为做不到。

六个字段的读法要分清：「未证实」是证据不足，「不可达」是有证据表明按当前设计做不到，「单元层成立」是逻辑对但集成层没跑过。三者混写会让后续修复误判工作量——把不可达当未证实，就会去补一个补不上的参数。

### 16.9 这一节没有做什么

- 未修改 `packages/` 下任何源码，未修改 profile 配置。
- 代理覆盖件、诊断插件、全部探针脚本都在系统临时目录（`%TEMP%\dil-verify\repair2-*`）。
- acp / desktop / ds-bot / headless / qqbot / web 六个既有 profile 未触碰。
- 端口 3099 与代理 3199 每轮结束确认释放，无残留 `node` / `chrome` 进程。

### 16.10 取证方法的两条经验

**其一，观测点要放在行为真正发生的那一层。** 修复调用不产生 Session 事件，会话文件里永远查不到它。这轮之所以能把「没触发」和「触发了但炸了」分开，靠的是把 provider 的 `baseURL` 临时指向本机日志代理——那是唯一能看到这次调用的地方。

**其二，搜索词与语料同源，是这类取证的结构性问题，不是一次性的坑。**

第 15.5 节已经记过一次：搜 `dil_check` 得到 59 次命中，全部来自任务描述本身，没有一次来自工具注册。这一轮**又踩了一遍**，而且换了形状：这次搜的是我自己刚生成的随机标记 `HARD1mwqfsi3l`，看起来已经足够唯一，第一遍扫描仍然先命中了**本 agent 自己的会话**——因为我把标记写进了任务描述和脚本参数，它同时在两条会话里存在。

两次踩坑的共同结构是：**取证者自己写的字，和被测对象产生的字，落在同一个可搜索空间里**。只要取证者的会话与被测会话同仓、同目录、同一套检索范围，任何标记都会同时存在于两边。加长标记、加随机后缀都不解决这个问题，因为取证者必然会把它写下来。

这一轮有效的取法是换判据，不是换标记：

| 判据 | 结果 |
| --- | --- |
| 搜裸标记 `HARD1` | 命中 2 个会话，先返回自己那个 |
| 搜完整提示句并限定 `user/message` 事件 | 命中 1 个，是被测会话 |
| 排除条件：会话内有 `turn/end` 且 `cwd` 为被测仓库 | 同样只剩被测会话 |

可复用的规则：**定位被测会话时，不要只用一个自造字符串，要用「只有被测对象才会产生的结构」**——这里是一条带完整句式的真实用户消息、加上事件类型限定、加上该会话必须具备的 `turn/end`。标记只用来在候选里做最后确认，不用来缩小候选。

## 17. 复验（2026-11-21 23:15）：修复请求第一次真正发出，修复版仍停在宿主里

第 16 节留下的事实是「三次实测、零次修复请求」，原因定位到断点二：`requestRepair` 第一句读 `ctx.llm`，cordis 对未在 `inject` 里声明的服务抛错，请求根本没发出去。`766d512` 把这一处改成探测式访问（`optionalService`，内部走 `ctx.get(name)`），并补了 110 行测试。

本节只问一件事：**真实 profile 里，这一次修复请求发出去了没有。**

结论：**发出去了，三轮全中。** 这是 `packages/plugin/src/repair/` 第一次在真实宿主里跑到发请求这一步；模型也回了修复版，`statRoww` 被改成 `statRow`。页面仍然画着降级文本，断点三原样未动。

| 要验证的行为 | 第 16 节 | 本节实测 |
| --- | --- | --- |
| soft 触发，修复请求发出 | 未证实（`ctx.llm` 抛错，`request-failed`） | **已证实，3/3** |
| 模型返回修复版 | 没走到这一步 | 已证实，完整答复可读（17.5） |
| 修复版渲染到页面 | 未证实，有明确断点 | **仍然为否**；本轮第一次同时看到「修复已完成」与「页面没变」 |
| hard 触发 | 按架构不可达 | 未触碰，维持第 16 节判断 |

### 17.1 被测对象

| 项目 | 值 |
| --- | --- |
| 仓库 HEAD | `766d512 fix(repair): probe optional services, and pin the no-eval boundary` |
| `lib/client.js` | 358 179 字节，sha256 `324ad03625578c703c556394b5ad77bac2d33ece5bfe8a63bfe2a29bb894d3d0` |
| `lib/index.js` | 41 924 字节，sha256 `b22354a2a606fb4610aa1e12fe0ef376e796c61dfc85fcc6425c91fc957cacca` |
| 新鲜度 | `npm run check:freshness` 输出 `bundles are newer than their sources` |
| profile | `dil-test`，provider `opendesign/deepseek-v4.1-flash`，`reasoningEffort: high` |
| 端口 | 3099（每轮结束确认释放），日志代理 3199 |

`lib/client.js` 的字节数与 sha256 与第 16 节完全相同，因为本轮改的是主机侧；`lib/index.js` 从 41 685 字节 / `fdeaf142…` 变成 41 924 字节 / `b22354a2…`，差的 239 字节里包含 `optionalService` 与它的注释。

### 17.2 取证设置

修复调用走 `ctx.llm`，**不产生 Session 事件**（本轮再次确认，见 17.7），所以会话文件里永远看不到它。唯一能看到这次调用的位置仍是 provider 前面的日志代理。

```
# 1. 日志代理：监听 3199，转发 https://amr-link.open-design.ai，落盘每个请求与响应
node repair3-proxy-full.mjs --port 3199 --log results/repair3-proxy-<stamp>.jsonl

# 2. 覆盖件一：把 provider 的 baseURL 指到代理（上轮留档的 repair2-overlay-proxy.yml）
- id: llm-pi-ai
  config:
    providers:
      opendesign:
        baseURL: http://127.0.0.1:3199/v1

# 3. 覆盖件二：insert 一个探针插件（声明与 dil-plugin 相同：inject: ['tools']）
- insert:
    - id: dil-probe-repair3
      name: 'file:///…/repair3-probe-host.mjs'

# 4. 启动：两个 --patch 都在 app 参数之前（第 12.1 节）
dsh --profile dil-test --patch repair2-overlay-proxy.yml --patch repair3-overlay-probe.yml --port 3099 --no-open
```

`--patch` 可重复，两项叠加后 `--dump-config` 里同时出现 `baseURL: http://127.0.0.1:3199/v1` 与 `dil-probe-repair3`，确认两个覆盖件都进了组合树。

页面侧用 headless Chrome 走 CDP，输入仍用 `Input.insertText` 加真实 Enter。探针插件在 `turn/end` 上做三件事：读 `session.requestContext`、读 `ctx.get('llm')` 与 `ctx.get('repairRoute')` 的形状、自己发一次对照请求（`PROBE-CONTROL-n`，要求只回 `OK`）。

### 17.3 证据一：代理日志里的修复请求

每轮一条用户消息，带本轮唯一标记，内容是一段含未知组件 `<statRoww>` 的 DIL。三轮的标记是 `SOFT3mwqjnzm0` / `SOFT3mwqjpv3c` / `SOFT3mwqjsh4o`。

单轮（第 3 轮）代理收到四次请求：

| 序 | 请求 | 字节 | messages | 说明 |
| --- | --- | --- | --- | --- |
| 1 | 主回复 | 51 560 | 6 | 用户那一轮 |
| 2 | 会话标题 | 1 184 | 2 | `session-title-first-prompt-llm` |
| 3 | **修复** | **877** | 2 | 首句命中，见下 |
| 4 | 探针对照 | 361 | 2 | 要求只回 `OK`，答复 `OK` |

三轮共 12 次模型请求，其中 3 次是修复请求，字节数都是 877：

| 轮次 | 标记 | 修复请求时刻（UTC） | 字节 |
| --- | --- | --- | --- |
| 1 | `SOFT3mwqjnzm0` | 15:10:03.184 | 877 |
| 2 | `SOFT3mwqjpv3c` | 15:11:32.312 | 877 |
| 3 | `SOFT3mwqjsh4o` | 15:13:32.296 | 877 |

修复请求体（第 3 轮，逐字，未改写）：

````
你刚才的回答里有 DIL 块没能按原意渲染。请只修 DIL 的写法，不要改变它想表达的内容。

## 你的这条回答
```dil
SOFT3mwqjsh4o
## 软失败探针

<box border radius="lg" padding={4} gap={3}>
  <title size="xl">软失败</title>
  <statRoww items={[{label:"值", value: 1}]}/>
</box>
```

## 渲染器报的问题
- 第 1 个 ```dil 块：unknown component <statRoww>

## 要求
只输出修正后的那一个块的内容，放在一个 ```dil 围栏里。
不要重写散文，不要改动其它块，不要解释。
````

这段要单独贴出来，是因为它是**反查**而不是搜关键词。请求体里同时出现两样东西：

- 本轮唯一的会话标记 `SOFT3mwqjsh4o`，这是取证脚本自己写进用户消息的串；
- `unknown component <statRoww>` 这一行诊断，它由 `planRepair` 检查那一条真实回复得出，取证脚本从头到尾没有写过这个句式。

第二样只可能由被测链路根据这一轮的回复拼出来。第 16.10 节记过「取证者自己写的字与被测对象的字在同一搜索空间里」，这里的判据换成了「只有被测对象才会产生的内容是否出现」，标记只用来确认是哪一轮。

请求头层面还有三项，能说明它不是那一轮对话的续写：

| 字段 | 值 | 含义 |
| --- | --- | --- |
| `model` | `deepseek-v4.1-flash` | 与主回复同一模型 |
| `roles` | `["developer","user"]` | 两条消息，没有更早的对话 |
| `tools` | `0` | 没有工具表，独立辅助请求 |

`system` 字段在代理日志里是 `null`，代理只记了概要，没有拆第一条 `developer` 消息的内容，本轮不对它下结论。

### 17.4 证据二：时间顺序与探针读数

| 轮次 | `turn/end`（探针） | 修复请求（代理） | 间隔 |
| --- | --- | --- | --- |
| 1 | 15:10:03.170 | 15:10:03.184 | 14 ms |
| 2 | 15:11:32.301 | 15:11:32.312 | 11 ms |
| 3 | 15:13:32.288 | 15:13:32.296 | 8 ms |

间隔都在 8 至 14 毫秒之间，说明请求是在 `turn/end` 回调里当场发出的，中间没有等待或重试。

探针在同一时刻的读数，三轮一致：

```
session.requestContext            function
session.requestContext()          {provider:"opendesign", model:"deepseek-v4.1-flash", contextWindow:1000000}
ctx.get('llm')                    object
ctx.get('repairRoute')            undefined
带 route 语义的 Session 成员      contextFold/contextFoldSeq/header/headerFold/headerFoldSeq/requestContext/requestHeader
```

`ctx.get('repairRoute')` 是 `undefined`，备用路线没有被任何插件提供；本轮能发出去，完全靠 `session.requestContext()`。这一点记在 17.8。

探针自己那次对照请求也发了出去：三轮都在 `turn/end` 后 3 ms 内发出，都收到两字节的 `OK`。它的作用是把「请求发出去了」与「修复链发出去了」分开：同一条代码路径可用，被测角色的那次请求不是偶然现象。

### 17.5 模型回了什么

第 3 轮的代理把答复完整收了下来（15:13:34.922 结束，17 104 字节的 SSE）。去掉流式外壳后的正文：

````
```dil
SOFT3mwqjsh4o
## 软失败探针

<box border radius="lg" padding={4} gap={3}>
  <title size="xl">软失败</title>
  <statRow items={[{label:"值", value: 1}]}/>
</box>
```
````

`statRoww` 被改成 `statRow`。这一处改对了：`statRow` 是仓库自带的复合组件（`packages/core/src/composite.js:30`、`packages/core/src/catalog/entries.js:349`）。模型在 reasoning 里写的原话是 `Likely should be statRow`。

按 `coordinator.js` 的判据，这条答复会被记为成功：

```
const code = failure === null ? fenceFromResponse(text) : null
const ok = typeof code === 'string' && code.length > 0     // 190-191 行
```

`fenceFromResponse` 只要拿到一个 DIL 围栏就返回正文，所以 `ok = true`，随后 `state.records` 追加一条记录（192 至 196 行）。**这一条是从代码路径推的**：插件的 `repairObserver` 与 records 属于插件自己的模块实例，探针 import 的是源码模块，拿不到同一份状态，本轮没有直接读到那批记录。

另外，每轮只出现一次修复请求；第 2、3 轮在答复到达后又各等了 25 秒与 30 秒，都没有第二次请求。这**不能**证明第一次被判成功：`coordinator.repair()` 对每个 problem 只跑一趟，`MAX_ATTEMPTS = 2` 是跨 `turn/end` 的上限，第二次请求要等下一轮结束（第 16.7 节里四次不同失败触发两次调用，是驱动了四次事件）。k=2 在宿主里的表现本轮没有验证。

### 17.6 页面看到什么

三轮读数一致。探针绑在本轮新增的那一张卡上，不取 DOM 里的第一张（第 12.6 节）：

| 项 | 值 |
| --- | --- |
| `.dil-fence` 卡数 | 1 |
| `pre > code` 数 | 0 |
| 卡内是否含 `statRoww` 降级文案 | 是 |
| 最后一张卡的正文（换行以 `/` 表示） | `SOFT3mwqjsh4o` / `软失败探针` / `软失败` / `DIL: unsupported component <statRoww> not in the dil-core catalog` |

修复版没有出现在页面上。原因与第 16 节的断点三相同，本轮没有变化：`setRepairRecords` 在 `packages/` 里仍然只有定义与导出，没有调用者；仓库里唯一调用它的是测试（`packages/plugin/test/repair.test.mjs:667,684,690,701`，都是把假的 lookup 塞进去）。

第 16 节只能从代码推断「修复成功也到不了页面」；本轮第一次把两端同时观测到：修复请求发出去了、答复回来了、页面还是那一份降级文本。

### 17.7 三条断点的处置

| # | 第 16 节的判断 | `766d512` 的处置 | 本节实测 |
| --- | --- | --- | --- |
| 1 | hard 在宿主侧不可见，按设计不可达 | 未改（改它要越过「宿主不执行模型代码」的边界） | 未触碰，维持判断 |
| 2 | soft 走到发请求，取 `ctx.llm` 抛错 | 改成 `optionalService(ctx, 'llm')`，内部走 `ctx.get(name)`；`repairRoute` 同样处理 | **已修复并实测**：3/3 发出请求 |
| 3 | 修复结果到不了页面，`setRepairRecords` 无调用者 | 未改 | 确认仍是断点，且第一次看到两端同时成立 |

断点一不重开，理由与第 16.4 节相同：它的输入是页面沙箱里「程序加载失败」，宿主侧要拿到就得把模型写的代码拿去执行，而 `packages/core/src/parse/CONTRACTS.md:25`、`packages/plugin/src/generated/runner-source.js:7` 明文禁止。本轮没有新证据推翻它。

断点三不重开，理由需要说清一层：修复记录产生在 `turn/end` 之后、Session 事件流之外（本轮会话文件 24 个事件、0 个提到修复提示词，可作旁证），页面侧的围栏层却是从回复文本渲染的。两者之间没有任何现成通道：没有 Session 事件承载它，工具结果不经过围栏层，`publishConfig` 只发布静态配置。`setRepairRecords` 只是这条通道在页面侧的接口，把接口接上不会凭空出现通道。要让修复版到达页面，得先设计一条宿主到页面的回传路径，而不是补一个调用。

### 17.8 两条设计观察（只记录，不改）

其一，**修复的接受判据是「答复里有围栏」，不是「修复后的块能编译」。** `coordinator.js:190-191` 只检查 `fenceFromResponse` 的返回值。本轮模型猜对了 `statRow`，两种判据结果相同；若它猜成另一个不存在的组件，记录照样是 `ok: true`，等回传接通以后，页面会拿一份仍然失败的代码去替换原卡。第 16 节没有条件观测这一点，本轮第一次具备条件。

其二，**能发出请求靠的是 `session.requestContext()` 一个访问器，而 `ctx.get('repairRoute')` 是 `undefined`。** 链路对 Session 实现的依赖没有写进 `inject`，缺了它只会静默回到「不修复」，不会报错。这是链路上的一处单点。

### 17.9 这一节没有做什么

- 未修改 `packages/` 下任何文件，未修改 profile 配置。本轮开始时工作树干净，结束时只有本节所在文档一处修改。
- 三轮各发在独立的新会话里，每轮一个标记；没有在同一条会话里累计多张卡片。
- 未验证 weak 用例（第 16 节说它未证实），未验证 k=2 上限在宿主里的表现，未验证 hard 用例。
- 没有直接读到插件的 `repairObserver` 记录与 `state.records`，`ok` 由代码路径推得（17.5）。
- 代理只落请求概要（字节、messages 数、首条 user、roles、tools）与答复流，请求体的其它字段没有逐字留档。
- 端口 3099 与代理 3199 每轮结束确认释放；收尾时两端口可重新 bind，无残留 `node` / `chrome` 进程。

### 17.10 本节新增的两条方法教训

**其一，观测工具自己的截断会伪装成「没有答案」。** 前两轮沿用上一轮代理的 capture 上限 8 000 字节，而修复答复是流式的，8 000 字节全落在 reasoning 上，正文一个字符都没进日志。看到的现象是「请求发了、答复是空的」，与「模型什么都没回」在结果里分不开。上限提到 400 000 之后，第三轮才拿到正文。

**其二，同一 URL 的多个请求不能用 URL 找对应关系。** 主回复、会话标题、修复、对照请求都走 `/v1/chat/completions`，第一版分析脚本按 `responseOf === url` 找答复，抓到的是会话标题那一条（正文是关于生成标题的推理）。正确做法是按时间戳排序取请求之后的下一条响应，或用请求体里的唯一标记反查答复。这次是靠答复正文里的 `statRoww`、`statRow` 才发现的。

## 18. 判定（2026-11-21 23:42）：通道不可行，修复链改为默认关闭

第 17 节把事实定死在一句话上：修复请求发出去了，答复也回来了，页面没变。本节回答「那能不能把答复送回去」，并按答案给出处置。

结论：**送不回去。** 修复结果要到达页面，只能落在一条 `ignorable` 会话事件上，而这类事件的唯一写入函数 `appendPluginRecord` 被 `@deepseek-ai/dsh-session` 的 README 明文保留给自家 `packages/experimental/` 下的包，并在同一段里点名「本仓库之外的插件同样不得调用」。因此本轮把修复链改为**默认关闭**（`repair: 'off'`），只在配置显式写 `'on'` 时才注册监听、才发请求。

同时**撤回**第 16 节的一条判断，见 18.5。

### 18.1 被测对象

| 项目 | 值 |
| --- | --- |
| 仓库 HEAD | `5cd109c docs: the repair chain issues its first real request` 加本节改动 |
| profile | `dil-test`（`node_modules/dil-plugin` 是指向 `packages/plugin` 的 junction，构建产物即时生效） |
| DSH | `0.2.2-rc.5`（`dsh --version`），发行形态是打包的 `resources/app.asar` |
| 服务端 | `--port 3099`，日志代理 3199 |
| 浏览器 | headless Chrome，CDP，输入走 `Input.insertText` 加真实 Enter |

DSH 的源码读法要说明一句：发行版把两万多个文件打进 `resources/app.asar`，普通 `Get-Content` 打不开。本节用一个解析 asar 头的脚本把内容解到 `%TEMP%\dil-asar\out`（只读副本，未改动安装），下面引用的行号都来自这份副本。**这是取证，不是改安装**：安装目录一个字节都没有动。

### 18.2 页面要看到修复版，中间缺的是什么

三份源码把这条路框死了，逐条列原文。

| 约束 | 文件:行 | 原文 |
| --- | --- | --- |
| 未知事件必须带 `ignorable`，否则整份日志读不出来 | `dsh-session/src/known-event-types.ts:9-20` | 「The persistence read path refuses to interpret a log containing a type outside this set **unless the event carries the envelope's `ignorable` marker**」；同一段还写了「Downstream (out-of-repo) plugin events are outside this list by construction. The persisted `SessionEvent.ignorable` marker is the compatibility mechanism」 |
| `session.append` 无法设置该标记 | `dsh-session/src/types.ts:488-491`、`dsh-session/src/index.ts:858-871` | `SessionEventInput` 是 `[type, data, opts?]` 三元组，`append` 走 `snapshotAppend(type, data, opts)`，只取 `surfaceOp` 与 `sourceEventSeqs` |
| 唯一能写该标记的函数 | `dsh-session/src/index.ts:919-946` | `static { commitPluginRecord = (session, type, data) => session.#appendRecord(type, data) }`；`#appendRecord` 是私有方法，`appendPluginRecord` 是它唯一的调用者 |

换句话说：`ignorable` 这个「读的时候可以安全跳过」的标记，写端只有一个入口。这个入口属于谁，就是 18.3 的问题。

### 18.3 查证点一：第三方插件能不能调 `appendPluginRecord`

**限制是真实写下来的，且点到了仓库外。**`dsh-session/README.md:72` 原文：

> `appendPluginRecord(session, type, data)` appends one plugin record for a package under `packages/experimental/`; the `verify-plugin-record-callers` check rejects any other production caller in this repository. **Plugins outside this repository must not call it either**, although no repository check can inspect them.

`src/index.ts:482-485` 的 JSDoc 是同一句的简写：「Only production source under `packages/experimental/` may call this function」。

**强制力分两层，两层说法不同。**

| 层 | 手段 | 对仓库外插件是否生效 |
| --- | --- | --- |
| 本仓库 | `verify-plugin-record-callers` 检查（`doc-sync` 的一部分），拒绝其他生产调用方 | 不适用 |
| 运行时 | 无。`assertPluginRecordEvent` 只校验名字符合 `plugin:` 语法 | **不生效**：外部插件写下 `plugin:xxx/yyy` 不会被拦 |

**这条限制不是一条摆设的 lint 规则**：真正在用它的 `dsh-action-cards` 在仓库里位于 `packages/experimental/action-cards`（`package.json` 的 `repository.directory` 与 `docs/experimental-persistence-catalog.md:16` 都写着），正好符合那条例外。第 17 节提到的 `plugin:action-cards/decision` 因此不是「第三方插件也能这么做」的例证，而是「实验性包可以这么做」的例证。

**还有一层技术限制，绕不过去。**`#appendRecord` 是 ECMAScript 私有字段方法，品牌检查认的是类身份。插件如果在自己的 `node_modules` 里装一份 `@deepseek-ai/dsh-session`，那份代码里的 `Session` 是另一个类，拿宿主传进来的 Session 实例去调私有方法会抛 `Cannot read private member #appendRecord from an object whose class did not declare it`。要用同一个函数，必须让两边共享同一个模块实例，也就是把 `@deepseek-ai/dsh-session` 声明成 `peerDependency`（`docs/user/develop/basic/publish.md:105`：「peers present in the running dsh's runtime resolution use the installation's copy」）。这等于把这半插件绑死在一个 DSH 版本的内部实现上。

**判断：**技术上打得通，制度上是一扇写着「外人不得入内」的门。给一个可选的诊断能力去开这扇门，代价是把插件的写入面扩到别家的实验性通道上，而且对方下一次重构时没有任何兼容承诺。

### 18.4 查证点二：围栏层读不读得到会话事件

**读得到，而且这一层已经具备读的形状。**

`conversation.chat.markdown.fence` 是 `scope: 'session'` 的 `hoc` 槽（`dsh-client-ui-chat/src/client/contract/slots.ts:433`），它的 props 走 `PropsRuntime` → `ScopeStandardProps<'session'>`，而 `dsh-client-ui-session/src/client/index.ts:166-175` 给 `SessionStandardProps` 合并进四样东西：`useSession`、`sessionId`、`useProjection`、`useAccess`。也就是说围栏层拿得到宿主算好的投影值。

`dsh-action-cards` 的客户端正是这么做的：`dsh-client-ui-action-cards/src/client/Card.tsx:88` 是 `const view = useProjection('actionCards')`，**不是**去翻原始事件。宿主侧 `dsh-action-cards/src/projection.ts` 提供一个纯折叠单元，把 `plugin:action-cards/decision` 事件折进状态，注册到 `ctx.sessionProjections`。

**但投影只由已提交的事件驱动。**`docs/subsystems/session-projection.md:5`：「The registry subscribes to `session/event` once and folds every committed event through every unit」；`:235` 补充「its last release removes the key from global drives and snapshots」。没有事件，就没有重算，也没有推送。

于是整条链的形状变得很清楚：**事件 → 投影 → `useProjection` → 围栏层画修复版。**后三段都已就位，缺的是第一段，也就是 18.3 那个写不进去的事件。

### 18.5 重新评估第 16 节「按内容匹配是 hack」

**第 16 节那条判断错了，本节撤回。**

`src/client.js` 的 `recordsOf` 是这么问的：`repairRecords({ code, meta, lang })`——按围栏自己的正文、语言和 meta 去查它的修复记录。第 16 节把它读成「按内容猜身份」，理由是内容不是标识。

这个读法不成立。围栏在 DSH 里就是一个按内容定位的东西：`owner` 结构是 `{ lang, code, streaming, meta }`，页面里没有「第几条消息的第几个围栏」这种稳定序号可用，同一条回复在流式过程中还会重渲染。按内容键因此不是绕开身份系统，**这就是这个接口的身份系统**。

`latestSource(original, records)` 的语义也说明同一件事：给定原文和它的记录，取最新一条未回退的；没有记录就画原文。它不需要知道这张卡在哪条消息里。

所以断点从来不在匹配。匹配是已经设计好的、可测的、这一轮之前就有测试覆盖的部分。断点在传输：记录停在宿主进程里，页面没有任何办法拿到它。

### 18.6 落地的改动：默认关闭

| 文件 | 改动 |
| --- | --- |
| `packages/plugin/src/host.js` | 新增 `REPAIR_MODES = ['off', 'on']`、`DEFAULT_REPAIR = 'off'`；`CONFIG_FIELDS` 增加 `repair` 字段；`apply` 在 `repair !== 'on'` 时**在创建链之前**返回，既不建 coordinator，也不订阅 `session/event` |
| `packages/plugin/src/client.js` | `setRepairRecords` 上方注释改写：写清「唯一能写 `ignorable` 的是 `appendPluginRecord`，DSH 把它保留给实验性包」，并说明按内容键是接口形状而非猜测 |
| `packages/plugin/src/repair/observer.js` | 注释里的旧说法（「`appendPluginRecord` 上游保留给 `packages/experimental/`」）换成带证据的版本 |
| `packages/plugin/test/config-schema.test.mjs` | 四个既有断言补上 `repair` 字段；新增两条：`repair` 是闭集且默认 `off`、页面注入的全局里不含 `repair` |
| `packages/plugin/test/repair.test.mjs` | 三个「整条链」用例改为显式 `{ repair: 'on' }`；新增三条：默认配置不订阅也不发请求、`repair: 'on'` 把同一个 turn end 接到一次请求、非法值不会把链打开 |

`repair` 走的是 `CONFIG_FIELDS` 里已有的 `values` 机制，校验在 `resolveConfig` 阶段完成：拼错的模式会在 `apply` 之前被 cordis 的 `ValidationError` 拒绝，不会静默落成默认值。这与 `style` 的处理一致。

为什么默认关闭要写在注释里、而不只是写在文档里：下一个人读 `apply` 时最想不通的就是「链路明明写好了，为什么不接」。理由放在那里——**能力不可见时不该消耗模型调用**。

### 18.7 真机复跑：A/B 两组，同一套输入

两组用同一条软失败用例、同一台机器、同一个 profile、同一份构建，唯一差别是 `repair` 的取值。代理覆盖件把 provider 的 `baseURL` 指到 `127.0.0.1:3199`，脚本逐条落盘请求；探针插件声明与 `dil-plugin` 相同（`inject: ['tools']`），在 `turn/end` 上记一条读数，并通过 `requestRepair` 发一次 `PROBE-CONTROL-n` 对照请求。

| 轮次 | 配置 | 用户消息标记 | 修复请求 | 对照请求 |
| --- | --- | --- | --- | --- |
| A | `--patch repair4-overlay-on.yml`（`repair: 'on'`） | `SOFT4Amwqkr34d` | **1 次，878 字节，15:40:27.063Z** | 1 次，346 字节 |
| B | 无覆盖件（默认 `off`） | `SOFT4Bmwqksw7w` | **0 次**（观察窗口 60 秒） | 1 次，346 字节 |

A 轮代理日志里 9 条记录，按时间：主回复 51 675 字节（`msgs=6, tools=33`）、会话标题 1 184 字节、**修复 878 字节（`msgs=2, tools=0`）**、对照 346 字节。修复请求的 `firstUser` 逐字是（JSON 字符串，`\n` 保留原样）：

````
你刚才的回答里有 DIL 块没能按原意渲染。请只修 DIL 的写法，不要改变它想表达的内容。\n\n## 你的这条回答\n```dil\nSOFT4Amwqkr34d\n## 软失败探针\n\n<box border radius="lg" padding={4} gap={3}>\n  <title size="xl">软失败</title>\n  <statRoww items={[{label:"值", value: 1}]}/>\n</box>\n```\n\n## 渲染器报的问题\n- 第 1 个 ```dil 块：unknown component <statRoww>\n\n## 要求\n只输出修正后的那一个块的内容，放在一个 ```dil 围栏里。\n不要重写散文，不要改动其它块，不要解释。
````

这段是**反查**而不是搜关键词：`unknown component <statRoww>` 由 `planRepair` 检查这一轮的真实回复得出，脚本从头到尾没有写过这个句式；首句同样由 `chain.js` 的 `buildRepairPrompt` 拼出。第 16.10 节的两条方法教训在这一轮继续适用。

B 轮代理日志 7 条记录，没有一条命中首句。同一时刻的两个读数是这次判定的关键：

| 读数 | A | B | 说明 |
| --- | --- | --- | --- |
| 探针 `turn/end` 次数 | 1 | 1 | 两轮都走到了触发点 |
| 探针对照请求结果 | `string length 2` | `string length 2` | 两轮 `ctx.llm` 都通，答复是 `OK` |
| 修复请求 | 1 | 0 | 唯一变量是 `repair` |

**这组 A/B 的意义在于排除法**：`turn/end` 到了、`ctx.llm` 通了、同一条代码路径的对照请求发出去了——B 轮缺的那一次请求只可能是插件自己不发。第 16 节曾经只能从「页面没变、代理没请求」推断，而那时链本身是坏的；这一轮链是好的，所以「没有请求」是开关的结果。

页面侧两轮一致，也都与第 17 节一致：

| 项 | A | B |
| --- | --- | --- |
| `.dil-fence` 卡数 | 1 | 1 |
| `pre > code` 数 | 0 | 0 |
| 卡内是否含 `statRoww` 降级文案 | 是 | 是 |

即：A 轮修了、模型也回了修复版，页面仍然画降级文本。这正是本节要终止的状态——花钱不出效果。

### 18.8 要打通这条通道，缺的是上游的一个决定

节点已经数清楚了，缺的不是实现技巧：

1. **写端**：需要一个第三方插件可用的「写一条 ignorable 记录」的入口。可以是 `appendPluginRecord` 对外开放（配合 `PluginRecordMap` 的模块合并），也可以是 `Session.append` 接受一个显式的 `ignorable` 参数。两条路都要 DSH 决定谁有权写。
2. **读端**：已经有——`scope: 'session'` 的槽拿到 `useProjection`，`ctx.sessionProjections` 注册纯折叠单元，推送跟着事件走。
3. **匹配**：已经有——`repairRecords({ code, meta, lang })` 与 `latestSource`，且两侧共用同一份策略（`repair/chain.js`）。

写端一旦开放，本仓库要补的是：宿主在 `coordinator` 判成功时 append 一条记录；宿主注册一个投影单元把记录折进状态；客户端 `apply` 里用 `useProjection` 的结果调用 `setRepairRecords`。三处都不大，且本轮已经把接口和语义固定下来了。

在那之前，`repair: 'on'` 保留但默认关闭。这不是「没做完」，是「做完的那一段不该按全价计费」。

### 18.9 这一节没有做什么

- 没有调用 `appendPluginRecord`，没有往任何真实会话里写事件。
- 没有改 DSH 安装；asar 只做只读解析，解出物在 `%TEMP%\dil-asar\out`。
- 没有为绕过限制去建旁路：没有注册自定义 HTTP 路由，没有轮询端点，没有写临时文件供页面读取，没有按时间戳猜记录。`shipped web-server` 确实允许插件注册 handler 并「hold the response open, e.g. SSE」（`docs/subsystems/web-server.md:22-23`），那是一条自己发明、自己鉴权、自己维护生命周期的私有通道，属于本节明确不做的事。
- 没有验证 hard 用例（第 16.4 节的架构判断不变）、没有验证 k=2 在宿主里的上限。
- 3099 与 3199 每轮结束确认释放，两轮脚本均记录 `portReleased` / `proxyReleased` 为 `true`。

### 18.10 这一节的方法教训

**其一，判断「通道不存在」要比判断「代码没写」多问一层。**第 17 节写「两者之间没有任何现成通道」，方向对但结论太粗：会话日志本身就是那条通道，缺的是写权。把「没有通道」换成「有一扇门，锁在谁手上，钥匙为什么不给我们」，结论没变，落点从「设计新通道」变成「向上游要一个决定」，这才是一个能被别人接手的判断。

**其二，A/B 只有在同一套输入下才有意义。**这一轮两组的用户消息只差标记，其他完全一致；探针在读数的同时发一次对照请求，把「链路可用」和「开关关闭」分成两个可分别观测的事实。上一轮只能说「没请求」，这一轮能说「这条链在不该发的时候没发」。
