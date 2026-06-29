# 报告生成规则

## 发现规则

扫描器应从目标项目根目录开始查找，同时跳过常见依赖、缓存、版本控制和构建输出目录。

默认跳过目录名：

```text
.git
node_modules
vendor
.venv
venv
__pycache__
dist
build
coverage
.next
.nuxt
.cache
```

候选源文件：

```text
README*
CHANGELOG*
SECURITY*
CONTRIBUTING*
*.md
*.mdx
*.html
*.htm
*.openapi.json
*.openapi.yaml
*.swagger.json
*.swagger.yaml
openapi.json
openapi.yaml
swagger.json
swagger.yaml
```

候选资源文件：

```text
*.png
*.jpg
*.jpeg
*.gif
*.svg
*.webp
*.drawio
*.excalidraw
*.puml
*.plantuml
```

## 分类启发

可能的入口文档：

- 项目根目录附近的 README。
- overview 或 index 文档。
- 标题中包含 project、delivery、architecture、audit 等语义的文档。

可能的报告章节：

- 架构文档。
- 部署文档。
- runbook。
- 运维文档。
- 安全或审计文档。
- ADR 和 RFC。
- API 规范。
- 与交付相关的变更记录。

可能的生成物：

- build 或 dist 下的文件。
- 覆盖率报告。
- 生成的 API 文档。
- 从包管理器锁文件派生出的产物。
- 压缩后的 HTML 或打包静态资源。

可能不适合进入报告的内容：

- 内部临时笔记。
- 本地环境文件。
- 临时迁移记录。
- 大型生成 HTML 导出。
- 依赖目录下重复出现的 README。

扫描器应将这些分类作为启发式判断报告出来，而不是做破坏性决策。

## 渲染

Markdown 支持应包括：

- 标题。
- 段落。
- 列表。
- 表格。
- 围栏代码块。
- 行内代码。
- 引用块。
- 链接。
- 图片。

代码块高亮必须可离线使用。允许内置一份小型高亮样式。

HTML 源文件可以在后续版本中作为经过清理的章节嵌入，或作为来源引用链接展示。初始实现应保守处理：提取正文后作为转义后的可读内容展示，不直接嵌入可执行 HTML。

OpenAPI 和 Swagger 文件初始阶段可作为报告章节展示来源路径和元信息。完整交互式 API 文档不属于第一版范围。

## Mermaid

如果被选中的 Markdown 源文件中存在 Mermaid 代码块，生成的报告应支持 Mermaid。

规则：

- 未使用 Mermaid 时，不引入 Mermaid 运行时。
- Mermaid 必须从本地复制的资源加载，不从 CDN 加载。
- 报告必须仍然可以离线打开。

如果没有可用的本地 Mermaid 运行时，构建应给出警告，并把原始 Mermaid 代码块作为可读降级内容渲染。

## 资源处理

被选中源文档引用的资源应复制到配置的报告资源目录。

生成的 HTML 应将图片路径重写为复制后的资源路径。资源 URL 必须相对最终 HTML 输出文件计算，因此当用户通过命令参数改变 HTML 输出位置或资源目录时，离线报告中的图片引用仍应可用。

本地资源路径应解析符号链接后的真实路径，并确认仍位于目标项目根目录内。通过软链指向项目外的资源不应被读取或复制。

引用资源缺失时，应给出清楚警告，并包含：

- 源文档路径。
- 原始资源引用。
- 行号或可近似定位的上下文。

默认不下载远程图片 URL。远程图片应保持为链接，或根据配置产生警告。

## HTML 布局

HTML 报告应包含：

- 文档标题。
- 生成时间。
- 目录。
- 章节锚点。
- 来源路径标注。
- 主内容区。
- 克制、专业的样式。

布局应优先服务于工程交接和审计阅读：

- 不做营销式首页。
- 不做重装饰 UI。
- 不依赖客户端-服务端系统。
- 适合通过浏览器导出 PDF。

## 构建日志

构建应输出：

- 配置路径。
- 目标项目根目录。
- 已渲染的源文件。
- 已复制的资源。
- 警告。
- 最终 HTML 输出路径。

## Git 忽略

生成报告默认应被忽略：

```text
build/report/
```

项目可以主动选择提交报告产物，但 CLI 不应默认假设需要提交。
