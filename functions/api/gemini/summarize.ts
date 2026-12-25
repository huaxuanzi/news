import { SECTOR_LABEL_MAP } from '../../../src/data/sources.ts';
import type { ArticleSummary } from '../../../src/types/news.ts';
import {
  callGeminiJson,
  fetchReadableParagraphs,
  getGeminiErrorMessage,
  isSafePublicUrl,
  isValidSector,
  jsonResponse,
  type PagesContext,
  readJsonBody,
} from '../../_shared/apiUtils.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const apiKey = context.env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonResponse(
      { error: '未检测到 GEMINI_API_KEY，请在 Cloudflare Pages 环境变量中配置后重试。' },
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
  }>(context.request);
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

export async function onRequest(context: PagesContext): Promise<Response> {
  if (context.request.method === 'POST') {
    return onRequestPost(context);
  }
  return jsonResponse({ error: 'Method Not Allowed' }, 405, { Allow: 'POST' });
}
