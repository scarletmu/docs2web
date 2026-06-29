# docs2web

`docs2web` 是一个独立的本机二进制工具，用来把一个已有项目里的文档、说明、架构材料、部署说明、审计材料等内容，整理并生成一份可离线交付的 HTML 报告。

它的正式使用入口是名为 `docs2web` 的可执行文件。TypeScript 源码、npm 脚本和中间 JavaScript 只服务于开发与构建，不是交付给使用者的运行前提。

`docs2web` 不要求项目迁移文档目录，也不把 HTML 当作源文档维护。源项目已有文档仍然是事实来源，HTML 只是构建产物。

## 快速了解

拿到 `docs2web` 可执行文件后，可以直接运行：

```bash
docs2web skills check
docs2web skills install
docs2web scan .
docs2web init .
docs2web validate .
docs2web build .
```

更推荐的 AI coding TUI 使用方式：

```text
先用 docs2web skills check 确认 Codex 或 Claude Code 已安装配套 skills
        -> 如需安装，运行 docs2web skills install 并在交互界面选择目标 TUI
        -> 让 agent 使用 docs2web-generate skill 生成 HTML 报告
        -> 如果没有 report.config.json，先进入 docs2web-config skill 流程
        -> 生成 report.config.json
        -> 解释为什么选择这些章节
        -> 调用 docs2web validate 检查配置
        -> 调用 docs2web build 生成 HTML 报告
        -> 解读构建结果和 CLI 诊断
```

默认输出：

```text
build/report/index.html
build/report/assets/
```

## 文档

- [产品定义](docs/product.md)
- [CLI 设计](docs/cli-design.md)
- [AI 工作流与 Skills](docs/ai-workflow.md)
- [报告生成规则](docs/report-generation.md)
- [实现计划](docs/implementation-plan.md)

## 状态

当前仓库已有一版本地可测 MVP：

- TypeScript CLI 入口：`src/cli.ts`
- 本机可执行文件构建：`npm run build:binary`
- 二进制输出：`dist/docs2web`
- 内置 skills：`skills/docs2web-config`、`skills/docs2web-generate`
- 本地测试：`npm test`、`npm run test:binary`

开发调试中如果只想跑中间 JavaScript，可以用：

```bash
npm run docs2web -- scan .
```

正式交付和使用口径仍以独立二进制 `docs2web` 为准。
