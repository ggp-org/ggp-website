import DOMPurify from 'dompurify';

export interface RenderGameStateOptions {
  /** Base URL used to expand &ROOT; entities (defaults to HTTPS games repository). */
  repoBaseUrl?: string;
  /** Optional width parameter passed to stylesheets that accept $width. */
  width?: number;
  /** Optional height parameter passed to stylesheets that accept $height. */
  height?: number;
}

export type GdlSexp = string | GdlSexp[];

const DEFAULT_REPO_BASE_URL = 'https://games.ggp.org/base';

const DOCTYPE_ENTITY_RE = /<!DOCTYPE\s+[^\[]*\[[\s\S]*?\]\s*>/gi;
const INSECURE_GAMES_URL_RE = /http:\/\/games\.ggp\.org/gi;
const JS_URL_ATTR_RE = /\b(href|src|xlink:href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi;

function escapeXmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tokenizeGdl(input: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i]!;
    if (ch === '(' || ch === ')') {
      tokens.push(ch);
      i++;
    } else if (ch === ',' || ch === '[' || ch === ']' || /\s/.test(ch)) {
      i++;
    } else {
      let end = i;
      while (end < input.length && !/[\s(),[\]]/.test(input[end]!)) {
        end++;
      }
      tokens.push(input.slice(i, end));
      i = end;
    }
  }
  return tokens;
}

function parseSexpList(tokens: string[]): GdlSexp[] {
  const stack: GdlSexp[][] = [[]];
  for (const tok of tokens) {
    if (tok === '(') {
      const next: GdlSexp[] = [];
      stack[stack.length - 1]!.push(next);
      stack.push(next);
    } else if (tok === ')') {
      if (stack.length > 1) {
        stack.pop();
      }
    } else {
      stack[stack.length - 1]!.push(tok);
    }
  }
  return stack[0]!;
}

/**
 * Parses a single GDL move string (e.g. "( mark 1 2 )" or "noop") into nested arrays/strings
 * matching the format expected by legacy GGP BoardInterface.js UI scripts.
 */
export function parseGdlMove(rawMove: string): GdlSexp {
  const trimmed = rawMove.trim();
  if (!trimmed) return '';
  const parsed = parseSexpList(tokenizeGdl(trimmed));
  return parsed.length === 1 ? parsed[0]! : parsed;
}

/**
 * Formats a parsed GDL move back to standard spaced GDL notation.
 */
export function formatGdlMove(move: unknown): string {
  if (typeof move === 'string') return move;
  if (!Array.isArray(move)) return String(move ?? '');
  return `( ${move.map((item) => formatGdlMove(item)).join(' ')} )`;
}

function renderGdlArgumentXml(arg: GdlSexp): string {
  if (typeof arg === 'string') {
    return `<argument>${escapeXmlText(arg)}</argument>`;
  }
  if (arg.length === 0) {
    return '<argument></argument>';
  }
  const fnName = typeof arg[0] === 'string' ? arg[0] : '';
  const innerArgs = arg.slice(1).map(renderGdlArgumentXml).join('');
  return `<argument><function>${escapeXmlText(fnName)}</function>${innerArgs}</argument>`;
}

/**
 * Converts a GDL game state string into the XML format consumed by GGP XSLT 1.0 stylesheets.
 * Handles both Java MachineState.toString() ("[ ( true ( cell 1 1 x ) ), ... ]")
 * and match archive format ("( ( cell 1 1 x ) ... )"), recursively preserving nested terms
 * and unwrapping "( true ... )" wrappers.
 */
export function gdlStateToXml(rawState: string): string {
  const trimmed = rawState.trim();
  if (!trimmed) return '<state></state>';
  let items = parseSexpList(tokenizeGdl(trimmed));
  // Match archive format wraps all facts inside a single outer "( ... )"
  if (
    items.length === 1 &&
    Array.isArray(items[0]) &&
    items[0].length > 0 &&
    items[0].every((el) => Array.isArray(el) || !trimmed.startsWith('['))
  ) {
    // Only unwrap outer list if it isn't a single "( true (...) )" or single fact "( cell 1 1 x )"
    const first = items[0][0];
    if (Array.isArray(first)) {
      items = items[0];
    }
  }

  const facts: string[] = [];
  for (let item of items) {
    if (!Array.isArray(item) || item.length === 0) continue;
    // Unwrap "( true <fact> )" produced by MachineState.toString()
    if (item[0] === 'true' && item.length === 2) {
      if (Array.isArray(item[1])) {
        item = item[1];
      } else if (typeof item[1] === 'string') {
        facts.push(`<fact><relation>${escapeXmlText(item[1])}</relation></fact>`);
        continue;
      }
    }
    if (item.length === 0 || typeof item[0] !== 'string') continue;
    const rel = escapeXmlText(item[0]);
    const args = item.slice(1).map(renderGdlArgumentXml).join('');
    facts.push(`<fact><relation>${rel}</relation>${args}</fact>`);
  }
  return `<state>${facts.join('')}</state>`;
}

