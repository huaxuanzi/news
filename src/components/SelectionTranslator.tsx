import { useCallback, useEffect, useRef, useState } from 'react';
import { Bookmark, BookmarkCheck, Languages, Loader2, X } from 'lucide-react';
import { translateSelectedText } from '../services/newsApi';
import type { SavedVocabItem, WordTranslation } from '../types/news';
import { normalizeSelectedTerm } from '../utils/sourceFilter';
import { loadCachedTranslation, saveCachedTranslation } from '../utils/storage';

interface SelectionTranslatorProps {
  autoTranslate: boolean;
  articleTitle?: string;
  sourceName?: string;
  savedVocab: SavedVocabItem[];
  onSaveVocab: (item: WordTranslation, articleTitle: string, sourceName: string) => void;
  externalLookup?: { term: string; context?: string; nonce: number } | null;
}

interface FloatingState {
  term: string;
  context: string;
  x: number;
  y: number;
  expanded: boolean;
  loading: boolean;
  error: string | null;
  result: WordTranslation | null;
}

export function SelectionTranslator({
  autoTranslate,
  articleTitle = '',
  sourceName = '',
  savedVocab,
  onSaveVocab,
  externalLookup,
}: SelectionTranslatorProps) {
  const [floating, setFloating] = useState<FloatingState | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const activeRequestRef = useRef(0);

  const runTranslation = useCallback(async (term: string, context: string) => {
    const reqId = ++activeRequestRef.current;
    const cached = loadCachedTranslation(term);
    if (cached) {
      setFloating((prev) =>
        prev
          ? { ...prev, expanded: true, loading: false, error: null, result: cached }
          : null
      );
      return;
    }

    setFloating((prev) =>
      prev ? { ...prev, expanded: true, loading: true, error: null, result: null } : null
    );

    try {
      const data = await translateSelectedText({ text: term, context });
      if (activeRequestRef.current !== reqId) return;
      saveCachedTranslation(term, data);
      setFloating((prev) =>
        prev ? { ...prev, expanded: true, loading: false, error: null, result: data } : null
      );
    } catch (err) {
      if (activeRequestRef.current !== reqId) return;
      const msg = err instanceof Error ? err.message : '翻译请求失败，请重试。';
      setFloating((prev) =>
        prev ? { ...prev, expanded: true, loading: false, error: msg } : null
      );
    }
  }, []);

  useEffect(() => {
    if (!externalLookup?.term) return;
    const clean = normalizeSelectedTerm(externalLookup.term);
    if (!clean) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setFloating({
      term: clean,
      context: externalLookup.context ?? articleTitle,
      x: Math.max(16, Math.min(vw - 360, vw / 2 - 170)),
      y: Math.max(80, Math.min(vh - 300, 180)),
      expanded: true,
      loading: true,
      error: null,
      result: null,
    });
    void runTranslation(clean, externalLookup.context ?? articleTitle);
  }, [externalLookup, articleTitle, runTranslation]);

  useEffect(() => {
    function handleSelectionEnd(event: MouseEvent | KeyboardEvent) {
      if (popoverRef.current && event.target instanceof Node && popoverRef.current.contains(event.target)) {
        return;
      }

      // Allow browser selection state to settle
      window.setTimeout(() => {
        const selection = window.getSelection();
        if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
          return;
        }

        const anchorNode = selection.anchorNode;
        if (!anchorNode) return;
        const containerEl =
          anchorNode.nodeType === Node.ELEMENT_NODE
            ? (anchorNode as Element)
            : anchorNode.parentElement;

        if (!containerEl || containerEl.closest('[data-no-translate="true"]')) {
          return;
        }

        const rawText = selection.toString();
        const term = normalizeSelectedTerm(rawText);
        if (!term || term.length < 1) return;

        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;

        const contextText = (containerEl.textContent ?? '').trim().slice(0, 400);
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const panelWidth = autoTranslate ? 340 : 148;
        const x = Math.max(12, Math.min(vw - panelWidth - 16, rect.left + rect.width / 2 - panelWidth / 2));
        const preferAbove = rect.top > 240;
        const y = preferAbove
          ? Math.max(76, rect.top - (autoTranslate ? 210 : 48))
          : Math.min(vh - 140, rect.bottom + 10);

        setFloating({
          term,
          context: contextText,
          x,
          y,
          expanded: autoTranslate,
          loading: autoTranslate,
          error: null,
          result: null,
        });

        if (autoTranslate) {
          void runTranslation(term, contextText);
        }
      }, 20);
    }

    function handleMouseDown(event: MouseEvent) {
      if (popoverRef.current && event.target instanceof Node && popoverRef.current.contains(event.target)) {
        return;
      }
      if (floating && !popoverRef.current?.contains(event.target as Node)) {
        setFloating(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setFloating(null);
      }
    }

    document.addEventListener('mouseup', handleSelectionEnd);
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mouseup', handleSelectionEnd);
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [autoTranslate, floating, runTranslation]);

  if (!floating) return null;

  const isSaved = savedVocab.some(
    (item) => item.sourceText.toLowerCase() === (floating.result?.sourceText ?? floating.term).toLowerCase()
  );

  return (
    <div
      ref={popoverRef}
      data-no-translate="true"
      role="dialog"
      aria-label="划词中文翻译"
      style={{ left: `${floating.x}px`, top: `${floating.y}px` }}
      className="fixed z-50 rounded-md border border-paper-rule bg-[#fffdf9] shadow-lg transition-opacity duration-150"
    >
      {!floating.expanded ? (
        <button
          type="button"
          onClick={() => void runTranslation(floating.term, floating.context)}
          className="flex cursor-pointer items-center gap-2 whitespace-nowrap px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-paper-deep hover:text-lapis"
        >
          <Languages className="h-3.5 w-3.5 text-lapis" aria-hidden="true" />
          <span>翻译为中文</span>
        </button>
      ) : (
        <div className="w-[332px] max-w-[calc(100vw-24px)] p-4">
          <div className="flex items-start justify-between gap-3 border-b border-paper-rule pb-2.5">
            <div className="min-w-0">
              <p className="truncate font-serif text-base font-semibold text-ink">
                {floating.result?.sourceText || floating.term}
              </p>
              {floating.result && (floating.result.phonetic || floating.result.partOfSpeech) && (
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                  {floating.result.phonetic && (
                    <span className="font-mono">{floating.result.phonetic}</span>
                  )}
                  {floating.result.phonetic && floating.result.partOfSpeech && (
                    <span aria-hidden="true">·</span>
                  )}
                  {floating.result.partOfSpeech && <span>{floating.result.partOfSpeech}</span>}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setFloating(null)}
              aria-label="关闭翻译浮窗"
              className="cursor-pointer rounded p-1 text-ink-faint transition-colors hover:bg-paper-deep hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="pt-3">
            {floating.loading && (
              <div className="flex items-center gap-2 py-4 text-xs text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin text-lapis" aria-hidden="true" />
                <span>正在检索中文释义...</span>
              </div>
            )}

            {floating.error && !floating.loading && (
              <div className="space-y-2 py-2">
                <p className="text-xs leading-relaxed text-cinnabar">{floating.error}</p>
                <button
                  type="button"
                  onClick={() => void runTranslation(floating.term, floating.context)}
                  className="cursor-pointer text-xs font-medium text-lapis underline underline-offset-4"
                >
                  重试翻译
                </button>
              </div>
            )}

            {floating.result && !floating.loading && (
              <div className="space-y-2.5">
                <p className="font-serif text-lg font-semibold leading-snug text-lapis">
                  {floating.result.translation}
                </p>
                {floating.result.contextMeaning && (
                  <p className="text-xs leading-relaxed text-ink-muted">
                    {floating.result.contextMeaning}
                  </p>
                )}
                {floating.result.relatedTerms && floating.result.relatedTerms.length > 0 && (
                  <p className="text-xs text-ink-faint">
                    常见搭配：{floating.result.relatedTerms.join(' · ')}
                  </p>
                )}

                <div className="flex items-center justify-between border-t border-paper-rule/70 pt-2.5">
                  <span className="text-[11px] text-ink-faint">由 Gemini 翻译</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!floating.result || isSaved) return;
                      onSaveVocab(floating.result, articleTitle, sourceName);
                    }}
                    disabled={isSaved}
                    className={`flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      isSaved
                        ? 'cursor-default text-ink-muted'
                        : 'bg-paper-deep text-ink hover:bg-lapis hover:text-white'
                    }`}
                  >
                    {isSaved ? (
                      <>
                        <BookmarkCheck className="h-3.5 w-3.5 text-lapis" aria-hidden="true" />
                        <span>已收至生词本</span>
                      </>
                    ) : (
                      <>
                        <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>收藏词条</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
