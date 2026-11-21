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
