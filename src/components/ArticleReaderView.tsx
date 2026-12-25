import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  Languages,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { SECTOR_LABEL_MAP } from '../data/sources';
import { fetchArticleContent, summarizeArticle } from '../services/newsApi';
import type { ArticleSummary, NewsArticle, SavedVocabItem } from '../types/news';
import { formatAbsoluteDate } from '../utils/sourceFilter';
import { loadCachedSummary, saveCachedSummary } from '../utils/storage';

interface ArticleReaderViewProps {
  article: NewsArticle;
  isBookmarked: boolean;
  autoTranslate: boolean;
  savedVocab: SavedVocabItem[];
  onBack: () => void;
  onToggleBookmark: (article: NewsArticle, summary?: ArticleSummary) => void;
  onToggleAutoTranslate: () => void;
  onLookupTerm: (term: string, context?: string) => void;
}

export function ArticleReaderView({
  article,
  isBookmarked,
  autoTranslate,
  onBack,
  onToggleBookmark,
  onToggleAutoTranslate,
  onLookupTerm,
}: ArticleReaderViewProps) {
  const [paragraphs, setParagraphs] = useState<string[]>([]);
  const [contentNote, setContentNote] = useState<string | null>(null);
  const [loadingContent, setLoadingContent] = useState(true);

  const [summary, setSummary] = useState<ArticleSummary | null>(() => loadCachedSummary(article.id) ?? null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [manualTerm, setManualTerm] = useState('');

  useEffect(() => {
    let active = true;
    setLoadingContent(true);
    setParagraphs([]);
    setContentNote(null);
    setSummary(loadCachedSummary(article.id) ?? null);
    setSummaryError(null);

    fetchArticleContent(article.url)
      .then((res) => {
        if (!active) return;
        setParagraphs(res.paragraphs);
        setContentNote(res.note ?? null);
      })
      .finally(() => {
        if (active) setLoadingContent(false);
      });

    return () => {
      active = false;
    };
  }, [article.id, article.url]);

  const handleSummarize = async () => {
    setLoadingSummary(true);
    setSummaryError(null);
    const bodyText = [article.excerpt, ...paragraphs].filter(Boolean).join('\n\n');

    try {
      const result = await summarizeArticle({
        title: article.title,
        sourceName: article.sourceName,
        language: article.language,
        content: bodyText,
        url: article.url,
        sector: article.sector,
      });
      setSummary(result);
      saveCachedSummary(article.id, result);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : '生成摘要失败，请稍后重试。');
    } finally {
      setLoadingSummary(false);
    }
  };

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualTerm.trim();
    if (!cleaned) return;
    onLookupTerm(cleaned, article.title);
    setManualTerm('');
  };

  return (
    <main className="mx-auto max-w-[1320px] px-5 pb-24 pt-6 sm:px-8">
      {/* Reader Toolbar */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-paper-rule pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-lapis"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>返回 {article.sourceName}</span>
        </button>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onToggleAutoTranslate}
            aria-pressed={autoTranslate}
            className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              autoTranslate
                ? 'border-lapis bg-lapis text-white'
                : 'border-paper-rule bg-[#fffdf9] text-ink-muted hover:text-ink'
            }`}
          >
            <Languages className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{autoTranslate ? '划词即译：开' : '划词即译：关'}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleBookmark(article, summary ?? undefined)}
            className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              isBookmarked
                ? 'border-lapis bg-paper-deep text-lapis'
                : 'border-paper-rule bg-[#fffdf9] text-ink-muted hover:text-ink'
            }`}
          >
            {isBookmarked ? (
              <>
                <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>已收藏</span>
              </>
            ) : (
              <>
                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                <span>收藏文章</span>
              </>
            )}
          </button>

          <a
            href={article.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-paper-rule bg-[#fffdf9] px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-paper-deep"
          >
            <span>访问原文</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Asymmetric 70/30 Broadsheet Reading Canvas */}
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
        {/* Main Reading Column */}
        <article className="lg:col-span-8">
          <div className="max-w-[68ch]">
            <p className="flex flex-wrap items-center gap-2 text-xs text-ink-faint tabular-nums">
              <span className="font-medium text-ink-muted">{article.sourceName}</span>
              {article.sector && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{SECTOR_LABEL_MAP[article.sector]}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{formatAbsoluteDate(article.publishedAt)}</span>
              <span aria-hidden="true">·</span>
              <span>{article.language === 'en' ? '英文原文' : '中文原文'}</span>
            </p>

            <h1 className="mt-3 font-serif text-[clamp(1.75rem,3vw,2.35rem)] font-bold leading-[1.28] tracking-tight text-ink [text-wrap:balance]">
              {article.title}
            </h1>

            <p className="mt-3 text-xs text-ink-faint">
              提示：在正文或标题中选中任意英文单词、短语或中文术语，即可弹出中文翻译。
            </p>

            <div className="my-6 border-b border-paper-rule" />

            {article.excerpt && paragraphs.length === 0 && (
              <div className="editorial-prose">
                <p className={article.language === 'en' ? 'editorial-dropcap' : ''}>
                  {article.excerpt}
                </p>
              </div>
            )}

            {loadingContent && (
              <div className="mt-6 space-y-3" aria-live="polite">
                <div className="flex items-center gap-2 text-xs text-ink-faint">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-lapis" aria-hidden="true" />
                  <span>正在拉取原文可读正文...</span>
                </div>
                <div className="h-4 w-full rounded bg-paper-deep/70" />
                <div className="h-4 w-11/12 rounded bg-paper-deep/70" />
                <div className="h-4 w-5/6 rounded bg-paper-deep/70" />
              </div>
            )}

            {!loadingContent && paragraphs.length > 0 && (
              <div className="editorial-prose mt-2">
                {paragraphs.map((p, idx) => (
                  <p
                    key={idx}
                    className={idx === 0 && article.language === 'en' ? 'editorial-dropcap' : ''}
                  >
                    {p}
                  </p>
                ))}
              </div>
            )}

            {!loadingContent && contentNote && (
              <div className="mt-8 border-t border-paper-rule pt-5">
                <p className="text-xs leading-relaxed text-ink-muted">{contentNote}</p>
                <a
                  href={article.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-lapis underline underline-offset-4"
                >
                  <span>在 {article.sourceName} 官网阅读完整报道</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            )}
          </div>
        </article>

        {/* Right Margin Briefing & Dictionary Rail */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 space-y-8">
            {/* Gemini Article Summary */}
            <section className="border-t-2 border-lapis pt-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-lg font-bold text-ink">Gemini 智能摘要</h2>
                {summary && !loadingSummary && (
                  <button
                    type="button"
                    onClick={() => void handleSummarize()}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs text-ink-faint transition-colors hover:text-lapis"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>重新生成</span>
                  </button>
                )}
              </div>

              {!summary && !loadingSummary && (
                <div className="mt-3 space-y-3">
                  <p className="text-xs leading-relaxed text-ink-muted">
                    提炼本文中文标题、核心要点、行业影响与重点术语释义，便于快速研判重大资讯。
                  </p>
                  {summaryError && (
                    <p className="text-xs leading-relaxed text-cinnabar">{summaryError}</p>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleSummarize()}
                    className="w-full cursor-pointer rounded-md bg-lapis px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-lapis-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lapis"
                  >
                    {summaryError ? '重试生成中文摘要' : '生成中文摘要'}
                  </button>
                </div>
              )}

              {loadingSummary && (
                <div className="mt-4 flex items-center gap-2 py-6 text-xs text-ink-muted" aria-live="polite">
                  <Loader2 className="h-4 w-4 animate-spin text-lapis" aria-hidden="true" />
                  <span>正在研读文章并生成结构化中文摘要...</span>
                </div>
              )}

              {summary && !loadingSummary && (
                <div className="mt-4 space-y-5">
                  <div>
                    <p className="text-[11px] font-medium text-ink-faint">中文译题</p>
                    <p className="mt-1 font-serif text-base font-bold leading-snug text-ink">
                      {summary.headlineZh}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-ink-faint">核心概要</p>
                    <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                      {summary.overview}
                    </p>
                  </div>

                  {summary.keyPoints && summary.keyPoints.length > 0 && (
                    <div>
                      <p className="text-[11px] font-medium text-ink-faint">关键要点</p>
                      <ol className="mt-2 space-y-2 text-[13px] leading-relaxed text-ink">
                        {summary.keyPoints.map((point, idx) => (
                          <li key={idx} className="flex gap-2.5">
                            <span className="shrink-0 font-mono text-xs text-lapis tabular-nums">
                              0{idx + 1}.
                            </span>
                            <span>{point}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {summary.sectorImpact && (
                    <div className="border-t border-paper-rule pt-4">
                      <p className="text-[11px] font-medium text-ink-faint">行业与民生影响</p>
                      <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
                        {summary.sectorImpact}
                      </p>
                    </div>
                  )}

                  {summary.keyTerms && summary.keyTerms.length > 0 && (
                    <div className="border-t border-paper-rule pt-4">
                      <p className="text-[11px] font-medium text-ink-faint">重点术语（点击查译）</p>
                      <dl className="mt-2 divide-y divide-paper-rule/70">
                        {summary.keyTerms.map((item, idx) => (
                          <div key={idx} className="py-2">
                            <dt className="flex items-baseline justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onLookupTerm(item.term, article.title)}
                                className="cursor-pointer text-left font-serif text-sm font-semibold text-lapis underline-offset-4 hover:underline"
                              >
                                {item.term}
                              </button>
                              <span className="shrink-0 text-xs font-medium text-ink">
                                {item.translation}
                              </span>
                            </dt>
                            <dd className="mt-0.5 text-xs leading-relaxed text-ink-faint">
                              {item.note}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Quick Manual Term Lookup */}
            <section className="border-t border-paper-rule pt-5" data-no-translate="true">
              <h3 className="font-serif text-sm font-bold text-ink">快捷查词 / 短语翻译</h3>
              <form onSubmit={handleManualLookup} className="mt-2.5 flex gap-2">
                <label htmlFor="manual-lookup-input" className="sr-only">
                  输入需要翻译的词汇或短语
                </label>
                <input
                  id="manual-lookup-input"
                  type="text"
                  value={manualTerm}
                  onChange={(e) => setManualTerm(e.target.value)}
                  placeholder="输入英文词汇或术语..."
                  className="min-w-0 flex-1 rounded-md border border-paper-rule bg-[#fffdf9] px-3 py-1.5 text-xs text-ink placeholder:text-ink-faint focus:border-lapis focus:outline-none"
                />
                <button
                  type="submit"
                  className="cursor-pointer whitespace-nowrap rounded-md border border-paper-rule bg-paper-deep px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-lapis hover:text-white"
                >
                  查译
                </button>
              </form>
            </section>
          </div>
        </aside>
      </div>
    </main>
  );
}
