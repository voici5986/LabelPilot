# 发布流程

## 版本基线

<!-- semantic-release:current-release:start -->

当前发布标签：`v1.6.0`
`package.json` 版本：`1.6.0`

<!-- semantic-release:current-release:end -->

上述区块由 `semantic-release` 在正式发版时自动更新。后续版本完全根据当前发布标签之后的 Conventional Commits 计算；版本区块、`package.json` 版本号及 CHANGELOG 的新增发布条目由工具维护，不要手工增改发布版本、日期或撰写未发布的历史条目。

已生成条目存在明确的引用错误时，先核对原提交，再单独纠正错误链接并在变更说明记录依据。例如将颜色误识别为 Issue 的引用可以勘误；这不用于增补发布条目或改写发布版本与日期。提交说明中的颜色值建议写为 `0x18181b` 等不会与 Issue 编号混淆的形式。

## 什么时候发版

发版脚本要求 PowerShell 7.6 或更高版本（当前验证版本为 7.6.5）、Node.js 26.13.0 或更高版本及由 [`package.json`](../package.json) 的 `packageManager` 锁定的 pnpm；CI 安装 Node.js 26 的最新版本。脚本通过 `pwsh` 运行，不要求 Windows PowerShell。发版不是每次 push 自动执行，而是维护者需要发布时，在本地 `main` 分支手动运行：

```powershell
.\release.ps1
```

直接回车选择“正式发版”，或明确运行：

```powershell
.\release.ps1 -Release
```

脚本会依次完成：

1. 确认当前位于干净的 `main`，执行真实的 `git fetch`，要求 `HEAD`、本地 `main`、刚刷新的 `origin/main` 三者完全一致，并要求本地与远端的全部标签引用及目标完全一致。
2. 执行八项质量门禁：frozen install、格式检查、lint、文档链接检查、单元测试、生产构建、PDF 可选渲染器离线检查和 Playwright 端到端测试。生产构建包含应用、E2E 及 scripts 类型检查和 PWA 预缓存检查，确保必要离线资产进入预缓存；`pnpm run check:pdf-optional` 在 CI 安装浏览器后及本地发版门禁中执行。
3. 运行 `semantic-release` 预演，显示下一版本；没有可发布提交时正常结束。
4. 要求输入完整版本号进行确认。
5. 再次刷新并校验远端，防止验证期间 `main` 已发生变化。
6. 更新 `package.json`、`CHANGELOG.md` 和 `docs/release.md`，创建 `chore(release): ... [skip ci]` 提交和 `vX.Y.Z` 标签，然后推送 `main` 与标签。
7. 重新读取远端，确认分支、版本和标签都指向同一个 release commit。

本流程不发布 npm 包、不上传 `dist`、不创建 GitHub Release 页面，也不替代 Vercel 的部署策略。

## 提交如何决定版本

默认规则如下：

- `fix:`、`fix(scope):`、`perf:` 或 revert：patch，例如 `1.3.0` → `1.3.1`。
- `feat:` 或 `feat(scope):`：minor，例如 `1.3.0` → `1.4.0`。
- `type!:`（标题中的 `!`）或脚注中顶格书写的 `BREAKING CHANGE:`：major，例如 `1.3.0` → `2.0.0`。
- 不含 breaking-change 标记时，`chore:`、`docs:`、`refactor:`、`test:`、`style:`、`build:`、`ci:` 等默认不发版。

`BREAKING CHANGE:` 脚注必须从行首开始书写，前面不能带空格或缩进；版本分析不会把缩进的脚注识别为破坏性变更。

`deps:` 不是默认 Conventional Commit 类型，`chore(deps):` 本身也不会自动发布（包含 `BREAKING CHANGE:` 时除外）。需要随依赖修复发布时，请使用类似：

```text
fix(deps): update image processing dependency
```

提交仍受 `.husky/commit-msg` 的 commitlint 检查。

