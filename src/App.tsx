import { useCallback, useEffect, useState } from 'react';
import { ArticleReaderView } from './components/ArticleReaderView';
import { NotebookDrawer } from './components/NotebookDrawer';
import { SelectionTranslator } from './components/SelectionTranslator';
import { SourceDirectory } from './components/SourceDirectory';
import { SourceFeedView } from './components/SourceFeedView';
import { type NavSection, TopBar } from './components/TopBar';
import { getSourceById } from './data/sources';
import type {
  ArticleSummary,
  NewsArticle,
  NewsRegion,
  NewsSector,
  NewsSource,
  SavedArticle,
  SavedVocabItem,
  WordTranslation,
} from './types/news';
import {
  loadPrefs,
  loadSavedArticles,
  loadVocab,
  savePrefs,
  saveSavedArticles,
  saveVocab,
} from './utils/storage';

type ViewMode = 'directory' | 'source' | 'article';

export default function App() {
  const [view, setView] = useState<ViewMode>('directory');
  const [regionFilter, setRegionFilter] = useState<'all' | NewsRegion>('all');
  const [sectorFilter, setSectorFilter] = useState<'all' | NewsSector>('all');
  const [activeSource, setActiveSource] = useState<NewsSource | null>(null);
  const [activeArticle, setActiveArticle] = useState<NewsArticle | null>(null);

  const [vocab, setVocab] = useState<SavedVocabItem[]>(() => loadVocab());
  const [savedArticles, setSavedArticles] = useState<SavedArticle[]>(() => loadSavedArticles());
  const [autoTranslate, setAutoTranslate] = useState<boolean>(() => loadPrefs().autoTranslateOnSelect);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'vocab' | 'articles'>('vocab');
  const [externalLookup, setExternalLookup] = useState<{
    term: string;
    context?: string;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    saveVocab(vocab);
  }, [vocab]);

  useEffect(() => {
    saveSavedArticles(savedArticles);
  }, [savedArticles]);

  useEffect(() => {
    savePrefs({ autoTranslateOnSelect: autoTranslate });
  }, [autoTranslate]);

  const handleNavigate = useCallback((section: NavSection) => {
    if (section === 'bookmarks') {
      setDrawerTab('articles');
      setDrawerOpen(true);
      return;
    }

    setView('directory');
    setActiveArticle(null);
    if (section === 'directory') {
      setRegionFilter('all');
    } else if (section === 'domestic') {
      setRegionFilter('domestic');
    } else if (section === 'international') {
      setRegionFilter('international');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectSource = useCallback((source: NewsSource) => {
    setActiveSource(source);
    setActiveArticle(null);
    setView('source');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenArticle = useCallback((article: NewsArticle) => {
    setActiveArticle(article);
    const matched = getSourceById(article.sourceId);
    if (matched) setActiveSource(matched);
    setView('article');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleToggleBookmark = useCallback((article: NewsArticle, summary?: ArticleSummary) => {
    setSavedArticles((prev) => {
      const exists = prev.some((item) => item.article.id === article.id);
      if (exists) {
        return prev.filter((item) => item.article.id !== article.id);
      }
      return [
        { article, summary, savedAt: new Date().toISOString() },
        ...prev,
      ];
    });
  }, []);

  const handleSaveVocab = useCallback(
    (item: WordTranslation, articleTitle: string, sourceName: string) => {
      setVocab((prev) => {
        if (prev.some((v) => v.sourceText.toLowerCase() === item.sourceText.toLowerCase())) {
          return prev;
        }
        return [
          {
            ...item,
            id: `voc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            articleTitle,
            sourceName,
            savedAt: new Date().toISOString(),
          },
          ...prev,
        ];
      });
    },
    []
  );

  const handleLookupTerm = useCallback((term: string, context?: string) => {
    setExternalLookup({ term, context, nonce: Date.now() });
  }, []);

  const activeNavSection: NavSection =
    drawerOpen && drawerTab === 'articles'
      ? 'bookmarks'
      : view === 'directory' && regionFilter === 'domestic'
        ? 'domestic'
        : view === 'directory' && regionFilter === 'international'
          ? 'international'
          : 'directory';

  return (
    <div className="min-h-screen bg-paper text-ink">
      <TopBar
        activeSection={activeNavSection}
        vocabCount={vocab.length}
        onNavigate={handleNavigate}
        onOpenVocab={() => {
          setDrawerTab('vocab');
          setDrawerOpen(true);
        }}
      />

      {view === 'directory' && (
        <SourceDirectory
          regionFilter={regionFilter}
          sectorFilter={sectorFilter}
          onChangeRegion={setRegionFilter}
          onChangeSector={setSectorFilter}
          onSelectSource={handleSelectSource}
        />
      )}

      {view === 'source' && activeSource && (
        <SourceFeedView
          source={activeSource}
          savedArticles={savedArticles}
          onBack={() => {
            setView('directory');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onSelectSource={handleSelectSource}
          onOpenArticle={handleOpenArticle}
          onToggleBookmark={(article) => handleToggleBookmark(article)}
        />
      )}

      {view === 'article' && activeArticle && (
        <ArticleReaderView
          article={activeArticle}
          isBookmarked={savedArticles.some((s) => s.article.id === activeArticle.id)}
          autoTranslate={autoTranslate}
          savedVocab={vocab}
          onBack={() => {
            if (activeSource) {
              setView('source');
            } else {
              setView('directory');
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onToggleBookmark={handleToggleBookmark}
          onToggleAutoTranslate={() => setAutoTranslate((prev) => !prev)}
          onLookupTerm={handleLookupTerm}
        />
      )}

      <footer className="border-t border-paper-rule bg-paper-deep/40">
        <div className="mx-auto flex max-w-[1320px] flex-col items-start justify-between gap-3 px-5 py-8 text-xs text-ink-faint sm:flex-row sm:items-center sm:px-8">
          <p>经纬时讯 · 汇集国内外官方与权威新闻信源</p>
          <p>生词本与文章收藏仅保存于当前浏览器本地 · 划词翻译与文章摘要由 Gemini 提供</p>
        </div>
      </footer>

      <SelectionTranslator
        autoTranslate={autoTranslate}
        articleTitle={activeArticle?.title}
        sourceName={activeArticle?.sourceName ?? activeSource?.name}
        savedVocab={vocab}
        onSaveVocab={handleSaveVocab}
        externalLookup={externalLookup}
      />

      <NotebookDrawer
        open={drawerOpen}
        initialTab={drawerTab}
        vocab={vocab}
        savedArticles={savedArticles}
        onClose={() => setDrawerOpen(false)}
        onDeleteVocab={(id) => setVocab((prev) => prev.filter((item) => item.id !== id))}
        onDeleteArticle={(articleId) =>
          setSavedArticles((prev) => prev.filter((entry) => entry.article.id !== articleId))
        }
        onOpenArticle={handleOpenArticle}
      />
    </div>
  );
}
