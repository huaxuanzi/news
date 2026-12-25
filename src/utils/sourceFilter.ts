import type { NewsRegion, NewsSector, NewsSource } from '../types/news';

export interface SourceFilterOptions {
  region: 'all' | NewsRegion;
  sector: 'all' | NewsSector;
  query: string;
}

export function filterSources(sources: NewsSource[], options: SourceFilterOptions): NewsSource[] {
  const normalizedQuery = options.query.trim().toLowerCase();

  return sources.filter((source) => {
    if (options.region !== 'all' && source.region !== options.region) {
      return false;
    }
    if (options.sector !== 'all' && !source.sectors.includes(options.sector)) {
      return false;
    }
    if (normalizedQuery) {
      const haystack = [
        source.name,
        source.englishName,
        source.domain,
        source.authorityType,
        source.description,
        source.headquarters,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }
    return true;
  });
}

export function countSourcesBySector(sources: NewsSource[], region: 'all' | NewsRegion = 'all'): Record<NewsSector, number> {
  const counts: Record<NewsSector, number> = {
    economy: 0,
    livelihood: 0,
    society: 0,
    tech: 0,
    agriculture: 0,
    energy: 0,
  };

  for (const source of sources) {
    if (region !== 'all' && source.region !== region) continue;
    for (const sector of source.sectors) {
      counts[sector] += 1;
    }
  }
  return counts;
}

export function formatRelativeTime(isoDate: string, nowMs = Date.now()): string {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小时前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} 天前`;

  const date = new Date(ts);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatAbsoluteDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hour}:${min}`;
}

export function normalizeSelectedTerm(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').replace(/^[\s.,;:!?"'()\[\]（）“”‘’，。；：！？《》、]+|[\s.,;:!?"'()\[\]（）“”‘’，。；：！？《》、]+$/g, '');
  if (!cleaned) return '';
  if (cleaned.length > 140) return cleaned.slice(0, 140);
  return cleaned;
}

export function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
