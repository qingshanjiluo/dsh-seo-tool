/**
 * SEO analysis toolkit for DeepSeek Harness. All three tools are pure
 * in-memory scans of caller-supplied HTML or URL lists: `seo_analyze` reports
 * on-page SEO facts (title, description, headings, images, links, word
 * count), `seo_meta` extracts head metadata (title, description, Open Graph,
 * canonical), and `seo_sitemap` renders a valid sitemap.xml document. The
 * plugin reads no files, spawns no processes, and touches no network, so unit
 * tests are deterministic offline.
 * @module @qingshanjiluo/dsh-seo-tool
 */

import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'

export const name = 'dsh-seo-tool'
export const inject = ['tools']

/** Deployment configuration for the SEO toolkit. */
export interface Config {
  /**
   * Canonical site origin, used to resolve relative URLs in `seo_sitemap`
   * and to classify `<a href>` targets as internal or external in
   * `seo_analyze`. Hosts differing only by a `www.` prefix are treated as
   * the same site.
   */
  siteUrl: string
  /**
   * `<changefreq>` written into every `seo_sitemap` entry. Must be one of
   * the sitemaps.org values; anything else omits the element with a warning.
   */
  changefreq: string
  /** `<priority>` written into every entry; outside 0..1 it is omitted with a warning. */
  priority: number
}

/** Schemastery configuration schema. */
export const Config: z<Config> = z.object({
  siteUrl: z.string().default('https://example.com'),
  changefreq: z.string().default('weekly'),
  priority: z.number().default(0.8),
})

const CHANGEFREQ_VALUES = ['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never'] as const

const W3C_DATETIME = /^\d{4}-\d{2}-\d{2}([Tt]\d{2}:\d{2}(:\d{2}(\.\d+)?)?[Zz]?)?$/

/** Parsed HTML start-tag attributes; values keep their raw (encoded) form. */
type Attributes = Record<string, string | undefined>

/**
 * Parse `key="value"` pairs out of one start-tag body.
 * @param tag - the full `<tag ...>` source text.
 * @returns lower-cased attribute map; absent keys are `undefined`.
 */
function parseAttributes(tag: string): Attributes {
  const attrs: Attributes = {}
  const pair = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g
  let match: RegExpExecArray | null
  while ((match = pair.exec(tag)) !== null) {
    const key = match[1].toLowerCase()
    attrs[key] = match[2] ?? match[3] ?? match[4] ?? ''
  }
  return attrs
}

/**
 * List every start tag of one element name in document order.
 * @param html - the document source.
 * @param tag - lower-case element name, e.g. `'img'`.
 * @returns raw tag texts; attribute values containing `>` are not handled.
 */
function findTags(html: string, tag: string): string[] {
  return html.match(new RegExp(`<${tag}\\b[^>]*>`, 'gi')) ?? []
}

/**
 * Decode the handful of entities that realistically appear in titles and
 * meta content.
 * @param value - raw (still-encoded) text.
 * @returns decoded text.
 */
function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
}

/** Escape one text run for inclusion in generated XML. */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Extract the document `<title>` text, if any.
 * @param html - document source.
 * @returns trimmed, decoded title; empty string when absent.
 */
function extractTitle(html: string): string {
  const match = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)
  return match ? decodeEntities(match[1]).trim() : ''
}

/**
 * Find the content of a `<meta>` tag whose `name` or `property` equals `key`.
 * @param html - document source.
 * @param key - lower-case attribute value to match, e.g. `'description'` or `'og:image'`.
 * @returns trimmed, decoded content; empty string when absent.
 */
function extractMetaContent(html: string, key: string): string {
  for (const tag of findTags(html, 'meta')) {
    const attrs = parseAttributes(tag)
    const name = attrs.name?.toLowerCase() ?? attrs.property?.toLowerCase()
    if (name === key) return decodeEntities(attrs.content ?? '').trim()
  }
  return ''
}

/**
 * Find the `href` of `<link rel="canonical">`.
 * @param html - document source.
 * @returns raw href; empty string when absent.
 */
function extractCanonical(html: string): string {
  for (const tag of findTags(html, 'link')) {
    const attrs = parseAttributes(tag)
    if (attrs.rel?.toLowerCase() === 'canonical' && attrs.href !== undefined) return attrs.href.trim()
  }
  return ''
}