## 预演和仅验证

只想确认下一版本而不修改仓库：

```powershell
.\release.ps1 -DryRun
```

该模式执行完整验证和 `semantic-release` 预演，但不会修改文件、创建提交或标签，也不会推送。

只运行完整质量门禁：

```powershell
.\release.ps1 -ValidateOnly
```

该模式不运行 `semantic-release`。三个模式都要求干净且与远端精确同步的 `main` 和标签；远端认证、网络或 fetch 失败都会停止，脚本不会使用陈旧的远端引用继续。标签检查会阻止 `@semantic-release/git` 将本地独有标签顺带推送到远端。同一工作树同时只允许一个发版脚本运行。

端到端测试要求本机已有 Chromium 和 WebKit；首次使用可运行：

```powershell
pnpm exec playwright install chromium webkit
```

WebKit 桌面冒烟测试覆盖图片上传与预览、真实 Worker 的图片 PDF 和 ASCII 编号及二维码 PDF 下载；Unicode 编号根据实际模块 Worker 的 OffscreenCanvas 能力验证 PDF 下载，或明确的不支持错误及控件恢复。Windows 上的 Playwright WebKit 引擎测试不替代真实 Safari 或 iPhone 设备验收。

## CI 与 Git hooks

- `main` 分支的 push 和所有 pull request 由 GitHub Actions 的 `CI / verify` 执行 actionlint、格式与 lint、文档链接和影响检查、单元测试、生产构建、PDF 离线能力检查及 Playwright 浏览器回归；其他分支的普通 push 不触发该 workflow。
- CI 使用 Node.js 26 的最新版本，pnpm 版本从 `package.json` 的 `packageManager` 读取；依赖通过 frozen lockfile 安装。第三方 Actions 固定到完整 commit SHA，版本更新由每周分组的 [Dependabot 配置](../.github/dependabot.yml) 管理。
- 本地提交继续执行 pre-commit 的 format/lint-staged 和 commit-msg 检查。
- pre-commit 在 `lint-staged` 成功后执行暂存快照的文档影响检查。CI 的 `Check documentation impact` 按实际 PR/push 范围执行同一规则。仅更新应用版本字段的发版提交由同步生成的本文件版本区块满足检查。符合[普通依赖更新](DEVELOPMENT.md#普通依赖更新)规则的文件无需额外文档或指纹评估。更改 pnpm 工具版本、发布脚本等仍按[文档同步检查](DEVELOPMENT.md#文档同步检查)处理。
- 本地 push 继续直接执行 `vitest run`。
- 正式发版前已经完成完整门禁，因此自动生成的 release commit 带 `[skip ci]`；semantic-release 推送时本地 pre-push hook 仍会再运行一次单元测试。

不需要单独的 GitHub Token、Actions 发版权限或 Release Please ruleset；只需要当前 Git 凭据有权向 `origin/main` 推送提交和标签。

## 失败处理

正式发版开始前，脚本会在系统临时目录保存快照。正式步骤失败时，它会再次检查本地和远端状态并生成诊断 JSON，列出：

- 发版前后 HEAD、版本和工作区状态；
- 新增的本地标签；
- 远端 `main` 和标签是否已发生变化；
- 在确认远端尚未发布时可人工选择的救援分支、reset 和删标签命令。

脚本不会自动 reset、删标签或覆盖远端。出现失败后不要直接重跑发版，应先按输出核对 GitHub 和诊断文件。

## 历史说明：Release Please 迁移清理

仓库曾短暂尝试 Release Please，随后已回退到本文件前文描述的本地
`semantic-release` 流程，当前仓库不包含 Release Please workflow。只有在 GitHub
上仍残留旧的 Release PR、`release-please--branches--main--components--labelpilot`
分支或专用 `RELEASE_PLEASE_TOKEN` 时，才需要手工清理；没有这些远端残留时可忽略本节。
