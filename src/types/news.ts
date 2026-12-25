export type NewsRegion = 'domestic' | 'international';

export type NewsSector =
  | 'economy'
  | 'livelihood'
  | 'society'
  | 'tech'
  | 'agriculture'
  | 'energy';

export type SourceLanguage = 'zh' | 'en';

export interface SectorMeta {
  id: NewsSector;
  label: string;
  englishLabel: string;
  description: string;
}

export interface NewsSource {
  id: string;
  name: string;
  englishName: string;
  monogram: string;
  region: NewsRegion;
  authorityType: string;
  domain: string;
  url: string;
  language: SourceLanguage;
  headquarters: string;
  description: string;
  sectors: NewsSector[];
  rssUrls?: string[];
  googleNewsQuery: string;
  featuredRank?: number;
  coverImage?: string;
}

export interface NewsArticle {
  id: string;
  sourceId: string;
  sourceName: string;
  region: NewsRegion;
  language: SourceLanguage;
  title: string;
  url: string;
  excerpt: string;
  publishedAt: string;
  sector?: NewsSector;
  retrievedVia?: 'rss' | 'google_news_rss' | 'gemini_search';
}

export interface ArticleSummary {
  headlineZh: string;
  overview: string;
  keyPoints: string[];
  sectorImpact: string;
  keyTerms: Array<{
    term: string;
    translation: string;
    note: string;
  }>;
  generatedAt: string;
}

export interface WordTranslation {
  sourceText: string;
  translation: string;
  phonetic: string;
  partOfSpeech: string;
  contextMeaning: string;
  relatedTerms: string[];
}

export interface SavedVocabItem extends WordTranslation {
  id: string;
  articleTitle: string;
  sourceName: string;
  savedAt: string;
}

export interface SavedArticle {
  article: NewsArticle;
  summary?: ArticleSummary;
  savedAt: string;
}