/** Hostname of an absolute or protocol-relative URL; `undefined` for relative ones. */
function urlHost(url: string): string | undefined {
  const match = /^(?:[a-z][a-z0-9+.-]*:)?\/\/([^/?#]+)/i.exec(url.trim())
  return match ? match[1].toLowerCase() : undefined
}

/** Strip a leading `www.` so example.com and www.example.com unify. */
function normalizeHost(host: string): string {
  return host.replace(/^www\./, '')
}

/**
 * Remove scripts, styles, comments, and every tag, leaving body text.
 * @param html - document source.
 * @returns visible text with tags replaced by spaces.
 */
function visibleText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
}

/** Result shape of {@link analyzeDocument}. */
interface SeoAnalysis {
  title: string
  titleLen: number
  metaDescription: string
  hasH1: boolean
  hCount: { h1: number; h2: number; h3: number }
  imgNoAlt: number
  links: { internal: number; external: number }
  wordCount: number
}

/**
 * Scan one HTML document for on-page SEO facts using lightweight regex passes.
 * @param html - document source.
 * @param siteUrl - configured origin for internal/external link classification.
 * @returns deterministic analysis facts.
 */
function analyzeDocument(html: string, siteUrl: string): SeoAnalysis {
  const title = extractTitle(html)
  const baseHost = urlHost(siteUrl)
  let internal = 0
  let external = 0
  for (const tag of findTags(html, 'a')) {
    const href = parseAttributes(tag).href?.trim()
    if (href === undefined || href.length === 0) continue
    const host = urlHost(href)
    if (host === undefined) internal += 1
    else if (baseHost !== undefined && normalizeHost(host) === normalizeHost(baseHost)) internal += 1
    else external += 1
  }
  let imgNoAlt = 0
  for (const tag of findTags(html, 'img')) {
    if (parseAttributes(tag).alt === undefined) imgNoAlt += 1
  }
  const text = decodeEntities(visibleText(html))
  const wordCount = text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).length
  const h1 = findTags(html, 'h1').length
  return {
    title,
    titleLen: title.length,
    metaDescription: extractMetaContent(html, 'description'),
    hasH1: h1 > 0,
    hCount: { h1, h2: findTags(html, 'h2').length, h3: findTags(html, 'h3').length },
    imgNoAlt,
    links: { internal, external },
    wordCount,
  }
}

/** Result shape of {@link buildSitemap}. */
interface SitemapResult {
  sitemap: string
  urlCount: number
  warnings: string[]
}

/**
 * Render a sitemaps.org urlset document from caller-supplied URLs.
 * @param urls - absolute URLs, or paths resolved against `config.siteUrl`.
 * @param lastmod - W3C date(time) string; empty omits `<lastmod>`.
 * @param config - deployment config supplying the origin and entry defaults.
 * @returns XML text, entry count, and advisory warnings.
 */
