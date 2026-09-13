import { describe, expect, it } from 'vitest'
import { apply, Config, inject, name } from '../src/index.ts'

interface RegisteredTool {
  name: string
  execute(args: never, exec: never): Promise<unknown>
}

const DEFAULT_CONFIG = { siteUrl: 'https://example.com', changefreq: 'weekly', priority: 0.8 }

function mountPlugin(config: typeof DEFAULT_CONFIG = DEFAULT_CONFIG): RegisteredTool[] {
  const registered: RegisteredTool[] = []
  const ctx = { tools: { register: (def: RegisteredTool) => registered.push(def) } }
  // The plugin only reads ctx.tools; a partial stub is the real registrant surface it touches.
  apply(ctx as never, config as never)
  return registered
}

const SAMPLE_HTML = [
  '<html><head><title>Hello SEO</title>',
  '<meta name="description" content="A concise description."/>',
  '<script>var w = "ignored words inside script";</script>',
  '<style>p { color: red }</style>',
  '</head><body>',
  '<h1>One</h1><h2>Two</h2><h3>Three</h3>',
  '<img src="a.png" alt="a"/><img src="b.png">',
  '<a href="https://www.example.com/x">LinkA</a>',
  '<a href="https://elsewhere.org/y">LinkB</a>',
  '<a href="/relative">LinkC</a>',
  '<a href="mailto:a@b.c">Mail</a>',
  '<p>four score and seven</p>',
  '</body></html>',
].join('')

describe('dsh-seo-tool plugin contract', () => {
  it('exports the loader plugin face', () => {
    expect(name).toBe('dsh-seo-tool')
    expect(inject).toEqual(['tools'])
    expect(typeof apply).toBe('function')
    expect(Config).toBeInstanceOf(Object)
  })

  it('registers the three documented tools', () => {
    const tools = mountPlugin()
    expect(tools.map(t => t.name).sort()).toEqual(['seo_analyze', 'seo_meta', 'seo_sitemap'])
  })
})

describe('seo_analyze', () => {
  const tool = () => mountPlugin()[0]!

  it('extracts full on-page facts from a representative page', async () => {
    const result = await tool().execute({ html: SAMPLE_HTML } as never, {} as never)
    expect(result).toMatchObject({
      title: 'Hello SEO',
      titleLen: 9,
      metaDescription: 'A concise description.',
      hasH1: true,
      hCount: { h1: 1, h2: 1, h3: 1 },
      imgNoAlt: 1,
      links: { internal: 3, external: 1 },
      wordCount: 13,
    })
  })

  it('handles an empty document with all-zero facts', async () => {
    const result = await tool().execute({ html: '' } as never, {} as never)
    expect(result).toEqual({
      title: '',
      titleLen: 0,
      metaDescription: '',
      hasH1: false,
      hCount: { h1: 0, h2: 0, h3: 0 },
      imgNoAlt: 0,
      links: { internal: 0, external: 0 },
      wordCount: 0,
    })
  })

  it('decodes entities in the title and respects the configured site host', async () => {
    const html = '<title>A &amp; B</title><a href="https://other.test/x">l</a>'
    const result = await tool().execute({ html } as never, {} as never) as {
      title: string
      titleLen: number
      links: { internal: number; external: number }
    }
    expect(result.title).toBe('A & B')
    expect(result.titleLen).toBe(5)
    expect(result.links).toEqual({ internal: 0, external: 1 })
  })
})

describe('seo_meta', () => {
  const tool = () => mountPlugin()[1]!

  const HEAD_HTML = [
    '<html><head>',
    '<title>My Page &amp; More</title>',
    '<meta name="description" content="Desc."/>',
    '<meta property="og:title" content="OG Title"/>',
    '<meta property="og:description" content="OG Desc"/>',
    '<meta property="og:image" content="https://example.com/i.png"/>',
    '<meta property="og:url" content="https://example.com/page"/>',
    '<link rel="canonical" href="https://example.com/page"/>',
    '</head><body>hi</body></html>',
  ].join('')

  it('extracts title, description, canonical, and og tags', async () => {
    const result = await tool().execute({ html: HEAD_HTML } as never, {} as never)
    expect(result).toEqual({
      title: 'My Page & More',
      description: 'Desc.',
      canonical: 'https://example.com/page',
      og: {
        ogTitle: 'OG Title',
        ogDescription: 'OG Desc',
        ogImage: 'https://example.com/i.png',
        ogUrl: 'https://example.com/page',
      },
    })
  })

  it('returns empty strings when the head declares nothing', async () => {
    const result = await tool().execute({ html: '<p>nothing</p>' } as never, {} as never)
    expect(result).toEqual({
      title: '',
      description: '',
      canonical: '',
      og: { ogTitle: '', ogDescription: '', ogImage: '', ogUrl: '' },
    })
  })
})

describe('seo_sitemap', () => {
  const tool = (config: typeof DEFAULT_CONFIG = DEFAULT_CONFIG) => mountPlugin(config)[2]!

  it('renders valid sitemap.xml with resolved, escaped, stamped entries', async () => {
    const result = await tool().execute({
      urls: ['/', 'blog/post.html?a=1&b=2', 'https://cdn.example.com/asset'],
      lastmod: '2024-05-01',
    } as never, {} as never) as { sitemap: string; urlCount: number; warnings: string[] }
    expect(result.urlCount).toBe(3)
    expect(result.warnings).toEqual([])
    expect(result.sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(result.sitemap).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    expect(result.sitemap).toContain('<loc>https://example.com/</loc>')
    expect(result.sitemap).toContain('<loc>https://example.com/blog/post.html?a=1&amp;b=2</loc>')
    expect(result.sitemap).toContain('<loc>https://cdn.example.com/asset</loc>')
    expect(result.sitemap).toContain('<lastmod>2024-05-01</lastmod>')
    expect(result.sitemap).toContain('<changefreq>weekly</changefreq>')
    expect(result.sitemap).toContain('<priority>0.8</priority>')
    expect(result.sitemap.trim().endsWith('</urlset>')).toBe(true)
  })

  it('warns and returns an empty urlset for no usable urls', async () => {
    const result = await tool().execute({ urls: [], lastmod: '' } as never, {} as never) as {
      sitemap: string
      urlCount: number
      warnings: string[]
    }
    expect(result.urlCount).toBe(0)
    expect(result.sitemap).toContain('<urlset')
    expect(result.warnings.some(w => w.includes('no valid urls'))).toBe(true)
  })

  it('omits a malformed lastmod and removes duplicate urls', async () => {
    const result = await tool().execute({ urls: ['/a', '/a'], lastmod: 'May 1st' } as never, {} as never) as {
      sitemap: string
      urlCount: number
      warnings: string[]
    }
    expect(result.urlCount).toBe(1)
    expect(result.sitemap).not.toContain('<lastmod>')
    expect(result.warnings.some(w => w.includes('not a W3C date'))).toBe(true)
    expect(result.warnings.some(w => w.includes('duplicate'))).toBe(true)
  })

  it('drops invalid changefreq and priority settings with warnings', async () => {
    const result = await tool({ siteUrl: 'https://example.com', changefreq: 'sometimes', priority: 9 }).execute({
      urls: ['/x'],
      lastmod: '',
    } as never, {} as never) as { sitemap: string; warnings: string[] }
    expect(result.sitemap).not.toContain('<changefreq>')
    expect(result.sitemap).not.toContain('<priority>')
    expect(result.warnings.some(w => w.includes('changefreq'))).toBe(true)
    expect(result.warnings.some(w => w.includes('priority'))).toBe(true)
  })
})
