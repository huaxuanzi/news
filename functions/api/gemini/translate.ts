import type { WordTranslation } from '../../../src/types/news.ts';
import {
  callGeminiJson,
  getGeminiErrorMessage,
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

  const bodyResult = await readJsonBody<{ text?: unknown; context?: unknown }>(context.request);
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

export async function onRequest(context: PagesContext): Promise<Response> {
  if (context.request.method === 'POST') {
    return onRequestPost(context);
  }
  return jsonResponse({ error: 'Method Not Allowed' }, 405, { Allow: 'POST' });
}
