export interface SitePageEntry {
  id: string;
  title: string;
  description: string;
  href: string;
  category: 'Tool' | 'Guide' | 'Reference' | 'Research';
  keywords: string[];
}

export const SITE_PAGES: SitePageEntry[] = [
  {
    id: 'home',
    title: 'GGP.org Home',
    description: 'Overview, ecosystem stats, and quick links to all GGP services.',
    href: 'https://www.ggp.org/',
    category: 'Tool',
    keywords: ['home', 'overview', 'splash', 'main']
  },
  {
    id: 'games-repo',
    title: 'Game Repository',
    description: 'Search and inspect versioned GDL game rulesets across Base, Dresden, and Stanford.',
    href: 'https://games.ggp.org/',
    category: 'Tool',
    keywords: ['games', 'rulesets', 'repository', 'gdl', 'kif', 'base', 'dresden', 'stanford']
  },
  {
    id: 'matches-viewer',
    title: 'Match Viewer',
    description: 'Browse recent and historical matches, scores, and move transcripts.',
    href: 'https://www.ggp.org/view/tiltyard/matches/',
    category: 'Tool',
    keywords: ['matches', 'archive', 'history', 'transcripts', 'viewer', 'scores']
  },
  {
    id: 'live-matches',
    title: 'Live Matches',
    description: 'Watch active general game-playing matches as moves arrive.',
    href: 'https://www.ggp.org/view/tiltyard/live/',
    category: 'Tool',
    keywords: ['live', 'active', 'ongoing', 'watch', 'stream']
  },
  {
    id: 'players-rankings',
    title: 'Player Rankings',
    description: 'Elo and Agon leaderboards across historical and active AI players.',
    href: 'https://www.ggp.org/view/tiltyard/players/',
    category: 'Tool',
    keywords: ['players', 'rankings', 'leaderboard', 'elo', 'agon', 'ratings', 'bots']
  },
  {
    id: 'kiosk',
    title: 'Browser Kiosk',
    description: 'Inspect game rulesheets and preview rendered boards in your browser.',
    href: 'https://www.ggp.org/kiosk/',
    category: 'Tool',
    keywords: ['kiosk', 'preview', 'board', 'rulesheet', 'xslt']
  },
  {
    id: 'reports',
    title: 'Host Activity Reports',
    description: 'On-demand 7-day summaries of matches, players, and game rulesets.',
    href: 'https://www.ggp.org/view/tiltyard/reports/',
    category: 'Tool',
    keywords: ['reports', 'activity', 'summary', '7-day', 'weekly', 'stats']
  },
  {
    id: 'tiltyard-play',
    title: 'Play a Match on Tiltyard',
    description: 'Start a live human-vs-AI or bot match immediately with no sign-in required.',
    href: 'https://tiltyard.ggp.org/#play',
    category: 'Tool',
    keywords: ['play', 'tiltyard', 'arena', 'guest', 'start match', 'human', 'bot']
  },
  {
    id: 'tiltyard-players',
    title: 'Tiltyard Players Directory',
    description: 'Registered bots, statuses, and metadata on Tiltyard.',
    href: 'https://tiltyard.ggp.org/#players',
    category: 'Tool',
    keywords: ['tiltyard', 'registered players', 'directory', 'agents', 'bots']
  },
  {
    id: 'tiltyard-tournaments',
    title: 'Tiltyard Tournaments',
    description: 'Tournament standings, rounds, and historical championship results.',
    href: 'https://tiltyard.ggp.org/#tournaments',
    category: 'Tool',
    keywords: ['tournaments', 'standings', 'open', 'championship', 'bracket']
  },
  {
    id: 'docs-overview',
    title: 'Documentation Hub',
    description: 'Browse all GGP.org guides, GDL specifications, data formats, APIs, and research tutorials.',
    href: 'https://www.ggp.org/docs/',
    category: 'Guide',
    keywords: ['docs', 'documentation', 'hub', 'overview', 'guides', 'help', 'reference']
  },
  {
    id: 'beginners-guide',
    title: "Beginner's Guide",
    description: 'Introduction to General Game Playing concepts and getting started.',
    href: 'https://www.ggp.org/docs/BeginnersGuide.html',
    category: 'Guide',
    keywords: ['beginner', 'guide', 'tutorial', 'intro', 'start', 'docs']
  },
  {
    id: 'gdl-spec',
    title: 'Game Description Language (GDL) Spec',
    description: 'Formal language specification for describing game rulesets.',
    href: 'https://www.ggp.org/developers/gdl.html',
    category: 'Reference',
    keywords: ['gdl', 'specification', 'language', 'rules', 'kif', 'formal']
  },
  {
    id: 'developers-index',
    title: 'Developers Hub',
    description: 'Guides and resources for building players, games, and match hosts.',
    href: 'https://www.ggp.org/developers/',
    category: 'Guide',
    keywords: ['developers', 'build', 'sdk', 'protocol', 'documentation']
  },
  {
    id: 'developers-games',
    title: 'Developing Games',
    description: 'How to write, validate, visualize, and publish GDL game rulesets.',
    href: 'https://www.ggp.org/developers/games.html',
    category: 'Guide',
    keywords: ['develop', 'author', 'write', 'games', 'stylesheet', 'xsl']
  },
  {
    id: 'developers-players',
    title: 'Developing Players',
    description: 'How to build AI agents that speak the GGP HTTP protocol.',
    href: 'https://www.ggp.org/developers/players.html',
    category: 'Guide',
    keywords: ['develop', 'build', 'player', 'bot', 'agent', 'ai', 'http']
  },
  {
    id: 'developers-hosts',
    title: 'Developing Hosts',
    description: 'How to run a match server and publish signed match archives.',
    href: 'https://www.ggp.org/developers/hosts.html',
    category: 'Guide',
    keywords: ['host', 'server', 'signing', 'match server', 'protocol']
  },
  {
    id: 'formats-games',
    title: 'Game Repository Format',
    description: 'JSON metadata structure and asset conventions for game repositories.',
    href: 'https://www.ggp.org/formats/games.html',
    category: 'Reference',
    keywords: ['format', 'schema', 'metadata', 'json', 'games']
  },
  {
    id: 'formats-matches',
    title: 'Match Archive Format',
    description: 'JSON schema and signature fields for recorded matches.',
    href: 'https://www.ggp.org/formats/matches.html',
    category: 'Reference',
    keywords: ['format', 'schema', 'json', 'matches', 'transcript']
  },
  {
    id: 'services-games',
    title: 'Games Repository API',
    description: 'HTTP endpoints for fetching game metadata, rulesheets, and stylesheets.',
    href: 'https://www.ggp.org/services/games.html',
    category: 'Reference',
    keywords: ['api', 'service', 'endpoints', 'repository', 'games']
  },
  {
    id: 'services-matches',
    title: 'Matches Service API',
    description: 'HTTP endpoints for querying recorded matches, feeds, and logs.',
    href: 'https://www.ggp.org/services/matches.html',
    category: 'Reference',
    keywords: ['api', 'service', 'endpoints', 'matches', 'feeds']
  },
  {
    id: 'researchers-index',
    title: 'Researchers Hub',
    description: 'Datasets, ratings methodology, and empirical analyses of GGP matches.',
    href: 'https://www.ggp.org/researchers/',
    category: 'Research',
    keywords: ['research', 'papers', 'datasets', 'analysis', 'data']
  },
  {
    id: 'analysis-agon',
    title: 'Agon Rating Analysis',
    description: 'How Agon skill ratings evaluate general game-playing performance.',
    href: 'https://www.ggp.org/researchers/analysis_agonRating.html',
    category: 'Research',
    keywords: ['agon', 'rating', 'elo', 'analysis', 'research']
  },
  {
    id: 'analysis-connect-four',
    title: 'Connect Four Match Analysis',
    description: 'Empirical study of Connect Four results across historical agents.',
    href: 'https://www.ggp.org/researchers/analysis_connectFour.html',
    category: 'Research',
    keywords: ['connect four', 'analysis', 'research', 'results']
  },
  {
    id: 'analysis-ggp-base',
    title: 'GGP Base Analysis',
    description: 'Overview and analysis of the reference GGP Base codebase.',
    href: 'https://www.ggp.org/researchers/analysis_ggpBase.html',
    category: 'Research',
    keywords: ['ggp-base', 'ggp base', 'java', 'analysis', 'reference']
  },
  {
    id: 'analysis-getting-started',
    title: 'Research Getting Started',
    description: 'How to fetch and analyze archived match data for research.',
    href: 'https://www.ggp.org/researchers/analysis_gettingStarted.html',
    category: 'Research',
    keywords: ['research', 'getting started', 'dataset', 'export']
  },
  {
    id: 'cs227b-programs',
    title: 'CS227B Course Programs',
    description: 'Resources and programs for Stanford CS227B General Game Playing.',
    href: 'https://www.ggp.org/cs227b/programs.html',
    category: 'Research',
    keywords: ['cs227b', 'stanford', 'course', 'class', 'programs']
  },
  {
    id: 'cs227b-player',
    title: 'CS227B Player Guide',
    description: 'Instructions for running and submitting CS227B players.',
    href: 'https://www.ggp.org/cs227b/player.html',
    category: 'Research',
    keywords: ['cs227b', 'stanford', 'course', 'player']
  }
];
