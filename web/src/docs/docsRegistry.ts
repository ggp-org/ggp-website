import beginnersGuideHtml from './content/beginners-guide.html?raw';
import developersIndexHtml from './content/developers-index.html?raw';
import developersGdlHtml from './content/developers-gdl.html?raw';
import developersPlayersHtml from './content/developers-players.html?raw';
import developersGamesHtml from './content/developers-games.html?raw';
import developersHostsHtml from './content/developers-hosts.html?raw';
import researchersIndexHtml from './content/researchers-index.html?raw';
import researchersGettingStartedHtml from './content/researchers-getting-started.html?raw';
import researchersGgpBaseHtml from './content/researchers-ggp-base.html?raw';
import researchersConnectFourHtml from './content/researchers-connect-four.html?raw';
import researchersAgonRatingHtml from './content/researchers-agon-rating.html?raw';
import formatsGamesHtml from './content/formats-games.html?raw';
import formatsMatchesHtml from './content/formats-matches.html?raw';
import servicesGamesHtml from './content/services-games.html?raw';
import servicesMatchesHtml from './content/services-matches.html?raw';
import cs227bProgramsHtml from './content/cs227b-programs.html?raw';
import cs227bPlayerHtml from './content/cs227b-player.html?raw';

export interface DocPageEntry {
  id: string;
  section: string;
  title: string;
  path: string;
  summary: string;
  html?: string;
  liveStats?: boolean;
}

export interface DocSectionGroup {
  id: string;
  label: string;
  summary: string;
  href: string;
  pages: DocPageEntry[];
}

export const DOC_PAGES: DocPageEntry[] = [
  {
    id: 'docs-overview',
    section: 'Getting Started',
    title: 'Documentation Hub',
    path: '/docs/',
    summary: 'Guides, specifications, data formats, service APIs, and research tutorials for General Game Playing.'
  },
  {
    id: 'beginners-guide',
    section: 'Getting Started',
    title: "Beginner's Guide",
    path: '/docs/BeginnersGuide.html',
    summary: 'What General Game Playing is and how to explore the GGP ecosystem.',
    html: beginnersGuideHtml
  },
  {
    id: 'developers-index',
    section: 'for Developers',
    title: 'GGP.org for Developers',
    path: '/developers/',
    summary: 'Build GDL games, AI players, and match hosting servers using open standards.',
    html: developersIndexHtml
  },
  {
    id: 'developers-gdl',
    section: 'for Developers',
    title: 'The GDL Class Hierarchy',
    path: '/developers/gdl.html',
    summary: 'Diagrams showing how GGP Base represents game rules as Gdl objects.',
    html: developersGdlHtml
  },
  {
    id: 'developers-players',
    section: 'for Developers',
    title: 'Developing Players',
    path: '/developers/players.html',
    summary: 'Build AI agents that speak the General Game Playing HTTP protocol.',
    html: developersPlayersHtml
  },
  {
    id: 'developers-games',
    section: 'for Developers',
    title: 'Developing Games',
    path: '/developers/games.html',
    summary: 'Author, validate, visualize, and publish versioned GDL game rulesets.',
    html: developersGamesHtml
  },
  {
    id: 'developers-hosts',
    section: 'for Developers',
    title: 'Developing Match Hosts',
    path: '/developers/hosts.html',
    summary: 'Run match servers and publish signed match transcripts.',
    html: developersHostsHtml
  },
  {
    id: 'researchers-index',
    section: 'for Researchers',
    title: 'GGP.org for Researchers',
    path: '/researchers/',
    summary: 'Explore historical match archives, game repositories, and downloadable datasets.',
    html: researchersIndexHtml,
    liveStats: true
  },
  {
    id: 'researchers-getting-started',
    section: 'for Researchers',
    title: 'Getting Started with Match Data',
    path: '/researchers/analysis_gettingStarted.html',
    summary: 'Inspect archived match JSON datasets using command-line tools like jq.',
    html: researchersGettingStartedHtml
  },
  {
    id: 'researchers-connect-four',
    section: 'for Researchers',
    title: 'Connect Four Match Analysis',
    path: '/researchers/analysis_connectFour.html',
    summary: 'Empirical study of historical Connect Four opening moves and outcomes.',
    html: researchersConnectFourHtml
  },
  {
    id: 'researchers-agon-rating',
    section: 'for Researchers',
    title: 'Agon Rating Analysis',
    path: '/researchers/analysis_agonRating.html',
    summary: 'How the Agon rating system evaluates general game-playing agents.',
    html: researchersAgonRatingHtml
  },
  {
    id: 'researchers-ggp-base',
    section: 'for Researchers',
    title: 'Analyzing Matches with GGP Base',
    path: '/researchers/analysis_ggpBase.html',
    summary: 'Load and analyze archived matches programmatically using GGP Base.',
    html: researchersGgpBaseHtml
  },
  {
    id: 'formats-games',
    section: 'Data Formats',
    title: 'GGP.org Game Packaging Format',
    path: '/formats/games.html',
    summary: 'JSON metadata structure, rulesheets, stylesheets, and UI assets for game packages.',
    html: formatsGamesHtml
  },
  {
    id: 'formats-matches',
    section: 'Data Formats',
    title: 'GGP.org Match Data Format',
    path: '/formats/matches.html',
    summary: 'JSON schema and cryptographic signature format for recorded matches.',
    html: formatsMatchesHtml
  },
  {
    id: 'services-games',
    section: 'Services API',
    title: 'GGP.org Game Services',
    path: '/services/games.html',
    summary: 'HTTP endpoints for discovering and fetching versioned game rulesets.',
    html: servicesGamesHtml
  },
  {
    id: 'services-matches',
    section: 'Services API',
    title: 'GGP.org Match Services',
    path: '/services/matches.html',
    summary: 'HTTP endpoints and feeds for publishing and retrieving recorded matches.',
    html: servicesMatchesHtml
  },
  {
    id: 'cs227b-programs',
    section: 'CS227B Course',
    title: 'CS227B Programs',
    path: '/cs227b/programs.html',
    summary: 'Downloads and tools for Stanford CS227B General Game Playing.',
    html: cs227bProgramsHtml
  },
  {
    id: 'cs227b-player',
    section: 'CS227B Course',
    title: 'CS227B Player Tutorial',
    path: '/cs227b/player.html',
    summary: 'Step-by-step walkthrough for setting up and running the configurable player.',
    html: cs227bPlayerHtml
  }
];

