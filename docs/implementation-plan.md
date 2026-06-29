# 实现计划

这份计划用于把已定义的行为落地为“小型 CLI + 配套 skill”，同时避免范围扩张成文档平台。

## 阶段 1：仓库初始化与文档约束

状态：已完成本地可测 MVP。

- 创建 TypeScript CLI 包。
- 暴露 `docs2web` 可执行命令，并支持构建本机可执行二进制。
- 配置 TypeScript 本地执行和测试入口。
- 保持运行时依赖最少。
- 为本机 skill 安装与检测预留清晰的 TUI 适配器边界。
- 为扫描、配置生成和构建校验补充基础测试。
- 保留 `AGENTS.md` 作为英文 agent 索引。
- 保持人类文档为中文。

项目实现统一使用 TypeScript。CLI、内部模块、类型定义、测试和构建脚本都应使用 TypeScript；不引入 Python、Pandoc 或其他语言作为核心实现路径。

第一版二进制构建使用 Node SEA：先将 TypeScript CLI 打成单文件 JavaScript，再把程序和内置 skill 资产注入复制出来的 Node 可执行文件。最终本地交付物是 `dist/docs2web`。

## 阶段 2：本机 Skill 安装与检测

状态：已完成基础实现。

实现：

- `docs2web skills check` 命令。
- `docs2web skills install` 交互式安装命令。
- `docs2web skills install --tool codex` 非交互安装命令。
- `docs2web skills install --tool claude-code` 非交互安装命令。
- Codex skill 安装与检测。
- Claude Code skill 安装与检测。
- `docs2web-config` 和 `docs2web-generate` 的存在性检查。
- 清楚输出实际检查或安装的工具、路径和结果。

交互式安装应引导用户选择目标 TUI，并展示检测结果、写入路径、覆盖选择和最终确认。`--tool` 只用于脚本或自动化场景。该命令只安装和检测 `docs2web` 自带 skills，不升级 TUI，不下载第三方内容，不修复或迁移其他 skill，也不修改目标项目文档。

## 阶段 3：CLI 扫描器

状态：已完成基础实现。

实现：

- 递归文件发现。
- 默认跳过规则。
- 文档候选分类。
- 资源候选分类。
- Mermaid 检测。
- 结构化控制台输出。

扫描结果应保持确定性，避免生成配置产生难以审查的差异。

## 阶段 4：CLI 配置初始化与校验

状态：已完成基础实现。

实现：

- 生成 `report.config.json`。
- 从包元数据、README 标题或目录名推断标题。
- 在没有明确输入时，只选择少量保守章节。
- 已存在配置时安全拒绝覆盖。
- 提供 `docs2web validate`，校验配置格式、源文件路径和本地资源引用。

生成的配置只是起点，不是不可逆决策。真正面向报告目标的配置应由用户或 agent 结合项目上下文继续调整。CLI 不应把复杂文档判断硬编码进 `init`。

## 阶段 5：配套 Skills

状态：已完成最小内置 skill 模板。

创建两个配套 skill，用于 AI coding TUI：

- `docs2web-config`：扫描和阅读项目，规划报告结构，生成或维护 `report.config.json`。
- `docs2web-generate`：基于已有配置调用 CLI 生成 HTML；如果配置不存在，先进入 `docs2web-config` 流程。

这些 skills 不替代 CLI。`docs2web-config` 把 AI 形成的文档选择结果写入配置文件，`docs2web-generate` 负责编排 `validate` 和 `build` 调用。

## 阶段 6：HTML 构建器

状态：已完成基础实现。

实现：

- 配置校验。
- 构建前复用 `validate` 的校验逻辑。
- Markdown 渲染。
- 目录生成。
- 来源路径标注。
- 资源复制和路径重写。
- 离线 CSS。
- 输出完整性校验。
- 缺失资源警告。

第一版构建器应支持 Markdown，并将 MDX 作为 Markdown 处理。HTML 和 OpenAPI 源文件可以先保守处理：如果暂不完整渲染，就以来源元信息和可读代码块呈现。

## 阶段 7：打磨

状态：待继续。

实现：

- 代码高亮。
- 可选本地 Mermaid 运行时支持。
- 更好的过期或重复文档警告。
- 基于 fixture 的回归测试。
- 使用真实项目任务验证 skills 是否能引导 agent 生成合理配置并完成构建调用。
- 根据实际 CLI 行为更新文档。

## 实现约束

- 统一使用 TypeScript 实现 CLI、内部库、测试和构建脚本。
- CLI 交付物是本机可执行文件；源码和中间 JavaScript 不是面向用户的最终交付形态。
- 不引入 Python、Pandoc 或其他语言作为核心实现路径。
- 不添加前端框架。
- 不添加服务端系统。
- 不添加数据库。
- 不创建报告源文档。
- 不要求项目重组已有文档。
- 除 HTML 报告和复制出的报告资源外，不生成其他交付包。
- `skills` 只支持 Codex 和 Claude Code 中 `docs2web` 自带 skills 的本机安装与检测，不扩展成通用 skill 管理器。
- 不实现交付、合规、审计或商务判断。
- 不对功能链路以外的内容做任何干预。
