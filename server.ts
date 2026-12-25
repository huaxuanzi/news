import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { getSourceById, SECTOR_LABEL_MAP, SECTOR_QUERY_MAP } from './src/data/sources.ts';
import type { ArticleSummary, NewsArticle, NewsSector, NewsSource, WordTranslation } from './src/types/news.ts';
import { extractParagraphsFromHtml, inferSector, parseRssFeed } from './src/utils/rssParser.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    timeout: 18000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

function safeParseJsonObject<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

async function callGeminiJson<T>(params: {
  models: string[];
  input: string;
  systemInstruction: string;
  schema: Record<string, unknown>;
  thinkingLevel?: 'minimal' | 'low';
}): Promise<T> {
  let lastError: unknown;
  for (const model of params.models) {
    try {
      const interaction = await ai.interactions.create({
        model,
        input: params.input,
        system_instruction: params.systemInstruction,
        generation_config: params.thinkingLevel
          ? { thinking_level: params.thinkingLevel }
          : undefined,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: params.schema,
        },
      });
      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        throw new Error(`Empty response from ${model}`);
      }
      return safeParseJsonObject<T>(rawJson);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Do not fall back on invalid/unauthorized key errors
      if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
        throw err;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Gemini request failed');
}

const USER_AGENT =
  'Mozilla/5.0 (compatible; JingweiPress/1.0; +https://example.org/reader)';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const newsCache = new Map<string, CacheEntry<{ articles: NewsArticle[]; fetchedAt: string; mode: string }>>();
const NEWS_CACHE_TTL_MS = 5 * 60 * 1000;

function isSafePublicUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url: string, timeoutMs = 6500, accept = 'text/xml, application/xml, application/rss+xml, text/html, */*'): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: accept,
      },
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function isValidSector(value: unknown): value is NewsSector {
  return (
    value === 'economy' ||
    value === 'livelihood' ||
    value === 'society' ||
    value === 'tech' ||
    value === 'agriculture' ||
    value === 'energy'
  );
}

async function fetchFromDirectRss(source: NewsSource, sector?: NewsSector): Promise<NewsArticle[]> {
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
      // Fall through to next feed or strategy
    }
  }

  // Deduplicate by title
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

async function fetchFromGoogleNewsRss(source: NewsSource, sector?: NewsSector): Promise<NewsArticle[]> {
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

async function fetchFromGeminiGroundedSearch(source: NewsSource, sector?: NewsSector): Promise<NewsArticle[]> {
  if (!process.env.GEMINI_API_KEY) {
    return [];
  }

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

    // Match best citation URL or fallback to source homepage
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

  // If formatted lines were empty but citations exist, surface citations directly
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

function getGeminiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|API key not valid|400.*key/i.test(raw)) {
    return {
      status: 400,
      message: 'Gemini API 密钥无效，请在 Settings > Secrets 中检查 GEMINI_API_KEY 配置。',
    };
  }
  if (/PERMISSION_DENIED|403/i.test(raw)) {
    return {
      status: 403,
      message: 'Gemini API 权限受限，请确认 Settings > Secrets 中的 GEMINI_API_KEY 可用。',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message: 'Gemini API 调用频率或配额达到上限，请稍后重试。',
    };
  }
  return {
    status: 500,
    message: `Gemini 服务暂时无法响应：${raw.slice(0, 160)}`,
  };
}

