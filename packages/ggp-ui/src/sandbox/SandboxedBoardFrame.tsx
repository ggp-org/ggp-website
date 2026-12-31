import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sanitizeBoardHtml } from '../xslt/renderGameState.js';

export type SandboxInboundMessage =
  | { type: 'ggp:ready' }
  | { type: 'ggp:selectMove'; move: string }
  | { type: 'ggp:submitMove'; move: string }
  | { type: 'ggp:resize'; height: number };

export interface SandboxedBoardFrameProps {
  /** Sanitized HTML produced by renderGameState(). */
  html: string;
  /** Optional legacy board UI script text (executed ONLY inside the opaque-origin sandbox). */
  legacyScript?: string;
  /** Accessible iframe title. */
  title?: string;
  /** Current legal moves passed to legacy scripts via postMessage. */
  legalMoves?: string[];
  /** Called when a user selects a move (e.g., ambiguous multi-move cell like Chess). */
  onSelectMove?: (move: string) => void;
  /** Called when a user clicks an unambiguous single-move cell (auto-submit). */
  onSubmitMove?: (move: string) => void;
  /** Minimum height in pixels. */
  minHeight?: number;
  /** Scaling mode inside the sandbox iframe: 'width' (default) or 'contain' (fills parent box preserving aspect ratio). */
  fitMode?: 'width' | 'contain';
  /** Optional additional class names on the iframe element. */
  className?: string;
  /** Dedicated same-origin sandbox host URL (avoids inheriting parent script-src 'self' CSP). */
  sandboxUrl?: string;
}

const DEFAULT_MIN_HEIGHT = 240;
const DEFAULT_SANDBOX_URL = '/ggp-sandbox.html';
const SUBMIT_INTERACTION_WINDOW_MS = 10_000;

/**
 * Validates that a MessageEvent originated from the expected sandboxed iframe window,
 * using the Origin API when available to pin opaque origins (falling back to event.source).
 */
export function isFromExpectedSandbox(
  event: MessageEvent,
  expectedWindow: Window | null,
  pinnedOriginRef: { current: unknown }
): boolean {
  if (!expectedWindow || event.source !== expectedWindow) {
    return false;
  }
  const maybeOriginCtor = (globalThis as unknown as { Origin?: { from(input: MessageEvent): { isSameOrigin(other: unknown): boolean } } }).Origin;
  if (maybeOriginCtor && typeof maybeOriginCtor.from === 'function') {
    try {
      const senderOrigin = maybeOriginCtor.from(event);
      if (pinnedOriginRef.current === null) {
        pinnedOriginRef.current = senderOrigin;
      }
      return senderOrigin.isSameOrigin(pinnedOriginRef.current);
    } catch {
      // Synthetic MessageEvent in tests lacks internal browser origin; fall back to event.source check above.
      return true;
    }
  }
  return true;
}

/**
 * Renders sanitized XSLT game board HTML (and optional legacy board JS) inside an
 * opaque-origin sandboxed iframe (sandbox="allow-scripts", NO allow-same-origin)
 * backed by dedicated /ggp-sandbox.html so parent pages keep strict script-src 'self'.
 */
export function SandboxedBoardFrame({
  html,
  legacyScript,
  title = 'Game board',
  legalMoves,
  onSelectMove,
  onSubmitMove,
  minHeight = DEFAULT_MIN_HEIGHT,
  fitMode = 'width',
  className,
  sandboxUrl = DEFAULT_SANDBOX_URL
}: SandboxedBoardFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const pinnedOriginRef = useRef<unknown>(null);
  const readyRef = useRef<boolean>(false);
  const lastInteractionAtRef = useRef<number>(0);
  const [height, setHeight] = useState<number>(minHeight);

  const sanitizedHtml = useMemo(() => sanitizeBoardHtml(html), [html]);

  const markUserInteraction = useCallback(() => {
    lastInteractionAtRef.current = Date.now();
  }, []);

  const sendState = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        type: 'ggp:render',
        html: sanitizedHtml,
        allowLegacyScript: Boolean(legacyScript),
        legacyScript: legacyScript ?? null,
        legalMoves: legalMoves ?? null,
        fitMode
      },
      '*'
    );
  }, [sanitizedHtml, legacyScript, legalMoves, fitMode]);

  useEffect(() => {
    pinnedOriginRef.current = null;
    readyRef.current = false;
    lastInteractionAtRef.current = 0;
  }, [sandboxUrl]);

  useEffect(() => {
    const handleWindowBlur = () => {
      if (iframeRef.current && document.activeElement === iframeRef.current) {
        lastInteractionAtRef.current = Date.now();
      }
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => window.removeEventListener('blur', handleWindowBlur);
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isFromExpectedSandbox(event, iframeRef.current?.contentWindow ?? null, pinnedOriginRef)) {
        return;
      }
      const data = event.data as Partial<SandboxInboundMessage> | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'ggp:ready') {
        readyRef.current = true;
        sendState();
      } else if (
        data.type === 'ggp:resize' &&
        fitMode !== 'contain' &&
        typeof data.height === 'number' &&
        Number.isFinite(data.height)
      ) {
        setHeight(Math.max(minHeight, Math.min(2000, Math.ceil(data.height) + 12)));
      } else if (data.type === 'ggp:submitMove' && typeof data.move === 'string') {
        const hasFocus = Boolean(iframeRef.current && document.activeElement === iframeRef.current);
        const recentlyInteracted =
          lastInteractionAtRef.current > 0 && Date.now() - lastInteractionAtRef.current <= SUBMIT_INTERACTION_WINDOW_MS;
        if (!hasFocus && !recentlyInteracted) {
          return;
        }
        if (onSubmitMove) {
          onSubmitMove(data.move);
        } else if (onSelectMove) {
          onSelectMove(data.move);
        }
      } else if (data.type === 'ggp:selectMove' && typeof data.move === 'string' && onSelectMove) {
        onSelectMove(data.move);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [fitMode, minHeight, onSelectMove, onSubmitMove, sendState]);

  useEffect(() => {
    if (readyRef.current) {
      sendState();
    }
  }, [sendState]);

  const handleLoad = () => {
    readyRef.current = true;
    sendState();
  };

  const iframeClassName = [
    'ggp-sandbox-iframe',
    fitMode === 'contain' ? 'ggp-sandbox-iframe--contain' : '',
    className ?? ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <iframe
      ref={iframeRef}
      title={title}
      className={iframeClassName}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      src={sandboxUrl}
      onLoad={handleLoad}
      onPointerDown={markUserInteraction}
      onMouseEnter={markUserInteraction}
      onFocus={markUserInteraction}
      style={fitMode === 'contain' ? undefined : { blockSize: `${height}px` }}
    />
  );
}
