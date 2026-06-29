# CLI 设计

## 命令概览

CLI 面向用户的交付形态是本机可执行文件，例如：

```bash
./dist/docs2web scan .
```

开发阶段可以通过 npm 脚本构建该二进制：

```bash
npm run build:binary
```

CLI 应提供五个窄命令：

```bash
docs2web skills <check|install>
docs2web scan [project]
docs2web init [project]
docs2web validate [project]
docs2web build [project]
```

`[project]` 默认为当前工作目录。

这些命令覆盖 HTML 报告生成的最小功能链路，以及配套 skills 的本机检查和安装。CLI 不应继续扩展成发布、审查、整改、服务托管、内容治理或通用 skill 管理工具。

## `skills`

`skills` 管理 `docs2web` 自带的配套 skills。

第一版只支持：

- Codex
- Claude Code

职责：

- 检测本机是否存在已支持的 TUI 工具。
- 检测 `docs2web-config` skill 是否已安装。
- 检测 `docs2web-generate` skill 是否已安装。
- 将 `docs2web` 自带的两个 skills 安装到用户选择的 TUI。
- 输出实际检查或安装的工具、路径和结果。

`skills` 只管理本工具自带的 `docs2web-config` 和 `docs2web-generate`，不管理其他 skill。

### `skills check`

检查本机 AI coding TUI 中是否已经安装配套 skills。

示例：

```bash
docs2web skills check
```

可选工具范围：

```bash
docs2web skills check --tool codex
docs2web skills check --tool claude-code
```

没有指定工具时，默认检查当前支持的全部 TUI 工具。

### `skills install`

将配套 skills 安装到用户指定的 AI coding TUI。

默认进入交互式选择界面，引导用户选择目标 TUI：

```bash
docs2web skills install
```

交互界面应展示：

- 可安装的目标 TUI，例如 Codex、Claude Code。
- 每个目标 TUI 的检测结果。
- 将要写入的本机 skill 路径。
- 已存在同名 skill 时的覆盖选择。
- 最终确认步骤。

脚本或自动化场景可以使用 `--tool` 跳过交互选择：

```bash
docs2web skills install --tool codex
docs2web skills install --tool claude-code
```

安装职责：

- 只安装 `docs2web` 自带的 skill 文件。
- 当本地仓库的 skill 源目录可定位时，优先在目标 TUI 的 skill 目录中创建指向该源目录的符号链接，避免 CLI 与 companion skills 出现本地版本漂移。
- 当只能从单文件二进制读取内置 skill 内容、无法定位本地源目录时，才将内置 skill 内容复制写入目标目录。
- 只写入所选 TUI 的本机 skill 目录。
- 已存在同名 skill 时给出清楚提示，默认不覆盖。
- 覆盖安装必须由用户显式确认或显式传入覆盖参数。
- 安装后输出可复查的目标路径和结果。

安装不负责下载第三方内容，不负责升级 TUI，不负责迁移其他 skill，不改写目标项目文档，也不在未确认的情况下安装到所有 TUI。

## `scan`

`scan` 检查目标项目，并输出结构化的文档资产摘要。

职责：

- 发现候选文档文件。
- 区分可能的源文档和生成物。
- 识别图片、图表、截图和 API 规范。
- 检测 Markdown 或 MDX 中的 Mermaid 使用。
- 报告可能重复或疑似过期的文件，但不修改任何内容。

除非后续显式增加输出参数，否则 `scan` 不应写文件。

示例：

```bash
docs2web scan .
```

预期分类：

- 入口候选文档
- 章节候选文档
- 资源候选文件
- 生成物或构建产物
- 被排除或低置信度文件
- 警告

## `init`

`init` 创建或写入最小报告映射配置。

职责：

- 写入合法、可读、可审查的配置文件结构。
- 接收由用户或 agent 已经确认的报告标题和章节映射。
- 在没有明确输入时，只生成保守的基础配置。
- 已存在配置时拒绝覆盖，除非用户显式要求。

`init` 不应承担复杂文档判断。哪些文档进入报告、章节如何排序，主要由用户或 `docs2web-config` skill 基于实际阅读结果决定。

默认配置路径：

```text
report.config.json
```

初始版本使用 JSON，因为它不需要额外 YAML 解析依赖。后续如有必要可增加 YAML 支持。

示例：

```bash
docs2web init .
```

## `validate`

`validate` 检查报告配置是否能被 CLI 稳定构建。

职责：

- 校验配置文件格式。
- 校验章节源文件是否存在。
- 校验源文件路径是否位于目标项目内；路径校验应解析符号链接后的真实路径，避免源文件通过软链逃出项目根目录。
- 校验配置中引用的结构化片段是否存在。
- 检查本地图片、图表、截图等资源引用。
- 输出清楚的错误和警告。

`validate` 只做功能性校验，不判断文档质量、交付风险、合规风险、审计充分性或商务可接受性。

