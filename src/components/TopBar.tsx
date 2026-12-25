import type { NewsRegion } from '../types/news';

export type NavSection = 'directory' | 'domestic' | 'international' | 'bookmarks';

interface TopBarProps {
  activeSection: NavSection;
  vocabCount: number;
  onNavigate: (section: NavSection) => void;
  onOpenVocab: () => void;
}

export function TopBar({ activeSection, vocabCount, onNavigate, onOpenVocab }: TopBarProps) {
  const navItems: Array<{ id: NavSection; label: string; region?: NewsRegion }> = [
    { id: 'directory', label: '信源目录' },
    { id: 'domestic', label: '国内权威' },
    { id: 'international', label: '国际权威' },
    { id: 'bookmarks', label: '收藏文章' },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-paper-rule bg-paper/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-8 px-5 sm:px-8">
        <button
          type="button"
          onClick={() => onNavigate('directory')}
          className="cursor-pointer whitespace-nowrap shrink-0 font-serif text-xl font-bold tracking-tight text-ink transition-colors hover:text-lapis focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lapis"
        >
          经纬时讯
        </button>

        <nav aria-label="主导航" className="hidden items-center gap-7 md:flex">
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative cursor-pointer whitespace-nowrap shrink-0 py-1 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lapis ${
                  isActive ? 'text-lapis' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-lapis"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={onOpenVocab}
            className="cursor-pointer whitespace-nowrap shrink-0 rounded-md bg-lapis px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-lapis-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lapis tabular-nums"
          >
            {vocabCount > 0 ? `生词本 (${vocabCount})` : '生词本'}
          </button>
        </div>
      </div>

      {/* Mobile concise nav row kept compact to stay well under mobile sticky budget */}
      <nav
        aria-label="移动端导航"
        className="flex items-center gap-5 overflow-x-auto border-t border-paper-rule/70 px-5 py-2 md:hidden"
      >
        {navItems.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`cursor-pointer whitespace-nowrap shrink-0 text-xs font-medium transition-colors ${
                isActive ? 'text-lapis underline underline-offset-4' : 'text-ink-muted'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
