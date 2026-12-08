# Goods Sorting 原型代码研究

研究日期：2026-12-05。本文基于实际读取的源代码，区分「参考项目已有行为」与「本原型新增设计」。游戏以同一货格内三件同款为消除条件，不检测 Candy Crush 式横向或纵向相邻连线，也不依赖交换相邻物品。

## 1. 参考项目与版本

| 项目 | 固定研究版本 | 用途 |
| --- | --- | --- |
| [AmanitaDev/GoodsSort](https://github.com/AmanitaDev/GoodsSort) | `ffe7fc1253b47056b75fe11cd51356f01992c299` | 主要参考：货格内三同款、前后排队列、有效投放、消除、计时与结束状态 |
| [kerimttar/trash-sorting-game](https://github.com/kerimttar/trash-sorting-game) | `aaf403bd67e8cc56d0a338797fc4991ea86a6c1a` | 次要参考：原生 DOM 拖拽、目标高亮与投放反馈 |

下载源码放在 `reference-projects/`，供研究核对；游戏运行时不加载参考仓库的代码、素材或依赖。`GoodsSort-source/` 是通过 GitHub 插件逐文件下载的核心源码快照，保留原始路径、内容和许可证（见其 `SOURCE.md`）；完整 Unity 仓库克隆因网络缓慢未完成，已取消，不把快照称为完整 Unity 工程。`trash-sorting-game/` 是完整浅克隆。GoodsSort 是 Unity / C# 项目，README 指定 Unity 2022.3.20f1；它不是可以直接移植运行的原生网页项目。

## 2. GoodsSort：核心机制

以下文件链接均锁定上述提交，避免后续仓库更新改变研究依据。

### 2.1 货架与货物的数据结构

- [`ItemType.cs`](https://github.com/AmanitaDev/GoodsSort/blob/ffe7fc1253b47056b75fe11cd51356f01992c299/Assets/_Game/Scripts/Objects/ItemType.cs)：以 Unity `ScriptableObject` 保存 `itemID` 和货物 `prefab`。
- [`ItemID.cs`](https://github.com/AmanitaDev/GoodsSort/blob/ffe7fc1253b47056b75fe11cd51356f01992c299/Assets/_Game/Scripts/Objects/ItemID.cs)：货物种类枚举；匹配比较的是种类 ID。
- [`MatchGroup.cs`](https://github.com/AmanitaDev/GoodsSort/blob/ffe7fc1253b47056b75fe11cd51356f01992c299/Assets/_Game/Scripts/Match/MatchGroup.cs)：一个可匹配的货格由 `List<SingleGroup> SingleGroups` 组成，关卡将三个前排位置配置为一个消除组。
- [`SingleGroup.cs`](https://github.com/AmanitaDev/GoodsSort/blob/ffe7fc1253b47056b75fe11cd51356f01992c299/Assets/_Game/Scripts/Match/SingleGroup.cs)：一个位置对应 `List<QueueObject> QueueObjects`，索引 0 是可交互的前排，后面是等待推进的货物。`ItemTypeAsset == null` 表示该位置为空。
- [`QueueObject.cs`](https://github.com/AmanitaDev/GoodsSort/blob/ffe7fc1253b47056b75fe11cd51356f01992c299/Assets/_Game/Scripts/Match/QueueObject.cs)：位置上的物体持有货物类型和 `FlexalonInteractable`。移动时转移类型和可视子物体，而不是交换相邻数组元素。

**可复用概念**：明确区分货格、位置、货物种类和空位。本原型只做单层货架，以九个长度固定为 3 的数组表示 27 个位置，省去后排队列。

### 2.2 随机生成与初始分布

[`LevelPrefab.cs`](https://github.com/AmanitaDev/GoodsSort/blob/ffe7fc1253b47056b75fe11cd51356f01992c299/Assets/Scripts/Managers/Scene/LevelPrefab.cs) 的 `CreateRandomLevel()` 位于 `#if UNITY_EDITOR` 中，是编辑器生成关卡的工具，不能视为运行时自动补货器。

主要流程：

1. 遍历 `LevelObjectTypes`，每种类型放入 `forSpawn` 三次，保证初始货物以三件为一组。
2. 用 `ShuffleListWithOrderBy()` 打乱类型列表。原方法为 `OrderBy(x => random.Next())`。
3. 根据货格数和货物数计算容纳货物、空位的队列规模，再逐组 `SpawnRow()`。
4. 打乱位置列表，将货物依次生成到选中的 `QueueObject`。
5. 修正可交互状态，并按关卡配置放置阻挡物。

这保证了生成清单中每种类型的数量为 3 的倍数，但源码没有求解器来证明每个随机关卡都能解开，也没有在此处排除开局已有同款匹配。

**本原型新增设计**：六种货物各三件，合计 18 件；每格随机两个位置放货，保留一个空位，共九个空位。用 Fisher–Yates 打乱货物和格内位置，开局不会出现满格三同款。

### 2.3 拖拽与空位检测

`QueueObject.TryToDropNewPlace()` 的流程是：

1. 从 `Input.mousePosition` 发出摄像机射线，用 `_layerMask` 筛选投放目标。
2. 要求命中的目标具有 `FlexalonDragTarget`，再获取它的 `SingleGroup`。
3. 通过 `SingleGroup.IsFirstEmpty()` 检查前排位置是否为空。
4. 有效时调用 `TakeThisObject()`，转移货物类型和可视子物体，将来源类型清空。
5. 分别检查目标与来源货格的匹配/空排，再检测前排是否全满。

后排物品通过 `SetInteractState(false)` 禁止拖动；前排为空也不可拖动。底层拖动和回位依赖 Flexalon，不是 Unity 项目自身实现的一套网页触屏逻辑。

**可复用概念**：投放前验证来源存在、目标为空；提交后再检查匹配。本原型使用 Pointer Events 统一处理鼠标和触屏，拖动期间不提前清空来源，合法落点才原子提交。处理 `pointercancel`、捕获丢失、窗口失焦、无效落点和第二根手指，避免丢失或复制货物。

### 2.4 同一货格三个同款自动消除

`MatchGroup.CheckMatchAndEmpty()` 先处理整排空的情况；否则取第一个前排货物，要求它非空，并逐一比较 `itemID`。全部相同才触发 `OnMatched`，然后 `PopFirstRaw()`，最后调用关卡结束检测。

判断范围仅为当前 `MatchGroup` 内的前排位置，不搜索相邻货格连线。来源和目标都检查，是因为移走最后一件前排物品后，来源可能需要推进后排。

**本原型新增设计**：仅在合法移动后检查目标货格，条件严格为「三个位置都非空且类型完全相同」。一次消除创建一个事务，结算期间暂停新的移动；同一事务只能结算一次。

### 2.5 消除动画与新货物补充

- `QueueObject.Pop()` 用 DOTween 的 `DOPunchScale()` 做缩放反馈，并在 0.15 秒后销毁旧对象。
- [`PopEffectController.cs`](https://github.com/AmanitaDev/GoodsSort/blob/ffe7fc1253b47056b75fe11cd51356f01992c299/Assets/_Game/Scripts/Controllers/PopEffectController.cs) 订阅 `OnMatched`，将位置转换到屏幕坐标生成粒子，并在两秒后销毁粒子对象。
- `SingleGroup.PopFirstObject()` 立即从队列移除前排引用，打开新前排的拖拽；队列耗尽时创建一个空 `QueueObject`。
- `DestroyFirstObject()` 用于整排为空后的推进。
- `LevelPrefab.CheckLevelOver()` 等待 200 毫秒后检查还有没有非空货物；全部清完即获胜。

`LevelPrefab` 中延迟旁的注释写着 0.1 秒，但实际调用为 `UniTask.Delay(200)`，本研究按执行代码的 200 毫秒记录。

因此，参考项目的「补充」主要是已有后排队列推进，并非消除后随机生成三件同款。本次需求的循环补货属于新增规则。

**本原型新增设计**：命中后立即锁定结算并计分一次，从模型移除三件，把三件副本保留给约 180 毫秒的消除动画，然后一次性补入同一类型的三件。补货从当前空位中选取三个不同货格，每格只放一件；稳定状态回到 18 件货物与九个空位。补货不触发自动连锁消除。

180 毫秒为前台正常调度下的目标延迟，小于要求的 0.3 秒；浏览器后台节流或主线程阻塞无法保证真实回调时限，因此恢复前台时必须先补结算/校正倒计时，不能累计或重复补货。

### 2.6 如何避免死局

参考项目的 `LevelPrefab.CheckAllFirstFilled()` 等待 200 毫秒后检查未被阻挡的货格；若前排全部占满则触发失败。它是「识别一种无处可放的情况并判负」，并不是避免所有死局的算法。

本原型采用更简单、可证明的规则：

- 每种类型始终有三件，消除后补回被消除类型的三件，不产生无法配对的余数。
- 稳定状态始终有九个空位；任意货物可以移到任意空位，没有颜色限制、遮挡、后排或锁格。
- 从任意布局选择一个货格，最多需要移出三件。该格之外至少有六个空位，因此总能腾空它，再将某类型的三件汇集进去消除。
- 消除后有 12 个空位，因此至少四个货格有空位。一定能选择三个不同货格补入三件；由于被消除类型在盘面上已经归零，每格只补一件不会形成新的三同款。

上述保证是「始终存在一条可完成下一次消除的操作路径」，并不要求每个局面都能一步消除。补货过程还应验证不覆盖已有货物、货物 ID 不重复和总量守恒。

### 2.7 状态管理与计时

[`GameSceneState.cs`](https://github.com/AmanitaDev/GoodsSort/blob/ffe7fc1253b47056b75fe11cd51356f01992c299/Assets/Scripts/GameState/GameSceneState.cs) 初始化关卡和 UI，订阅首次拖动、关卡结束、时间耗尽等事件。`QueueObject.DragStarted()` 触发 `OnFirstTouch`；`GameSceneState.StartTimer()` 取消首次触摸监听并启动计时，第一关例外不计时。

[`TimerController.cs`](https://github.com/AmanitaDev/GoodsSort/blob/ffe7fc1253b47056b75fe11cd51356f01992c299/Assets/_Game/Scripts/Controllers/TimerController.cs) 在协程中按 `Time.deltaTime` 扣减时间，支持结束时暂停，最后五秒加快动画，归零触发 `OnTimesUp`。`GameSceneState` 统一写入胜负状态并延迟展示结束 UI。

[`LevelManager.cs`](https://github.com/AmanitaDev/GoodsSort/blob/ffe7fc1253b47056b75fe11cd51356f01992c299/Assets/Scripts/Managers/Scene/LevelManager.cs) 加载关卡时使用 `levelId % levels.Length` 循环选择预制关卡，并将 `LevelData.levelTimer` 传给 `TimerController`，不是随运行时间无限生成关卡。

已读核心代码没有显示统一的消除事务锁，也没有给这些异步延迟传入随本局失效的取消标记。不能据此断言原项目一定出现异常，但本原型需要明确防止动画期间重复提交、重开后旧回调补货和结束后继续拖动。

**本原型新增设计**：`ready → playing → resolving → playing`，45 秒到时进入 `ended`，重开清理旧局后直接进入新的 `playing`。用户开始时记录 `performance.now()` 的截止时间，以「截止时间减当前时间」显示剩余秒数，避免用定时器次数累计误差。动画结算和重开使用本局标记/事务标记，取消旧回调；到时禁止新的移动，正在结算的唯一事务先一次性补货再冻结。

## 3. trash-sorting-game：原生交互参考及局限

固定版本源码：[`index.html`](https://github.com/kerimttar/trash-sorting-game/blob/aaf403bd67e8cc56d0a338797fc4991ea86a6c1a/index.html)、[`script.js`](https://github.com/kerimttar/trash-sorting-game/blob/aaf403bd67e8cc56d0a338797fc4991ea86a6c1a/script.js)、[`style.css`](https://github.com/kerimttar/trash-sorting-game/blob/aaf403bd67e8cc56d0a338797fc4991ea86a6c1a/style.css)、[`README.md`](https://github.com/kerimttar/trash-sorting-game/blob/aaf403bd67e8cc56d0a338797fc4991ea86a6c1a/README.md)。

- `index.html:13–17` 写死四件垃圾，并设置 `draggable="true"`。
- `script.js:1–6` 以 DOM 元素作为状态，以 `draggedItem` 保存正在拖动的元素。
- `script.js:9–18` 在 `dragstart` 中保存元素、降低透明度，在 `dragend` 中恢复透明度。
- `script.js:21–28` 在 `dragover` 中调用 `preventDefault()` 允许投放，通过 `.hovered` 提供目标高亮。
- `script.js:30–44` 在 `drop` 时直接 `remove()` 货物，按子元素数量判断是否全部清空并更新文字。
- `style.css:53–58` 为投放目标提供 0.3 秒的背景和缩放过渡。

**重要事实**：这个 V1 没有分类算法。四种垃圾全部拖入同一个容器即删除，没有类型校验、容量检测、随机生成、计时、三同款消除或补货。README 将多类别分类与计分列为未来 V2 计划。源码也没有触屏或 Pointer Events 支持。

可复用的是交互思路：拖动物变淡、有效目标高亮、取消恢复、成功投放后更新界面。本原型不直接复制其实现，因为它还存在以下边界未处理：`drop` 未验证 `draggedItem`，结束后没有清空拖动引用；初始逐件绑定的事件不能自动覆盖动态补货；DOM 同时承担数据与界面状态，不适合异步结算。原型改用模型数组作为唯一事实来源、容器事件委托和统一拖动清理。

## 4. 原型实现边界与可复用逻辑

| 文件 | 职责 |
| --- | --- |
| `prototype/index.html` | 货架、操作提示、计时/计分和开始/重开入口 |
| `prototype/styles.css` | 响应式 3×3 货格、拖动反馈、消除与补货动画 |
| `prototype/game-core.js` | 货架模型、初始化、合法移动、三同款判断、事务结算、补货与计时 |
| `prototype/game.js` | Pointer Events、命中检测、渲染、倒计时刷新及拖动清理 |
| `prototype/tests/` | 模型规则及竞争边界的可重复验证 |

直接复用的层面是算法概念：类型 ID 判断、显式空位、投放后局部匹配检查、三件一组的生成约束、事件到 UI 的分层。实现代码独立编写，不引入 Unity、Flexalon、DOTween 或 HTML5 拖拽依赖。

本阶段不实现洋山港剧情、抽卡、后排堆叠、阻挡物、复杂经济或视觉风格优化。触屏与鼠标共用同一套规则，货格内位置只是容器，不能交换占用位置。

## 5. 许可证与素材要求

两个仓库的根目录均为 MIT 许可证：

- [GoodsSort LICENSE](https://github.com/AmanitaDev/GoodsSort/blob/ffe7fc1253b47056b75fe11cd51356f01992c299/LICENSE)：`Copyright (c) 2024 Ebru Çakar`。
- [trash-sorting-game LICENSE](https://github.com/kerimttar/trash-sorting-game/blob/aaf403bd67e8cc56d0a338797fc4991ea86a6c1a/LICENSE)：`Copyright (c) 2026 İbrahim Kerim Tatar`。

MIT 允许使用、修改、分发和商业使用。复制代码或实质性部分时，必须保留对应版权及完整许可声明；下载的参考目录保留原始 `LICENSE`。MIT 也包含无担保与责任限制条款。

GoodsSort 携带第三方 Unity 插件、模型和 UI 资源。根目录的 MIT 不能自动替代第三方资源各自的许可；例如 [`Assets/3rdParty/Flexalon/LICENSE.md`](https://github.com/AmanitaDev/GoodsSort/blob/ffe7fc1253b47056b75fe11cd51356f01992c299/Assets/3rdParty/Flexalon/LICENSE.md) 明确指向 Unity Asset Store EULA。若后续复用这些依赖或资源，应逐项核对其随附许可和来源。本原型仅借鉴通用规则、独立编写原生代码，不复制这些插件、美术、模型或音频。

## 6. 验证记录

原型单独放在 `prototype/`，避免覆盖研究期间由其他并行开发新增的根目录剧情/抽卡页面。本次未修改那些文件。

### 自动验证

执行 `node --check prototype/game-core.js`、`node --check prototype/game.js`，语法检查通过。执行 `node --test prototype/tests/game-core.test.cjs`，10组测试全部通过：

| 范围 | 结果 |
| --- | --- |
| 1,000个随机种子和随机数边界 | 每格容量3、总货物18、空位9、每类3件、ID唯一，无开局消除 |
| 非法坐标、占用位置、原位、过期货物ID | 拒绝操作，模型不变 |
| 同款分散在不同货格 / 同一货格满三件 | 前者不消除，后者只消除一次 |
| 180毫秒补货、消除期间重复提交、重复定时回调 | 只补三个同款，使用新ID，分布在三个不同货格，保持守恒 |
| 动画期间重开、旧局回调 | 不影响新局、不重复补货 |
| 45秒绝对截止、最后180毫秒触发消除 | 到时禁止移动，待结算补货一次后冻结，仍为18件 |
| 后台节流后以tick恢复、快照隔离 | 无累计时间误差，快照修改不改变模型 |
| 跨100局累计10,000次消除/补货 | 每次都保持18件、9空位、每类3件，无自动连锁；每次下一组消除在10次提示步内完成 |

测试发现并已修复事件名与货物类型共用 `type` 字段的问题，现以 `itemType` 传货物类型，避免覆盖 `match` / `refill` 事件名。修复后全套测试通过。

### 浏览器实际运行

以 `python3 -m http.server 4173 --bind 127.0.0.1 --directory prototype` 启动，HTTP返回200，在内置浏览器实际操作：

- 开局显示9个货格、27个货位、18件货物与9空位。
- 原生鼠标拖动9次，连续完成5组消除和补货；每次稳定后仍为18件、9空位。首组消除后核对新货物ID和位置：被消除类型补回3件，位于3个不同货格。
- 拖到占用位、拖到货架外均取消，无货物丢失、重复或残留拖动浮层。
- 45秒自然到时显示5组/15件结算，全部货位禁用。
- 结束后重开归零；Enter选择货物、Escape取消选择、Enter移至空位均通过，移动仅提交一次。
- 390px及320px视口仍为3×3货格；320px页面宽度为320px，无横向溢出，最窄货位约27.77px。
- 浏览器控制台未捕获到脚本错误。截图保存在 `prototype/tests/evidence/ready.jpg` 与 `mobile-result.jpg`。

**验证边界**：货物输入使用统一Pointer Events，并经静态复核处理主指针、捕获、取消和多指限制。本轮浏览器操作实际输入为鼠标；手机尺寸布局检查不等同于手机真机触屏测试。进一步触屏模拟因浏览器控制连接异常未完成，未声称真机触屏、多指或系统手势已实测。180毫秒为代码和受控时钟验证的补货目标，未进行真实设备的延迟分位数测量；后台节流或主线程阻塞时不承诺墙钟0.3秒内绘制，但恢复时会按唯一事务补齐并校正时间。
