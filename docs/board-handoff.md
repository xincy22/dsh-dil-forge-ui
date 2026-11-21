# 看板下钻改造 · 交接

## 已完成（不要重做）

- `C:\Users\xincy\.dsh\skills\arch-board\scripts\template.html`（32 770 字节）已改写为层级渲染器：
  - `levelAt(path)` 按路径解析层级，`renderLevel()` 每次进入新层级重画布局/连线/图例/相机
  - 有子模块的卡片显示「N 子模块 · M 契约」，箭头为 `↓ 进入`；点击 `descend(id)` 进入
  - 侧栏新增「子模块」一节，点任意一条也能进入
  - `Esc` 逐级返回（`goUp`），根层再按回到全景（`goHome`）
  - 地址栏记 `#core/parse`，可直接刷新或分享回到该层
- 已用两模块 fixture 验证渲染无 JS 错误、卡片与连线和改造前一致

### 下钻数据与验证（本轮完成）

- `docs/board-data.json`：`core` 与 `plugin` 各自带 `modules` / `order`。
  - core 八个子模块：emit / parse / scan / worker / catalog / runtime / ops / layout。
  - plugin 六个子模块：client / host / sandbox / styles / render / theme，
    `render` 再嵌 decode / index / dom / registry / board / draw。
  - `cli` 保持叶层（四个命令，无内部模块）。
  - `allow` 全部照 `packages/**/src` 的真实 import 图填写，不照文档转述。
- `docs/board.html` 由 `scripts/build.js` 从上面这份数据生成，未手改。
- 三层进出已验证（地址栏 + 面包屑）：`#core` → `#core/parse` → Esc → `#core` → Esc → 全景；
  `#plugin` → `#plugin/render` 同理。截图见 `docs/board-{overview,core,panel,plugin,plugin-render}.png`。
- skill 文档（仓库外）：`C:\Users\xincy\.dsh\skills\arch-board\SKILL.md` 与 `CONTRACT.md`
  已补 `modules` / `order` 字段与嵌套约定。

### 修过的两处 template.html 缺陷

1. `Esc` 跳层：`goUp` 每次都砍一级，而在中间层点叶卡只打开侧栏、不改层级，
   于是第二次 Esc 会越过中间层直接回全景。已加 `closeFocus()`：侧栏开着时 Esc 先关侧栏。
2. hash 恢复失效：启动时要求「每个路径前缀都能解析成层级」，而 `#core/emit` 的末段是卡片，
   整个恢复被丢弃、页面回到全景。已改为末段不是层级时降级成该层的聚焦面板。

两处都重跑了 86 个测试，全绿。

## 待做

（无）

## 纪律

- 只改 `docs/board-data.json`、`docs/board.html`、`docs/board-*.png` 与 skill 的两个 .md。
- **不要改 `template.html`**，除非发现真 bug；改了要说明原因并重跑 fixture。
- 仓库在 git 下，HEAD 干净，86 测试全绿。
- 不用整文件重写，用精确替换。