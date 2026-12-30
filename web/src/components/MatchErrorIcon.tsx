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

export interface MatchPlayerErrorFields {
  playerNamesFromHost?: ReadonlyArray<string>;
  hasErrors?: boolean;
  hasErrorsForPlayer?: ReadonlyArray<boolean>;
  timeoutCountsForPlayer?: ReadonlyArray<number>;
  illegalCountsForPlayer?: ReadonlyArray<number>;
  commErrorCountsForPlayer?: ReadonlyArray<number>;
}

export interface PlayerListErrorDisplay {
  kind: 'timeout' | 'illegal' | 'warning';
  label: string;
  tooltip: string;
}

function nonNegInt(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function getPlayerListErrorDisplay(
  playerName: string,
  playerIndex: number,
  match: MatchPlayerErrorFields
): PlayerListErrorDisplay | null {
  const timeouts = nonNegInt(match.timeoutCountsForPlayer?.[playerIndex]);
  const illegals = nonNegInt(match.illegalCountsForPlayer?.[playerIndex]);
  const comms = nonNegInt(match.commErrorCountsForPlayer?.[playerIndex]);
  const flagged = Boolean(match.hasErrorsForPlayer?.[playerIndex]);

  if (timeouts === 0 && illegals === 0 && comms === 0 && !flagged) {
    return null;
  }

  const cleanName = playerName.replace(/\uFFFD+/g, '').trim() || `Player ${playerIndex + 1}`;

  if (timeouts > 0 || illegals > 0 || comms > 0) {
    const detailParts: string[] = [];
    if (timeouts > 0) detailParts.push(`${timeouts} ${timeouts === 1 ? 'timeout' : 'timeouts'}`);
    if (illegals > 0) detailParts.push(`${illegals} ${illegals === 1 ? 'invalid move' : 'invalid moves'}`);
    if (comms > 0) detailParts.push(`${comms} ${comms === 1 ? 'connection error' : 'connection errors'}`);
    const tooltip = `${cleanName}: ${detailParts.join(', ')}`;

    if (illegals > 0 && timeouts > 0) {
      return { kind: 'illegal', label: 'Timed out + invalid', tooltip };
    }
    if (illegals > 0) {
      return {
        kind: 'illegal',
        label: illegals === 1 ? 'Invalid move' : `${illegals}× invalid`,
        tooltip
      };
    }
    if (timeouts > 0 && comms > 0) {
      return { kind: 'illegal', label: 'Timed out + conn err', tooltip };
    }
    if (timeouts > 0) {
      return {
        kind: 'timeout',
        label: timeouts === 1 ? 'Timed out' : `${timeouts}× timed out`,
        tooltip
      };
    }
    return {
      kind: 'illegal',
      label: comms === 1 ? 'Conn error' : `${comms}× conn err`,
      tooltip
    };
  }

  return {
    kind: 'warning',
    label: 'Error',
    tooltip: `${cleanName}: timed out, played an invalid move, or failed to respond`
  };
}

export function hasAnyPerPlayerErrors(match: MatchPlayerErrorFields): boolean {
  if (match.hasErrorsForPlayer?.some(Boolean)) return true;
  if (match.timeoutCountsForPlayer?.some((n) => nonNegInt(n) > 0)) return true;
  if (match.illegalCountsForPlayer?.some((n) => nonNegInt(n) > 0)) return true;
  if (match.commErrorCountsForPlayer?.some((n) => nonNegInt(n) > 0)) return true;
  return false;
}

export function PlayerMatchErrorBadge({ info }: { info: PlayerListErrorDisplay }) {
  return (
    <span
      className={`ggp-match-player-list-err is-${info.kind}`}
      title={info.tooltip}
      aria-label={info.tooltip}
    >
      <MatchErrorIcon kind={info.kind} />
      <span>{info.label}</span>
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
