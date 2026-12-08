# 沪上开物志 · 洋山集装箱航行记

零依赖 HTML 小游戏，包含剧情、概率抽箱、45 秒货架整理、10 批装箱与货运清单。无需数据库或构建步骤，不使用网络请求。

## 直接运行

双击 `index.html`，在 Chrome、Edge、Safari 等现代浏览器打开即可。手机建议横屏；可将整个项目放到静态文件服务器访问。

可选本地服务（在本目录执行）：

```sh
python3 -m http.server 8080
```

然后打开 <http://localhost:8080>。

## 操作

- 首页为未知身份角色；剧情逐字出现时，角色头顶三个圆点依次跳动。文字完成后点击「继续」，也可跳过剧情。
- 点击「启动身份识别」，单窗口扫描约 3 秒后揭晓本次角色；等待与扫描期间不会展示其他箱型。
- 点击揭晓角色打开专属技能档案，查看货物插画、加成百分比、折价及禁装限制。收好档案后点击「开启装箱挑战」。
- 进入仓库后点击「开始理货」，开始 45 秒倒计时。
- 将货物拖至**其他货格**的空位；也可先点货物，再点目标空位。
- 同格三件同款自动归组，按箱型适配倍率装载或退回；300ms 后补充一组三同款，分散到不同货格。
- 理货时可点击右上角「技能档案」查看当前箱型的优势与限制；查看时继续计时，关闭后继续理货。
- 键盘可用 Tab 或方向键选择货位，Enter / 空格选货及移动，Esc 取消选择。
- 罐式箱首批液料锁定运输介质，其他品种即使为液料也会退回。
- 装满 10 批或时间到则结算；零装载时须重新挑战。

## 文件与修改入口

| 文件 | 用途 |
| --- | --- |
| `index.html` / `styles.css` | 场景、横屏布局、货位坐标、动画 |
| `app.js` | 抽箱表现、Pointer Events 鼠标触屏交互、真实时间倒计时、结算导出 |
| `game-config.js` | 箱型概率、价格、适配矩阵、45 秒 / 10 批 / 300ms 等参数 |
| `game-core.js` | 与 DOM 无关的规则引擎，兼容浏览器与 Node |
| `assets/reference/warehouse.png` | 原始 `1.png` 空货架，实际游戏背景 |
| `assets/reference/port.png` | 原始 `3.png` 港口背景；页面遮盖原对话区域 |
| `assets/reference/identity.png` | 原始 `5.png` 识别系统参考，保留供后续美术迭代 |
| `assets/goods/*.svg` | 12 种独立可移动货物，后续替换配置中的图片路径即可 |
| `assets/characters/*.svg` | 未知身份剪影与四种独立拟人化角色，用于剧情和身份揭晓 |
| `assets/containers/*.svg` / `assets/character.svg` | 保留原仓库箱型插画与封箱角色 |
| `tests/core.test.js` | Node 内置测试，无需安装 npm 包 |

货架坐标以 1600×900 逻辑画布定位，整体等比缩放，避免不同屏幕宽高比造成货位偏移。`2.png` 只用于美术参考，不作为游戏背景。SVG 是第一版统一风格占位素材。

补货类别权重为高 / 普通 / 低 / 禁装 = 50 / 25 / 15 / 10；缺少某类别时，对现有类别按权重重新归一。每局保留开局的 5—6 种货物。罐式锁定后高适配池只剩锁定液料，以优先补充同介质。若某货物无法分散放入三个货格，则改选另一整组三件，避免补货自动归组。

## 测试

```sh
node --test tests/core.test.js
```

覆盖箱型概率边界、400 个随机开局、组数守恒、移动及补货、禁装与折价、罐式箱介质锁定、160 局连续装箱、10,000 次补货抽样和结算账目。

另附两个可选的真实浏览器测试脚本，不影响游戏零依赖运行。已安装 Playwright 时可执行：

```sh
node tests/browser-smoke.cjs
node tests/browser-races.cjs
node tests/browser-identity.cjs
```

若使用其他目录下已安装的 Playwright / Chrome，通过环境变量指定：

```sh
PLAYWRIGHT_MODULE=/absolute/path/to/playwright CHROME_EXECUTABLE=/absolute/path/to/chrome node tests/browser-smoke.cjs
```

`browser-smoke.cjs` 覆盖 `file://` 运行、四种箱型唯一角色揭晓、技能档案与仓库衔接、桌面鼠标、844×390 手机触屏、即时补货、45 秒超时、10 批容量、零装载重试与封箱流程，默认将截图放在系统临时目录 `yangshan-game-preview`。测试用浏览器虚拟时钟推进 45 秒，页面计时仍使用真实的 `performance.now()` 截止时间。`browser-races.cjs` 检查补货、拖动取消和切换场景之间的异步竞态。`browser-identity.cjs` 检查逐字剧情和讲话同步、识别前身份保密、约 3 秒扫描、取消重抽、四箱型技能、键盘焦点，以及技能百分比随现有配置变化。

2026-12-05 本地验收：9 项规则测试、8 项身份与技能测试、四箱型 Chrome 浏览器流程、4 项异步竞态测试均通过。浏览器检查包含 1600×900 桌面与 844×390 模拟手机触屏；无页面脚本异常、图片加载失败或意外网络请求。身份揭晓、技能档案及角色插画已进行截图检查。系统开启「减少动态效果」时，剧情直接显示全文，识别缩短至 300ms。

技能档案只读取 `game-config.js` 的 `goods.*.multipliers` 并换算显示百分比，不新增数值状态或倍率。抽箱仍调用原有 `PortGame.drawContainer()`，保留四种箱型的原始概率。

## 模块整合

结算界面展示货运清单，提供「重新挑战」和「封箱完成，准备出发」两个操作。游戏结束时提供以下数据接口，供后续模块使用：

```js
window.lastShipmentResult // 与本局状态分离的 JSON 快照
window.addEventListener('port:shipment-complete', event => {
  console.log(event.detail);
});
```

主要字段：`containerId` / `container`、`loadedBatches`、`clearedGroups`、`returnedBatches` / `returnedItems`、`cargo`（货物种类、批次、倍率、标准货值、单批出港货值和成本及合计）、`initialValue`、`procurementCost`、`tankMedium`、`endReason`、`elapsedSeconds`、逐批 `loaded` / `returned`。

当前版本仅到封箱完成，不包含自动化港口、海上航行、交易或排行榜。
