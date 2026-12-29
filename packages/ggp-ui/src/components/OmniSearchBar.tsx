import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  prefetchOmniSearchIndex,
  useOmniSearch,
  type OmniSearchItem,
  type SearchCategory
} from '../search/useOmniSearch.js';
import { PlayerStatusDot } from './PlayerStatusDot.js';

export interface OmniSearchBarProps {
  variant?: 'header' | 'hero';
  compact?: boolean;
  placeholder?: string;
  onNavigate?: (href: string) => boolean;
  inputRefCallback?: (el: HTMLInputElement | null) => void;
  mobileTriggerRefCallback?: (el: HTMLButtonElement | null) => void;
}

type FilterKey = 'all' | SearchCategory;

const FILTER_OPTIONS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'rulesets', label: 'Rulesets' },
  { key: 'players', label: 'Players' },
  { key: 'tournaments', label: 'Tournaments' },
  { key: 'docs', label: 'Docs' },
  { key: 'matches', label: 'Matches' }
];

function SearchIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function OmniSearchBar({
  variant = 'header',
  compact = false,
  placeholder,
  onNavigate,
  inputRefCallback,
  mobileTriggerRefCallback
}: OmniSearchBarProps) {
  const listboxId = useId();
  const sheetListboxId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sheetInputRef = useRef<HTMLInputElement | null>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [activeIndex, setActiveIndex] = useState(0);

  const searchActive = open || (compact && mobileSheetOpen);
  const { groups, topResults, indexLoading, matchesLoading } = useOmniSearch({ open: searchActive, query });

  const setInputNode = useCallback(
    (el: HTMLInputElement | null) => {
      inputRef.current = el;
      inputRefCallback?.(el);
    },
    [inputRefCallback]
  );

  const setMobileTriggerNode = useCallback(
    (el: HTMLButtonElement | null) => {
      mobileTriggerRef.current = el;
      mobileTriggerRefCallback?.(el);
    },
    [mobileTriggerRefCallback]
  );

  // Close mobile sheet if header switches back to wide desktop layout.
  useEffect(() => {
    if (!compact && mobileSheetOpen) {
      setMobileSheetOpen(false);
    }
  }, [compact, mobileSheetOpen]);

  // Close desktop dropdown when switching into compact layout.
  useEffect(() => {
    if (compact && open) {
      setOpen(false);
    }
  }, [compact, open]);

  // Lock body scroll and focus the sheet input while the mobile search sheet is open.
  useEffect(() => {
    if (!compact || !mobileSheetOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const raf = requestAnimationFrame(() => {
      sheetInputRef.current?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
    };
  }, [compact, mobileSheetOpen]);

  // Close desktop dropdown on click/tap outside
  useEffect(() => {
    if (!open || compact) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, compact]);

  // Ensure Escape always closes the desktop dropdown or mobile search sheet regardless of focused child
  useEffect(() => {
    const active = (open && !compact) || (compact && mobileSheetOpen);
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (compact && mobileSheetOpen) {
        setMobileSheetOpen(false);
        requestAnimationFrame(() => {
          mobileTriggerRef.current?.focus();
        });
      } else {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, compact, mobileSheetOpen]);

  const primaryItems = useMemo<OmniSearchItem[]>(() => {
    if (filter === 'all') return topResults;
    return groups[filter];
  }, [filter, topResults, groups]);

  const trailingMatches = useMemo<OmniSearchItem[]>(() => {
    return filter === 'all' ? groups.matches : [];
  }, [filter, groups.matches]);

  const flatItems = useMemo<OmniSearchItem[]>(
    () => [...primaryItems, ...trailingMatches],
    [primaryItems, trailingMatches]
  );

  useEffect(() => {
    if (activeIndex >= flatItems.length) {
      setActiveIndex(0);
    }
  }, [flatItems.length, activeIndex]);

  const closeMobileSheet = useCallback(() => {
    setMobileSheetOpen(false);
    requestAnimationFrame(() => {
      mobileTriggerRef.current?.focus();
    });
  }, []);

  const selectItem = (item: OmniSearchItem) => {
    setOpen(false);
    setMobileSheetOpen(false);
    inputRef.current?.blur();
    sheetInputRef.current?.blur();
    const handled = onNavigate?.(item.href);
    if (!handled) {
      window.location.assign(item.href);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, isSheet: boolean) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isSheet && !open) setOpen(true);
      if (flatItems.length > 0) setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatItems.length > 0) setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
    } else if (e.key === 'Enter' && (isSheet || open) && flatItems[activeIndex]) {
      e.preventDefault();
      selectItem(flatItems[activeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (isSheet) {
        closeMobileSheet();
      } else {
        setOpen(false);
        inputRef.current?.blur();
      }
    }
  };

  const defaultPlaceholder =
    variant === 'hero' ? 'Search game rulesets, players, tournaments, matches…' : 'Search…';

  const activeItem = (open || mobileSheetOpen) && flatItems[activeIndex] ? flatItems[activeIndex] : undefined;

  const renderResultsBody = (activeListboxId: string, focusRef: React.RefObject<HTMLInputElement | null>, isSheet: boolean) => (
    <>
      <div
        className={`ggp-omni-filters${isSheet ? ' ggp-omni-filters--sheet' : ''}`}
        role="group"
        aria-label="Filter results"
      >
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            tabIndex={isSheet ? undefined : -1}
            className="ggp-omni-chip"
            aria-pressed={filter === opt.key}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setFilter(opt.key);
              setActiveIndex(0);
              focusRef.current?.focus();
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div
        id={activeListboxId}
        role="listbox"
        aria-label="Search results"
        className={`ggp-omni-results${isSheet ? ' ggp-omni-results--sheet' : ''}`}
      >
        {indexLoading && flatItems.length === 0 ? (
          <div
            className="ggp-omni-skeleton"
            role="status"
            aria-live="polite"
            aria-label="Loading search suggestions"
          >
            {Array.from({ length: 5 }, (_, idx) => (
              <div key={idx} className="ggp-omni-skeleton-row" aria-hidden="true">
                <span className="ggp-omni-skeleton-line ggp-omni-skeleton-line--title" />
                <span className="ggp-omni-skeleton-line ggp-omni-skeleton-line--sub" />
              </div>
            ))}
          </div>
        ) : (
          indexLoading && (
            <p className="ggp-omni-status" aria-live="polite">Loading index…</p>
          )
        )}

        {flatItems.length === 0 && !indexLoading && !matchesLoading ? (
          <div className="ggp-omni-empty">
            <p>No matches for <strong>“{query.trim()}”</strong>.</p>
            <a
              href={`https://games.ggp.org/?q=${encodeURIComponent(query.trim())}`}
              tabIndex={isSheet ? undefined : -1}
              className="ggp-omni-fallback-link"
              onClick={(e) => {
                e.preventDefault();
                selectItem({
                  id: 'fallback:games',
                  category: 'rulesets',
                  title: 'Search Game Repository',
                  subtitle: '',
                  href: `https://games.ggp.org/?q=${encodeURIComponent(query.trim())}`
                });
              }}
            >
              Search all game rulesets →
            </a>
          </div>
        ) : (
          <>
            {primaryItems.length > 0 && (
              <div className="ggp-omni-section">
                {filter !== 'all' && (
                  <div className="ggp-omni-section-label">
                    {FILTER_OPTIONS.find((f) => f.key === filter)?.label}
                  </div>
                )}
                {primaryItems.map((item, idx) => {
                  const isSelected = idx === activeIndex;
                  return (
                    <a
                      key={item.id}
                      id={`${activeListboxId}-${item.id}`}
                      role="option"
                      tabIndex={isSheet ? undefined : -1}
                      aria-selected={isSelected}
                      href={item.href}
                      className={`ggp-omni-item${isSelected ? ' is-selected' : ''}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.preventDefault();
                        selectItem(item);
                      }}
                    >
                      <span className="ggp-omni-item-main">
                        <span className="ggp-omni-item-title">
                          {item.category === 'players' && item.activityStatus ? (
                            <PlayerStatusDot
                              status={item.activityStatus}
                              lastActiveAt={item.lastActiveAt}
                              size="sm"
                            />
                          ) : null}
                          {item.title}
                        </span>
                        <span className="ggp-omni-item-sub">{item.subtitle}</span>
                      </span>
                      {item.badge && <span className="ggp-omni-tag">{item.badge}</span>}
                    </a>
                  );
                })}
              </div>
            )}

            {filter === 'all' && (matchesLoading || trailingMatches.length > 0) && (
              <div className="ggp-omni-section ggp-omni-section--matches">
                <div className="ggp-omni-section-label">
                  {query.trim().length >= 2 ? 'Matches' : 'Recent matches'}
                  {matchesLoading ? ' · searching…' : ''}
                </div>
                {trailingMatches.map((item, offset) => {
                  const idx = primaryItems.length + offset;
                  const isSelected = idx === activeIndex;
                  return (
                    <a
                      key={item.id}
                      id={`${activeListboxId}-${item.id}`}
                      role="option"
                      tabIndex={isSheet ? undefined : -1}
                      aria-selected={isSelected}
                      href={item.href}
                      className={`ggp-omni-item${isSelected ? ' is-selected' : ''}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.preventDefault();
                        selectItem(item);
                      }}
                    >
                      <span className="ggp-omni-item-main">
                        <span className="ggp-omni-item-title">{item.title}</span>
                        <span className="ggp-omni-item-sub">{item.subtitle}</span>
                      </span>
                      {item.badge && <span className="ggp-omni-tag">{item.badge}</span>}
                    </a>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );

  const mobileSheet = compact && mobileSheetOpen && typeof document !== 'undefined'
    ? createPortal(
      <div
        className="ggp-omni-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Search GGP.org"
      >
        <div className="ggp-omni-sheet-head">
          <span className="ggp-omni-icon" aria-hidden="true">
            <SearchIcon size={18} />
          </span>
          <input
            ref={sheetInputRef}
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls={sheetListboxId}
            aria-activedescendant={activeItem ? `${sheetListboxId}-${activeItem.id}` : undefined}
            aria-label="Search GGP.org"
            className="ggp-omni-input ggp-omni-sheet-input"
            placeholder="Search rulesets, players, matches…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => handleKeyDown(e, true)}
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              className="ggp-omni-clear"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                setActiveIndex(0);
                sheetInputRef.current?.focus();
              }}
            >
              ×
            </button>
          )}
          <button
            type="button"
            className="ggp-omni-sheet-close"
            onClick={closeMobileSheet}
          >
            Close
          </button>
        </div>
        {renderResultsBody(sheetListboxId, sheetInputRef, true)}
      </div>,
      document.body
    )
    : null;

  return (
    <div
      ref={rootRef}
      className={`ggp-omni ggp-omni--${variant}`}
      onBlur={(e) => {
        if (!compact && open) {
          const next = e.relatedTarget as Node | null;
          if (!next || !rootRef.current?.contains(next)) {
            setOpen(false);
          }
        }
      }}
    >
      {variant === 'header' && (
        <button
          ref={setMobileTriggerNode}
          type="button"
          className="ggp-omni-mobile-trigger"
          aria-label="Search GGP.org"
          aria-expanded={compact && mobileSheetOpen}
          onPointerEnter={() => prefetchOmniSearchIndex()}
          onClick={() => {
            setActiveIndex(0);
            setMobileSheetOpen(true);
          }}
        >
          <SearchIcon size={17} />
        </button>
      )}

      <div className="ggp-omni-field" onPointerEnter={() => prefetchOmniSearchIndex()}>
        <span className="ggp-omni-icon" aria-hidden="true">
          <SearchIcon size={15} />
        </span>
        <input
          ref={setInputNode}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={activeItem ? `${listboxId}-${activeItem.id}` : undefined}
          aria-label="Search GGP.org"
          className="ggp-omni-input"
          placeholder={placeholder ?? defaultPlaceholder}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            const val = e.target.value;
            const shortcutAt = Number(e.target.dataset.ggpSlashShortcutAt || 0);
            if (val === '/' && query === '' && shortcutAt > Date.now() - 250) {
              delete e.target.dataset.ggpSlashShortcutAt;
              return;
            }
            setQuery(val);
            setOpen(true);
            setActiveIndex(0);
          }}
          onKeyDown={(e) => handleKeyDown(e, false)}
          autoComplete="off"
        />
        {query ? (
          <button
            type="button"
            className="ggp-omni-clear"
            aria-label="Clear search"
            onClick={() => {
              setQuery('');
              setActiveIndex(0);
              inputRef.current?.focus();
            }}
          >
            ×
          </button>
        ) : (
          <kbd className="ggp-kbd ggp-omni-hint" aria-hidden="true">/</kbd>
        )}
      </div>

      {open && !compact && (
        <div className={`ggp-omni-dropdown ggp-omni-dropdown--${variant}`}>
          {renderResultsBody(listboxId, inputRef, false)}
        </div>
      )}

      {mobileSheet}
    </div>
  );
}
