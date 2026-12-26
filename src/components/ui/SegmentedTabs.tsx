export interface TabItem<T extends string> {
  id: T;
  label: string;
  shortLabel?: string;
  count?: number;
}

export interface SegmentedTabsProps<T extends string> {
  tabs: Array<TabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  layout?: 'scroll' | 'grid';
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentedTabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel,
  layout = 'scroll',
  size = 'md',
  className = '',
}: SegmentedTabsProps<T>) {
  const containerClasses =
    layout === 'grid'
      ? `grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 w-full sm:w-auto`
      : 'flex flex-nowrap overflow-x-auto no-scrollbar max-w-full items-center gap-gutter-xs p-gutter-xs';

  const padClasses =
    size === 'sm'
      ? 'px-gutter-sm py-gutter-xs text-label-sm'
      : layout === 'grid'
      ? 'min-w-0 px-1.5 sm:px-gutter-md py-gutter-xs text-[12px] sm:text-label-md'
      : 'px-gutter-md py-gutter-xs text-label-md';

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`bg-light-surface-container rounded border border-light-outline-variant ${containerClasses} ${className}`}
    >
      {tabs.map((tab) => {
        const active = value === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`${padClasses} rounded-sm font-label whitespace-nowrap transition-colors duration-120 ease-out tabular-nums ${
              layout === 'scroll' ? 'shrink-0' : ''
            } ${
              active
                ? 'bg-light-surface text-light-on-surface shadow-xs'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            {tab.shortLabel ? (
              <>
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </>
            ) : (
              tab.label
            )}
            {tab.count !== undefined ? ` (${tab.count})` : ''}
          </button>
        );
      })}
    </div>
  );
}
