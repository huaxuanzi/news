import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countSourcesBySector,
  escapeCsvCell,
  filterSources,
  formatRelativeTime,
  normalizeSelectedTerm,
} from './sourceFilter';
import { NEWS_SOURCES } from '../data/sources';

test('filterSources filters by region, sector, and search query', () => {
  const domesticEnergy = filterSources(NEWS_SOURCES, {
    region: 'domestic',
    sector: 'energy',
    query: '',
  });
  assert.ok(domesticEnergy.length >= 3);
  assert.ok(domesticEnergy.every((s) => s.region === 'domestic' && s.sectors.includes('energy')));

  const reutersSearch = filterSources(NEWS_SOURCES, {
    region: 'all',
    sector: 'all',
    query: 'reuters',
  });
  assert.equal(reutersSearch.length, 1);
  assert.equal(reutersSearch[0].id, 'reuters');
});

test('countSourcesBySector counts all six required sectors', () => {
  const counts = countSourcesBySector(NEWS_SOURCES, 'all');
  assert.ok(counts.economy > 0);
  assert.ok(counts.livelihood > 0);
  assert.ok(counts.society > 0);
  assert.ok(counts.tech > 0);
  assert.ok(counts.agriculture > 0);
  assert.ok(counts.energy > 0);
});

test('formatRelativeTime produces readable Chinese relative labels', () => {
  const now = Date.UTC(2026, 11, 24, 12, 0, 0);
  assert.equal(formatRelativeTime(new Date(now - 20_000).toISOString(), now), '刚刚');
  assert.equal(formatRelativeTime(new Date(now - 15 * 60_000).toISOString(), now), '15 分钟前');
  assert.equal(formatRelativeTime(new Date(now - 3 * 3600_000).toISOString(), now), '3 小时前');
  assert.equal(formatRelativeTime(new Date(now - 2 * 86400_000).toISOString(), now), '2 天前');
});

test('normalizeSelectedTerm trims surrounding punctuation and whitespace', () => {
  assert.equal(normalizeSelectedTerm('  "monetary policy,"  '), 'monetary policy');
  assert.equal(normalizeSelectedTerm('《新质生产力》'), '新质生产力');
});

test('escapeCsvCell quotes commas and double quotes', () => {
  assert.equal(escapeCsvCell('simple'), 'simple');
  assert.equal(escapeCsvCell('a, "b"'), '"a, ""b"""');
});
