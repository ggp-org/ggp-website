import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SandboxedBoardFrame } from '../sandbox/SandboxedBoardFrame.js';
import { BugReportModal } from '../components/BugReportModal.js';

describe('hardening checks', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('blocks ggp:submitMove until iframe has focus or recent pointer interaction', () => {
    const onSubmitMove = vi.fn();
    render(
      <SandboxedBoardFrame
        html="<div>board</div>"
        title="Test board"
        onSubmitMove={onSubmitMove}
      />
    );
    const iframe = screen.getByTitle('Test board') as HTMLIFrameElement;
    const fakeSource = {} as Window;
    Object.defineProperty(iframe, 'contentWindow', { value: fakeSource, configurable: true });

    // Without focus or pointer interaction, submitMove must be ignored
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: fakeSource,
          data: { type: 'ggp:submitMove', move: '(mark 1 1)' }
        })
      );
    });
    expect(onSubmitMove).not.toHaveBeenCalled();

    // After pointer interaction, submitMove must be forwarded
    fireEvent.pointerDown(iframe);
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: fakeSource,
          data: { type: 'ggp:submitMove', move: '(mark 1 1)' }
        })
      );
    });
    expect(onSubmitMove).toHaveBeenCalledWith('(mark 1 1)');
  });

  it('BugReportModal omits GitHub link when issueUrl is not https://github.com/', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/challenge')) {
        return new Response(JSON.stringify({ token: 'tok', question: '1+1?', prompt: '1+1?' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(
        JSON.stringify({
          issueNumber: 42,
          issueUrl: 'javascript:alert(1)',
          repo: 'ggp-org/ggp-website',
          screenshotCount: 0
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    render(
      <BugReportModal
        open={true}
        onClose={() => {}}
        defaultRepo="ggp-org/ggp-website"
        apiBaseUrl="https://bugs.example"
      />
    );
    fireEvent.change(screen.getByPlaceholderText('Short title for the issue'), {
      target: { value: 'Broken button' }
    });
    fireEvent.change(screen.getByPlaceholderText('Describe what went wrong.'), {
      target: { value: 'Clicking does nothing' }
    });
    const submitBtn = screen.getByRole('button', { name: /submit/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/your bug report was submitted/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: /view issue #42/i })).not.toBeInTheDocument();
  });

  it('loadIdentitySdk clears rejected cached promise so retries succeed', async () => {
    let attempts = 0;
    vi.doMock('firebase/app', () => ({
      getApps: () => {
        attempts++;
        if (attempts === 1) {
          throw new Error('transient import error');
        }
        return [];
      },
      initializeApp: () => ({ name: 'ggp-identity' })
    }));
    vi.doMock('firebase/auth', () => ({
      getAuth: () => ({ currentUser: null })
    }));

    const { loadIdentitySdk } = await import('../auth/identitySdk.js');
    const cfg = {
      apiKey: 'k',
      authDomain: 'a.firebaseapp.com',
      projectId: 'p',
      appId: 'app1'
    };
    await expect(loadIdentitySdk(cfg)).rejects.toThrow('transient import error');
    const loaded = await loadIdentitySdk(cfg);
    expect(loaded.app).toEqual({ name: 'ggp-identity' });
    expect(attempts).toBe(2);
  });
});
