import { useEffect } from 'react';

export const CANONICAL_ORIGIN = 'https://www.ggp.org';
export const DEFAULT_OG_IMAGE = 'https://www.ggp.org/images/og-card.jpg';
export const DEFAULT_OG_IMAGE_ALT = 'GGP.org — General Game Playing: Rulesets, Match Archives & Live AI Play';
export const DEFAULT_DESCRIPTION =
  'General Game Playing: open GDL game rulesets, historical match archives, Elo and Agon player rankings, developer documentation, and live AI play.';

export interface PageSeoOptions {
  title: string;
  description?: string;
  canonicalPath?: string;
  ogType?: 'website' | 'article';
  noindex?: boolean;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string | null): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!href) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function replaceJsonLd(data: PageSeoOptions['jsonLd']): void {
  if (typeof document === 'undefined') return;
  const existing = document.head.querySelectorAll('script[type="application/ld+json"][data-ggp-seo="true"]');
  for (const node of existing) {
    node.remove();
  }
  if (!data) return;
  const items = Array.isArray(data) ? data : [data];
  for (const item of items) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-ggp-seo', 'true');
    script.textContent = JSON.stringify(item).replace(/<\//g, '<\\/');
    document.head.appendChild(script);
  }
}

export function buildCanonicalUrl(path?: string): string {
  if (!path) return `${CANONICAL_ORIGIN}/`;
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${CANONICAL_ORIGIN}${normalized}`;
}

export function usePageSeo({
  title,
  description = DEFAULT_DESCRIPTION,
  canonicalPath,
  ogType = 'website',
  noindex = false,
  jsonLd
}: PageSeoOptions): void {
  const jsonLdSerialized = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const cleanDesc = description.trim() || DEFAULT_DESCRIPTION;
    const canonicalUrl = noindex && !canonicalPath ? null : buildCanonicalUrl(canonicalPath);

    document.title = title;
    upsertMeta('name', 'description', cleanDesc);
    upsertMeta('name', 'robots', noindex ? 'noindex, follow' : 'index, follow');
    upsertCanonical(canonicalUrl);

    upsertMeta('property', 'og:site_name', 'GGP.org');
    upsertMeta('property', 'og:type', ogType);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', cleanDesc);
    if (canonicalUrl) {
      upsertMeta('property', 'og:url', canonicalUrl);
    }
    upsertMeta('property', 'og:image', DEFAULT_OG_IMAGE);
    upsertMeta('property', 'og:image:width', '1200');
    upsertMeta('property', 'og:image:height', '630');
    upsertMeta('property', 'og:image:alt', DEFAULT_OG_IMAGE_ALT);

    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', cleanDesc);
    upsertMeta('name', 'twitter:image', DEFAULT_OG_IMAGE);
    upsertMeta('name', 'twitter:image:alt', DEFAULT_OG_IMAGE_ALT);

    replaceJsonLd(jsonLdSerialized ? JSON.parse(jsonLdSerialized) : undefined);
  }, [title, description, canonicalPath, ogType, noindex, jsonLdSerialized]);
}
