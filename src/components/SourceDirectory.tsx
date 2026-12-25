import { useMemo, useState } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { EDITORIAL_IMAGES, NEWS_SOURCES, SECTOR_LABEL_MAP, SECTORS } from '../data/sources';
import type { NewsRegion, NewsSector, NewsSource } from '../types/news';
import { countSourcesBySector, filterSources } from '../utils/sourceFilter';

interface SourceDirectoryProps {
  regionFilter: 'all' | NewsRegion;
  sectorFilter: 'all' | NewsSector;
  onChangeRegion: (region: 'all' | NewsRegion) => void;
  onChangeSector: (sector: 'all' | NewsSector) => void;
  onSelectSource: (source: NewsSource) => void;
}

export function SourceDirectory({
  regionFilter,
  sectorFilter,
  onChangeRegion,
  onChangeSector,
  onSelectSource,
}: SourceDirectoryProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredSources = useMemo(
    () =>
      filterSources(NEWS_SOURCES, {
        region: regionFilter,
        sector: sectorFilter,
        query: searchQuery,
      }),
    [regionFilter, sectorFilter, searchQuery]
  );

  const sectorCounts = useMemo(
    () => countSourcesBySector(NEWS_SOURCES, regionFilter),
    [regionFilter]
  );

  const domesticSources = filteredSources.filter((s) => s.region === 'domestic');
  const internationalSources = filteredSources.filter((s) => s.region === 'international');

  const spotlightSectors: Array<{
    sector: NewsSector;
    title: string;
    subtitle: string;
    image: string;
    alt: string;
  }> = [
    {
      sector: 'economy',
      title: '宏观经济与贸易',
      subtitle: '财政政策 · 国际金融 · 物价与产业运行',
      image: EDITORIAL_IMAGES.economy,
      alt: '清晨雾霭中的金融中心建筑群',
    },
    {
      sector: 'energy',
      title: '科技攻关与能源转型',
      subtitle: '新能源装机 · 电力系统 · 科研创新',
      image: EDITORIAL_IMAGES.energyTech,
      alt: '海上风力发电与光伏矩阵航拍视图',
    },
    {
      sector: 'agriculture',
      title: '农业粮食与民生保障',
      subtitle: '粮食安全 · 乡村振兴 · 社会治理',
      image: EDITORIAL_IMAGES.agriculture,
      alt: '晨光中的现代灌溉农田与平原',
    },
  ];

  const todayDisplay = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(new Date());

  return (
    <main className="mx-auto max-w-[1320px] px-5 pb-20 pt-8 sm:px-8">
      {/* Editorial Hero Split */}
      <section className="grid grid-cols-1 items-stretch gap-8 border-b border-paper-rule pb-7 lg:grid-cols-12">
        <div className="flex flex-col justify-between lg:col-span-7">
          <div>
            <p className="text-xs tracking-wider text-ink-faint tabular-nums">
              {todayDisplay}
              <span className="mx-2" aria-hidden="true">
                ·
              </span>
              权威新闻信源总目
            </p>
            <h1 className="mt-4 max-w-2xl font-serif text-[clamp(2.1rem,3.6vw,3.35rem)] font-bold leading-[1.18] tracking-tight text-ink [text-wrap:balance]">
              直达国内外官方与权威新闻源
            </h1>
            <p className="mt-4 max-w-[58ch] text-[15px] leading-[1.75] text-ink-muted">
              按机构与行业板块收录中国国务院部委、国家级通讯社及国际权威组织与媒体。点击任一信源即可拉取最新资讯，在阅读页选中任意词句可即时译为中文，并可调用
              Gemini 生成结构化中文摘要。
            </p>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-6 border-t border-paper-rule pt-5 sm:grid-cols-4">
            <div>
              <p className="font-mono text-2xl font-medium text-ink tabular-nums">
                {NEWS_SOURCES.filter((s) => s.region === 'domestic').length}
              </p>
              <p className="mt-0.5 text-xs text-ink-faint">国内官方与权威源</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-medium text-ink tabular-nums">
                {NEWS_SOURCES.filter((s) => s.region === 'international').length}
              </p>
              <p className="mt-0.5 text-xs text-ink-faint">国际机构与通讯社</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-medium text-ink tabular-nums">6</p>
              <p className="mt-0.5 text-xs text-ink-faint">核心行业板块覆盖</p>
            </div>
            <div>
              <p className="font-serif text-lg font-semibold leading-8 text-lapis">划词即译</p>
              <p className="mt-0.5 text-xs text-ink-faint">选中外文词句查中文</p>
            </div>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-sm bg-paper-deep lg:col-span-5 lg:min-h-[300px]">
          <img
            src={EDITORIAL_IMAGES.heroBroadsheet}
            alt="晨光下的国际报纸与阅览桌面"
            referrerPolicy="no-referrer"
            className="h-64 w-full object-cover lg:h-full"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-5 pb-4 pt-16"
          >
            <p className="text-xs font-medium text-white">
              经济 · 民生 · 社会 · 科技 · 农业 · 能源
            </p>
          </div>
        </div>
      </section>

      {/* Filter Toolbar */}
      <section
        aria-label="信源筛选栏"
        className="flex flex-col gap-4 border-b border-paper-rule py-4 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeSector('all')}
            className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              sectorFilter === 'all'
                ? 'bg-lapis text-white'
                : 'text-ink-muted hover:bg-paper-deep hover:text-ink'
            }`}
          >
            全部板块 ({NEWS_SOURCES.filter((s) => regionFilter === 'all' || s.region === regionFilter).length})
          </button>
          {SECTORS.map((sec) => {
            const active = sectorFilter === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => onChangeSector(sec.id)}
                className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                  active
                    ? 'bg-lapis text-white'
                    : 'text-ink-muted hover:bg-paper-deep hover:text-ink'
                }`}
              >
                {sec.label} ({sectorCounts[sec.id]})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center rounded-md bg-paper-deep p-0.5" role="group" aria-label="地区筛选">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'domestic', label: '国内' },
                { id: 'international', label: '国际' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeRegion(opt.id)}
                className={`cursor-pointer whitespace-nowrap shrink-0 rounded px-3 py-1 text-xs font-medium transition-colors ${
                  regionFilter === opt.id
                    ? 'bg-paper text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[210px] flex-1 sm:flex-none">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint"
              aria-hidden="true"
            />
            <label htmlFor="source-search" className="sr-only">
              检索新闻信源
            </label>
            <input
              id="source-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="检索机构、域名或职能..."
              className="w-full rounded-md border border-paper-rule bg-[#fffdf9] py-1.5 pl-8 pr-8 text-xs text-ink placeholder:text-ink-faint focus:border-lapis focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="清除搜索"
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-ink-faint hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Domestic Sources Section */}
      {domesticSources.length > 0 && (
        <section className="pt-10" aria-labelledby="domestic-heading">
          <div className="mb-6 flex items-baseline justify-between border-b border-ink pb-2.5">
            <h2 id="domestic-heading" className="font-serif text-xl font-bold text-ink">
              01. 中国国内官方与权威信源
            </h2>
            <span className="text-xs text-ink-faint tabular-nums">
              共 {domesticSources.length} 个来源
            </span>
          </div>

          <div className="grid grid-cols-1 gap-x-8 gap-y-0 md:grid-cols-2 lg:grid-cols-3">
            {domesticSources.map((source) => (
              <SourceIndexRow key={source.id} source={source} onSelect={onSelectSource} />
            ))}
          </div>
        </section>
      )}

      {/* Editorial Sector Focus Strip */}
      {sectorFilter === 'all' && !searchQuery && (
        <section className="my-12 border-y border-paper-rule py-8" aria-label="重点行业专题入口">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {spotlightSectors.map((card) => (
              <button
                key={card.sector}
                type="button"
                onClick={() => onChangeSector(card.sector)}
                className="group relative aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-sm bg-paper-deep text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lapis"
              >
                <img
                  src={card.image}
                  alt={card.alt}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 p-5">
                  <p className="font-serif text-lg font-bold text-white">{card.title}</p>
                  <p className="mt-1 text-xs text-white/85">{card.subtitle}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* International Sources Section */}
      {internationalSources.length > 0 && (
        <section className="pt-8" aria-labelledby="international-heading">
          <div className="mb-6 flex items-baseline justify-between border-b border-ink pb-2.5">
            <h2 id="international-heading" className="font-serif text-xl font-bold text-ink">
              02. 国际权威与官方信源
            </h2>
            <span className="text-xs text-ink-faint tabular-nums">
              共 {internationalSources.length} 个来源 · 支持划词英译中
            </span>
          </div>

          <div className="grid grid-cols-1 gap-x-8 gap-y-0 md:grid-cols-2 lg:grid-cols-3">
            {internationalSources.map((source) => (
              <SourceIndexRow key={source.id} source={source} onSelect={onSelectSource} />
            ))}
          </div>
        </section>
      )}

      {/* Empty Search State */}
      {filteredSources.length === 0 && (
        <div className="my-16 text-center">
          <p className="font-serif text-lg font-medium text-ink">未找到符合条件的权威信源</p>
          <p className="mt-2 text-sm text-ink-muted">请尝试切换行业板块、地区筛选或清空搜索关键词。</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              onChangeRegion('all');
              onChangeSector('all');
            }}
            className="mt-5 cursor-pointer rounded-md bg-lapis px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-lapis-hover"
          >
            重置筛选条件
          </button>
        </div>
      )}
    </main>
  );
}

function SourceIndexRow({
  source,
  onSelect,
}: {
  source: NewsSource;
  onSelect: (source: NewsSource) => void;
}) {
  const sectorLine = source.sectors.map((id) => SECTOR_LABEL_MAP[id]).join(' · ');

  return (
    <button
      type="button"
      onClick={() => onSelect(source)}
      className="group flex cursor-pointer flex-col justify-between border-b border-paper-rule py-5 text-left transition-colors hover:bg-paper-deep/55 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-lapis sm:px-3"
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-paper-deep font-serif text-sm font-bold text-lapis transition-colors group-hover:bg-lapis group-hover:text-white"
            >
              {source.monogram}
            </span>
            <div className="min-w-0">
              <h3 className="truncate font-serif text-base font-bold text-ink transition-colors group-hover:text-lapis">
                {source.name}
              </h3>
              <p className="truncate text-xs text-ink-faint">
                {source.authorityType}
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                {source.headquarters}
              </p>
            </div>
          </div>
          <ArrowUpRight
            aria-hidden="true"
            className="mt-1 h-4 w-4 shrink-0 text-ink-faint transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-lapis"
          />
        </div>

        <p className="mt-3 line-clamp-2 text-[13px] leading-relaxed text-ink-muted">
          {source.description}
        </p>
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2 text-xs text-ink-faint">
        <span className="truncate">{sectorLine}</span>
        <span className="shrink-0 font-mono text-[11px] text-ink-faint/90">{source.domain}</span>
      </div>
    </button>
  );
}
