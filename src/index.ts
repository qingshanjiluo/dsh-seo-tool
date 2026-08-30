/**
 * dsh-seo-tool — SEO 优化工具
 *
 * 功能：
 * 1. 页面 SEO 分析
 * 2. Meta 标签生成
 * 3. 关键词分析
 * 4. Sitemap 生成
 *
 * 工具：seo_analyze, seo_meta, seo_keywords, seo_sitemap
 * 命令：/seo
 * 配置：enabled, siteUrl, defaultTitle, defaultDescription
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, join, extname } from 'node:path';
import { z } from 'zod';

export const name = 'dsh-seo-tool';
export const inject = ['settings', 'tools', 'commands'];

const configSchema = z.object({
  enabled: z.boolean().default(true),
  siteUrl: z.string().default('https://example.com'),
  defaultTitle: z.string().default('My Site'),
  defaultDescription: z.string().default(''),
});

type Config = z.infer<typeof configSchema>;

const SEO_CHECKS = [
  { name: 'title', check: (html: string) => /<title[^>]*>(.+?)<\/title>/i.test(html), desc: 'Title 标签', weight: 10 },
  { name: 'meta_desc', check: (html: string) => /<meta[^>]*name=["']description["'][^>]*content=["'](.+?)["']/i.test(html), desc: 'Meta Description', weight: 8 },
  { name: 'h1', check: (html: string) => /<h1[^>]*>(.+?)<\/h1>/i.test(html), desc: 'H1 标签', weight: 7 },
  { name: 'img_alt', check: (html: string) => { const imgs = html.match(/<img[^>]*>/gi) || []; return imgs.length === 0 || imgs.some(i => /alt=["'][^"']+["']/i.test(i)); }, desc: '图片 Alt 属性', weight: 5 },
  { name: 'canonical', check: (html: string) => /<link[^>]*rel=["']canonical["']/i.test(html), desc: 'Canonical URL', weight: 4 },
  { name: 'og_tags', check: (html: string) => /<meta[^>]*property=["']og:/i.test(html), desc: 'Open Graph 标签', weight: 3 },
  { name: 'viewport', check: (html: string) => /<meta[^>]*name=["']viewport["']/i.test(html), desc: 'Viewport Meta', weight: 3 },
  { name: 'lang', check: (html: string) => /<html[^>]*lang=["']/i.test(html), desc: 'HTML Lang 属性', weight: 2 },
];

function analyzeSEO(html: string, config: Config): any {
  const results: any[] = [];
  let score = 0;

  for (const check of SEO_CHECKS) {
    const passed = check.check(html);
    results.push({ name: check.name, description: check.desc, passed, weight: check.weight });
    if (passed) score += check.weight;
  }

  const titleMatch = html.match(/<title[^>]*>(.+?)<\/title>/i);
  const title = titleMatch ? titleMatch[1] : '';
  const descMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["'](.+?)["']/i);
  const description = descMatch ? descMatch[1] : '';

  const issues: string[] = [];
  if (!title) issues.push('缺少 Title 标签');
  else if (title.length < 30) issues.push('Title 太短（建议 30-60 字符）');
  else if (title.length > 60) issues.push('Title 太长（建议 30-60 字符）');
  if (!description) issues.push('缺少 Meta Description');
  else if (description.length < 120) issues.push('Description 太短（建议 120-160 字符）');
  else if (description.length > 160) issues.push('Description 太长（建议 120-160 字符）');

  return { score, maxScore: SEO_CHECKS.reduce((a, c) => a + c.weight, 0), results, issues, title, description };
}

function extractKeywords(html: string): Record<string, number> {
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toLowerCase();
  const words = text.split(/\s+/).filter(w => w.length > 2);
  const freq: Record<string, number> = {};
  for (const w of words) { freq[w] = (freq[w] || 0) + 1; }
  return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 20).reduce((o, [k, v]) => ({ ...o, [k]: v }), {});
}

function generateMeta(title: string, description: string, keywords: string[], config: Config): string {
  return `<title>${title || config.defaultTitle}</title>\n<meta name="description" content="${description || config.defaultDescription}">\n<meta name="keywords" content="${keywords.join(', ')}">\n<meta property="og:title" content="${title}">\n<meta property="og:description" content="${description}">\n<meta property="og:url" content="${config.siteUrl}">\n<link rel="canonical" href="${config.siteUrl}">`;
}

export function apply(ctx: any, config: Config) {
  if (!config.enabled) return;

  ctx.tools.register({
    name: 'seo_analyze',
    description: '分析页面 SEO',
    parameters: z.object({ file: z.string().describe('HTML 文件路径') }),
    async execute({ file }: any) {
      const filePath = resolve(file);
      if (!existsSync(filePath)) return { error: `文件不存在: ${file}` };
      const html = readFileSync(filePath, 'utf-8');
      return analyzeSEO(html, config);
    },
  });

  ctx.tools.register({
    name: 'seo_meta',
    description: '生成 SEO Meta 标签',
    parameters: z.object({
      title: z.string(),
      description: z.string(),
      keywords: z.array(z.string()).default([]),
    }),
    async execute({ title, description, keywords }: any) {
      return { meta: generateMeta(title, description, keywords, config) };
    },
  });

  ctx.tools.register({
    name: 'seo_keywords',
    description: '提取页面关键词',
    parameters: z.object({ file: z.string() }),
    async execute({ file }: any) {
      const filePath = resolve(file);
      if (!existsSync(filePath)) return { error: `文件不存在: ${file}` };
      const html = readFileSync(filePath, 'utf-8');
      return { keywords: extractKeywords(html) };
    },
  });

  ctx.tools.register({
    name: 'seo_sitemap',
    description: '生成 Sitemap XML',
    parameters: z.object({ path: z.string().default('.') }),
    async execute({ path: projectPath }: any) {
      const files = findHtmlFiles(resolve(projectPath));
      const urls = files.map(f => `  <url>\n    <loc>${config.siteUrl}/${f}</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`).join('\n');
      const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`;
      return { sitemap, urls: files.length };
    },
  });

  ctx.commands.register({
    name: 'seo',
    description: 'SEO 优化',
    async execute(args: string) {
      return { content: '用法: /seo analyze|meta|keywords|sitemap <参数>' };
    },
  });

  ctx.settings.register({ title: 'seo-tool', description: 'SEO 优化工具', config: configSchema });
}

function findHtmlFiles(dir: string): string[] {
  const results: string[] = [];
  try {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory() && !['node_modules', 'dist', '.git'].includes(entry.name)) {
        results.push(...findHtmlFiles(fullPath));
      } else if (entry.isFile() && ['.html', '.htm'].includes(extname(entry.name))) {
        results.push(fullPath);
      }
    }
  } catch {}
  return results;
}
