# [1.6.0](https://github.com/voici5986/LabelPilot/compare/v1.5.0...v1.6.0) (2026-12-09)

### Features

- 新增首次使用引导与箭头操作导览 ([51d22ed](https://github.com/voici5986/LabelPilot/commit/51d22eda19a6f751d98bb5107c817c55dcdfb15e))

# [1.5.0](https://github.com/voici5986/LabelPilot/compare/v1.4.0...v1.5.0) (2026-10-11)

### Bug Fixes

- 安装提示消费后隐藏安装按钮 ([a0b9bd4](https://github.com/voici5986/LabelPilot/commit/a0b9bd48762438f61b6201366c2fc5943b6ea150))
- 统一无障碍语义与提示行为 ([b9f0b99](https://github.com/voici5986/LabelPilot/commit/b9f0b99e9ef19dbadf2849dbda98dc569579edba))

### Features

- 改善预览渲染性能与数值边界 ([352a36e](https://github.com/voici5986/LabelPilot/commit/352a36e50e381ed9154ddedf348efd6211d2da90))
- 强化 PDF 渲染契约与 worker 请求协议 ([2d1cbb2](https://github.com/voici5986/LabelPilot/commit/2d1cbb27ee0d3cb737120e980248066350e29edb))
- 数值输入支持方向键步进并按字段启用步进按钮 ([75ac286](https://github.com/voici5986/LabelPilot/commit/75ac28659cdce4c0c71c33a21125c33b25b55f4f))
- 校验预缓存完整性并将 jsPDF 可选依赖替换为显式桩 ([889e1ab](https://github.com/voici5986/LabelPilot/commit/889e1ab9f4cac0a6c4d7f9fb47568b4b8e23b548))
- 新增图片上传流程与多项功能改进 ([1037fd0](https://github.com/voici5986/LabelPilot/commit/1037fd0c621b7d8f262fabfc51c76bb5d75bb845))

# [1.4.0](https://github.com/voici5986/LabelPilot/compare/v1.3.1...v1.4.0) (2026-09-25)

### Bug Fixes

- 统一输入草稿与 Escape 语义并修正缩放与滑块显示细节 ([d6ed5d3](https://github.com/voici5986/LabelPilot/commit/d6ed5d3030466eceadca79438eb18059b8f3b26d))
- 修复 Toast 溢出、校准刻度暗色对比与缩放滑杆语义 ([de66d94](https://github.com/voici5986/LabelPilot/commit/de66d94eeef19eb34b918ab1da5287a5a2f33db4))
- 修复并发上传丢图、累计标签上限与生成期输入冻结 ([dd89b68](https://github.com/voici5986/LabelPilot/commit/dd89b68a4fa4bd01930c038acd08a653fb6a3278))
- **release:** 更新发版脚本以支持 PowerShell 7.6 及添加无代理选项 ([bbefe39](https://github.com/voici5986/LabelPilot/commit/bbefe39c2e247bf7b71095a23df3ca044f9f8356))
- **settings:** 避免打开菜单时抢走面板内已有焦点 ([3d4666d](https://github.com/voici5986/LabelPilot/commit/3d4666d15231aba10cde166748d9849d094cf732))
- **ui:** restore image quantity button height ([e1f2d56](https://github.com/voici5986/LabelPilot/commit/e1f2d567e7d9ae32d87cffdd56c4f686e87fdb7b))

### Features

- 图片队列支持上移/下移排序 ([b02d41d](https://github.com/voici5986/LabelPilot/commit/b02d41db2ca36c42ec0c760e385021cc224d9eeb))
- **hooks:** 新增 useModalFocus 模态焦点管理 hook ([5433de8](https://github.com/voici5986/LabelPilot/commit/5433de803d8878fdd4c9a16798dc4e3a1c3de7f5))
- **preview:** 缩放焦点保持、自适应标尺与常驻倍率读数 ([ce369d9](https://github.com/voici5986/LabelPilot/commit/ce369d91b8d6f16ff88f8d48877d0efccebcbde1))
- **ui:** 新增 IconButton 与 StepperButton 公共组件 ([afebc5c](https://github.com/voici5986/LabelPilot/commit/afebc5cbf0a8859e1b3fa158d7a2d343eedd271f))
- **ui:** 新增状态色 token、range 控件样式与公共 UI 模块 ([1a83836](https://github.com/voici5986/LabelPilot/commit/1a8383662c58fbe2d53d0e8d9d2f95c6e6a96176))

## [1.3.1](https://github.com/voici5986/LabelPilot/compare/v1.3.0...v1.3.1) (2026-08-28)

### Bug Fixes

- **app:** 修复 PDF 生成与图片处理的缺陷并优化内存占用 ([06cbc9d](https://github.com/voici5986/LabelPilot/commit/06cbc9d6846053dc227ec3c5184e0840283867b0))
- **release:** 避免 hooks 触发 pnpm 自动安装 ([5774d25](https://github.com/voici5986/LabelPilot/commit/5774d25f5cdec48ae08e69c1471fada441206f4f))

# [1.3.0](https://github.com/voici5986/label-react/compare/v1.2.0...v1.3.0) (2026-08-05)

### Features

- **preview:** 添加屏幕1:1校准功能 ([e76e740](https://github.com/voici5986/label-react/commit/e76e740e0688ba00bcb2f76de5a2f79a60d551e8))

# [1.2.0](https://github.com/voici5986/label-react/compare/v1.1.0...v1.2.0) (2026-08-04)

### Features

- **mobile:** 新增移动端编辑面板与操作栏支持 ([ce1856d](https://github.com/voici5986/label-react/commit/ce1856d1034dfbfd4cf8ad5d3d392f484ae4de9f))
- **ui:** 添加可变字体支持并优化界面组件 ([b05c586](https://github.com/voici5986/label-react/commit/b05c586e3642ac31e1e33633e7d060abacd18310))

# [1.1.0](https://github.com/voici5986/label-react/compare/v1.0.0...v1.1.0) (2026-08-04)

### Bug Fixes

- **core,pdf,input:** 修复致命bug并统一配置校验与渲染逻辑 ([cdc5dc5](https://github.com/voici5986/label-react/commit/cdc5dc53735a4240226900687d222bca3779d1e9))
- **core:** 统一错误代码定义并提升二维码绘制健壮性 ([fbaa921](https://github.com/voici5986/label-react/commit/fbaa921004296e15ae613539091dc26079f33d33))
- **pdfGenerator:** 修复PDF生成的资源清理与错误处理逻辑 ([398a847](https://github.com/voici5986/label-react/commit/398a847cbb692102574273d9d3eb32899322263c))

### Features

- 完成多项功能迭代与样式优化 ([b3a77ae](https://github.com/voici5986/label-react/commit/b3a77ae207ac4a7e678c2f1d62ec979cf9182814))
- 新增核心组件与工具，完善项目配置与流程 ([170e433](https://github.com/voici5986/label-react/commit/170e433e6dbe5fb286f1f281d1abc59fc6f4a5da))
- add Husky pre-commit and commit-msg hooks, and update dependencies ([71c57d8](https://github.com/voici5986/label-react/commit/71c57d84b0883389580188ff8f83ba84ae6bed0e))
- **release:** 新增 LabelPilot 严格校验与正式版本发布脚本 ([56da4aa](https://github.com/voici5986/label-react/commit/56da4aa2abe4d50e3a1e3172d7819fe45ba6753b))

# 1.0.0 (2026-02-24)

### Bug Fixes

- 修复布局计算、状态管理和构建配置问题 ([12b50f3](https://github.com/voici5986/label-react/commit/12b50f3273936998193e3483bf248f10f47d552f))
- 移除 MiSans 字体并恢复 PWA 缓存大小限制 ([b60d76b](https://github.com/voici5986/label-react/commit/b60d76b50d407bf4a0a8843613197e0857c5f7e7))

### Features

- 持久化保存文本模式配置到本地存储 ([6b7015c](https://github.com/voici5986/label-react/commit/6b7015c1ac233fffdeba0fe7c080e646345a749d))
- 初始化标签生成器应用，包含预览、控制面板、布局计算及状态管理。 ([964dfb5](https://github.com/voici5986/label-react/commit/964dfb53dcc2e5a4e8c4ccdf258c8fdf442db30f))
- 初始化应用主组件，集成状态管理、主题切换、文件处理、PDF 生成及主要UI布局。 ([221640b](https://github.com/voici5986/label-react/commit/221640bd27602f8fe5c58de5175f7bbf30ac2a94))
- 实现标签打印器应用的核心功能，包括布局配置、图片/文本模式、预览及PDF生成。 ([8834922](https://github.com/voici5986/label-react/commit/883492223bd30efdf38515e6e7e08de89a76043c))
- 实现多页PDF预览并添加分页导航控件 ([176c934](https://github.com/voici5986/label-react/commit/176c9342a2666f8ee302d373c0431e91cc36ef6c))
- 添加标签格式化函数并优化图片内存管理 ([67d0f24](https://github.com/voici5986/label-react/commit/67d0f240f8020e8176a684ffe3b9e0141c34bcbf))
- 添加移动设备横屏提示和PWA安装功能 ([3c14831](https://github.com/voici5986/label-react/commit/3c148315b5679e59162a22275e5d5e21a5e43d80))
- 添加自动编号模式并优化字体缓存 ([1c8d736](https://github.com/voici5986/label-react/commit/1c8d7363ff0d0922d62aee0bd4d22725bfe29243))
- 统一品牌标识为LabelPilot并添加新Logo组件 ([7b81389](https://github.com/voici5986/label-react/commit/7b8138908e6c2dfa17258f4e5ed2f6be354e603c))
- 新增 `ThumbnailItem` 组件，支持图片缩略图展示、移除及数量编辑。 ([2d576d9](https://github.com/voici5986/label-react/commit/2d576d9b8fd51a1b6b918e65a3cae7a9c2d4d7a1))
- 新增二维码生成功能，更新项目版本至 1.4.0，并引入 ControlPanel 和 Header 组件。 ([8eafdbf](https://github.com/voici5986/label-react/commit/8eafdbff7324a4152318e5af808c26f287ae178d))
- 新增国际化支持、PDF 生成功能、智能按钮和控制面板组件，并更新了 ESLint 配置和项目依赖。 ([6aeef14](https://github.com/voici5986/label-react/commit/6aeef1414ede661aeec0ccc55d06902753a1e4c8))
- 新增React应用基础架构，实现图片选择、布局配置和PDF生成功能。 ([4a7e5e2](https://github.com/voici5986/label-react/commit/4a7e5e279f4a61ab49b80e4d9feb50c40545c28b))
- 引入 Husky Git Hooks、React 错误边界组件并集成 Vitest 单元测试框架。 ([137fecd](https://github.com/voici5986/label-react/commit/137fecd7f49e9b6ca5507a7b68f752facb276189))
- 引入双生成模式和 PWA 支持，同时更新项目名称、版本、文档和构建命令。 ([3a68f2b](https://github.com/voici5986/label-react/commit/3a68f2b55c5531ac4bf1b8d38b9fbc5918f27501))
- 支持自定义纸张尺寸和全局设置面板 ([b493fa7](https://github.com/voici5986/label-react/commit/b493fa7d3158eeed48ef16961190b84ffd332f18))
- **pwa:** 添加PWA支持以实现离线使用和更新提示 ([f209301](https://github.com/voici5986/label-react/commit/f2093018d5ccf9d94a569ad30f42b1338140cc7a))

### Performance Improvements

- 精简PWA资源缓存配置并放宽文件大小限制 ([998217b](https://github.com/voici5986/label-react/commit/998217b640fb89cea8a26116aa40216edbed12a6))
- **pdf:** 使用Transferable Objects优化图片数据传输性能 ([393020a](https://github.com/voici5986/label-react/commit/393020a396748aa94adbde4162e8626a8563700d))

# Historical unpublished notes

The following notes came from the legacy Changesets workflow. They have no
corresponding Git tag and are retained for context only; they are not release
versions.

- Legacy automation recorded changes to `.husky/pre-commit`, `.husky/pre-push`,
  and `pnpm-lock.yaml`.
- Legacy release attempts recorded two generic release-version bumps.
