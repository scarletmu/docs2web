# AI 工作流与 Skills

## 大白话定位

`docs2web` 不应该只是一个传统静态生成器。

传统 CLI 擅长把明确输入变成明确输出，但“不熟悉的项目里哪些文档适合进入 HTML 报告”这件事，本质上需要阅读、判断、取舍和解释。这里正是 AI coding TUI 应该发挥作用的地方。

因此项目应拆成两层：

- CLI：做稳定、可重复的脏活累活。
- Skill：教 AI agent 怎么读项目、怎么选文档、怎么写配置、怎么引导用户。

边界必须清楚：skill 只服务于“生成 HTML 报告”这个功能链路，不做交付背书、合规判断、审计判断、商务判断，也不对源文档内容提出超出配置生成所需的改写建议。

## 为什么不能只靠 CLI

如果只有 CLI，它最多能做到：

- 找到一堆 Markdown。
- 猜 README 是入口。
- 按路径或文件名排序。
- 生成一个勉强能跑的配置。

但真实报告生成场景里更重要的是：

- 这份 README 是给开发者看的，还是给用户看的？
- `docs/deploy.md` 和 `ops/runbook.md` 是否都该进报告？
- 旧的架构图是不是已经过期？
- 某个审计材料文件是否应该作为报告章节引用？
- 有些文档是不是内部口吻太重，需要排除？
- 章节顺序怎么安排才像一份清晰的 HTML 报告？

这些判断不适合硬编码进 CLI。它们更适合由 AI agent 在 TUI 中读项目后完成，然后只把“选择结果”写入 `report.config.json`。

## 推荐用户体验

用户在 AI coding TUI 中说：

```text
使用 docs2web 帮我给当前项目生成一份交付 HTML 报告配置。
先扫描现有文档，说明哪些适合进入报告，再生成配置。
```

Agent 应执行：

1. 调用 `docs2web scan .` 获取候选文档和资源。
2. 读取高价值候选文档的标题、摘要、目录和上下文。
3. 判断入口文档、章节文档、应排除内容、可能过期内容。
4. 写入或更新 `report.config.json`。
5. 向用户说明章节选择理由和排除理由。
6. 调用 `docs2web validate .` 检查配置和资源引用。
7. 调用 `docs2web build .`。
8. 解读构建日志和 CLI 诊断。
9. 总结报告路径、源文档列表和需要用户确认的问题。

## 配套 Skills

建议提供两个配套 skill：

- `docs2web-config`：生成或维护报告内容映射配置。
- `docs2web-generate`：基于已有配置调用 CLI 生成 HTML 报告。

这不是把同一件事拆碎，而是区分两个真实用户意图：

- “帮我生成配置。”
- “帮我生成报告。”

`docs2web-generate` 必须能联动 `docs2web-config`：如果目标项目没有 `report.config.json`，或配置缺少可执行的章节映射，应先进入 `docs2web-config` 流程生成配置，再继续构建。

## 本机 Skill 安装与检测

CLI 提供 `docs2web skills`，用于安装和检测本机 AI coding TUI 中的配套 skills。

第一版只支持：

- Codex
- Claude Code

它管理的是运行 `docs2web-config` 和 `docs2web-generate` 的前置条件，不参与报告内容判断，也不修改 `report.config.json`。

检查示例：

```bash
docs2web skills check
docs2web skills check --tool codex
docs2web skills check --tool claude-code
```

安装示例：

```bash
docs2web skills install
docs2web skills install --tool codex
docs2web skills install --tool claude-code
```

默认安装命令应进入交互式选择界面，引导用户选择 Codex 或 Claude Code，并展示检测结果、写入路径、覆盖选择和最终确认。`--tool` 只用于跳过交互选择的脚本或自动化场景。

本地仓库的 companion skill 源目录可定位时，安装应优先创建符号链接，使 CLI 与 skills 随同一份源码更新；只有在无法定位源目录、只能读取二进制内置内容时，才复制写入 skill 文件。

CLI 不应在未确认的情况下替用户安装到所有 TUI。

`skills` 只安装和检测 `docs2web` 自带的两个 skills，不能升级 TUI，不能下载第三方内容，不能迁移其他 skill，也不能把自己扩展成通用 skill 管理器。

### `docs2web-config`

用途：让 agent 围绕目标项目已有文档生成或维护 `report.config.json`。

触发场景：

- 用户想知道哪些文档适合进入 HTML 报告。
- 用户想先分析文档资产，不急着生成 HTML。
- 用户要求生成报告配置。
- 用户要求调整报告章节顺序。
- 用户要求把某些文档加入或排除报告。