async function fetchReadableParagraphs(url: string): Promise<string[]> {
  if (!isSafePublicUrl(url)) return [];
  try {
    const res = await fetchWithTimeout(url, 6500, 'text/html,application/xhtml+xml');
    if (!res.ok) return [];
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return [];
    }
    const html = await res.text();
    if (html.length > 2_000_000) return [];
    return extractParagraphsFromHtml(html, 18);
  } catch {
    return [];
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/news', async (req, res) => {
    const sourceId = typeof req.query.sourceId === 'string' ? req.query.sourceId : '';
    const sectorParam = typeof req.query.sector === 'string' ? req.query.sector : '';
    const refresh = req.query.refresh === '1';

    const source = getSourceById(sourceId);
    if (!source) {
      res.status(400).json({ error: '未找到指定的新闻信源。' });
      return;
    }

    const sector = isValidSector(sectorParam) ? sectorParam : undefined;
    const cacheKey = `${source.id}:${sector ?? 'all'}`;

    if (!refresh) {
      const cached = newsCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.json({
          sourceId: source.id,
          sector: sector ?? 'all',
          articles: cached.value.articles,
          fetchedAt: cached.value.fetchedAt,
          mode: cached.value.mode,
          cached: true,
        });
        return;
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
        const grounded = await fetchFromGeminiGroundedSearch(source, sector);
        if (grounded.length > 0) {
          articles = grounded;
          mode = 'gemini_search';
        }
      }

      if (articles.length === 0) {
        res.status(502).json({
          error: `暂未能从 ${source.name} 获取最新资讯，可能是上游站点限制访问或当前网络不可达，请稍后重试或点击访问官网。`,
          sourceUrl: source.url,
        });
        return;
      }

      const payload = {
        articles,
        fetchedAt: new Date().toISOString(),
        mode,
      };
      newsCache.set(cacheKey, { value: payload, expiresAt: Date.now() + NEWS_CACHE_TTL_MS });

      res.json({
        sourceId: source.id,
        sector: sector ?? 'all',
        ...payload,
        cached: false,
      });
    } catch (err) {
      const { status, message } = getGeminiErrorMessage(err);
      res.status(status).json({ error: message, sourceUrl: source.url });
    }
  });

  app.post('/api/article/content', async (req, res) => {
    const { url } = req.body ?? {};
    if (typeof url !== 'string' || !isSafePublicUrl(url)) {
      res.status(400).json({ error: '无效的文章链接。', paragraphs: [], fetched: false });
      return;
    }

    const paragraphs = await fetchReadableParagraphs(url);
    res.json({
      paragraphs,
      fetched: paragraphs.length >= 2,
      note:
        paragraphs.length >= 2
          ? undefined
          : '目标网站启用了阅读限制或动态渲染，当前展示权威来源导语。您仍可划词翻译并生成 AI 摘要，或直接访问原文。',
    });
  });

  app.post('/api/gemini/summarize', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: '未检测到 GEMINI_API_KEY，请在 Settings > Secrets 面板配置后重试。',
      });
      return;
    }

    const { title, sourceName, language, content, url, sector } = req.body ?? {};
    if (typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: '缺少文章标题，无法生成摘要。' });
      return;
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
      `请作为严谨的财经与时政编辑，为以下新闻生成精炼、客观、准确的中文摘要。`,
      `来源：${String(sourceName ?? '权威来源')}`,
      `原文语言：${language === 'en' ? '英文' : '中文'}`,
      `所属板块：${sectorLabel}`,
      `标题：${title}`,
      bodyText ? `正文/导语：\n${bodyText.slice(0, 10000)}` : `提示：当前仅有标题信息，请基于标题谨慎概括关注焦点，切勿编造具体数据。`,
      typeof url === 'string' ? `原文链接：${url}` : '',
      `请严格遵循 JSON 结构输出：headlineZh 为简洁中文标题，overview 为 1-2 句核心概要，keyPoints 为 3-5 条关键事实或观察维度，sectorImpact 为对经济/民生/社会/科技/农业/能源等相关领域的影响分析，keyTerms 为文中值得重点理解的 3-5 个专业术语或高频英文/政策词汇（含中文译名与简明注释）。`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const parsed = await callGeminiJson<Omit<ArticleSummary, 'generatedAt'>>({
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

      res.json({
        ...parsed,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const { status, message } = getGeminiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/gemini/translate', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: '未检测到 GEMINI_API_KEY，请在 Settings > Secrets 面板配置后重试。',
      });
      return;
    }

    const { text, context } = req.body ?? {};
    const term = typeof text === 'string' ? text.trim() : '';
    if (!term) {
      res.status(400).json({ error: '请先选中需要翻译的词汇或短语。' });
      return;
    }
    if (term.length > 200) {
      res.status(400).json({ error: '单次划词翻译请控制在 200 字符以内。' });
      return;
    }

    const contextText = typeof context === 'string' ? context.trim().slice(0, 600) : '';
    const prompt = [
      `请将以下新闻中选中的词汇或短语准确翻译为简体中文。如果选中词本身已是中文，请给出其权威、简洁的中文释义及新闻语境说明。`,
      `选中词：${term}`,
      contextText ? `所在语境：${contextText}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const parsed = await callGeminiJson<WordTranslation>({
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
          required: ['sourceText', 'translation', 'phonetic', 'partOfSpeech', 'contextMeaning', 'relatedTerms'],
        },
      });

      res.json({
        ...parsed,
        sourceText: parsed.sourceText || term,
      });
    } catch (err) {
      const { status, message } = getGeminiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Jingwei Press server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
