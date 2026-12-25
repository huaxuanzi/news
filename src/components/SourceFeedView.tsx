import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { NEWS_SOURCES, SECTOR_LABEL_MAP } from '../data/sources';
import { fetchSourceNews } from '../services/newsApi';
import type { NewsArticle, NewsSector, NewsSource, SavedArticle } from '../types/news';
import { formatRelativeTime } from '../utils/sourceFilter';

interface SourceFeedViewProps {
  source: NewsSource;
  savedArticles: SavedArticle[];
  onBack: () => void;
  onSelectSource: (source: NewsSource) => void;
  onOpenArticle: (article: NewsArticle) => void;
  onToggleBookmark: (article: NewsArticle) => void;
}

export function SourceFeedView({
  source,
  savedArticles,
  onBack,
  onSelectSource,
  onOpenArticle,
  onToggleBookmark,
}: SourceFeedViewProps) {
  const [selectedSector, setSelectedSector] = useState<'all' | NewsSector>('all');
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [mode, setMode] = useState<string>('');

  const loadFeed = useCallback(
    async (targetSource: NewsSource, sector: 'all' | NewsSector, refresh = false) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchSourceNews(
          targetSource.id,
          sector === 'all' ? undefined : sector,
          refresh
        );
        setArticles(res.articles);
        setFetchedAt(res.fetchedAt);
        setMode(res.mode);
      } catch (err) {
        setArticles([]);
        setError(err instanceof Error ? err.message : '加载资讯失败，请稍后重试。');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    setSelectedSector('all');
    void loadFeed(source, 'all', false);
  }, [source, loadFeed]);

  const handleSectorChange = (sector: 'all' | NewsSector) => {
    setSelectedSector(sector);
    void loadFeed(source, sector, false);
  };

  const leadArticle = articles[0];
  const restArticles = articles.slice(1);
  const domestic = NEWS_SOURCES.filter((s) => s.region === 'domestic');
  const international = NEWS_SOURCES.filter((s) => s.region === 'international');

  const modeLabel =
    mode === 'rss'
      ? '官方 RSS 直连'
      : mode === 'google_news_rss'
        ? '权威索引实时抓取'
        : mode === 'gemini_search'
          ? '实时检索汇总'
          : '';

  return (
    <main className="mx-auto max-w-[1320px] px-5 pb-20 pt-6 sm:px-8">
      <div className="mb-6 flex items-center justify-between gap-4 border-b border-paper-rule pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-lapis"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>返回信源目录</span>
        </button>

        <div className="flex items-center gap-3 lg:hidden">
          <label htmlFor="mobile-source-switch" className="sr-only">
            切换信源
          </label>
          <select
            id="mobile-source-switch"
            value={source.id}
            onChange={(e) => {
              const found = NEWS_SOURCES.find((s) => s.id === e.target.value);
              if (found) onSelectSource(found);
            }}
            className="rounded-md border border-paper-rule bg-[#fffdf9] px-3 py-1.5 text-xs text-ink"
          >
            <optgroup label="国内权威信源">
              {domestic.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="国际权威信源">
              {international.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Left Source Switcher Rail */}
        <aside className="hidden lg:col-span-3 lg:block">
          <div className="sticky top-24 space-y-6 pr-2">
            <div>
              <h2 className="mb-2 border-b border-paper-rule pb-1.5 text-xs font-semibold tracking-wider text-ink-faint">
                国内官方与权威
              </h2>
              <ul className="space-y-0.5">
                {domestic.map((s) => {
                  const active = s.id === source.id;
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => onSelectSource(s)}
                        className={`flex w-full cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-left text-sm transition-colors ${
                          active
                            ? 'bg-paper-deep font-semibold text-lapis'
                            : 'text-ink-muted hover:bg-paper-deep/60 hover:text-ink'
                        }`}
                      >
                        <span className="truncate">{s.name}</span>
                        <span className="ml-2 shrink-0 text-[11px] text-ink-faint">
                          {SECTOR_LABEL_MAP[s.sectors[0]]}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <h2 className="mb-2 border-b border-paper-rule pb-1.5 text-xs font-semibold tracking-wider text-ink-faint">
                国际权威与官方
              </h2>
              <ul className="space-y-0.5">
                {international.map((s) => {
                  const active = s.id === source.id;
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => onSelectSource(s)}
                        className={`flex w-full cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-left text-sm transition-colors ${
                          active
                            ? 'bg-paper-deep font-semibold text-lapis'
                            : 'text-ink-muted hover:bg-paper-deep/60 hover:text-ink'
                        }`}
                      >
                        <span className="truncate">{s.name}</span>
                        <span className="ml-2 shrink-0 text-[11px] text-ink-faint">EN</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </aside>

        {/* Main Source Feed Column */}
        <section className="lg:col-span-9">
          <div className="border-b border-ink pb-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div>
                <p className="text-xs text-ink-faint">
                  {source.region === 'domestic' ? '中国国内' : '国际权威'}
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  {source.authorityType}
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  {source.headquarters}
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  {source.language === 'en' ? '英文（支持划词中文翻译）' : '中文'}
                </p>
                <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight text-ink">
                  {source.name}
                </h1>
                <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-ink-muted">
                  {source.description}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadFeed(source, selectedSector, true)}
                  disabled={loading}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-paper-rule bg-[#fffdf9] px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-paper-deep disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>刷新资讯</span>
                </button>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-paper-rule bg-[#fffdf9] px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-paper-deep"
                >
                  <span>访问官网</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>

            {/* Source Sector Filter Tabs */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSectorChange('all')}
                  className={`cursor-pointer whitespace-nowrap rounded px-3 py-1 text-xs font-medium transition-colors ${
                    selectedSector === 'all'
                      ? 'bg-lapis text-white'
                      : 'text-ink-muted hover:bg-paper-deep hover:text-ink'
                  }`}
                >
                  全部
                </button>
                {source.sectors.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => handleSectorChange(sec)}
                    className={`cursor-pointer whitespace-nowrap rounded px-3 py-1 text-xs font-medium transition-colors ${
                      selectedSector === sec
                        ? 'bg-lapis text-white'
                        : 'text-ink-muted hover:bg-paper-deep hover:text-ink'
                    }`}
                  >
                    {SECTOR_LABEL_MAP[sec]}
                  </button>
                ))}
              </div>

              {fetchedAt && !loading && (
                <p className="text-xs text-ink-faint tabular-nums">
                  {modeLabel}
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  更新于 {formatRelativeTime(fetchedAt)}
                </p>
              )}
            </div>
          </div>

          {/* Loading Skeleton */}
          {loading && (
            <div className="divide-y divide-paper-rule" aria-live="polite" aria-busy="true">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div key={idx} className="py-6">
                  <div className="h-3 w-36 rounded bg-paper-deep" />
                  <div className="mt-3 h-6 w-4/5 rounded bg-paper-deep" />
                  <div className="mt-2 h-4 w-full max-w-2xl rounded bg-paper-deep/70" />
                </div>
              ))}
            </div>
          )}

          {/* Error State */}
          {error && !loading && (
            <div className="my-10 border-y border-paper-rule py-10 text-center">
              <p className="font-serif text-lg font-medium text-ink">暂未能获取最新报道</p>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-ink-muted">
                {error}
              </p>
              <div className="mt-5 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void loadFeed(source, selectedSector, true)}
                  className="cursor-pointer rounded-md bg-lapis px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-lapis-hover"
                >
                  重新加载
                </button>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md border border-paper-rule px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-paper-deep"
                >
                  <span>前往 {source.domain}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          )}

          {/* Loaded Feed: Broadsheet Salience Hierarchy */}
          {!loading && !error && articles.length > 0 && (
            <div>
              {leadArticle && (
                <article className="border-b border-paper-rule py-7">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-faint tabular-nums">
                    <span>头条要闻</span>
                    {leadArticle.sector && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{SECTOR_LABEL_MAP[leadArticle.sector]}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(leadArticle.publishedAt)}</span>
                  </div>

                  <h2 className="mt-2.5 max-w-3xl font-serif text-2xl font-bold leading-snug text-ink sm:text-[1.75rem]">
                    <button
                      type="button"
                      onClick={() => onOpenArticle(leadArticle)}
                      className="cursor-pointer text-left transition-colors hover:text-lapis"
                    >
                      {leadArticle.title}
                    </button>
                  </h2>

                  {leadArticle.excerpt && (
                    <p className="mt-3 max-w-[68ch] text-[15px] leading-relaxed text-ink-muted">
                      {leadArticle.excerpt}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-4 text-xs">
                    <button
                      type="button"
                      onClick={() => onOpenArticle(leadArticle)}
                      className="cursor-pointer font-medium text-lapis underline underline-offset-4 hover:text-lapis-hover"
                    >
                      展开阅读与 AI 摘要
                    </button>
                    <BookmarkButton
                      saved={savedArticles.some((s) => s.article.id === leadArticle.id)}
                      onToggle={() => onToggleBookmark(leadArticle)}
                    />
                    <a
                      href={leadArticle.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-ink-faint transition-colors hover:text-ink"
                    >
                      <span>原文</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              )}

              <div className="divide-y divide-paper-rule">
                {restArticles.map((article) => {
                  const isSaved = savedArticles.some((s) => s.article.id === article.id);
                  return (
                    <article key={article.id} className="py-5">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-faint tabular-nums">
                            {article.sector && <span>{SECTOR_LABEL_MAP[article.sector]}</span>}
                            {article.sector && <span aria-hidden="true">·</span>}
                            <span>{formatRelativeTime(article.publishedAt)}</span>
                          </div>
                          <h3 className="mt-1.5 font-serif text-lg font-bold leading-snug text-ink">
                            <button
                              type="button"
                              onClick={() => onOpenArticle(article)}
                              className="cursor-pointer text-left transition-colors hover:text-lapis"
                            >
                              {article.title}
                            </button>
                          </h3>
                          {article.excerpt && (
                            <p className="mt-2 line-clamp-2 max-w-[68ch] text-sm leading-relaxed text-ink-muted">
                              {article.excerpt}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-3 pt-1 text-xs">
                          <BookmarkButton
                            saved={isSaved}
                            onToggle={() => onToggleBookmark(article)}
                          />
                          <a
                            href={article.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`打开原文：${article.title}`}
                            className="inline-flex items-center gap-1 text-ink-faint transition-colors hover:text-ink"
                          >
                            <span>原文</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function BookmarkButton({ saved, onToggle }: { saved: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`inline-flex cursor-pointer items-center gap-1 transition-colors ${
        saved ? 'text-lapis font-medium' : 'text-ink-faint hover:text-ink'
      }`}
    >
      {saved ? (
        <>
          <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>已收藏</span>
        </>
      ) : (
        <>
          <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
          <span>收藏</span>
        </>
      )}
    </button>
  );
}
