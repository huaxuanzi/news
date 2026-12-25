import { getSourceById, SECTOR_LABEL_MAP, SECTOR_QUERY_MAP } from '../src/data/sources.ts';
import type {
  ArticleSummary,
  NewsArticle,
  NewsSector,
  NewsSource,
  WordTranslation,
} from '../src/types/news.ts';
import { inferSector, parseRssFeed } from '../src/utils/rssParser.ts';
import {
  callGeminiJson,
  createGeminiClient,
  fetchReadableParagraphs,
  fetchWithTimeout,
  getGeminiErrorMessage,
  isSafePublicUrl,
  isValidSector,
  jsonResponse,
  readJsonBody,
  type WorkerEnv,
  type WorkerExecutionContext,
} from './apiUtils.ts';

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

async function handleNews(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405, { Allow: 'GET' });
  }

  const url = new URL(request.url);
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
      const grounded = await fetchFromGeminiGroundedSearch(env.GEMINI_API_KEY, source, sector);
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

async function handleArticleContent(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405, { Allow: 'POST' });
  }

  const parsed = await readJsonBody<{ url?: unknown }>(request);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { url } = parsed.data;
  if (typeof url !== 'string' || !isSafePublicUrl(url)) {
    return jsonResponse({ error: '无效的文章链接。', paragraphs: [], fetched: false }, 400);
  }

  const paragraphs = await fetchReadableParagraphs(url);
  return jsonResponse({
    paragraphs,
    fetched: paragraphs.length >= 2,
    note:
      paragraphs.length >= 2
        ? undefined
        : '目标网站启用了阅读限制或动态渲染，当前展示权威来源导语。您仍可划词翻译并生成 AI 摘要，或直接访问原文。',
  });
}

async function handleSummarize(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405, { Allow: 'POST' });
  }

  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonResponse(
      { error: '未检测到 GEMINI_API_KEY，请在 Cloudflare Worker 环境变量中配置后重试。' },
      500
    );
  }

  const bodyResult = await readJsonBody<{
    title?: unknown;
    sourceName?: unknown;
    language?: unknown;
    content?: unknown;
    url?: unknown;
    sector?: unknown;
  }>(request);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const { title, sourceName, language, content, url, sector } = bodyResult.data;
  if (typeof title !== 'string' || !title.trim()) {
    return jsonResponse({ error: '缺少文章标题，无法生成摘要。' }, 400);
  }

  let bodyText = typeof content === 'string' ? content.trim() : '';
  if (bodyText.length < 180 && typeof url === 'string' && isSafePublicUrl(url)) {
    const fetchedParagraphs = await fetchReadableParagraphs(url);
    if (fetchedParagraphs.length > 0) {
      bodyText = [bodyText, ...fetchedParagraphs].filter(Boolean).join('\n\n').slice(0, 12000);
    }
  }

  const sectorLabel = isValidSector(sector) ? SECTOR_LABEL_MAP[sector] : '综合';
  const prompt = [
    '请作为严谨的财经与时政编辑，为以下新闻生成精炼、客观、准确的中文摘要。',
    `来源：${String(sourceName ?? '权威来源')}`,
    `原文语言：${language === 'en' ? '英文' : '中文'}`,
    `所属板块：${sectorLabel}`,
    `标题：${title}`,
    bodyText
      ? `正文/导语：\n${bodyText.slice(0, 10000)}`
      : '提示：当前仅有标题信息，请基于标题谨慎概括关注焦点，切勿编造具体数据。',
    typeof url === 'string' && isSafePublicUrl(url) ? `原文链接：${url}` : '',
    '请严格遵循 JSON 结构输出：headlineZh 为简洁中文标题，overview 为 1-2 句核心概要，keyPoints 为 3-5 条关键事实或观察维度，sectorImpact 为对经济/民生/社会/科技/农业/能源等相关领域的影响分析，keyTerms 为文中值得重点理解的 3-5 个专业术语或高频英文/政策词汇（含中文译名与简明注释）。',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const parsed = await callGeminiJson<Omit<ArticleSummary, 'generatedAt'>>(apiKey, {
      models: ['gemini-3.5-flash-lite', 'gemini-helium'],
      input: prompt,
      systemInstruction:
        '你是一位资深新闻总编，擅长对国内外权威报道进行客观、中性、结构化的中文摘要。绝不编造输入中不存在的数字或引语。',
      thinkingLevel: 'minimal',
      schema: {
        type: 'object',
        properties: {
          headlineZh: { type: 'string' },
          overview: { type: 'string' },
          keyPoints: {
            type: 'array',
            items: { type: 'string' },
          },
          sectorImpact: { type: 'string' },
          keyTerms: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                term: { type: 'string' },
                translation: { type: 'string' },
                note: { type: 'string' },
              },
              required: ['term', 'translation', 'note'],
            },
          },
        },
        required: ['headlineZh', 'overview', 'keyPoints', 'sectorImpact', 'keyTerms'],
      },
    });

    return jsonResponse({
      ...parsed,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    const { status, message } = getGeminiErrorMessage(err);
    return jsonResponse({ error: message }, status);
  }
}

async function handleTranslate(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405, { Allow: 'POST' });
  }

  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonResponse(
      { error: '未检测到 GEMINI_API_KEY，请在 Cloudflare Worker 环境变量中配置后重试。' },
      500
    );
  }

  const bodyResult = await readJsonBody<{ text?: unknown; context?: unknown }>(request);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const { text, context: wordContext } = bodyResult.data;
  const term = typeof text === 'string' ? text.trim() : '';
  if (!term) {
    return jsonResponse({ error: '请先选中需要翻译的词汇或短语。' }, 400);
  }
  if (term.length > 200) {
    return jsonResponse({ error: '单次划词翻译请控制在 200 字符以内。' }, 400);
  }

  const contextText = typeof wordContext === 'string' ? wordContext.trim().slice(0, 600) : '';
  const prompt = [
    '请将以下新闻中选中的词汇或短语准确翻译为简体中文。如果选中词本身已是中文，请给出其权威、简洁的中文释义及新闻语境说明。',
    `选中词：${term}`,
    contextText ? `所在语境：${contextText}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const parsed = await callGeminiJson<WordTranslation>(apiKey, {
      models: ['gemini-3.5-flash-lite', 'gemini-helium'],
      input: prompt,
      systemInstruction:
        '你是一位精通国际新闻与经济科技术语的英汉双语辞书编辑。回答精炼准确，直击核心中文译名与新闻语境义。',
      thinkingLevel: 'minimal',
      schema: {
        type: 'object',
        properties: {
          sourceText: { type: 'string' },
          translation: { type: 'string' },
          phonetic: { type: 'string' },
          partOfSpeech: { type: 'string' },
          contextMeaning: { type: 'string' },
          relatedTerms: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: [
          'sourceText',
          'translation',
          'phonetic',
          'partOfSpeech',
          'contextMeaning',
          'relatedTerms',
        ],
      },
    });

    return jsonResponse({
      ...parsed,
      sourceText: parsed.sourceText || term,
    });
  } catch (err) {
    const { status, message } = getGeminiErrorMessage(err);
    return jsonResponse({ error: message }, status);
  }
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    _ctx?: WorkerExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (pathname === '/api/news') {
      return handleNews(request, env);
    }

    if (pathname === '/api/article/content') {
      return handleArticleContent(request);
    }

    if (pathname === '/api/gemini/summarize') {
      return handleSummarize(request, env);
    }

    if (pathname === '/api/gemini/translate') {
      return handleTranslate(request, env);
    }

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Not Found' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
