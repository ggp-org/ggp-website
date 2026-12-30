import type { ReactNode } from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState
} from 'react';
import { OmniSearchBar } from './OmniSearchBar.js';
import { HeaderAuthMenu } from './HeaderAuthMenu.js';
import {
  BugReportModal,
  BugReportModalContext
} from './BugReportModal.js';
import {
  type BugReportModalOverrides,
  type GgpBugReportRepo
} from '../bugReport.js';

export type GgpSection = 'home' | 'games' | 'matches' | 'players' | 'tiltyard' | 'docs';

export interface NavSubItem {
  label: string;
  href: string;
  description?: string;
}

export interface NavItem {
  label: string;
  href: string;
  section?: GgpSection;
  active?: boolean;
  children?: NavSubItem[];
}

export interface AppShellProps {
  brand?: string;
  brandHref?: string;
  navItems?: NavItem[];
  activeSection?: GgpSection;
  headerOverlay?: boolean;
  fullBleedMain?: boolean;
  hideChrome?: boolean;
  subNav?: ReactNode;
  onNavigate?: (href: string) => boolean;
  authSlot?: ReactNode;
  bugReportRepo?: GgpBugReportRepo;
  bugReportFields?: Record<string, string | undefined> | (() => Record<string, string | undefined>);
  bugReportApiBaseUrl?: string;
  footer?: ReactNode;
  children: ReactNode;
}

export const DOCS_NAV_ITEMS: NavSubItem[] = [
  { label: 'Documentation Hub', href: 'https://www.ggp.org/docs/', description: 'All guides & specifications' },
  { label: "Beginner's Guide", href: 'https://www.ggp.org/docs/BeginnersGuide.html', description: 'Intro to General Game Playing' },
  { label: 'for Developers', href: 'https://www.ggp.org/developers/', description: 'GDL, players, games & hosts' },
  { label: 'for Researchers', href: 'https://www.ggp.org/researchers/', description: 'Match archives & analyses' },
  { label: 'Data Formats', href: 'https://www.ggp.org/formats/games.html', description: 'Game & match JSON schemas' },
  { label: 'Services API', href: 'https://www.ggp.org/services/games.html', description: 'Repository & spectator endpoints' },
  { label: 'CS227B Course', href: 'https://www.ggp.org/cs227b/programs.html', description: 'Stanford GGP tutorials' }
];

export const UNIFIED_NAV: NavItem[] = [
  { label: 'Home', href: 'https://www.ggp.org/', section: 'home' },
  { label: 'Games', href: 'https://games.ggp.org/', section: 'games' },
  { label: 'Matches', href: 'https://www.ggp.org/view/tiltyard/matches/', section: 'matches' },
  { label: 'Players', href: 'https://www.ggp.org/view/tiltyard/players/', section: 'players' },
  { label: 'Tiltyard', href: 'https://tiltyard.ggp.org/', section: 'tiltyard' },
  { label: 'Docs', href: 'https://www.ggp.org/docs/', section: 'docs', children: DOCS_NAV_ITEMS }
];

interface SearchRegistrationContextValue {
  registerHeroSearch: (el: HTMLInputElement | null) => void;
  navigate: (href: string) => boolean;
}

const SearchRegistrationContext = createContext<SearchRegistrationContextValue>({
  registerHeroSearch: () => {},
  navigate: () => false
});

export function useRegisterHeroSearch() {
  return useContext(SearchRegistrationContext);
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function hasNativePopover(): boolean {
  return typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
}

function supportsPositionArea(): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('position-area', 'block-end');
}

function ChevronDownIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="ggp-nav-dropdown-chevron"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function BugIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m8 2 1.88 1.88" />
      <path d="M14.12 3.88 16 2" />
      <path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1" />
      <path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6" />
      <path d="M12 20v-9" />
      <path d="M6.53 9C4.6 8.8 3 7.1 3 5" />
      <path d="M6 13H2" />
      <path d="M3 21c0-2.1 1.7-3.9 3.8-4" />
      <path d="M20.97 5c0 2.1-1.6 3.8-3.5 4" />
      <path d="M22 13h-4" />
      <path d="M17.2 17c2.1.1 3.8 1.9 3.8 4" />
    </svg>
  );
}

