import type { ArticleSummary, NewsArticle, NewsSector, WordTranslation } from '../types/news';

export interface SourceFeedResponse {
  sourceId: string;
  sector: NewsSector | 'all';
  articles: NewsArticle[];
  fetchedAt: string;
  mode: 'rss' | 'google_news_rss' | 'gemini_search';
  cached: boolean;
}

export interface ArticleContentResponse {
  paragraphs: string[];
  fetched: boolean;
  note?: string;
}

async function parseErrorResponse(res: Response, fallbackMessage: string): Promise<string> {
  try {
    const data = await res.json();
    if (data && typeof data.error === 'string' && data.error.trim()) {
      return data.error;
    }
  } catch {
    // ignore JSON error
  }
  return fallbackMessage;
}

export async function fetchSourceNews(
  sourceId: string,
  sector?: NewsSector,
  refresh = false
): Promise<SourceFeedResponse> {
  const params = new URLSearchParams({ sourceId });
  if (sector) params.set('sector', sector);
  if (refresh) params.set('refresh', '1');

  const res = await fetch(`/api/news?${params.toString()}`);
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, '获取信源新闻失败，请稍后重试。'));
  }
  return res.json();
}

export async function fetchArticleContent(url: string): Promise<ArticleContentResponse> {
  const res = await fetch('/api/article/content', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) {
    return {
      paragraphs: [],
      fetched: false,
      note: '暂未能抓取原文全文，您仍可使用导语阅读、划词翻译与 AI 摘要功能。',
    };
  }
  return res.json();
}

export async function summarizeArticle(payload: {
  title: string;
  sourceName: string;
  language: 'zh' | 'en';
  content: string;
  url: string;
  sector?: NewsSector;
}): Promise<ArticleSummary> {
  const res = await fetch('/api/gemini/summarize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, '生成摘要失败，请稍后重试。'));
  }
  return res.json();
}

export async function translateSelectedText(payload: {
  text: string;
  context?: string;
}): Promise<WordTranslation> {
  const res = await fetch('/api/gemini/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, '划词翻译失败，请稍后重试。'));
  }
  return res.json();
}
