import type { NewsArticle, NewsSector, NewsSource } from '../types/news';

export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

export function stripHtml(input: string): string {
  const decoded = decodeHtmlEntities(input);
  return decoded
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(regex);
  return match ? match[1].trim() : '';
}

function extractAtomLink(block: string): string {
  const alternate = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (alternate) return decodeHtmlEntities(alternate[1]);
  const plain = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (plain) return decodeHtmlEntities(plain[1]);
  return decodeHtmlEntities(extractTag(block, 'link'));
}

export function inferSector(text: string, fallbackSectors: NewsSector[]): NewsSector | undefined {
  const lower = text.toLowerCase();
  const checks: Array<{ sector: NewsSector; keywords: RegExp }> = [
    {
      sector: 'energy',
      keywords: /能源|电力|光伏|风电|储能|氢能|电网|石油|天然气|煤炭|核电|油价|energy|renewable|solar|wind power|battery|oil|gas|grid|nuclear|electricity|coal|emissions|climate/i,
    },
    {
      sector: 'agriculture',
      keywords: /农业|粮食|种业|农田|农村|乡村|小麦|水稻|玉米|大豆|化肥|畜牧|grain|agri|farm|crop|food security|wheat|rice|harvest|rural|livestock|fao/i,
    },
    {
      sector: 'tech',
      keywords: /科技|人工智能|大模型|芯片|半导体|量子|航天|卫星|机器人|科研|发明|ai\b|chip|semiconductor|quantum|space|robot|science|research|biotech|nature|model/i,
    },
    {
      sector: 'economy',
      keywords: /经济|gdp|cpi|ppi|pmi|财政|货币|利率|央行|股市|外贸|关税|消费|投资|inflation|gdp|economy|economic|trade|tariff|bank|market|fiscal|growth|debt|imf|currency|export/i,
    },
    {
      sector: 'livelihood',
      keywords: /民生|就业|养老|社保|医疗|医保|教育|住房|保障房|工资|居民|物价|医院|healthcare|jobs|employment|wage|housing|pension|education|welfare|living cost|hospital|school/i,
    },
    {
      sector: 'society',
      keywords: /社会|法治|治理|法院|安全|救援|城市|交通|人口|外交|联合国|election|court|safety|community|migration|diplomacy|summit|un\b|peace|humanitarian|world|war|policy/i,
    },
  ];

  for (const check of checks) {
    if (check.keywords.test(lower)) {
      return check.sector;
    }
  }
  return fallbackSectors[0];
}

export function cleanHeadline(rawTitle: string, sourceName: string): string {
  const cleaned = stripHtml(rawTitle);
  // Google News appends " - Publisher" to titles
  const parts = cleaned.split(/\s+-\s+/);
  if (parts.length > 1) {
    const tail = parts[parts.length - 1].trim();
    if (tail.length <= 32 || tail.toLowerCase().includes(sourceName.toLowerCase().slice(0, 4))) {
      parts.pop();
      return parts.join(' - ').trim();
    }
  }
  return cleaned;
}

export function parseRssFeed(
  xml: string,
  source: Pick<NewsSource, 'id' | 'name' | 'region' | 'language' | 'sectors'>,
  retrievedVia: 'rss' | 'google_news_rss',
  maxItems = 20
): NewsArticle[] {
  if (!xml || typeof xml !== 'string') return [];

  const rssItems = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ?? [];
  const atomEntries = rssItems.length === 0 ? (xml.match(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi) ?? []) : [];
  const blocks = rssItems.length > 0 ? rssItems : atomEntries;

  const articles: NewsArticle[] = [];
  const seenTitles = new Set<string>();

  for (const block of blocks) {
    if (articles.length >= maxItems) break;

    const rawTitle = extractTag(block, 'title');
    const title = cleanHeadline(rawTitle, source.name);
    if (!title || title.length < 4) continue;

    const titleKey = title.toLowerCase();
    if (seenTitles.has(titleKey)) continue;
    seenTitles.add(titleKey);

    const url = (rssItems.length > 0 ? decodeHtmlEntities(extractTag(block, 'link')) : extractAtomLink(block)).trim();
    if (!url || !/^https?:\/\//i.test(url)) continue;

    const rawDesc =
      extractTag(block, 'description') ||
      extractTag(block, 'summary') ||
      extractTag(block, 'content:encoded') ||
      extractTag(block, 'content');
    let excerpt = stripHtml(rawDesc);
    const normalizedTitle = title.replace(/\s+/g, '');
    const normalizedExcerpt = excerpt.replace(/\s+/g, '');
    if (
      excerpt === title ||
      excerpt.length < 8 ||
      (normalizedExcerpt.startsWith(normalizedTitle) &&
        normalizedExcerpt.length - normalizedTitle.length <= 24)
    ) {
      excerpt = '';
    }
    if (excerpt.length > 260) {
      excerpt = `${excerpt.slice(0, 257).trim()}...`;
    }

    const rawDate =
      extractTag(block, 'pubDate') ||
      extractTag(block, 'published') ||
      extractTag(block, 'updated') ||
      extractTag(block, 'dc:date');
    const parsedDate = rawDate ? new Date(rawDate) : null;
    const publishedAt =
      parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toISOString()
        : new Date().toISOString();

    const idSeed = `${source.id}-${url}`;
    const id = encodeId(idSeed);

    articles.push({
      id,
      sourceId: source.id,
      sourceName: source.name,
      region: source.region,
      language: source.language,
      title,
      url,
      excerpt,
      publishedAt,
      sector: inferSector(`${title} ${excerpt}`, source.sectors),
      retrievedVia,
    });
  }

  return articles.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}

function encodeId(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `art-${(hash >>> 0).toString(36)}`;
}

export function extractParagraphsFromHtml(html: string, maxParagraphs = 18): string[] {
  if (!html) return [];
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside[\s\S]*?<\/aside>/gi, ' ');

  const matches = stripped.match(/<p(?:\s[^>]*)?>[\s\S]*?<\/p>/gi) ?? [];
  const paragraphs: string[] = [];
  const seen = new Set<string>();

  for (const match of matches) {
    const text = stripHtml(match);
    if (text.length < 28) continue;
    if (/cookie|copyright|all rights reserved|subscribe|sign in|privacy policy|版权所有|备案号|京ICP/i.test(text)) {
      continue;
    }
    if (seen.has(text)) continue;
    seen.add(text);
    paragraphs.push(text);
    if (paragraphs.length >= maxParagraphs) break;
  }

  return paragraphs;
}
