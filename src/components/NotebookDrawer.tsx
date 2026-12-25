import { useEffect, useState } from 'react';
import { Download, Trash2, X } from 'lucide-react';
import type { NewsArticle, SavedArticle, SavedVocabItem } from '../types/news';
import { escapeCsvCell, formatRelativeTime } from '../utils/sourceFilter';

interface NotebookDrawerProps {
  open: boolean;
  initialTab: 'vocab' | 'articles';
  vocab: SavedVocabItem[];
  savedArticles: SavedArticle[];
  onClose: () => void;
  onDeleteVocab: (id: string) => void;
  onDeleteArticle: (articleId: string) => void;
  onOpenArticle: (article: NewsArticle) => void;
}

export function NotebookDrawer({
  open,
  initialTab,
  vocab,
  savedArticles,
  onClose,
  onDeleteVocab,
  onDeleteArticle,
  onOpenArticle,
}: NotebookDrawerProps) {
  const [tab, setTab] = useState<'vocab' | 'articles'>(initialTab);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const normalizedQuery = query.trim().toLowerCase();
  const filteredVocab = vocab.filter((item) => {
    if (!normalizedQuery) return true;
    return [item.sourceText, item.translation, item.contextMeaning, item.sourceName]
      .join(' ')
      .toLowerCase()
      .includes(normalizedQuery);
  });

  const filteredArticles = savedArticles.filter((entry) => {
    if (!normalizedQuery) return true;
    return [entry.article.title, entry.article.sourceName, entry.summary?.headlineZh ?? '']
      .join(' ')
      .toLowerCase()
      .includes(normalizedQuery);
  });

  const handleExportCsv = () => {
    const header = ['原词', '音标', '词性', '中文释义', '语境说明', '来源', '收藏时间'];
    const rows = vocab.map((item) =>
      [
        item.sourceText,
        item.phonetic,
        item.partOfSpeech,
        item.translation,
        item.contextMeaning,
        item.sourceName,
        item.savedAt,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    const csv = `\uFEFF${[header.join(','), ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `经纬时讯_生词本_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="生词本与收藏文章"
      data-no-translate="true"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-paper-rule bg-paper shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-paper-rule px-6 py-4">
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setTab('vocab')}
              className={`cursor-pointer border-b-2 pb-1 text-sm font-semibold transition-colors tabular-nums ${
                tab === 'vocab'
                  ? 'border-lapis text-lapis'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              生词本 ({vocab.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('articles')}
              className={`cursor-pointer border-b-2 pb-1 text-sm font-semibold transition-colors tabular-nums ${
                tab === 'articles'
                  ? 'border-lapis text-lapis'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              收藏文章 ({savedArticles.length})
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭抽屉"
            className="cursor-pointer rounded p-1 text-ink-faint transition-colors hover:bg-paper-deep hover:text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-2 border-b border-paper-rule px-6 py-3">
          <label htmlFor="notebook-search" className="sr-only">
            筛选已保存内容
          </label>
          <input
            id="notebook-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tab === 'vocab' ? '检索已收藏词条...' : '检索收藏文章...'}
            className="min-w-0 flex-1 rounded-md border border-paper-rule bg-[#fffdf9] px-3 py-1.5 text-xs text-ink placeholder:text-ink-faint focus:border-lapis focus:outline-none"
          />
          {tab === 'vocab' && vocab.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-paper-rule bg-[#fffdf9] px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-paper-deep"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>导出 CSV</span>
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {tab === 'vocab' && (
            <>
              {filteredVocab.length === 0 ? (
                <div className="py-16 text-center">
                  <p className="font-serif text-base font-medium text-ink">
                    {vocab.length === 0 ? '生词本暂时为空' : '没有匹配的词条'}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                    在新闻列表中或阅读正文时选中任意英文单词或术语，翻译后点击「收藏词条」即可保存在本地浏览器。
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-paper-rule">
                  {filteredVocab.map((item) => (
                    <li key={item.id} className="py-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-serif text-base font-bold text-ink">
                            {item.sourceText}
                          </p>
                          <p className="mt-0.5 text-xs text-ink-faint">
                            {item.phonetic && (
                              <span className="mr-1.5 font-mono">{item.phonetic}</span>
                            )}
                            {item.partOfSpeech && <span>{item.partOfSpeech}</span>}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteVocab(item.id)}
                          aria-label={`删除词条 ${item.sourceText}`}
                          className="cursor-pointer rounded p-1 text-ink-faint transition-colors hover:bg-paper-deep hover:text-cinnabar"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-lapis">
                        {item.translation}
                      </p>
                      {item.contextMeaning && (
                        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                          {item.contextMeaning}
                        </p>
                      )}
                      <p className="mt-1.5 text-[11px] text-ink-faint tabular-nums">
                        {item.sourceName || '手动查词'}
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        {formatRelativeTime(item.savedAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {tab === 'articles' && (
            <>
              {filteredArticles.length === 0 ? (
                <div className="py-16 text-center">
                  <p className="font-serif text-base font-medium text-ink">
                    {savedArticles.length === 0 ? '暂无收藏文章' : '没有匹配的文章'}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                    在信源资讯列表或阅读页点击「收藏」，即可随时在此回看与查阅已生成的中文摘要。
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-paper-rule">
                  {filteredArticles.map((entry) => (
                    <li key={entry.article.id} className="py-4">
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            onOpenArticle(entry.article);
                            onClose();
                          }}
                          className="cursor-pointer text-left font-serif text-sm font-bold leading-snug text-ink transition-colors hover:text-lapis"
                        >
                          {entry.summary?.headlineZh || entry.article.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteArticle(entry.article.id)}
                          aria-label={`移除收藏 ${entry.article.title}`}
                          className="shrink-0 cursor-pointer rounded p-1 text-ink-faint transition-colors hover:bg-paper-deep hover:text-cinnabar"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      {entry.summary?.headlineZh && (
                        <p className="mt-1 line-clamp-1 text-xs text-ink-faint">
                          {entry.article.title}
                        </p>
                      )}
                      <p className="mt-1.5 text-[11px] text-ink-faint tabular-nums">
                        {entry.article.sourceName}
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        {formatRelativeTime(entry.savedAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
