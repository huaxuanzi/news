import type { ArticleSummary, SavedArticle, SavedVocabItem, WordTranslation } from '../types/news';

const VOCAB_KEY = 'jingwei_vocab_v1';
const SAVED_ARTICLES_KEY = 'jingwei_saved_articles_v1';
const SUMMARY_CACHE_KEY = 'jingwei_summary_cache_v1';
const TRANSLATION_CACHE_KEY = 'jingwei_translation_cache_v1';
const PREFS_KEY = 'jingwei_prefs_v1';

export interface UserPrefs {
  autoTranslateOnSelect: boolean;
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadVocab(): SavedVocabItem[] {
  return safeRead<SavedVocabItem[]>(VOCAB_KEY, []);
}

export function saveVocab(items: SavedVocabItem[]): void {
  safeWrite(VOCAB_KEY, items);
}

export function loadSavedArticles(): SavedArticle[] {
  return safeRead<SavedArticle[]>(SAVED_ARTICLES_KEY, []);
}

export function saveSavedArticles(items: SavedArticle[]): void {
  safeWrite(SAVED_ARTICLES_KEY, items);
}

export function loadCachedSummary(articleId: string): ArticleSummary | undefined {
  const map = safeRead<Record<string, ArticleSummary>>(SUMMARY_CACHE_KEY, {});
  return map[articleId];
}

export function saveCachedSummary(articleId: string, summary: ArticleSummary): void {
  const map = safeRead<Record<string, ArticleSummary>>(SUMMARY_CACHE_KEY, {});
  map[articleId] = summary;
  const entries = Object.entries(map);
  if (entries.length > 40) {
    entries.splice(0, entries.length - 40);
  }
  safeWrite(SUMMARY_CACHE_KEY, Object.fromEntries(entries));
}

export function loadCachedTranslation(term: string): WordTranslation | undefined {
  const map = safeRead<Record<string, WordTranslation>>(TRANSLATION_CACHE_KEY, {});
  return map[term.toLowerCase()];
}

export function saveCachedTranslation(term: string, translation: WordTranslation): void {
  const map = safeRead<Record<string, WordTranslation>>(TRANSLATION_CACHE_KEY, {});
  map[term.toLowerCase()] = translation;
  const entries = Object.entries(map);
  if (entries.length > 150) {
    entries.splice(0, entries.length - 150);
  }
  safeWrite(TRANSLATION_CACHE_KEY, Object.fromEntries(entries));
}

export function loadPrefs(): UserPrefs {
  return safeRead<UserPrefs>(PREFS_KEY, { autoTranslateOnSelect: false });
}

export function savePrefs(prefs: UserPrefs): void {
  safeWrite(PREFS_KEY, prefs);
}
