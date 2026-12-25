import {
  fetchReadableParagraphs,
  isSafePublicUrl,
  jsonResponse,
  type PagesContext,
  readJsonBody,
} from '../../_shared/apiUtils.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const parsed = await readJsonBody<{ url?: unknown }>(context.request);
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

export async function onRequest(context: PagesContext): Promise<Response> {
  if (context.request.method === 'POST') {
    return onRequestPost(context);
  }
  return jsonResponse({ error: 'Method Not Allowed' }, 405, { Allow: 'POST' });
}
