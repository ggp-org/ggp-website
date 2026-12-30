export {
  AppShell,
  DOCS_NAV_ITEMS,
  UNIFIED_NAV,
  useRegisterHeroSearch,
  type AppShellProps,
  type GgpSection,
  type NavItem,
  type NavSubItem
} from './components/AppShell.js';
export { OmniSearchBar, type OmniSearchBarProps } from './components/OmniSearchBar.js';
export {
  useOmniSearch,
  extractMatchKeyFromUrl,
  normalizeGameKey,
  computeRulesetBoost,
  computePlayerBoost,
  computeMatchBoost,
  computeTournamentBoost,
  resetOmniSearchCacheForTests,
  type OmniSearchGroups,
  type OmniSearchItem,
  type SearchCategory
} from './search/useOmniSearch.js';
export { SITE_PAGES, type SitePageEntry } from './search/siteIndex.js';
export {
  DataTable,
  type DataTableColumn,
  type DataTableProps,
  type DataTableSortDirection,
  type DataTableSortState
} from './components/DataTable.js';
export {
  GgpAuthProvider,
  useGgpAuth,
  type GgpAuthContextValue,
  type GgpAuthProviderProps,
  type GgpAuthUser
} from './auth/GgpAuthContext.js';
export { HeaderAuthMenu, type HeaderAuthMenuProps } from './components/HeaderAuthMenu.js';
export { MetricCard, type MetricCardProps } from './components/MetricCard.js';
export { InfoTooltip, type InfoTooltipProps } from './components/InfoTooltip.js';
export { StatusBadge, type StatusBadgeProps, type StatusTone } from './components/StatusBadge.js';
export { AlertBanner, type AlertBannerProps } from './components/AlertBanner.js';
export {
  extractInitStateFromRulesheet,
  gdlStateToXml,
  parseGdlMove,
  formatGdlMove,
  preprocessStylesheet,
  renderGameState,
  sanitizeBoardHtml,
  type GdlSexp,
  type RenderGameStateOptions
} from './xslt/renderGameState.js';
export {
  buildCanonicalGameUrls,
  aggregateRoleStats,
  aggregatePlayerLeaderboard,
  scoreFeaturedMatchCandidate,
  selectFeaturedMatches,
  pickInterestingStep,
  fetchGameStatistics,
  fetchRecentGameMatches,
  type GameStatisticsJson,
  type RoleStatRow,
  type GamePlayerStatRow,
  type CondensedGameMatch,
  type OverallRatingsMap
} from './stats/gameStats.js';
export {
  MATCH_ABANDONED_IDLE_MS,
  classifyMatchError,
  formatErrorSummaryShort,
  formatErrorSummaryVerbose,
  getMatchLastActivityMs,
  getMatchLifecycleStatus,
  isMatchAbandoned,
  isMatchInProgress,
  summarizeMatchErrors,
  type ClassifiedMatchError,
  type MatchErrorKind,
  type MatchErrorsSummary,
  type MatchLifecycleStatus,
  type MatchStatusInput,
  type PlayerErrorSummary
} from './stats/matchStatus.js';
export {
  SandboxedBoardFrame,
  isFromExpectedSandbox,
  type SandboxInboundMessage,
  type SandboxedBoardFrameProps
} from './sandbox/SandboxedBoardFrame.js';
export { SandboxedLogFrame, type SandboxedLogFrameProps } from './sandbox/SandboxedLogFrame.js';
export {
  PlayerAvatar,
  type PlayerAvatarProps
} from './components/PlayerAvatar.js';
export {
  PlayerStatusDot,
  PlayerActivityLegend,
  describePlayerActivity,
  type PlayerStatusDotProps,
  type PlayerActivityLegendProps
} from './components/PlayerStatusDot.js';
export {
  usePlayerActivityMap,
  computePlayerActivityEntry,
  computePlayerActivityStatus,
  extractRecentMatchPlayerTimestamps,
  isRealPlayerName,
  isTiltyardHost,
  isTiltyardMatch,
  resolveTiltyardAvatarUrl,
  tiltyardFallbackAvatarUrl,
  PLAYER_RECENT_WINDOW_MS,
  TILTYARD_HOST_HASH,
  TILTYARD_ORIGIN,
  type PlayerActivityStatus,
  type PlayerActivityEntry,
  type PlayerActivityLookup,
  type TiltyardPlayerActivityInput,
  type UsePlayerActivityMapOptions
} from './players/playerActivity.js';
export {
  cachedFetchJson,
  cachedFetchText,
  peekCachedJson,
  clearGgpCache,
  syncBuildCacheVersion,
  type CachedFetchOptions
} from './cache/cachedFetch.js';
export {
  BUG_REPORT_API_ORIGIN,
  MAX_BUG_SCREENSHOTS,
  MAX_BUG_SCREENSHOT_BYTES,
  REPOSITORY_BUG_ISSUE_TYPES,
  TILTYARD_BUG_AREAS,
  WEBSITE_BUG_SECTIONS,
  buildBugReportUrl,
  formatBugReportEnvironment,
  inferBugReportRepo,
  type BugReportContext,
  type BugReportModalOverrides,
  type GgpBugReportRepo
} from './bugReport.js';
export {
  BugScreenshotCancelledError,
  canCaptureTab,
  captureCurrentTabScreenshot,
  reencodeScreenshotFile,
  type AttachedBugScreenshot
} from './bugScreenshot.js';
export {
  BugReportModal,
  BugReportModalContext,
  useBugReportModal,
  type BugReportModalContextValue,
  type BugReportModalProps
} from './components/BugReportModal.js';