function positionSubmenuFallback(trigger: HTMLElement, submenu: HTMLElement) {
  const tr = trigger.getBoundingClientRect();
  const sr = submenu.getBoundingClientRect();
  const margin = 8;
  let top = tr.bottom + 6;
  if (top + sr.height > window.innerHeight - margin && tr.top - sr.height - 6 >= margin) {
    top = tr.top - sr.height - 6;
  }
  const maxLeft = Math.max(margin, window.innerWidth - sr.width - margin);
  const left = Math.min(Math.max(margin, tr.left), maxLeft);
  submenu.style.top = `${Math.round(top)}px`;
  submenu.style.left = `${Math.round(left)}px`;
}

function isCurrentSubHref(href: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const parsed = new URL(href, window.location.origin);
    if (parsed.origin !== window.location.origin) return false;
    const norm = (p: string) => p.replace(/\/index\.html$/i, '/').replace(/\/+$/, '') || '/';
    return norm(parsed.pathname) === norm(window.location.pathname);
  } catch {
    return false;
  }
}

export function AppShell({
  brand = 'GGP.org',
  brandHref = 'https://www.ggp.org/',
  navItems = UNIFIED_NAV,
  activeSection,
  headerOverlay = false,
  fullBleedMain = false,
  hideChrome = false,
  subNav,
  onNavigate,
  authSlot,
  bugReportRepo,
  bugReportFields,
  bugReportApiBaseUrl,
  footer,
  children
}: AppShellProps) {
  const [scrolled, setScrolled] = useState(false);
  const [isWide, setIsWide] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuFallbackOpen, setMenuFallbackOpen] = useState(false);
  const [openSubmenus, setOpenSubmenus] = useState<Record<string, boolean>>({});
  const [bugModalOpen, setBugModalOpen] = useState(false);
  const [bugModalOverrides, setBugModalOverrides] = useState<BugReportModalOverrides | null>(null);

  const supportsPopover = useMemoPopoverSupport();
  const menuId = useId();
  const headerRef = useRef<HTMLElement | null>(null);
  const headerInnerRef = useRef<HTMLDivElement | null>(null);
  const navListRef = useRef<HTMLUListElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const submenuRefs = useRef<Record<string, HTMLUListElement | null>>({});
  const submenuTriggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hoverPreviewRef = useRef<Record<string, boolean>>({});
  const headerSearchRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchTriggerRef = useRef<HTMLButtonElement | null>(null);
  const heroSearchRef = useRef<HTMLInputElement | null>(null);
  const isWideRef = useRef(true);
  const lastHeaderWidthRef = useRef(0);
  const measureRafRef = useRef<number | null>(null);

  const registerHeroSearch = useCallback((el: HTMLInputElement | null) => {
    heroSearchRef.current = el;
  }, []);

  const navigate = useCallback((href: string) => Boolean(onNavigate?.(href)), [onNavigate]);

  const getDefaultBugFields = useCallback(() => {
    return typeof bugReportFields === 'function' ? bugReportFields() : (bugReportFields ?? {});
  }, [bugReportFields]);

  const openBugReportModal = useCallback((overrides?: BugReportModalOverrides) => {
    setBugModalOverrides(overrides ?? null);
    setBugModalOpen(true);
  }, []);

  const closeBugReportModal = useCallback(() => {
    setBugModalOpen(false);
    setBugModalOverrides(null);
  }, []);

  const closeAllSubmenus = useCallback(() => {
    for (const [key, ul] of Object.entries(submenuRefs.current)) {
      hoverPreviewRef.current[key] = false;
      if (ul && supportsPopover) {
        try {
          if (ul.matches(':popover-open')) {
            (ul as HTMLElement & { hidePopover?: () => void }).hidePopover?.();
          }
        } catch {
          // Ignore if detached
        }
      }
    }
    setOpenSubmenus({});
  }, [supportsPopover]);

  const closeMenu = useCallback(() => {
    closeAllSubmenus();
    const list = navListRef.current;
    if (supportsPopover && list) {
      try {
        if (list.matches(':popover-open')) {
          (list as HTMLElement & { hidePopover?: () => void }).hidePopover?.();
        }
      } catch {
        // Ignore if popover API throws when detached
      }
    }
    setMenuFallbackOpen(false);
    setMenuOpen(false);
  }, [supportsPopover, closeAllSubmenus]);

  const syncSubmenuAttributes = useCallback(
    (wide: boolean) => {
      for (const [key, ul] of Object.entries(submenuRefs.current)) {
        if (!ul) continue;
        if (wide) {
          if (supportsPopover) {
            ul.setAttribute('popover', 'auto');
          }
          ul.hidden = false;
        } else {
          if (supportsPopover) {
            ul.removeAttribute('popover');
          }
          ul.hidden = true;
        }
        hoverPreviewRef.current[key] = false;
      }
      setOpenSubmenus({});
    },
    [supportsPopover]
  );

  const measureLayout = useCallback(() => {
    const header = headerRef.current;
    const inner = headerInnerRef.current;
    const list = navListRef.current;
    if (!header || !inner || !list) return;

    // In jsdom or unlaid-out frames, keep wide inline default.
    if (inner.clientWidth === 0) {
      header.classList.add('is-wide');
      if (supportsPopover) {
        list.removeAttribute('popover');
      }
      syncSubmenuAttributes(true);
      if (!isWideRef.current) {
        isWideRef.current = true;
        setIsWide(true);
      }
      return;
    }

    let wasPopoverOpen = false;
    if (supportsPopover) {
      try {
        wasPopoverOpen = list.matches(':popover-open');
      } catch {
        wasPopoverOpen = false;
      }
    }

    header.classList.add('is-measuring');
    header.classList.add('is-wide');
    if (supportsPopover) {
      list.removeAttribute('popover');
    }

    const fits = inner.scrollWidth <= inner.clientWidth + 1;

    if (fits) {
      header.classList.add('is-wide');
      setMenuFallbackOpen(false);
      setMenuOpen(false);
    } else {
      header.classList.remove('is-wide');
      if (supportsPopover) {
        list.setAttribute('popover', 'auto');
        if (wasPopoverOpen) {
          try {
            (list as HTMLElement & { showPopover?: () => void }).showPopover?.();
          } catch {
            setMenuOpen(false);
          }
        }
      }
    }

    if (isWideRef.current !== fits) {
      syncSubmenuAttributes(fits);
    } else if (fits && supportsPopover) {
      for (const ul of Object.values(submenuRefs.current)) {
        if (ul && !ul.hasAttribute('popover')) {
          ul.setAttribute('popover', 'auto');
          ul.hidden = false;
        }
      }
    }

    lastHeaderWidthRef.current = header.getBoundingClientRect().width;

    if (measureRafRef.current !== null) {
      cancelAnimationFrame(measureRafRef.current);
    }
    measureRafRef.current = requestAnimationFrame(() => {
      header.classList.remove('is-measuring');
      measureRafRef.current = null;
    });

    if (isWideRef.current !== fits) {
      isWideRef.current = fits;
      setIsWide(fits);
    }
  }, [supportsPopover, syncSubmenuAttributes]);

  useLayoutEffect(() => {
    measureLayout();
    const header = headerRef.current;
    if (!header) return;

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        const nextWidth = entry ? entry.contentRect.width : header.getBoundingClientRect().width;
        // Remeasure whenever inline, or when collapsed and the container grew.
        if (isWideRef.current || nextWidth > lastHeaderWidthRef.current + 1) {
          measureLayout();
        } else {
          lastHeaderWidthRef.current = nextWidth;
        }
      });
      ro.observe(header);
    }

    const onResize = () => {
      const nextWidth = header.getBoundingClientRect().width;
      if (isWideRef.current || nextWidth > lastHeaderWidthRef.current + 1) {
        measureLayout();
      } else {
        lastHeaderWidthRef.current = nextWidth;
      }
    };
    window.addEventListener('resize', onResize, { passive: true });

    let cancelled = false;
    if (typeof document !== 'undefined' && 'fonts' in document && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) measureLayout();
      }).catch(() => {});
    }

    return () => {
      cancelled = true;
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
      if (measureRafRef.current !== null) {
        cancelAnimationFrame(measureRafRef.current);
        measureRafRef.current = null;
      }
    };
  }, [measureLayout, navItems, brand]);

  // Keep aria-expanded synchronized with native popover toggle events (mobile menu + wide submenus)
  useEffect(() => {
    if (!supportsPopover) return;
    const list = navListRef.current;
    const cleanups: Array<() => void> = [];

    if (list) {
      const onToggle = (ev: Event) => {
        const newState = (ev as Event & { newState?: string }).newState;
        setMenuOpen(newState === 'open');
      };
      list.addEventListener('toggle', onToggle);
      cleanups.push(() => list.removeEventListener('toggle', onToggle));
    }

    for (const [key, ul] of Object.entries(submenuRefs.current)) {
      if (!ul) continue;
      const onSubToggle = (ev: Event) => {
        const newState = (ev as Event & { newState?: string }).newState;
        const isOpen = newState === 'open';
        setOpenSubmenus((prev) => ({ ...prev, [key]: isOpen }));
        if (!isOpen) {
          hoverPreviewRef.current[key] = false;
        } else if (!supportsPositionArea()) {
          const trigger = submenuTriggerRefs.current[key];
          if (trigger) {
            positionSubmenuFallback(trigger, ul);
          }
        }
      };
      ul.addEventListener('toggle', onSubToggle);
      cleanups.push(() => ul.removeEventListener('toggle', onSubToggle));
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  }, [supportsPopover, navItems]);

  // Fallback outside-tap & Escape dismissal when Popover API is unavailable (jsdom / older browsers)
  const anySubmenuOpen = Object.values(openSubmenus).some(Boolean);
  useEffect(() => {
    if (supportsPopover || (!menuFallbackOpen && !anySubmenuOpen)) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (navListRef.current?.contains(target) || menuBtnRef.current?.contains(target)) {
        return;
      }
      setMenuFallbackOpen(false);
      setMenuOpen(false);
      setOpenSubmenus({});
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuFallbackOpen(false);
        setMenuOpen(false);
        setOpenSubmenus({});
        menuBtnRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [supportsPopover, menuFallbackOpen, anySubmenuOpen]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
    try {
      window.localStorage.removeItem('ggp-theme');
    } catch {
      // Ignore restricted storage environments
    }
  }, []);

  useEffect(() => {
    if (!headerOverlay) {
      setScrolled(false);
      return;
    }
    const update = () => setScrolled(window.scrollY > 40);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [headerOverlay]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !isEditableElement(e.target)) {
        e.preventDefault();
        // Defer focus/open to the next frame so synthetic keypresses never leak '/' into the input.
        requestAnimationFrame(() => {
          const heroEl = heroSearchRef.current;
          if (heroEl && window.scrollY < 320) {
            heroEl.dataset.ggpSlashShortcutAt = String(Date.now());
            heroEl.focus();
          } else if (isWideRef.current) {
            if (headerSearchRef.current) {
              headerSearchRef.current.dataset.ggpSlashShortcutAt = String(Date.now());
              headerSearchRef.current.focus();
            }
          } else {
            mobileSearchTriggerRef.current?.click();
          }
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const headerClass = [
    'ggp-header',
    isWide ? 'is-wide' : '',
    headerOverlay ? 'ggp-header--overlay' : '',
    headerOverlay && scrolled ? 'ggp-header--scrolled' : ''
  ]
    .filter(Boolean)
    .join(' ');

  const mainClass = fullBleedMain ? 'ggp-main ggp-main--fullbleed' : 'ggp-main';

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    closeMenu();
    if (onNavigate?.(href)) {
      e.preventDefault();
    }
  };

  const handleMenuFallbackClick = () => {
    if (supportsPopover) return;
    setMenuFallbackOpen((prev) => {
      const next = !prev;
      setMenuOpen(next);
      return next;
    });
  };

  const handleSubmenuTriggerClick = (e: React.MouseEvent<HTMLButtonElement>, key: string) => {
    if (isWide && supportsPopover) {
      // If opened via hover preview, clicking pins it open rather than toggling it closed.
      if (hoverPreviewRef.current[key]) {
        hoverPreviewRef.current[key] = false;
        e.preventDefault();
      }
      return;
    }
    const ul = submenuRefs.current[key];
    setOpenSubmenus((prev) => {
      const next = !prev[key];
      if (ul && !isWide) {
        ul.hidden = !next;
      }
      return { ...prev, [key]: next };
    });
  };

  const handleSubmenuPointerEnter = (e: React.PointerEvent<HTMLLIElement>, key: string) => {
    if (!isWide || !supportsPopover || e.pointerType === 'touch') return;
    if (typeof window.matchMedia === 'function' && !window.matchMedia('(hover: hover)').matches) return;
    const ul = submenuRefs.current[key];
    const trigger = submenuTriggerRefs.current[key];
    if (!ul) return;
    try {
      if (!ul.matches(':popover-open')) {
        hoverPreviewRef.current[key] = true;
        (ul as HTMLElement & { showPopover?: (opts?: { source?: HTMLElement }) => void }).showPopover?.(
          trigger ? { source: trigger } : undefined
        );
      }
    } catch {
      // Ignore if popover not attached
    }
  };

  const handleSubmenuPointerLeave = (e: React.PointerEvent<HTMLLIElement>, key: string) => {
    if (!isWide || !supportsPopover || e.pointerType === 'touch') return;
    if (!hoverPreviewRef.current[key]) return;
    hoverPreviewRef.current[key] = false;
    const ul = submenuRefs.current[key];
    if (!ul) return;
    try {
      if (ul.matches(':popover-open')) {
        (ul as HTMLElement & { hidePopover?: () => void }).hidePopover?.();
      }
    } catch {
      // Ignore
    }
  };

  const handleSubmenuFocusOut = (e: React.FocusEvent<HTMLLIElement>, key: string) => {
    if (!isWide) return;
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    hoverPreviewRef.current[key] = false;
    const ul = submenuRefs.current[key];
    if (supportsPopover && ul) {
      try {
        if (ul.matches(':popover-open')) {
          (ul as HTMLElement & { hidePopover?: () => void }).hidePopover?.();
        }
      } catch {
        // Ignore
      }
    } else if (!supportsPopover) {
      setOpenSubmenus((prev) => (prev[key] ? { ...prev, [key]: false } : prev));
    }
  };

  if (hideChrome) {
    return (
      <BugReportModalContext.Provider value={{ inProvider: true, openBugReportModal }}>
        <SearchRegistrationContext.Provider value={{ registerHeroSearch, navigate }}>
          <div className="ggp-shell ggp-shell--theater">
            <main id="main-content" tabIndex={-1} className="ggp-main ggp-main--fullbleed ggp-main--theater">
              {children}
            </main>
            <BugReportModal
              open={bugModalOpen}
              onClose={closeBugReportModal}
              defaultRepo={bugReportRepo}
              getDefaultFields={getDefaultBugFields}
              overrides={bugModalOverrides}
              apiBaseUrl={bugReportApiBaseUrl}
            />
          </div>
        </SearchRegistrationContext.Provider>
      </BugReportModalContext.Provider>
    );
  }

  return (
    <BugReportModalContext.Provider value={{ inProvider: true, openBugReportModal }}>
      <SearchRegistrationContext.Provider value={{ registerHeroSearch, navigate }}>
        <div className="ggp-shell">
        <a href="#main-content" className="ggp-skip-link">
          Skip to main content
        </a>
        <header ref={headerRef} className={headerClass}>
          <div ref={headerInnerRef} className="ggp-header-inner">
            <a
              className="ggp-brand"
              href={brandHref}
              onClick={(e) => handleNavClick(e, brandHref)}
            >
              <span className="ggp-brand-mark" aria-hidden="true">
                <img src="/favicon.png" alt="" width={18} height={18} className="ggp-brand-knight" />
              </span>
              <span>{brand}</span>
            </a>

            <nav className="ggp-nav" aria-label="Primary">
              <button
                ref={menuBtnRef}
                type="button"
                className="ggp-menu-btn"
                aria-label="Navigation menu"
                aria-controls={menuId}
                aria-expanded={menuOpen}
                popoverTarget={supportsPopover ? menuId : undefined}
                popoverTargetAction={supportsPopover ? 'toggle' : undefined}
                onClick={handleMenuFallbackClick}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </button>

              <ul
                ref={navListRef}
                id={menuId}
                className="ggp-nav-list"
                data-open={!supportsPopover && menuFallbackOpen ? 'true' : undefined}
              >
                {navItems.map((item) => {
                  const isActive = item.active ?? (activeSection !== undefined && item.section === activeSection);
                  if (item.children && item.children.length > 0) {
                    const key = item.section ?? item.label;
                    const subId = `${menuId}-sub-${key}`;
                    const subOpen = Boolean(openSubmenus[key]);
                    return (
                      <li
                        key={item.href}
                        className="ggp-nav-dropdown"
                        onPointerEnter={(e) => handleSubmenuPointerEnter(e, key)}
                        onPointerLeave={(e) => handleSubmenuPointerLeave(e, key)}
                        onBlur={(e) => handleSubmenuFocusOut(e, key)}
                      >
                        <button
                          ref={(el) => {
                            submenuTriggerRefs.current[key] = el;
                          }}
                          type="button"
                          className="ggp-nav-dropdown-trigger"
                          aria-expanded={subOpen}
                          aria-controls={subId}
                          popoverTarget={isWide && supportsPopover ? subId : undefined}
                          popoverTargetAction={isWide && supportsPopover ? 'toggle' : undefined}
                          data-active={isActive ? 'true' : undefined}
                          onClick={(e) => handleSubmenuTriggerClick(e, key)}
                        >
                          <span>{item.label}</span>
                          <ChevronDownIcon />
                        </button>
                        <ul
                          ref={(el) => {
                            submenuRefs.current[key] = el;
                          }}
                          id={subId}
                          className="ggp-nav-dropdown-list"
                          data-open={!supportsPopover && subOpen ? 'true' : undefined}
                        >
                          {item.children.map((child) => (
                            <li key={child.href}>
                              <a
                                href={child.href}
                                className="ggp-nav-dropdown-link"
                                aria-current={isCurrentSubHref(child.href) ? 'page' : undefined}
                                onClick={(e) => handleNavClick(e, child.href)}
                              >
                                <span className="ggp-nav-dropdown-title">{child.label}</span>
                                {child.description && (
                                  <span className="ggp-nav-dropdown-desc">{child.description}</span>
                                )}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </li>
                    );
                  }
                  return (
                    <li key={item.href}>
                      <a
                        href={item.href}
                        aria-current={isActive ? 'page' : undefined}
                        onClick={(e) => handleNavClick(e, item.href)}
                      >
                        {item.label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="ggp-header-actions">
              <OmniSearchBar
                variant="header"
                compact={!isWide}
                onNavigate={onNavigate}
                inputRefCallback={(el) => {
                  headerSearchRef.current = el;
                }}
                mobileTriggerRefCallback={(el) => {
                  mobileSearchTriggerRef.current = el;
                }}
              />
              <button
                type="button"
                className="ggp-bug-trigger"
                aria-label="File a bug"
                title="File a bug"
                onClick={() => openBugReportModal()}
              >
                <BugIcon />
                <span className="ggp-bug-label">File a bug</span>
              </button>
              {authSlot !== undefined ? authSlot : <HeaderAuthMenu onNavigate={navigate} />}
            </div>
          </div>
        </header>

        {subNav && (
          <div className="ggp-subnav-bar">
            <div className="ggp-subnav-bar-inner">{subNav}</div>
          </div>
        )}

        <main id="main-content" tabIndex={-1} className={mainClass}>
          {children}
        </main>

        <footer className="ggp-footer">
          {footer ?? (
            <>
              <p className="ggp-footer-tagline">
                GGP.org — General Game Playing · Open game rulesets, match archives, and AI benchmarks
              </p>
              <nav className="ggp-footer-links" aria-label="Footer">
                <a href="https://games.ggp.org/" onClick={(e) => handleNavClick(e, 'https://games.ggp.org/')}>
                  Games
                </a>
                <a
                  href="https://www.ggp.org/view/tiltyard/matches/"
                  onClick={(e) => handleNavClick(e, 'https://www.ggp.org/view/tiltyard/matches/')}
                >
                  Matches
                </a>
                <a
                  href="https://www.ggp.org/view/tiltyard/players/"
                  onClick={(e) => handleNavClick(e, 'https://www.ggp.org/view/tiltyard/players/')}
                >
                  Players
                </a>
                <a href="https://tiltyard.ggp.org/" onClick={(e) => handleNavClick(e, 'https://tiltyard.ggp.org/')}>
                  Tiltyard
                </a>
                <a
                  href="https://www.ggp.org/kiosk/"
                  onClick={(e) => handleNavClick(e, 'https://www.ggp.org/kiosk/')}
                >
                  Kiosk
                </a>
                <a
                  href="https://www.ggp.org/docs/"
                  onClick={(e) => handleNavClick(e, 'https://www.ggp.org/docs/')}
                >
                  Docs
                </a>
                <a href="https://github.com/ggp-org" target="_blank" rel="noopener noreferrer">
                  GitHub
                </a>
                <button
                  type="button"
                  className="ggp-footer-link-btn"
                  onClick={() => openBugReportModal()}
                >
                  File a bug
                </button>
              </nav>
            </>
          )}
        </footer>

        <BugReportModal
          open={bugModalOpen}
          onClose={closeBugReportModal}
          defaultRepo={bugReportRepo}
          getDefaultFields={getDefaultBugFields}
          overrides={bugModalOverrides}
          apiBaseUrl={bugReportApiBaseUrl}
        />
      </div>
      </SearchRegistrationContext.Provider>
    </BugReportModalContext.Provider>
  );
}

function useMemoPopoverSupport(): boolean {
  const [supported] = useState<boolean>(() => hasNativePopover());
  return supported;
}