职责：

- 扫描项目文档。
- 抽样阅读高价值候选文件。
- 区分入口、章节、资源、生成物、重复或不适合内容。
- 给出报告结构建议。
- 根据项目真实结构写入或更新 `report.config.json`。
- 保持配置最小、可读、可审查。
- 不强制固定章节模板。
- 不把 CLI 构建参数、渲染开关或扫描策略写入报告配置。
- 在对话中解释选择理由，而不是把长解释塞进配置文件。

### `docs2web-generate`

用途：让 agent 基于 `report.config.json` 调用 CLI 生成 HTML 报告。

触发场景：

- 用户要求生成 HTML 报告。
- 用户要求根据已有配置重新构建报告。
- 用户要求定位构建警告或资源缺失。

职责：

- 检查目标项目是否存在 `report.config.json`。
- 如果不存在配置，先进入 `docs2web-config` 流程。
- 如果配置存在，先调用 CLI 校验配置。
- 按需要选择 CLI 命令和临时参数调用 `docs2web validate` 与 `docs2web build`。
- 解读 CLI 报出的缺失源文件、缺失图片、Mermaid 降级、OpenAPI 展示等问题。
- 确认 HTML 输出路径和资源目录。
- 给出需要用户确认或补充的事项。

`docs2web-generate` 不应自己生成 HTML，不应绕过 CLI，也不应把构建参数写回 `report.config.json`。

## CLI 与 Skills 的分工

CLI 不应该假装自己理解业务上下文。

CLI 应负责：

- 文件扫描。
- 基础分类。
- 配置格式校验。
- Markdown 渲染。
- 资源复制。
- HTML 输出。
- 输出完整性校验。
- 清楚的错误和警告。

`docs2web-config` 应负责：

- 阅读项目上下文。
- 判断文档是否适合进入 HTML 报告配置。
- 生成初始配置。
- 调整章节顺序。
- 解释包含和排除理由。

`docs2web-generate` 应负责：

- 检查配置是否存在。
- 在配置缺失时进入 `docs2web-config` 流程。
- 调用 CLI 校验和构建。
- 解读 CLI 诊断，但不替代 CLI 做确定性校验。

Skills 不应负责：

- 判断报告是否可以交付。
- 判断内容是否合规。
- 判断内容是否满足审计要求。
- 判断内容是否满足商务或法律要求。
- 建议重写、润色、删改源文档内容，除非用户明确要求进行文档编辑任务。
- 对功能链路以外的内容做任何干预。

## 配置文件的角色

`report.config.json` 是 AI 选择结果和 CLI 执行之间的交接物。

配置文件的约束必须来自文档：

- 工具层约束来自本仓库的产品、CLI、报告生成和 AI 工作流文档。
- 项目层约束来自目标项目中真实存在的源文档和资源。

Agent 不能凭空发明章节、资源或配置语义。它只能把阅读目标项目文档后得到的选择结果，写成 CLI 可执行的映射。

它必须满足：

- 人能读懂。
- Agent 能修改。
- CLI 能稳定执行。
- 可以进入版本控制。
- 不包含大段解释性文字。

配置只描述“哪些源文档内容进入报告、顺序是什么、如何组成报告”。判断理由放在 TUI 对话或后续审查总结里。

配置不能承载：

- 选择或排除文档的详细理由。
- 对源文档质量的评价。
- 对内容正确性、时效性、合规性或可披露性的判断。
- 对报告是否可交付的结论。
- AI 推理过程、评分、摘要或长文本说明。
- CLI 构建参数。
- 渲染开关。
- 扫描策略。
- 输出目录或资源复制策略。

## 对实现的影响

CLI 的 `init` 不应承担过多智能判断。

更合理的分工：

- `docs2web scan`：给 AI 和人提供结构化事实。
- `docs2web skills check`：检查本机 Codex 或 Claude Code 是否已安装配套 skills。
- `docs2web skills install`：通过交互式选择界面将配套 skills 安装到用户选择的 TUI。
- `docs2web init`：只生成保守、可运行的基础配置。
- `docs2web-config` skill：基于扫描结果和实际阅读，把基础配置改成更符合报告内容目标的配置。
- `docs2web-generate` skill：检查配置，必要时联动 `docs2web-config`，然后调用 CLI 构建并解读构建结果。
- `docs2web validate`：对配置、源文件和资源引用做确定性校验。
- `docs2web build`：严格按配置生成 HTML，并负责确定性的输出校验和诊断。

这样既能让没有 AI 的环境继续使用 CLI，也能让 AI coding TUI 在真实项目里发挥判断能力。