function buildSitemap(urls: readonly string[], lastmod: string, config: Config): SitemapResult {
  const warnings: string[] = []
  const base = config.siteUrl.trim().replace(/\/+$/, '')
  const cleanLastmod = lastmod.trim()
  if (cleanLastmod.length > 0 && !W3C_DATETIME.test(cleanLastmod)) {
    warnings.push(`lastmod "${cleanLastmod}" is not a W3C date (YYYY-MM-DD[Thh:mm:ss]); omitted`)
  }
  let changefreq = ''
  if ((CHANGEFREQ_VALUES as readonly string[]).includes(config.changefreq)) changefreq = config.changefreq
  else if (config.changefreq.length > 0) warnings.push(`changefreq "${config.changefreq}" is not a sitemaps.org value; omitted`)
  let priority = ''
  if (Number.isFinite(config.priority) && config.priority >= 0 && config.priority <= 1) priority = config.priority.toFixed(1)
  else if (config.priority !== 0) warnings.push(`priority ${config.priority} is outside 0..1; omitted`)

  const seen = new Set<string>()
  const entries: string[] = []
  urls.forEach((raw, index) => {
    const url = raw.trim()
    if (url.length === 0) {
      warnings.push(`url #${index + 1} is empty; skipped`)
      return
    }
    if (url.startsWith('#')) {
      warnings.push(`url #${index + 1} "${url}" is a fragment, not a document URL; skipped`)
      return
    }
    let absolute = url
    if (url.startsWith('/')) absolute = base.length > 0 ? base + url : url
    else if (urlHost(url) === undefined && !/^[a-z][a-z0-9+.-]*:/i.test(url)) {
      if (base.length === 0) {
        warnings.push(`url #${index + 1} "${url}" is relative but siteUrl is empty; skipped`)
        return
      }
      absolute = `${base}/${url}`
    }
    if (seen.has(absolute)) {
      warnings.push(`duplicate "${absolute}" removed`)
      return
    }
    seen.add(absolute)
    const lines = ['  <url>', `    <loc>${escapeXml(absolute)}</loc>`]
    if (cleanLastmod.length > 0 && W3C_DATETIME.test(cleanLastmod)) lines.push(`    <lastmod>${cleanLastmod}</lastmod>`)
    if (changefreq.length > 0) lines.push(`    <changefreq>${changefreq}</changefreq>`)
    if (priority.length > 0) lines.push(`    <priority>${priority}</priority>`)
    lines.push('  </url>')
    entries.push(lines.join('\n'))
  })
  if (entries.length === 0) warnings.push('no valid urls; sitemap contains an empty <urlset>')
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>`
  return { sitemap, urlCount: entries.length, warnings }
}

/** Open Graph projection used by {@link extractMeta}. */
interface OgTags {
  ogTitle: string
  ogDescription: string
  ogImage: string
  ogUrl: string
}

/**
 * Extract head metadata from one HTML document.
 * @param html - document source.
 * @returns title, description, canonical, and the four common og: tags.
 */
function extractMeta(html: string): { title: string; description: string; canonical: string; og: OgTags } {
  return {
    title: extractTitle(html),
    description: extractMetaContent(html, 'description'),
    canonical: extractCanonical(html),
    og: {
      ogTitle: extractMetaContent(html, 'og:title'),
      ogDescription: extractMetaContent(html, 'og:description'),
      ogImage: extractMetaContent(html, 'og:image'),
      ogUrl: extractMetaContent(html, 'og:url'),
    },
  }
}

/**
 * Register the SEO tools on `ctx.tools`.
 * @param ctx - registrant context carrying the tool registry.
 * @param config - deployment's explicit site defaults.
 */
export function apply(ctx: Context, config: Config): void {
  ctx.tools.register(defineTool({
    name: 'seo_analyze',
    description:
      'Analyze an HTML page for on-page SEO. Pass the full document source in `html` ' +
      '(read the file yourself; the tool never touches the filesystem). Returns the ' +
      'title and its character length, the meta description, whether an <h1> exists ' +
      'with h1/h2/h3 counts, the number of <img> tags missing alt text, internal vs ' +
      'external <a href> link counts (links on the configured siteUrl host count as ' +
      'internal), and a visible-text word count. Regex-based, so malformed markup is ' +
      'approximated.',
    parameters: {
      html: { type: 'string', required: true, description: 'Complete HTML document source to analyze.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          title: { type: 'string', required: true, description: 'Text content of <title>; empty when absent.' },
          titleLen: { type: 'integer', required: true, description: 'Character length of title.' },
          metaDescription: { type: 'string', required: true, description: 'Content of <meta name="description">; empty when absent.' },
          hasH1: { type: 'boolean', required: true, description: 'Whether at least one <h1> exists.' },
          hCount: {
            type: 'object',
            additionalProperties: false,
            required: true,
            description: 'Count of heading start tags by level.',
            properties: {
              h1: { type: 'integer', required: true, description: 'Number of <h1> tags.' },
              h2: { type: 'integer', required: true, description: 'Number of <h2> tags.' },
              h3: { type: 'integer', required: true, description: 'Number of <h3> tags.' },
            },
          },
          imgNoAlt: { type: 'integer', required: true, description: 'Number of <img> tags without any alt attribute.' },
          links: {
            type: 'object',
            additionalProperties: false,
            required: true,
            description: 'Anchor counts split by origin.',
            properties: {
              internal: { type: 'integer', required: true, description: 'Relative, same-site, and non-http links.' },
              external: { type: 'integer', required: true, description: 'http(s) links to other hosts.' },
            },
          },
          wordCount: { type: 'integer', required: true, description: 'Whitespace-separated words containing a letter or digit, after stripping scripts, styles, comments, and tags.' },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: [
          `title: "${value.title}" (${value.titleLen} chars)`,
          `meta description: "${value.metaDescription}"`,
          `headings: h1=${value.hCount.h1} h2=${value.hCount.h2} h3=${value.hCount.h3}`,
          `images missing alt: ${value.imgNoAlt}`,
          `links: ${value.links.internal} internal, ${value.links.external} external`,
          `word count: ${value.wordCount}`,
        ].join('\n'),
      }],
    },
    isConcurrencySafe: () => true,
    execute(args) {
      return Promise.resolve(analyzeDocument(args.html, config.siteUrl))
    },
  }))

  ctx.tools.register(defineTool({
    name: 'seo_meta',
    description:
      'Extract the SEO-relevant head metadata from an HTML document passed in `html`: ' +
      'the <title>, <meta name="description">, the <link rel="canonical"> href, and the ' +
      'og:title / og:description / og:image / og:url Open Graph values. Absent values ' +
      'come back as empty strings. Pure scan; reads no files.',
    parameters: {
      html: { type: 'string', required: true, description: 'Complete HTML document source to extract metadata from.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          title: { type: 'string', required: true, description: 'Text content of <title>; empty when absent.' },
          description: { type: 'string', required: true, description: 'Content of <meta name="description">; empty when absent.' },
          canonical: { type: 'string', required: true, description: 'Href of <link rel="canonical">; empty when absent.' },
          og: {
            type: 'object',
            additionalProperties: false,
            required: true,
            description: 'The four most-used Open Graph properties.',
            properties: {
              ogTitle: { type: 'string', required: true, description: 'Content of <meta property="og:title">; empty when absent.' },
              ogDescription: { type: 'string', required: true, description: 'Content of <meta property="og:description">; empty when absent.' },
              ogImage: { type: 'string', required: true, description: 'Content of <meta property="og:image">; empty when absent.' },
              ogUrl: { type: 'string', required: true, description: 'Content of <meta property="og:url">; empty when absent.' },
            },
          },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: [
          `title: ${value.title}`,
          `description: ${value.description}`,
          `canonical: ${value.canonical}`,
          `og:title: ${value.og.ogTitle}`,
          `og:description: ${value.og.ogDescription}`,
          `og:image: ${value.og.ogImage}`,
          `og:url: ${value.og.ogUrl}`,
        ].join('\n'),
      }],
    },
    isConcurrencySafe: () => true,
    execute(args) {
      return Promise.resolve(extractMeta(args.html))
    },
  }))

  ctx.tools.register(defineTool({
    name: 'seo_sitemap',
    description:
      'Generate a valid sitemap.xml document from a list of page URLs. Absolute URLs ' +
      'are used as-is; root-relative and bare paths are resolved against the ' +
      'configured siteUrl. Pass a W3C date such as "2024-05-01" in `lastmod` to stamp ' +
      'every entry, or an empty string to omit <lastmod>. Duplicates are removed and ' +
      'XML-escaped. Returns the XML text, the entry count, and warnings for skipped ' +
      'or malformed input. <changefreq> and <priority> come from plugin config.',
    parameters: {
      urls: {
        type: 'array',
        required: true,
        description: 'Page URLs for the sitemap; absolute, or paths resolved against the configured siteUrl.',
        items: { type: 'string' },
      },
      lastmod: {
        type: 'string',
        required: true,
        description: 'W3C date or date-time (YYYY-MM-DD[Thh:mm:ss]) applied to every entry; pass "" to omit <lastmod>.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          sitemap: { type: 'string', required: true, description: 'Complete sitemap.xml document text.' },
          urlCount: { type: 'integer', required: true, description: 'Number of <url> entries emitted.' },
          warnings: {
            type: 'array',
            required: true,
            description: 'Advisories for skipped or malformed input; empty when everything was clean.',
            items: { type: 'string' },
          },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: value.warnings.length === 0
          ? `sitemap.xml with ${value.urlCount} url(s):\n\n${value.sitemap}`
          : `sitemap.xml with ${value.urlCount} url(s), ${value.warnings.length} warning(s):\n- ${value.warnings.join('\n- ')}\n\n${value.sitemap}`,
      }],
    },
    isConcurrencySafe: () => true,
    execute(args) {
      return Promise.resolve(buildSitemap(args.urls, args.lastmod, config))
    },
  }))
}
