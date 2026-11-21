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

### 12.6 结果写到临时目录，结论才进仓库

每轮的截图、JSON、日志都留在系统临时目录；仓库里只写结论性的 Markdown 与最终要留档的图片。中途把机器可读结果写进 `docs/` 会污染工作区，也容易和别人的改动混在一起。
