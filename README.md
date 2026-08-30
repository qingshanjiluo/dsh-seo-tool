# dsh-seo-tool

DSH SEO 优化工具插件 — 页面分析、Meta 标签生成、关键词提取、Sitemap 生成。

## 功能

| 工具 | 说明 |
|------|------|
| `seo_analyze` | 分析 HTML 文件的 SEO 健康度，输出评分与问题列表 |
| `seo_meta` | 根据标题、描述、关键词生成完整的 SEO Meta 标签 |
| `seo_keywords` | 从 HTML 中提取频率最高的 20 个关键词 |
| `seo_sitemap` | 扫描目录生成 Sitemap XML |

## 安装

```bash
# 在 DSH 插件目录中克隆
cd ~/.dsh/plugins
git clone https://github.com/qingshanjiluo/dsh-seo-tool.git
cd dsh-seo-tool
npm install
npm run build
```

## 配置

在 DSH 设置中配置插件：

| 字段 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `enabled` | boolean | `true` | 是否启用插件 |
| `siteUrl` | string | `https://example.com` | 站点 URL，用于 Sitemap 和 Canonical |
| `defaultTitle` | string | `My Site` | 默认标题 |
| `defaultDescription` | string | `""` | 默认描述 |

## 工具用法

### seo_analyze

分析指定 HTML 文件的 SEO 质量。

```
工具: seo_analyze
参数: { "file": "index.html" }
```

返回：
- `score` — SEO 评分（满分 42）
- `results` — 各项检查结果（通过/未通过）
- `issues` — 发现的问题列表
- `title` / `description` — 提取的标题和描述

### seo_meta

生成 SEO Meta 标签片段。

```
工具: seo_meta
参数: {
  "title": "页面标题",
  "description": "页面描述，建议 120-160 字符",
  "keywords": ["关键词1", "关键词2"]
}
```

返回完整的 HTML Meta 标签，可直接粘贴到 `<head>` 中。

### seo_keywords

从 HTML 文件中提取高频关键词。

```
工具: seo_keywords
参数: { "file": "index.html" }
```

返回 Top 20 关键词及其出现次数。

### seo_sitemap

扫描目录生成 Sitemap XML。

```
工具: seo_sitemap
参数: { "path": "./dist" }
```

返回 XML Sitemap 字符串和发现的 URL 数量。

## 命令

```
/seo analyze <file>
/seo meta <title> <description> [keywords...]
/seo keywords <file>
/seo sitemap [path]
```

## SEO 检查项

插件对以下项目进行评分（满分 42 分）：

| 检查项 | 权重 | 说明 |
|--------|------|------|
| Title 标签 | 10 | 页面必须有 `<title>` |
| Meta Description | 8 | 应有 description meta |
| H1 标签 | 7 | 应有至少一个 H1 |
| 图片 Alt 属性 | 5 | 所有 `<img>` 应有 alt |
| Canonical URL | 4 | 应声明 canonical |
| Open Graph 标签 | 3 | 应有 og: 标签 |
| Viewport Meta | 3 | 移动端适配 |
| HTML Lang 属性 | 2 | 应声明语言 |

## 评分建议

- **35+** — 优秀
- **25-34** — 良好，有改进空间
- **15-24** — 一般，需要优化
- **<15** — 较差，需要全面改进

## 开发

```bash
npm run dev    # 开发模式（监听编译）
npm run build  # 构建
npm run clean  # 清理 dist
```

## License

MIT
