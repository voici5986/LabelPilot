# 修改与验证指南

先阅读 [架构说明](ARCHITECTURE.md) 理解数据流和契约，再按下表定位。UI 规则见 [UI 设计规范](UI_DESIGN_SPEC.md)，发布要求见 [发布流程](release.md)。工具链与安装命令以 [README](../README.zh-CN.md) 和 [package.json](../package.json) 为准。

## 按修改目的找入口

| 修改目的                       | 优先阅读                                                                                                                                                                                                   | 相关验证入口                                                                                                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 纸张、网格、间距、标签顺序     | [layoutMath](../src/utils/layoutMath.ts)、[LayoutFields](../src/components/LayoutFields.tsx)                                                                                                               | [layoutMath.test](../src/utils/layoutMath.test.ts)、[critical-flow](../e2e/critical-flow.spec.ts)                                                                       |
| 编号、字体、二维码内容与可读性 | [textValidation](../src/utils/textValidation.ts)、[qrCode](../src/utils/qrCode.ts)、[pdfRendering](../src/utils/pdfRendering.ts)                                                                           | [textValidation.test](../src/utils/textValidation.test.ts)、[output-quality](../e2e/output-quality.spec.ts)、[qr-roundtrip](../e2e/qr-roundtrip.spec.ts)                |
| 上传、排序、数量和图片资源释放 | [imageQueue](../src/store/imageQueue.ts)、[imageLimits](../src/utils/imageLimits.ts)、[ImageFilesSection](../src/components/ImageFilesSection.tsx)                                                         | [useStore.test](../src/store/useStore.test.ts)、[App.uploadRace](../src/App.uploadRace.test.tsx)、[App.uploadPixels](../src/App.uploadPixels.test.tsx)                  |
| 设置、纸张预设、旧数据恢复     | [useStore](../src/store/useStore.ts)、[settingsPersistence](../src/store/settingsPersistence.ts)                                                                                                           | [useStore.test](../src/store/useStore.test.ts)、[critical-flow](../e2e/critical-flow.spec.ts)                                                                           |
| 生成按钮、进度、取消、重试     | [usePdfGeneration](../src/hooks/usePdfGeneration.ts)、[useFrameProgress](../src/hooks/useFrameProgress.ts)、[App](../src/App.tsx)                                                                          | [usePdfGeneration.test](../src/hooks/usePdfGeneration.test.tsx)、[App.failureRecovery](../src/App.failureRecovery.test.tsx)、[App.test](../src/App.test.tsx)            |
| PDF 数据传输、下载与超时       | [pdfGenerator](../src/utils/pdfGenerator.ts)、[pdfWorkerProtocol](../src/utils/pdfWorkerProtocol.ts)                                                                                                       | [pdfGenerator.test](../src/utils/pdfGenerator.test.ts)、[pdfWorkerProtocol.test](../src/utils/pdfWorkerProtocol.test.ts)、[browser-smoke](../e2e/browser-smoke.spec.ts) |
| PDF 渲染与图片归一化           | [pdf.worker](../src/utils/pdf.worker.ts)、[pdfRendering](../src/utils/pdfRendering.ts)、[jpegMetadata](../src/utils/jpegMetadata.ts)、[pngMetadata](../src/utils/pngMetadata.ts)                           | [真实 Worker](../src/utils/pdf.worker.real.test.ts)、[pdf-output](../e2e/pdf-output.spec.ts)、[output-quality](../e2e/output-quality.spec.ts)                           |
| 缩放、翻页、屏幕校准           | [PreviewPanel](../src/components/PreviewPanel.tsx)、[usePreviewViewport](../src/hooks/usePreviewViewport.ts)、[zoomMath](../src/utils/zoomMath.ts)、[screenCalibration](../src/utils/screenCalibration.ts) | [PreviewPanel.test](../src/components/PreviewPanel.test.tsx)、[calibration-flow](../e2e/calibration-flow.spec.ts)                                                       |
| 桌面/移动布局、指南与导览      | [App](../src/App.tsx)、[EditSheet](../src/components/EditSheet.tsx)、[GuidedTour](../src/components/GuidedTour.tsx)、[UI 规范](UI_DESIGN_SPEC.md)                                                          | [App.guidedTour](../src/App.guidedTour.test.tsx)、[guided-tour](../e2e/guided-tour.spec.ts)、[mobile-flow](../e2e/mobile-flow.spec.ts)                                  |
| 离线、更新、构建体积和缓存     | [ReloadPrompt](../src/components/ReloadPrompt.tsx)、[Vite 配置](../vite.config.ts)、[缓存头配置](../vercel.json)                                                                                           | [ReloadPrompt.test](../src/components/ReloadPrompt.test.tsx)、[check-precache](../scripts/check-precache.mjs)、[pwa-flow](../e2e/pwa-flow.spec.ts)                      |
| 文档同步、链接与章节检查       | [文档影响检查](../scripts/check-docs-impact.mjs)、[链接检查](../scripts/check-docs-links.mjs)                                                                                                              | [文档影响回归](../scripts/check-docs-impact.test.js)、[链接回归](../scripts/check-docs-links.test.js)                                                                   |

