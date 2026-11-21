# dil-plugin

把正文里的 ```dil 围栏交给 DIL：围栏不再显示为代码块，而是由编译器与运行时产出的组件就地渲染。

## 与 CLI 的独立性

插件不 import `dil-cli`，也不 shell 出去调用任何命令。CLI 是同一套 core 封面的另一个消费者，两者共享编译结果的定义，不共享进程。这样做的原因是：插件跑在 DSH 的 Host 进程与浏览器里，而 CLI 属于开发期工具，让运行时依赖一个命令行程序会把部署面扩大一倍。

## 与 core 的依赖关系

插件只依赖 `dil-core`，并且只用它的公开入口：

| 位置 | 用什么 | 为什么不自己写 |
| --- | --- | --- |
| `src/host.js` 的检查工具 | `compileDil` / `compileSummary`，正文取自 `snapshotEvents()` | 宿主侧重写编译器会让围栏与检查工具对“这份文档是什么意思”给出两种答案；正文来自 Session 的耐久日志，不来自缓存 |
| `src/client.js` 的围栏层 | `compileDil` + `dil-core/runtime` 的 `createDilRuntime` | 程序求值发生在运行时里，浏览器只消费它产出的操作流 |
| `src/render.js` | `COMPONENTS`、`scaleTable`、`dil-core/ops` 的 `decodeTree` | 组件清单、token 表和操作流解码各只有一份；渲染器画不到的组件要能被识别出来 |

`dil-core` 的入口刻意不导出运行时（见 `packages/core/README.md`），所以围栏层单独 import `dil-core/runtime`：只编译不渲染的调用方不会连带加载求值器。

操作流的解码在 `dil-core/ops` 里，通过 core 的 `exports` 表公开：`src/render.js` 调 `decodeTree(batch, { nodes, root, onHandler })`，自己只负责给出那份 per-card 的 root 容器，因为同一个卡片要跨多个批次往同一个 root 里放子节点。token 同理——`SPACE` / `RADIUS` / `SIZE` / `WEIGHT` 都是 `scaleTable('space' | 'radius' | 'size' | 'weight')` 的结果，插件不再持有任何一份 token 字面量表。

## 组成

| 文件 | 作用 |
| --- | --- |
| `src/index.js` | Host 入口，转出 `name` / `inject` / `apply` |
| `src/host.js` | 从 Session 读正文、抽出围栏、注册只读检查工具 |
| `src/client.js` | 注册 `conversation.chat.markdown.fence` 的 `key: 'dil'` 层 |
| `src/sandbox.js` | Blob Worker 通道：先 lockdown，再把程序交给 runner |
| `src/generated/runner-source.js` | 生成物：摊平后的 runtime + lockdown，由 `npm run build:runner` 产出 |
| `src/render.js` | 把操作流画成元素；未知组件画可见占位 |
| `cordis.patch.yml` | 插入一行 Host 插件 |

## 为什么程序不在页面里执行

围栏层只做三件事：编译正文、把程序交给沙箱、把操作流画成元素。**它不执行模型写的代码**。

程序在 Blob Worker 里求值：先把 `fetch` / `WebSocket` / `setTimeout` / `Worker` / `WebAssembly` / `eval` / `Function` 从 worker 全局删掉，再收起第一份程序。页面拿到的只有操作流——一串整数加一张字符串表——处理器也只以 `fn#N` 形式往返，函数本身从不离开沙箱。

这条边界不是可选项：模型写的代码天然是不可信输入，在页面里求值等于把 cookie、token 与 DOM 一并交给它。`src/sandbox.js` 在起不了 Worker 时返回 `null`，层于是回退到代码块；它不会退化成「在页面里 evaluate」——那种退化与沙箱正常工作从外部看没有区别，正是这个模块要避免的事。

## 席位契约

`conversation.chat.markdown.fence` 是 `kind: hoc` 的席位，包在代码块外面。owner props 是 `{ lang, code, streaming, meta }`，其中 `lang` 已小写化；`children` 是默认的代码块。

- 返回自己的元素而不返回 `children`，等于替换代码块；
- 渲染 `children`，等于装饰代码块；
- 层的根元素不设外边距，围栏本身的块级盒子负责与相邻段落间距；
- 层内出错只影响这一个围栏，并且会回退到 `children`。

`math` / `diff` / `patch` 三个 key 已被 DSH 自己占用，本插件只用 `dil`。

## 检查工具

`dil_check` 不接受源码参数，也不改正文。模型写完 ```dil 后调用它，插件自己从 Session 的最后一条 `assistant/message` 里取正文，把围栏交给 `compileSummary`，回报组件清单、未知组件、诊断与统计。让模型把 DIL 复制进工具参数，等于让模型承担转义，一次转义失误会被读成一次文档错误。

正文通过 `session.snapshotEvents()` 读一份耐久日志快照，再从尾部找最后一条 `assistant/message`；`eventAt()` 在这个 DSH 版本已标记弃用（“new calls are prohibited”），只在没有 `snapshotEvents` 的旧 Session 上作为兜底，且兜底只写在 `sessionEvents()` 一处。

## 安装

1. 构建两半：

   ```sh
   npm run build:plugin      # 在仓库根目录
   ```

   它做两件事：把 `src/client.js` 打成 IIFE 分包（`dil-core`、`dil-core/runtime`、`./render.js` 内联，`react` 留给平台表），把 `src/index.js` 打成 ESM 宿主入口（`dil-core` 保持外置）。

   **客户端必须静态 import**。工厂函数里的 `require('dil-core')` 看起来能解析，实际 esbuild 会原样保留，页面的 require 表没有这一项，插件在首次渲染时就死掉——`test/built.test.mjs` 用一个只有平台模块的假加载器跑打包产物，专门守这条。

   打包产物仍以 `window.__ModuleLoader__.load({ id: 'dil-plugin', factory })` 结尾，加载器按 `package.json` 里的包名寻址它。
2. 宿主入口落在 `lib/index.js`，即 `main` 指向的位置。

3. 用 DSH 的 `install_bundle` 安装本目录，或在 `cordis.patch.yml` 的 profile 补丁层里写：

   ```yaml
   - insert:
       - id: dil-plugin
         name: 'dil-plugin'
   ```

   两半来自同一条包：Host 走 `exports['.']`，浏览器走 `dsh.client` 声明的 `exports['./client']`。

## 验证

```sh
node --test "packages/plugin/test/*.test.mjs"
node --test "packages/core/test/*.test.mjs"
```

十一条用例覆盖：清单与补丁、席位注册（名字、key、id）、围栏替换代码块、空围栏回退、工具不接受源码参数而自取正文、围栏收集（meta 与未闭合）、未知组件占位、目录内每个组件都有渲染器、`decodeBatch` 只是 `decodeTree` 的薄封装且跨批次保住 root、正文经 `snapshotEvents` 读出且不调用 `eventAt`、无快照时走兜底。

用例使用假的 slots 与 react 桩件，不需要起 DSH：能证明插件要的是哪个席位、替换还是装饰、失败时回退到什么。安装后仍然需要人工确认渲染结果，那一步测试证明不了。

## 已知边界

- 编译失败或程序加载失败的围栏回退到默认代码块，不回退到空白。
- 复合组件（`statRow` / `pricingCard` / `productCard` / `choiceCard`）由运行时展开，渲染器永远看不到它们的名字。
- `chart` 只画单序列折线：目录里的 props 是为绘图库准备的，本宿主没有引入绘图库，画不出的部分直接说明，不留空白画布。