function containsGdlVariable(expr: GdlSexp): boolean {
  if (typeof expr === 'string') {
    return expr.startsWith('?');
  }
  return expr.some((child) => containsGdlVariable(child));
}

/**
 * Extracts ground `(init <fact>)` entries from a GDL rulesheet so games without recorded
 * matches can display their real starting position instead of an empty board.
 */
export function extractInitStateFromRulesheet(rulesheet: string): string {
  if (!rulesheet) return '';
  const withoutComments = rulesheet.replace(/;[^\r\n]*/g, '');
  const topLevel = parseSexpList(tokenizeGdl(withoutComments));
  const facts: string[] = [];
  for (const expr of topLevel) {
    if (
      Array.isArray(expr) &&
      expr.length === 2 &&
      typeof expr[0] === 'string' &&
      expr[0].toLowerCase() === 'init' &&
      expr[1] !== undefined &&
      !containsGdlVariable(expr[1])
    ) {
      facts.push(formatGdlMove(expr[1]));
    }
  }
  return facts.length > 0 ? `( ${facts.join(' ')} )` : '';
}

/**
 * Strips legacy DOCTYPE entity declarations, expands &ROOT; to a safe HTTPS base URL,
 * and upgrades legacy http://games.ggp.org links to https://games.ggp.org.
 */
export function preprocessStylesheet(xslSource: string, repoBaseUrl = DEFAULT_REPO_BASE_URL): string {
  const normalizedBase = repoBaseUrl.replace(/\/+$/, '');
  return xslSource
    .replace(DOCTYPE_ENTITY_RE, '')
    .replaceAll('&ROOT;', normalizedBase)
    .replace(INSECURE_GAMES_URL_RE, 'https://games.ggp.org');
}

/**
 * Sanitizes transformed XSLT HTML output, preserving board layout/table/SVG/style markup
 * while stripping scripts, iframes, objects, event handlers, and javascript: URIs.
 */
export function sanitizeBoardHtml(rawHtml: string): string {
  // Defense-in-depth strip of javascript: URL attributes before DOM parsing
  const preCleaned = rawHtml.replace(JS_URL_ATTR_RE, '');
  const sanitized = DOMPurify.sanitize(preCleaned, {
    USE_PROFILES: { html: true, svg: true, svgFilters: true },
    ADD_TAGS: ['style'],
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'base', 'meta', 'link'],
    FORBID_ATTR: [
      'onerror',
      'onload',
      'onclick',
      'onmouseover',
      'onmouseenter',
      'onmouseleave',
      'onfocus',
      'onblur',
      'onchange',
      'onsubmit',
      'onanimationstart'
    ],
    ALLOW_DATA_ATTR: false
  });
  return sanitized.replace(INSECURE_GAMES_URL_RE, 'https://games.ggp.org');
}

let xsltModulePromise: Promise<typeof import('xslt-processor')> | null = null;

function loadXsltProcessor(): Promise<typeof import('xslt-processor')> {
  if (!xsltModulePromise) {
    xsltModulePromise = import('xslt-processor');
  }
  return xsltModulePromise;
}

/**
 * Transforms a GDL XML game state using a pure-JS XSLT 1.0 processor (zero reliance on
 * deprecated native browser XSLTProcessor) and returns sanitized, HTTPS-clean HTML.
 */
export async function renderGameState(
  stateXml: string,
  xslStylesheet: string,
  options: RenderGameStateOptions = {}
): Promise<string> {
  const repoBaseUrl = options.repoBaseUrl ?? DEFAULT_REPO_BASE_URL;
  const preparedXsl = preprocessStylesheet(xslStylesheet, repoBaseUrl);
  const { XmlParser, Xslt } = await loadXsltProcessor();

  const parser = new XmlParser();
  const xmlDoc = parser.xmlParse(stateXml);
  const xslDoc = parser.xmlParse(preparedXsl);

  const parameters: Array<{ name: string; value: string }> = [];
  if (typeof options.width === 'number') {
    parameters.push({ name: 'width', value: String(options.width) });
  }
  if (typeof options.height === 'number') {
    parameters.push({ name: 'height', value: String(options.height) });
  }

  const xslt = new Xslt({
    cData: false,
    escape: true,
    selfClosingTags: false,
    outputMethod: 'html',
    parameters,
    fetchFunction: async (uri: string) => {
      throw new Error(`External XSLT fetch blocked for security: ${uri}`);
    },
    documentLoader: () => null
  });

  const rawHtml = await xslt.xsltProcess(xmlDoc, xslDoc);
  return sanitizeBoardHtml(rawHtml);
}