## 开始修改前

1. 查看 `git status --short`，保留已有的无关修改。明确当前改动要解决的问题及完成后的行为。
2. 阅读对应实现、调用方及现有测试。结合 [架构契约表](ARCHITECTURE.md#必须保持的契约) 判断影响面。
3. 正式开发任务按 [Issue tracker](agents/issue-tracker.md) 关联 GitHub Issue；长期任务状态以 Issue 为准，设计文档链接任务而不另建长期进度表。
4. 影响用户流程、存储格式或长期接口的大改，先说明备选方案、兼容方式和验收，再实施。结构整理和功能变化保持清晰的审查范围。

## 按风险验证

纯文档修改运行格式和文档链接检查，并复核描述是否符合实际实现：

```powershell
pnpm run format:check
pnpm run check:docs
pnpm run check:docs-impact
```

`check:docs` 检查 Git 跟踪的 Markdown 和未被忽略的新文档，验证内部目标及 Markdown 章节锚点。代码示例和被忽略的本地归档不作为正式说明检查，正式文档也不能依赖只存在于本地归档的链接。外部网络链接只在 `pnpm run check:docs --external` 时检查；先发 HEAD，遇到 405/501 后改发 GET，最终所有 HTTP 状态码 ≥400 及网络错误都作为警告，不阻塞内部链接门禁。文档影响检查在纯文档变更时不会要求再修改其他说明。

链接检查覆盖仓库使用的普通、图片与引用链接，以及 Markdown 标题和显式 HTML 锚点。围栏/缩进代码块、反引号长度正确匹配的代码片段与 HTML 注释不当作真实链接；合法的多行代码片段仍受支持，散落或长度不匹配的反引号不能遮住正文链接。它不是完整 Markdown/MDX 渲染器，动态生成的 HTML 内容需另外验证。

外链警告需结合实际目标和访问条件核实。历史提交或版本比较应先通过 Git/GitHub 核对对象，不能仅凭一次匿名 HTTP 探测改写发布历史；自动生成的错误引用按 [发布流程](release.md#版本基线) 核实后更正。

代码修改先运行针对性测试，例如生成生命周期与失败恢复：

```powershell
pnpm exec vitest run src/hooks/usePdfGeneration.test.tsx src/App.failureRecovery.test.tsx
```

跨模块整理完成后，执行完整的本地质量检查：

```powershell
pnpm run format:check
pnpm run lint
pnpm run check:docs
pnpm run check:docs-impact
pnpm test
pnpm run build
pnpm run check:pdf-optional
pnpm exec playwright test
```

生产构建包含应用、E2E、构建脚本类型检查及 PWA 预缓存检查。PDF 离线检查和 E2E 依赖实际构建的 `dist`，因此应在构建完成后执行。浏览器安装要求见 [发布流程](release.md)。如复用已有预览服务器，必须核对其服务的是本次构建；否则使用独立的当前构建预览。

修复问题时补能重现风险的行为测试，优先使用已有接口与集成场景。职责提取通常由原有测试验证兼容性，针对新增职责和未覆盖的边界补测试即可。测试不能只断言文件结构、函数调用次数或 JSX 外观以替代用户行为。

测试记录注明实际运行的命令、结果与范围。本地通过不代表远端 CI、生产部署或真实设备验收；手机仿真和 Playwright WebKit 不代表真实 iPhone/Safari。

### Workflow 的本地校验

修改 `.github/workflows/` 时另运行 actionlint。版本以 [CI 配置](../.github/workflows/ci.yml) 的 `actionlint_version` 为准；从 [官方发行页](https://github.com/rhysd/actionlint/releases) 下载对应系统/架构的包，核对同版本 `checksums.txt` 中的 SHA-256 后解压。[官方安装说明](https://github.com/rhysd/actionlint/blob/main/docs/install.md) 包含其他安装方式。

工具在 PATH 中时，从仓库根目录执行：

```powershell
actionlint -version
actionlint
```

Windows 解压后也可用实际路径执行；本次验证使用临时目录中的官方 1.7.12 Windows x64 版本：

```powershell
$workflowLintExecutable = Join-Path $env:TEMP 'labelpilot-actionlint-1.7.12/actionlint.exe'
& $workflowLintExecutable -version
& $workflowLintExecutable
```

该路径只是本次下载位置，清理临时目录后应按官方方式重新安装。未安装、文件缺失或命令报错不能记为校验通过；本地 actionlint 通过也不代表远端 CI 已运行。

## 让说明保持有效

- 模块职责、数据流或关键契约改变，同次更新 [架构说明](ARCHITECTURE.md) 和本指南的入口。
- UI 规则改变，更新 [UI 规范](UI_DESIGN_SPEC.md)；相关 UI 证据保留在 [UI 维护记录](UI_MAINTENANCE.md)。其他任务的执行状态归关联 Issue。
- 数值限制、工具版本和消息结构以代码定义为准，文档链接它们，避免重复抄写常量和测试数量。
- 依赖升级按明确范围执行；特别复核 PDF 输出、Worker、离线缓存和类型/构建兼容性。未使用代码在确认引用与行为后清理。

## 文档同步检查

每次修改都要核对用户行为、模块职责、输入/输出规则、设置兼容性、工具命令或发布步骤是否改变，有变化时同步更新相应说明。仅做[普通依赖更新](#普通依赖更新)时，门禁不要求额外修改文档或生成指纹评估。[check-docs-impact.mjs](../scripts/check-docs-impact.mjs) 通过 `classify` 和 `policy` 定义分组与候选文档，`groupFor` 根据文件前后的快照判断是否需要评估。

| 分组           | 主要范围                                   | 应复核的说明                                               |
| -------------- | ------------------------------------------ | ---------------------------------------------------------- |
| `ui`           | 页面、控件、导览、视口、翻译               | UI 规范或中英文 README；用户使用方式改变时两种语言都要同步 |
| `generation`   | 生成生命周期、PDF 协调、Worker 与协议      | 架构说明或本指南                                           |
| `settings`     | store 与设置持久化                         | 架构说明或本指南                                           |
| `layout-input` | 排版、编号、二维码与图片准入               | 架构说明或中英文 README                                    |
| `tooling`      | 脚本、配置、Git hooks、CI 及非豁免依赖变更 | 本指南、发布流程或中英文 README                            |
| `runtime`      | 其他未分类源码、资源或配置                 | 架构说明或本指南                                           |
| `release`      | 仅改变 `package.json` 版本字段             | 发布流程中的自动生成区块                                   |

在工作区检查当前改动，或在提交前检查已经暂存的内容：

```powershell
pnpm run check:docs-impact
pnpm run check:docs-impact --staged
```

每个受影响分组须在同一变更中更新至少一份对应参考文档，或提交与最终源码绑定的无需更新理由。删除文档或只改变文件权限不能算作内容更新。只有测试、夹具或文档本身的修改不会强制要求额外修改说明。未分类的代码和配置仍会要求评估，避免新增模块漏检。

### 普通依赖更新

仅做以下维护时，可以直接提交，无需修改文档或生成指纹评估。检查逐文件生效，要求仓库根目录下的文件在变更前后都是普通文件且 Git 模式相同。混合提交中的业务代码、脚本和其他配置仍按各自分组检查。

- [package.json](../package.json) 只改 JSON 格式、对象键顺序，或只更新 `dependencies`、`devDependencies` 中已有依赖的版本。主、次、补丁版本均可更新，限三段数字，前后同为固定版本、同用 `^` 或同用 `~`。增删、改名、迁移依赖，修改来源、约束符、`scripts`、`engines` 或 `packageManager` 等仍归 `tooling`。仅改应用 `version` 归 `release`，与依赖版本一起改归 `tooling`。
- [pnpm-lock.yaml](../pnpm-lock.yaml) 的内容更新不单独触发文档检查。新增、删除或改变文件类型、模式仍归 `tooling`。文档检查不解析锁文件。CI 通过 `pnpm install --frozen-lockfile` 验证安装一致性，维护者仍需结合供应链策略审查依赖变动。
- [pnpm-workspace.yaml](../pnpm-workspace.yaml) 只按上述版本规则更新顶层 `overrides` 中已有的值。检查只识别简单的两空格缩进映射。增删或改变选择器，调整 `allowBuilds`、`minimumReleaseAge`、`minimumReleaseAgeExclude` 等配置，或出现重复键、锚点、多行值等无法可靠识别的结构，仍归 `tooling`。

跨主版本升级也适用上述规则。若升级实际改变用户行为、开发命令、架构或部署要求，仍应主动更新相关说明。

当前 `workbox-build>glob` 临时覆盖让 Workbox 扫描预缓存资产时避开已弃用的 `glob` 版本。覆盖版本超出 `workbox-build` 声明的依赖范围，更新任一包时都应复核兼容性。待上游声明的范围支持受维护的兼容版本后，移除覆盖并刷新锁文件，用 `pnpm why glob` 确认解析结果，再验证生产构建、预缓存完整性和离线使用。

现存 workflow 只替换实际 `uses` 字段中已固定的完整 SHA，且动作的 owner/repo/path、其他配置及文件模式均未改变时，检查可识别为无需改说明的依赖引用更新。这使普通 Actions 更新 PR 可以通过，不依赖 Dependabot 身份放行。修改权限、运行命令、输入参数、动作路径、非固定引用或未识别的 YAML 结构，仍要求正常的文档更新或评估；动作升级实际改变使用/发布流程时，也应同步对应说明。

### 记录评估与检查范围

若原有说明仍然准确，例如只修复内部竞争条件，说明理由即可。理由应针对当前整个分组的最终代码，写清哪些已有规则保持成立；不要为了通过检查改动无关文字。先暂存要提交的源码，再生成评估：

```powershell
pnpm run docs:assess --staged --assess generation --reason "本次仅修复生成流程内部的竞争条件，现有取消、失败恢复及输出契约仍然准确，无需调整说明。"
git add docs/documentation-impact.json
pnpm run check:docs-impact --staged
```

`docs/documentation-impact.json` 按需保存各分组最近一次评估的源码指纹和理由。已更新对应文档或该分组未触发检查时，无需刷新旧记录。

使用评估通过检查时，指纹必须匹配该分组最终完整文件树的路径、模式和 Git 内容标识，且该组评估须相较基线确实更新。若同一检查范围还包含需要评估的 `tooling` 改动，普通依赖更新也计入最终指纹。例如先评估脚本改动，再提交依赖更新，合并检查这两次提交时需要按最终快照重新评估。暂存模式只读 index，未暂存的文档或理由不能满足提交检查。评估命令不会替维护者暂存或提交文件。

本地 pre-commit 在 `lint-staged` 成功后检查暂存快照。CI 的 `Check documentation impact` 使用完整 Git 历史：PR 比较真实 head 与 base 的共同祖先，主分支 push 比较事件的 before/after。缺少提交或事件证据会失败并要求补齐，不能用空结果推断无需更新。

这项检查验证“已处理文档影响”的证据，无法判断文字和理由是否正确。因此审查仍须核对相关说明；最终报告列出更新了哪些文档，或为什么无需更新。仓库内已接入本地 hook 与 CI workflow；远端实际执行及分支是否要求 CI 通过，需要在推送后另行确认。

当前 [Dependabot 配置](../.github/dependabot.yml) 按周分组更新 GitHub Actions。npm/pnpm 依赖由维护者小批更新，`package.json` 与 lockfile 一起审查，并验证 PDF 输出、离线缓存、类型与构建；这是当前升级范围的选择。需要扩展自动更新范围时，先明确对应验证和文档影响规则。

## 记录重要决定

同时满足“以后改动代价明显”“缺少背景容易被误解”“确实比较过不同方案”时，为已明确的决定在 `docs/adr/` 保存一份编号 Markdown。内容包括日期、状态、背景、方案、选择、后果和重新评估条件，并从相关模块说明链接过去。

普通内部整理的取舍写在相关说明或变更描述即可。历史动机未核实就注明待核实。决定被替换时保留原记录并链接到新的决定，不把旧记录改写成当初已经知道后来的结果。

## 发布与恢复

发版沿用 [release.ps1](../release.ps1) 和 [发布流程](release.md) 的完整门禁及失败诊断。上线后核对静态资产、Worker、缓存响应头和更新流程。

部署恢复前确认目标部署、对应提交，以及旧代码读取当前 localStorage 格式的能力。恢复静态代码不会自动恢复用户设置或替换已安装的 Service Worker。页面刷新会丢失内存图片队列，应先告知用户并完成必要导出。设置损坏时的“恢复默认设置”只重置当前站点本地设置，不是通用降级迁移工具。

实际托管项目、部署权限和可恢复版本应在准备部署时核实，再记录对应操作与验证结果。本轮本地整理不代表已验证生产回滚。
