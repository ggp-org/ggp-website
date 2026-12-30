export function MatchErrorIcon({
  kind = 'warning',
  title,
  ariaLabel,
  className = ''
}: {
  kind?: 'warning' | 'timeout' | 'illegal';
  title?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const cls = `ggp-match-err-icon is-${kind}${className ? ` ${className}` : ''}`;
  if (kind === 'timeout') {
    return (
      <span className={cls} role={ariaLabel ? 'img' : undefined} aria-label={ariaLabel} aria-hidden={ariaLabel ? undefined : true} title={title}>
        <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="8" cy="8" r="6" />
          <path d="M8 4.6v3.7l2.4 1.5" />
        </svg>
      </span>
    );
  }
  return (
    <span className={cls} role={ariaLabel ? 'img' : undefined} aria-label={ariaLabel} aria-hidden={ariaLabel ? undefined : true} title={title}>
      <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7.13 2.5a1 1 0 0 1 1.74 0l5.6 9.8A1 1 0 0 1 13.6 13.8H2.4a1 1 0 0 1-.87-1.5l5.6-9.8Z" />
        <path d="M8 6.1v3.4" />
        <circle cx="8" cy="11.5" r="0.6" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}

export function buildMatchErrorIconTitle(
  playerNames?: ReadonlyArray<string>,
  hasErrorsForPlayer?: ReadonlyArray<boolean>
): string {
  const offending: string[] = [];
  if (Array.isArray(hasErrorsForPlayer)) {
    for (let i = 0; i < hasErrorsForPlayer.length; i++) {
      if (hasErrorsForPlayer[i]) {
        const clean = (playerNames?.[i] ?? '').replace(/\uFFFD+/g, '').trim();
        offending.push(clean || `Player ${i + 1}`);
      }
    }
  }
  if (offending.length > 0) {
    return `Move errors (${offending.join(', ')}): timed out, played an illegal move, or failed to respond`;
  }
  return 'Move errors: one or more players timed out, played an illegal move, or failed to respond';
}