示例：

```bash
docs2web validate .
```

## `build`

`build` 读取报告配置并渲染 HTML 报告。

职责：

- 执行与 `validate` 一致的构建前校验。
- 渲染 Markdown 和受支持的源文档。
- 将引用的资源复制到 CLI 默认或命令参数指定的资源输出目录。
- 重写生成 HTML 中的资源路径；路径应相对最终 HTML 输出文件计算，而不是假定资源目录名称固定为 `assets/`。
- 为每个章节保留来源路径标注。
- 生成目录和稳定锚点。
- 源文件缺失时给出清楚错误。
- 可选资源缺失时给出清楚警告。

示例：

```bash
docs2web build .
```

## 不提供的命令

第一版不提供：

- `serve`
- `publish`
- `audit`
- `review`
- `fix`
- `rewrite`
- `migrate`

这些命令会把工具带向预览服务、发布系统、质量审查、内容整改、文档迁移或通用 skill 管理，超出“已有文档 -> 离线 HTML 报告”的功能边界。

## 配置结构

初始配置文件：

```json
{
  "title": "Project Delivery Report",
  "sections": [
    {
      "title": "Project Overview",
      "source": "README.md"
    }
  ]
}
```

字段说明：

- `title`：报告标题。
- `sections`：有序报告章节。
- `sections[].title`：章节展示标题。
- `sections[].source`：相对项目根目录的源文件路径。

## 配置约束来源与能力边界

`report.config.json` 只描述报告内容映射。它回答的是：哪些已有文档内容进入 HTML 报告，以及它们如何组成报告。

它不描述渲染开关、资源策略、输出目录策略、扫描参数或临时构建参数。这些属于 CLI 的稳定默认行为，或由 AI agent 在调用 CLI 时按需选择命令参数，不应提前耦合进报告内容配置。

配置约束不能来自模型偏好、固定模板或隐含惯例，必须来自文档。

约束来源分为两层。

第一层是 `docs2web` 自身文档：

- [产品定义](product.md)：定义范围、非目标和越界行为。
- [CLI 设计](cli-design.md)：定义命令、配置结构和校验行为。
- [报告生成规则](report-generation.md)：定义可扫描文件、可渲染内容、资源处理和 HTML 输出规则。
- [AI 工作流与 Skills](ai-workflow.md)：定义 skill 如何生成配置，以及哪些内容不能写入配置。

第二层是目标项目已有文档资产：

- `sections[].source` 必须来自目标项目中真实存在的源文档。
- 章节顺序必须来自用户选择、agent 对源文档结构的阅读结果，或保守的扫描顺序。
- 章节标题应优先来自源文档标题；必要时才可使用配置中的展示标题。
- 章节内选择如果存在，必须来自源文档中真实存在的结构，例如标题范围或显式锚点。

配置约束不来自：

- 固定文档目录假设。
- 固定章节模板。
- CLI 实现参数。
- 渲染偏好。
- AI 的长推理过程。
- 交付、合规、审计、商务或法律判断。
- 对源文档内容质量的评价。

它可以表达：

- 报告标题。
- 哪些源文件进入报告。
- 源文件在报告中的章节标题。
- 章节顺序。
- 必要时，源文档中哪些结构化片段进入某个章节。

它不表达：

- 为什么选择或排除某个文档。
- 文档内容是否正确、完整或过期。
- 报告是否可以交付。
- 内容是否合规、可审计、可商用或可对外披露。
- 对源文档的修改建议。
- 面向 AI 的长解释、摘要、评分或推理过程。
- 输出目录。
- 资源复制策略。
- Mermaid、代码高亮、目录、来源路径标注等渲染开关。
- 扫描 include/exclude 规则。
- CLI 调用参数。

选择理由应保留在 AI coding TUI 对话或用户另行要求的分析输出中，不写入配置文件。CLI 只按配置执行构建，不解释配置背后的业务含义。

## 安全规则

- 不移动、删除、重命名或重写源文档。
- 不覆盖已有配置，除非用户显式要求。
- 不要求存在 `docs/` 目录。
- 不假设 README 足够完整；README 只是候选入口。
- 不把构建输出目录作为源内容。
- 不通过符号链接读取或写入目标项目根目录之外的文件；配置、章节源文件、本地资源、HTML 输出路径和资源输出目录都应以真实路径校验项目边界。
- 不判断报告是否可以交付、是否合规、是否满足审计或商务要求。
- 不对 HTML 报告生成流程以外的内容做干预。
- 不通过 `skills` 安装、升级、下载、修复或迁移非 `docs2web` 自带的 skill。

## 退出行为

建议退出码：

- `0`：成功。
- `1`：校验或构建错误。
- `2`：CLI 用法错误。

警告不应导致构建失败，除非它让用户明确配置为必需的报告内容不完整。
