# LabelPilot 架构说明

本文解释当前模块职责、数据流和关键契约。按修改目的找入口与验证命令，见 [修改与验证指南](DEVELOPMENT.md)；已完成的职责整理与验证见 [长期维护实施记录](MAINTENANCE_PLAN.md)。

## 系统范围

LabelPilot 是在浏览器内处理图片、编号、排版和 PDF 输出的单页应用。图片保留在当前页面内存中；设置保存在当前站点的 localStorage。静态构建可由 Vercel 等静态托管环境提供。首次联网安装 Service Worker 并缓存资产后，应用支持离线使用。

React 界面与 PDF Worker 分别拥有自己的生命周期。Worker 使用 jsPDF 输出文件；界面预览通过 HTML/SVG 展示纸张与标签。两者共享排版与内容规则，但不是同一个渲染器。

## 模块职责

| 模块           | 入口                                                                                                                                  | 负责的内容                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 启动与页面组合 | [main.tsx](../src/main.tsx)、[App.tsx](../src/App.tsx)                                                                                | 错误边界、语言、主题、桌面/移动布局，以及导览、校准和提示的组合 |
| 状态入口       | [useStore.ts](../src/store/useStore.ts)                                                                                               | 保持统一的状态与操作入口，协调设置修改和临时图片状态            |
| 设置恢复       | [settingsPersistence.ts](../src/store/settingsPersistence.ts)                                                                         | 持久化字段选择、纸张与网格归一化、旧数据迁移和恢复              |
| 图片队列       | [imageQueue.ts](../src/store/imageQueue.ts)、[imageLimits.ts](../src/utils/imageLimits.ts)                                            | 异步准入、当前队列复核、数量及对象 URL 的生命周期               |
| 排版与输出规则 | [layoutMath.ts](../src/utils/layoutMath.ts)、[textValidation.ts](../src/utils/textValidation.ts)、[qrCode.ts](../src/utils/qrCode.ts) | 毫米几何、标签位置和顺序、编号、文字与二维码可输出性            |
| 预览           | [PreviewPanel.tsx](../src/components/PreviewPanel.tsx)、[usePreviewViewport.ts](../src/hooks/usePreviewViewport.ts)                   | 纸张显示、翻页、缩放与视口；使用共享规则得到标签内容和位置      |
| 生成生命周期   | [usePdfGeneration.ts](../src/hooks/usePdfGeneration.ts)、[useFrameProgress.ts](../src/hooks/useFrameProgress.ts)                      | 单次生成所有权、状态、进度、取消、自动复位及卸载清理            |
| PDF 主线程协调 | [pdfGenerator.ts](../src/utils/pdfGenerator.ts)                                                                                       | 输入复核、文件读取与传输、Worker 创建/清理、超时和下载          |
| PDF Worker     | [pdf.worker.ts](../src/utils/pdf.worker.ts)、[pdfRendering.ts](../src/utils/pdfRendering.ts)                                          | 请求校验、图片处理、文字与二维码渲染和 PDF 序列化               |
| Worker 契约    | [pdfWorkerProtocol.ts](../src/utils/pdfWorkerProtocol.ts)、[appError.ts](../src/utils/appError.ts)                                    | 消息类型、运行时检查、版本、请求关联和可翻译错误码              |
| PWA 与构建     | [ReloadPrompt.tsx](../src/components/ReloadPrompt.tsx)、[vite.config.ts](../vite.config.ts)、[vercel.json](../vercel.json)            | 更新提示、离线资产、受支持的 PDF 能力与缓存配置                 |

## 两条主要数据流

```mermaid
flowchart LR
    Input[图片与编号设置] --> Store[状态入口与输入准入]
    Store --> Preview[界面预览]
    Store --> Run[生成生命周期]
    Rules[共享排版与内容规则] --> Preview
    Rules --> Worker[PDF Worker]
    Run --> Main[主线程 PDF 协调]
    Main -->|版本化请求与输入| Worker
    Worker -->|进度、结果或错误| Main
    Main --> Download[下载 PDF]
```

图片上传先检查低成本的文件元数据，再读取内容与尺寸。等待期间队列可能被其他上传、删除、排序或排版修改改变，因此提交前必须重新读取当前状态，补齐尺寸并校验。最终校验与追加使用同一份队列，中间不能再等待异步操作。预览用对象 URL 显示图片；删除或替换图片时由队列统一释放 URL。

生成操作把当前排版、模式、编号和图片队列传给生成模块。生命周期模块拥有当前任务；主线程协调模块复核输入、读取文件并启动 Worker。Worker 校验请求并生成 PDF，主线程只接受符合协议且属于当前请求的结果。成功、失败、取消、超时和卸载都必须结束各自资源的使用。

桌面与移动入口共用 [useGenerationReadiness](../src/hooks/useGenerationReadiness.ts) 的就绪判定和同一个生成生命周期。就绪提示帮助用户修正输入；主线程和 Worker 的输入复核仍须保留。

## 依赖方向与提取原则

