import { useEffect, useMemo, useRef, useState } from 'react';
import { isFromExpectedSandbox } from './SandboxedBoardFrame.js';

export interface SandboxedLogFrameProps {
  /** Match/player exponent log payload (array of steps or arbitrary JSON object). */
  logData: unknown;
  /** Optional external player visualizer URL (must be https:). */
  exponentVizUrl?: string;
  /** Accessible title for the embedded visualizer. */
  title?: string;
}

function parseSafeHttpsUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Built-in modern structured step-timeline log viewer (replaces legacy GenericLogViz.html),
 * with an optional sandboxed external visualizer mode enforcing strict source/origin validation.
 */
export function SandboxedLogFrame({
  logData,
  exponentVizUrl,
  title = 'Player match log'
}: SandboxedLogFrameProps) {
  const safeExternalUrl = useMemo(() => parseSafeHttpsUrl(exponentVizUrl), [exponentVizUrl]);
  const [useExternal, setUseExternal] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const pinnedOriginRef = useRef<unknown>(null);

  const steps: unknown[] = useMemo(() => {
    if (Array.isArray(logData)) return logData;
    if (logData && typeof logData === 'object' && Array.isArray((logData as { steps?: unknown[] }).steps)) {
      return (logData as { steps: unknown[] }).steps;
    }
    return [logData];
  }, [logData]);

  const clampedStep = Math.min(Math.max(0, stepIndex), Math.max(0, steps.length - 1));
  const currentPayload = steps[clampedStep] ?? null;

  useEffect(() => {
    if (!useExternal || !safeExternalUrl) return;
    const expectedOrigin = new URL(safeExternalUrl).origin;
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== expectedOrigin) return;
      if (!isFromExpectedSandbox(event, iframeRef.current?.contentWindow ?? null, pinnedOriginRef)) {
        return;
      }
      if (event.data && typeof event.data === 'object' && (event.data as { type?: string }).type === 'ggp:requestLog') {
        iframeRef.current?.contentWindow?.postMessage(
          { type: 'ggp:logData', payload: logData },
          expectedOrigin
        );
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [useExternal, safeExternalUrl, logData]);

  const handleExternalLoad = () => {
    if (!safeExternalUrl || !iframeRef.current?.contentWindow) return;
    const expectedOrigin = new URL(safeExternalUrl).origin;
    iframeRef.current.contentWindow.postMessage({ type: 'ggp:logData', payload: logData }, expectedOrigin);
  };

  return (
    <div className="ggp-log-viewer">
      <div className="ggp-log-controls">
        {!useExternal && steps.length > 1 ? (
          <>
            <button
              type="button"
              className="ggp-btn"
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              disabled={clampedStep === 0}
            >
              Previous
            </button>
            <span>
              Step {clampedStep + 1} of {steps.length}
            </span>
            <button
              type="button"
              className="ggp-btn"
              onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
              disabled={clampedStep >= steps.length - 1}
            >
              Next
            </button>
          </>
        ) : null}
        {safeExternalUrl ? (
          <button
            type="button"
            className="ggp-btn"
            onClick={() => {
              pinnedOriginRef.current = null;
              setUseExternal((v) => !v);
            }}
          >
            {useExternal ? 'Use built-in viewer' : 'Open external visualizer (sandboxed)'}
          </button>
        ) : null}
      </div>

      {useExternal && safeExternalUrl ? (
        <iframe
          ref={iframeRef}
          title={title}
          className="ggp-sandbox-iframe"
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          src={safeExternalUrl}
          onLoad={handleExternalLoad}
          style={{ blockSize: '480px' }}
        />
      ) : (
        <pre className="ggp-log-pre" aria-label={title}>
          {JSON.stringify(currentPayload, null, 2)}
        </pre>
      )}
    </div>
  );
}
