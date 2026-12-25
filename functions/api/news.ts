import { getSourceById, SECTOR_LABEL_MAP, SECTOR_QUERY_MAP } from '../../src/data/sources.ts';
import type { NewsArticle, NewsSector, NewsSource } from '../../src/types/news.ts';
import { inferSector, parseRssFeed } from '../../src/utils/rssParser.ts';
import {
  createGeminiClient,
  fetchWithTimeout,
  getGeminiErrorMessage,
  isSafePublicUrl,
  isValidSector,
  jsonResponse,
  type PagesContext,
} from '../_shared/apiUtils.ts';

interface CacheEntry {
  articles: NewsArticle[];
  fetchedAt: string;
  mode: string;
  expiresAt: number;
}

const newsCache = new Map<string, CacheEntry>();
const NEWS_CACHE_TTL_MS = 5 * 60 * 1000;

async function fetchFromDirectRss(
  source: NewsSource,
  sector?: NewsSector
): Promise<NewsArticle[]> {
  if (!source.rssUrls || source.rssUrls.length === 0) return [];
  const collected: NewsArticle[] = [];

  for (const rssUrl of source.rssUrls) {
    try {
      const res = await fetchWithTimeout(rssUrl, 6000);
      if (!res.ok) continue;
      const xml = await res.text();
      const parsed = parseRssFeed(xml, source, 'rss', 18);
      collected.push(...parsed);
    } catch {
      // Fall through to next feed or fallback strategy
    }
  }

  const seen = new Set<string>();
  const unique = collected.filter((item) => {
    const key = item.title.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (sector) {
    const filtered = unique.filter((item) => item.sector === sector);
    if (filtered.length >= 3) return filtered;
  }
  return unique.slice(0, 18);
}

async function fetchFromGoogleNewsRss(
  source: NewsSource,
  sector?: NewsSector
): Promise<NewsArticle[]> {
  const langParts =
    source.language === 'zh'
      ? { hl: 'zh-CN', gl: 'CN', ceid: 'CN:zh-Hans' }
      : { hl: 'en-US', gl: 'US', ceid: 'US:en' };

  const sectorClause = sector
    ? ` (${source.language === 'zh' ? SECTOR_QUERY_MAP[sector].zh : SECTOR_QUERY_MAP[sector].en})`
    : '';
  const query = `${source.googleNewsQuery}${sectorClause}`;
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${langParts.hl}&gl=${langParts.gl}&ceid=${langParts.ceid}`;

  try {
    const res = await fetchWithTimeout(rssUrl, 6500);
    if (!res.ok) return [];
    const xml = await res.text();
    const articles = parseRssFeed(xml, source, 'google_news_rss', 18);
    if (sector) {
      return articles.map((item) => ({ ...item, sector }));
    }
    return articles;
  } catch {
    return [];
  }
}

async function fetchFromGeminiGroundedSearch(
  apiKey: string | undefined,
  source: NewsSource,
  sector?: NewsSector
): Promise<NewsArticle[]> {
  if (!apiKey) {
    return [];
  }

  const ai = createGeminiClient(apiKey);
  const sectorText = sector ? `，重点筛选「${SECTOR_LABEL_MAP[sector]}」领域` : '';
  const prompt =
    source.language === 'zh'
      ? `请使用搜索工具检索「${source.name}（${source.domain}）」近期公开发布的最新权威新闻${sectorText}。列出最多 8 条真实报道，每条一行，格式严格为：标题 || 日期(YYYY-MM-DD) || 摘要(不超过80字)。只列真实搜索到的报道，不要编造。`
      : `Use Google Search to find up to 8 recent authoritative news reports published by ${source.englishName} (${source.domain})${
          sector ? ` focusing on ${sector}` : ''
        }. Return one item per line in the exact format: Headline || YYYY-MM-DD || Short excerpt (max 35 words). Only list real grounded articles.`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const citations: Array<{ url: string; title?: string }> = [];
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url && isSafePublicUrl(ann.url)) {
              citations.push({ url: ann.url, title: ann.title });
            }
          }
        }
      }
    }
  }

  const text = interaction.output_text ?? '';
  const lines = text
    .split('\n')
    .map((line) => line.replace(/^[-*\d.]+\s*/, '').trim())
    .filter((line) => line.includes('||'));

  const articles: NewsArticle[] = [];
  const usedUrls = new Set<string>();

  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const parts = lines[i].split('||').map((p) => p.trim());
    const title = parts[0] ?? '';
    const dateRaw = parts[1] ?? '';
    const excerpt = parts[2] ?? '';
    if (!title || title.length < 4) continue;

    const matchedCitation =
      citations.find((c) => !usedUrls.has(c.url) && c.url.includes(source.domain.split('.')[0])) ??
      citations.find((c) => !usedUrls.has(c.url));
    const url = matchedCitation?.url ?? source.url;
    usedUrls.add(url);

    const parsedDate = dateRaw ? new Date(dateRaw) : null;
    const publishedAt =
      parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toISOString()
        : new Date().toISOString();

    articles.push({
      id: `gs-${source.id}-${i}-${Date.now().toString(36)}`,
      sourceId: source.id,
      sourceName: source.name,
      region: source.region,
      language: source.language,
      title,
      url,
      excerpt,
      publishedAt,
      sector: sector ?? inferSector(`${title} ${excerpt}`, source.sectors),
      retrievedVia: 'gemini_search',
    });
  }

  if (articles.length === 0 && citations.length > 0) {
    for (let i = 0; i < Math.min(citations.length, 8); i++) {
      const c = citations[i];
      if (!c.title || c.title.length < 4) continue;
      articles.push({
        id: `gc-${source.id}-${i}-${Date.now().toString(36)}`,
        sourceId: source.id,
        sourceName: source.name,
        region: source.region,
        language: source.language,
        title: c.title,
        url: c.url,
        excerpt: '',
        publishedAt: new Date().toISOString(),
        sector: sector ?? inferSector(c.title, source.sectors),
        retrievedVia: 'gemini_search',
      });
    }
  }

  return articles;
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const url = new URL(context.request.url);
  const sourceId = url.searchParams.get('sourceId') ?? '';
  const sectorParam = url.searchParams.get('sector') ?? '';
  const refresh = url.searchParams.get('refresh') === '1';

  const source = getSourceById(sourceId);
  if (!source) {
    return jsonResponse({ error: '未找到指定的新闻信源。' }, 400);
  }

  const sector = isValidSector(sectorParam) ? sectorParam : undefined;
  const cacheKey = `${source.id}:${sector ?? 'all'}`;

  if (!refresh) {
    const cached = newsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return jsonResponse(
        {
          sourceId: source.id,
          sector: sector ?? 'all',
          articles: cached.articles,
          fetchedAt: cached.fetchedAt,
          mode: cached.mode,
          cached: true,
        },
        200,
        { 'Cache-Control': 'public, max-age=180' }
      );
    }
  }

  try {
    let articles = await fetchFromDirectRss(source, sector);
    let mode = 'rss';

    if (articles.length < 3) {
      const gnews = await fetchFromGoogleNewsRss(source, sector);
      if (gnews.length > articles.length) {
        articles = gnews;
        mode = 'google_news_rss';
      }
    }

    if (articles.length === 0) {
      const grounded = await fetchFromGeminiGroundedSearch(
        context.env.GEMINI_API_KEY,
        source,
        sector
      );
      if (grounded.length > 0) {
        articles = grounded;
        mode = 'gemini_search';
      }
    }

    if (articles.length === 0) {
      return jsonResponse(
        {
          error: `暂未能从 ${source.name} 获取最新资讯，可能是上游站点限制访问或当前网络不可达，请稍后重试或点击访问官网。`,
          sourceUrl: source.url,
        },
        502
      );
    }

    const payload = {
      articles,
      fetchedAt: new Date().toISOString(),
      mode,
    };
    newsCache.set(cacheKey, {
      ...payload,
      expiresAt: Date.now() + NEWS_CACHE_TTL_MS,
    });

    return jsonResponse(
      {
        sourceId: source.id,
        sector: sector ?? 'all',
        ...payload,
        cached: false,
      },
      200,
      { 'Cache-Control': refresh ? 'no-store' : 'public, max-age=180' }
    );
  } catch (err) {
    const { status, message } = getGeminiErrorMessage(err);
    return jsonResponse({ error: message, sourceUrl: source.url }, status);
  }
}

export async function onRequest(context: PagesContext): Promise<Response> {
  if (context.request.method === 'GET') {
    return onRequestGet(context);
  }
  return jsonResponse({ error: 'Method Not Allowed' }, 405, { Allow: 'GET' });
}