- 界面读取状态并调用操作；App 组合导览、提示和生成，不直接管理 Worker 消息或图片解码。
- 排版与编号规则不依赖 React、store 或页面显示状态。屏幕缩放和校准参数不进入 PDF 的物理几何。
- 生成生命周期不读取全局 store，不负责翻译或展示提示；调用方提供输入和错误/取消反馈。
- 设置持久化不拥有图片文件，图片队列不拥有设置恢复；两者通过统一 store 组合。
- `settingsPersistence` 与 `imageQueue` 是带 `@internal` 标记的 store 实现模块。导出的辅助函数供 store 内部共享，应用界面继续从 `useStore` 读取状态和调用操作；这些导出没有增加第二个 store。旧数据迁移与当前状态合并保留各自的默认值和合并语义。
- 浏览器特有操作保留在图片读取、URL、下载、视口、存储和 Worker 等明确入口。共享代码不能假设 Worker 中存在 DOM。
- 公共 UI 模块遵守 [UI 设计规范](UI_DESIGN_SPEC.md) 的有限变体与复用要求。提取以集中真实职责为目的，避免为转发参数另加抽象层。

## 必须保持的契约

数值限制和协议版本以链接的实现定义为准。调整规则时同步验证行为，避免文档保存第二套常量。

| 契约                                                                                 | 实现入口                                                                                                   | 主要验证                                                                                                                                                |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 纸张与标签几何使用毫米；屏幕缩放、1:1 校准不改变 PDF 的实际尺寸                      | [layoutMath](../src/utils/layoutMath.ts)、[screenCalibration](../src/utils/screenCalibration.ts)           | [排版单测](../src/utils/layoutMath.test.ts)、[校准浏览器回归](../e2e/calibration-flow.spec.ts)                                                          |
| 预览和 PDF 的位置、标签顺序、编号及二维码内容共用规则                                | [layoutMath](../src/utils/layoutMath.ts)、[qrCode](../src/utils/qrCode.ts)                                 | [PDF 输出](../e2e/pdf-output.spec.ts)、[实际 PDF 二维码回读](../e2e/qr-roundtrip.spec.ts)                                                               |
| 上传不得通过分批或并发选择绕过文件、像素和队列上限；异步等待不能覆盖用户期间的修改   | [imageQueue](../src/store/imageQueue.ts)、[imageLimits](../src/utils/imageLimits.ts)                       | [上传竞争](../src/App.uploadRace.test.tsx)、[累计像素](../src/App.uploadPixels.test.tsx)、[store](../src/store/useStore.test.ts)                        |
| 只保存设置；File、对象 URL、生成状态和进度不写入持久化数据；旧设置经归一化与迁移恢复 | [settingsPersistence](../src/store/settingsPersistence.ts)                                                 | [store 恢复与迁移](../src/store/useStore.test.ts)                                                                                                       |
| 每次生成拥有独立任务；重复触发、迟到进度、旧结果和旧复位计时不能影响后续任务         | [usePdfGeneration](../src/hooks/usePdfGeneration.ts)、[useFrameProgress](../src/hooks/useFrameProgress.ts) | [生命周期](../src/hooks/usePdfGeneration.test.tsx)、[进度隔离](../src/hooks/useFrameProgress.test.tsx)、[失败恢复](../src/App.failureRecovery.test.tsx) |
| Worker 消息通过运行时形状、版本和请求 ID 检查；协议不兼容须明确失败                  | [pdfWorkerProtocol](../src/utils/pdfWorkerProtocol.ts)、[pdfGenerator](../src/utils/pdfGenerator.ts)       | [协议](../src/utils/pdfWorkerProtocol.test.ts)、[主线程协调](../src/utils/pdfGenerator.test.ts)、[真实 Worker](../src/utils/pdf.worker.real.test.ts)    |
| 离线能力依赖完整构建资产；不支持的 jsPDF HTML/SVG 能力明确拒绝                       | [构建配置](../vite.config.ts)、[预缓存检查](../scripts/check-precache.mjs)                                 | [PDF 可选能力离线检查](../scripts/check-pdf-optional-browser.mjs)、[PWA 浏览器回归](../e2e/pwa-flow.spec.ts)                                            |

## 本次职责整理的取舍

保留一个 store 入口和现有持久化格式，让调用方继续使用原有状态与操作。内部按设置恢复和临时图片队列分离，减少修改时需要同时理解的规则。代价是增加了少量内部文件，需要通过入口导航查找。

生成生命周期使用自定义 hook 封装已有流程，复用现有进度模块。App 保留导览、翻译和提示，避免生成逻辑同时依赖页面流程。这里没有引入通用任务框架或新的状态库。

同一时刻的重复调用由任务引用同步拒绝，关闭了旧实现仅靠 React state 判断时的双发窗口。复位计时的调度入口自行清理前一个计时器，生成入口和卸载清理也保留相应防护；[App 集成测试](../src/App.test.tsx) 验证同一个回调同步调用两次只启动一次，并能在完成后再次生成。

这些是可逐步调整的内部职责选择；背景和取舍保存在本节。涉及存储兼容、支持环境、跨模块长期契约等重大决定时，再按 [修改指南](DEVELOPMENT.md#记录重要决定) 判断是否需要独立架构决策记录。