export const DOCS_SECTIONS: DocSectionGroup[] = [
  {
    id: 'getting-started',
    label: 'Getting Started',
    summary: 'Introduction to General Game Playing and how the ecosystem fits together.',
    href: '/docs/BeginnersGuide.html',
    pages: DOC_PAGES.filter((p) => p.section === 'Getting Started')
  },
  {
    id: 'developers',
    label: 'for Developers',
    summary: 'Build GDL games, AI players, and match hosting servers.',
    href: '/developers/',
    pages: DOC_PAGES.filter((p) => p.section === 'for Developers')
  },
  {
    id: 'researchers',
    label: 'for Researchers',
    summary: 'Download historical match archives and reproduce empirical analyses.',
    href: '/researchers/',
    pages: DOC_PAGES.filter((p) => p.section === 'for Researchers')
  },
  {
    id: 'formats',
    label: 'Data Formats',
    summary: 'JSON schemas for game packages and signed match transcripts.',
    href: '/formats/games.html',
    pages: DOC_PAGES.filter((p) => p.section === 'Data Formats')
  },
  {
    id: 'services',
    label: 'Services API',
    summary: 'Public HTTP endpoints and feeds for repositories and matches.',
    href: '/services/games.html',
    pages: DOC_PAGES.filter((p) => p.section === 'Services API')
  },
  {
    id: 'cs227b',
    label: 'CS227B Course',
    summary: 'Historical Stanford course software and configurable player tutorial.',
    href: '/cs227b/programs.html',
    pages: DOC_PAGES.filter((p) => p.section === 'CS227B Course')
  }
];

function normalizeDocPath(pathname: string): string {
  const clean = pathname.split(/[?#]/, 1)[0] ?? '/';
  const withoutIndex = clean.replace(/\/index\.html$/i, '/');
  const trimmed = withoutIndex.replace(/\/+$/, '');
  return (trimmed || '/').toLowerCase();
}

export function findDocByPathname(pathname: string): DocPageEntry {
  const target = normalizeDocPath(pathname);
  const found = DOC_PAGES.find((page) => normalizeDocPath(page.path) === target);
  return found ?? DOC_PAGES[0]!;
}
