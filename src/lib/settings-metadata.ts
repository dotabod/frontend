import CommandDetail from '@/components/Dashboard/command-detail'
import type { CommandKeys, defaultSettings, SettingKeys } from '@/lib/default-settings'
import { isFeatureEnabled } from '@/lib/feature-flags'

type SettingCategory =
  | 'obs'
  | 'overlay'
  | 'chat'
  | 'stream'
  | 'mmr'
  | 'bets'
  | 'commands'
  | 'display'
  | 'advanced'
  | 'setup'

export interface SettingMetadata {
  key: string
  label: string
  description: string
  searchTerms: string[]
  category: SettingCategory
  page: {
    path: string
    // DOM id to scroll to. Must exist on the page.
    section?: string
  }
}

type SearchEntry = Omit<SettingMetadata, 'key'>

type ChatterKey = keyof typeof defaultSettings.chatters

// Settings with no control anywhere in the dashboard, so there is nothing to link to.
type SettingWithoutControl =
  | 'crypto_payment_interest'
  | 'customMmr'
  | 'lastFmRefreshRate'
  | 'only-block-ranked'
  | 'winProbabilityOverlayIntervalMinutes'

// Commands and chatters are indexed separately below.
type IndexedSetting = Exclude<SettingKeys, CommandKeys | SettingWithoutControl | 'chatters'>

const OVERVIEW = '/dashboard/features'
const OVERLAY = '/dashboard/features/overlay'
const CHAT = '/dashboard/features/chat'
const ADVANCED = '/dashboard/features/advanced'
const COMMANDS = '/dashboard/commands'
const OBS_SETUP = '/dashboard?step=3&overlayType=auto'

const MMR_TRACKER = { path: OVERVIEW, section: 'mmr-tracker' }
const CHAT_ALERTS = { path: CHAT, section: 'new-features' }
const SCENE_SWITCHER = { path: ADVANCED, section: 'scene-switcher' }
const RANK_OVERLAY = { path: OVERLAY, section: 'mmr-overlay' }
const TRANSLATION = { path: OVERLAY, section: 'auto-translate' }
const NOTABLE_PLAYERS = { path: OVERLAY, section: 'notable-players' }
const QUEUE_BLOCKER = { path: OVERLAY, section: 'queue-blocker' }

// These records are exhaustive on purpose: adding a setting to defaultSettings
// without making it searchable is a type error.
const settings: Record<IndexedSetting, SearchEntry> = {
  aegis: {
    category: 'overlay',
    description: 'Display Aegis expiration timer',
    label: 'Aegis timer',
    page: { path: OVERLAY, section: 'rosh' },
    searchTerms: ['aegis', 'timer', 'roshan', 'expiration'],
  },
  autoCommandsOnMatchStart: {
    category: 'advanced',
    description: 'Send selected commands to chat when your hero loads into the match',
    label: 'Auto commands on match start',
    page: { path: ADVANCED, section: 'auto-commands' },
    searchTerms: ['automatic', 'commands', 'match start', 'np', 'smurfs', 'gm', 'lg', 'avg'],
  },
  autoOptInNewFeatures: {
    category: 'advanced',
    description:
      'Automatically enable new Dotabod features (chat, overlay, and more) as they launch',
    label: 'Auto-enable new features',
    page: { path: OVERVIEW, section: 'new-features' },
    searchTerms: ['new', 'features', 'auto', 'opt in', 'updates', 'beta'],
  },
  autoTranslate: {
    category: 'chat',
    description: 'Translate incoming in-game chat in Twitch chat',
    label: 'Automatic translation',
    page: TRANSLATION,
    searchTerms: ['translate', 'translation', 'translator', 'language', 'messages', 'auto'],
  },
  battlepass: {
    category: 'overlay',
    description: 'Position the overlay for the battle pass HUD',
    label: 'Battlepass HUD',
    page: { path: OVERLAY, section: 'minimap' },
    searchTerms: ['battlepass', 'battle pass', 'hud', 'minimap', 'position'],
  },
  bets: {
    category: 'bets',
    description: 'Start Twitch predictions automatically',
    label: 'Twitch predictions',
    page: { path: OVERVIEW, section: 'bets' },
    searchTerms: ['bets', 'betting system', 'predictions', 'gamble', 'wager', 'channel points'],
  },
  betsInfo: {
    category: 'bets',
    description: 'Customize the prediction title, outcomes, and duration',
    label: 'Prediction settings',
    page: { path: OVERVIEW, section: 'bets' },
    searchTerms: ['bets', 'predictions', 'title', 'yes', 'no', 'duration', 'outcome', 'custom'],
  },
  chatter: {
    category: 'chat',
    description: 'Post match updates in Twitch chat',
    label: 'Match announcements',
    page: { path: CHAT, section: 'chatter-toggle' },
    searchTerms: ['chat bot', 'chatter', 'automatic', 'messages', 'events'],
  },
  cosmeticsAnnounce: {
    category: 'chat',
    description: 'Announce your equipped cosmetic set in chat with a link to your collection',
    label: 'Cosmetic set announcements',
    page: CHAT_ALERTS,
    searchTerms: ['cosmetic', 'set', 'loadout', 'items', 'hero', 'skins', 'new features'],
  },
  disableAutoClipping: {
    category: 'advanced',
    description: 'Vision fallback that powers !np, !gm, and other commands at 8500+ MMR',
    label: 'High-MMR match detection',
    page: { path: ADVANCED, section: 'clipping' },
    searchTerms: [
      'disable',
      'auto',
      'clip',
      'clipping',
      'twitch',
      'np',
      'gm',
      'commands',
      'vision',
      'mmr',
      'immortal',
    ],
  },
  discardZeroBets: {
    category: 'bets',
    description: 'Refund predictions when one side has no bets',
    label: 'Refund one-sided predictions',
    page: { path: OVERVIEW, section: 'bets' },
    searchTerms: ['bets', 'predictions', 'refund', 'cancel', 'discard', 'zero', 'empty'],
  },
  lastFmOverlay: {
    category: 'overlay',
    description: 'Show the currently playing song from Spotify, YouTube, or Last.fm',
    label: 'Currently playing song',
    page: { path: OVERLAY, section: 'lastfm' },
    searchTerms: ['song', 'music', 'spotify', 'youtube', 'lastfm', 'last.fm', 'now playing'],
  },
  lastFmUsername: {
    category: 'overlay',
    description: 'Account used to look up the song you are playing',
    label: 'Last.fm username',
    page: { path: OVERLAY, section: 'lastfm' },
    searchTerms: ['song', 'music', 'spotify', 'youtube', 'lastfm', 'account'],
  },
  livePolls: {
    category: 'overlay',
    description: 'Show live Twitch predictions and polls on stream',
    label: 'Live betting and polls overlay',
    page: { path: OVERLAY, section: 'bets-overlay' },
    searchTerms: ['poll overlay', 'bets', 'predictions', 'voting', 'twitch', 'channel points'],
  },
  'minimap-blocker': {
    category: 'overlay',
    description: 'Hide minimap to prevent stream sniping',
    label: 'Minimap blocker',
    page: { path: OVERLAY, section: 'minimap' },
    searchTerms: ['minimap', 'blocker', 'hide', 'stream', 'snipe', 'sniping', 'anti-snipe'],
  },
  'minimap-opacity': {
    category: 'overlay',
    description: 'Choose how much of the minimap the blocker hides',
    label: 'Minimap blocker intensity',
    page: { path: OVERLAY, section: 'minimap' },
    searchTerms: ['minimap', 'blocker', 'opacity', 'transparency', 'intensity', 'fog', 'wards'],
  },
  'minimap-simple': {
    category: 'overlay',
    description: 'Match the simple minimap background from your Dota settings',
    label: 'Simple minimap background',
    page: { path: OVERLAY, section: 'minimap' },
    searchTerms: ['simple', 'minimap blocker', 'background', 'style'],
  },
  'minimap-xl': {
    category: 'overlay',
    description: 'Match the extra large minimap size from your Dota settings',
    label: 'Extra large minimap',
    page: { path: OVERLAY, section: 'minimap' },
    searchTerms: ['xl minimap', 'large', 'size', 'big'],
  },
  minimapRight: {
    category: 'overlay',
    description: 'Position the overlay for a minimap on the right side of the screen',
    label: 'Right side minimap',
    page: { path: OVERLAY, section: 'minimap' },
    searchTerms: ['minimap', 'right', 'side', 'position', 'flip'],
  },
  mmr: {
    category: 'mmr',
    description: 'Set your current MMR for each Steam account',
    label: 'Your MMR',
    page: MMR_TRACKER,
    searchTerms: ['mmr', 'rating', 'rank', 'set', 'custom', 'manual', 'override', 'steam account'],
  },
  'mmr-tracker': {
    category: 'mmr',
    description: 'Update your MMR after every match',
    label: 'MMR tracker',
    page: MMR_TRACKER,
    searchTerms: ['mmr', 'tracker', 'rating', 'rank', 'elo'],
  },
  notablePlayersOverlay: {
    category: 'overlay',
    description: 'Show notable players in your match under the hero top bar',
    label: 'Notable players overlay',
    page: NOTABLE_PLAYERS,
    searchTerms: ['notable', 'players', 'pros', 'famous', 'track', 'np'],
  },
  notablePlayersOverlayFlags: {
    category: 'overlay',
    description: 'Show country flags next to notable players on the overlay',
    label: 'Country flags in overlay',
    page: NOTABLE_PLAYERS,
    searchTerms: ['country', 'flags', 'nationality'],
  },
  notablePlayersOverlayFlagsCmd: {
    category: 'chat',
    description: 'Show country flags next to notable players in chat',
    label: 'Country flags in !np',
    page: NOTABLE_PLAYERS,
    searchTerms: ['country', 'flags', 'nationality', 'np'],
  },
  'obs-dc': {
    category: 'obs',
    description: 'OBS scene to switch to when you disconnect or leave a game',
    label: 'Game disconnected scene',
    page: SCENE_SWITCHER,
    searchTerms: ['obs', 'scene', 'switcher', 'disconnect', 'leave'],
  },
  'obs-minimap': {
    category: 'obs',
    description: 'OBS scene to switch to when the minimap is shown',
    label: 'Minimap blocker scene',
    page: SCENE_SWITCHER,
    searchTerms: ['obs', 'scene', 'switcher', 'minimap'],
  },
  'obs-picks': {
    category: 'obs',
    description: 'OBS scene to switch to when hero picks are shown',
    label: 'Picks blocker scene',
    page: SCENE_SWITCHER,
    searchTerms: ['obs', 'scene', 'switcher', 'picks', 'draft'],
  },
  'obs-scene-switcher': {
    category: 'advanced',
    description: 'Automatically switch OBS scenes as the game state changes',
    label: 'OBS scene switcher',
    page: SCENE_SWITCHER,
    searchTerms: ['scene', 'switch', 'switcher', 'obs', 'automatic'],
  },
  obsServerPassword: {
    category: 'obs',
    description: 'Password for the OBS WebSocket connection',
    label: 'OBS WebSocket password',
    page: { path: OBS_SETUP },
    searchTerms: ['obs server password', 'websocket', 'connection', 'connect'],
  },
  obsServerPort: {
    category: 'obs',
    description: 'Port number for the OBS WebSocket connection',
    label: 'OBS WebSocket port',
    page: { path: OBS_SETUP },
    searchTerms: ['obs server port', 'websocket', 'connection', 'connect'],
  },
  onlyParty: {
    category: 'mmr',
    description: 'Award 20 MMR per match instead of 25',
    label: 'Party queue only',
    page: MMR_TRACKER,
    searchTerms: ['party', 'queue', 'mmr', 'team', 'stack'],
  },
  'picks-blocker': {
    category: 'overlay',
    description: 'Hide hero picks during draft',
    label: 'Picks blocker',
    page: { path: OVERLAY, section: 'picks' },
    searchTerms: ['picks', 'blocker', 'draft', 'hide', 'heroes', 'snipe'],
  },
  queueBlocker: {
    category: 'overlay',
    description: 'Hide the Play Dota and Finding Match indicators',
    label: 'Queue blocker',
    page: QUEUE_BLOCKER,
    searchTerms: ['queue', 'blocker', 'hide', 'timer', 'matchmaking', 'snipe'],
  },
  queueBlockerFindMatch: {
    category: 'overlay',
    description: 'Show a finding match indicator on the queue blocker',
    label: 'Show finding match',
    page: QUEUE_BLOCKER,
    searchTerms: ['queue', 'blocker', 'finding match', 'matchmaking'],
  },
  queueBlockerFindMatchText: {
    category: 'overlay',
    description: 'Text shown on the queue blocker while finding a match',
    label: 'Custom find match text',
    page: QUEUE_BLOCKER,
    searchTerms: ['queue', 'blocker', 'finding match', 'text', 'custom', 'region'],
  },
  rankOnly: {
    category: 'chat',
    description: 'Only let viewers at or above a chosen rank chat',
    label: 'Rank-only chat',
    page: { path: OVERVIEW, section: 'rank-only' },
    searchTerms: ['rank only', 'minimum rank', 'verified', 'restrict', 'herald', 'immortal'],
  },
  rosh: {
    category: 'overlay',
    description: 'Track Roshan respawn timer',
    label: 'Roshan timer',
    page: { path: OVERLAY, section: 'rosh' },
    searchTerms: ['roshan', 'rosh', 'timer', 'respawn'],
  },
  showRankImage: {
    category: 'display',
    description: 'Display your rank medal on the overlay',
    label: 'Show rank badge',
    page: RANK_OVERLAY,
    searchTerms: ['show', 'rank', 'image', 'medal', 'badge', 'icon'],
  },
  showRankLeader: {
    category: 'display',
    description: 'Display your leaderboard position on the overlay',
    label: 'Show leaderboard ranking',
    page: RANK_OVERLAY,
    searchTerms: ['show', 'rank', 'leader', 'leaderboard', 'top'],
  },
  showRankMmr: {
    category: 'display',
    description: 'Display your current MMR on the overlay',
    label: 'Show MMR',
    page: RANK_OVERLAY,
    searchTerms: ['show', 'rank', 'mmr overlay', 'display', 'rating'],
  },
  smokeActivated: {
    category: 'chat',
    description: 'Rib you in chat when your team pops Smoke of Deceit without you',
    label: 'Team smoke alerts',
    page: CHAT_ALERTS,
    searchTerms: ['smoke', 'gank', 'deceit', 'activated', 'team', 'new features'],
  },
  streamDelay: {
    category: 'stream',
    description: "Delay Dotabod's responses to game events",
    label: 'Stream delay',
    page: { path: OVERVIEW, section: 'stream-delay' },
    searchTerms: ['stream', 'delay', 'latency', 'offset', 'seconds', 'minutes'],
  },
  streamersAnnounce: {
    category: 'chat',
    description: 'Announce how many other Dotabod streamers are in your match when it starts',
    label: 'Announce other streamers',
    page: NOTABLE_PLAYERS,
    searchTerms: ['streamers', 'count', 'match start', 'announce'],
  },
  streamersNpSuffix: {
    category: 'chat',
    description: 'Add an anonymous count of other Dotabod streamers to !np',
    label: 'Streamer count in !np',
    page: NOTABLE_PLAYERS,
    searchTerms: ['streamers', 'count', 'anonymous', 'np', 'notable players'],
  },
  tellChatBets: {
    category: 'chat',
    description: 'Announce prediction changes in chat',
    label: 'Prediction announcements',
    page: { path: CHAT, section: 'tellChatBets' },
    searchTerms: ['bets', 'predictions', 'announce', 'chat'],
  },
  tellChatNewMMR: {
    category: 'chat',
    description: 'Announce MMR changes in chat after a match or a manual update',
    label: 'MMR change announcements',
    page: { path: CHAT, section: 'tellChatNewMMR' },
    searchTerms: ['mmr', 'announce', 'chat', 'rating'],
  },
  translateOnOverlay: {
    category: 'overlay',
    description: 'Show translated in-game chat on your overlay',
    label: 'Show translations on overlay',
    page: TRANSLATION,
    searchTerms: ['translate', 'translation', 'translator', 'language', 'messages', 'chat'],
  },
  translationLanguage: {
    category: 'chat',
    description: 'Language that in-game chat is translated into',
    label: 'Translation target language',
    page: TRANSLATION,
    searchTerms: ['translate', 'translation', 'translator', 'language', 'target'],
  },
  winProbabilityOverlay: {
    category: 'overlay',
    description: 'Show win probability for top-100 Immortal matches',
    label: 'Win probability overlay',
    page: { path: OVERLAY, section: 'win-probability' },
    searchTerms: ['win', 'probability', 'chance', 'prediction', 'real-time'],
  },
  wlStatsDays: {
    category: 'overlay',
    description: 'Set the duration of a fixed win/loss challenge',
    label: 'Win/loss challenge duration',
    page: { path: OVERLAY, section: 'wl' },
    searchTerms: ['win', 'loss', 'wl', 'record', 'stats window', 'days', 'challenge'],
  },
  wlStatsStartDate: {
    category: 'overlay',
    description: 'Set the date a win/loss challenge begins',
    label: 'Win/loss challenge start date',
    page: { path: OVERLAY, section: 'wl' },
    searchTerms: ['win', 'loss', 'wl', 'record', 'stats', 'date', 'challenge', 'start'],
  },
}

const chatters: Record<ChatterKey, Pick<SearchEntry, 'label' | 'description' | 'searchTerms'>> = {
  bounties: {
    description: 'Announce bounty rune pickups',
    label: 'Bounty runes',
    searchTerms: ['bounty', 'runes', 'pickup', 'gold'],
  },
  commandsReady: {
    description: 'Announce when match commands are available',
    label: 'Commands ready',
    searchTerms: ['commands', 'ready', 'match', 'data', 'found'],
  },
  dotapatch: {
    description: 'Announce new Dota 2 patches',
    label: 'Dota patch',
    searchTerms: ['dota', 'patch', 'update', 'new', 'version'],
  },
  firstBloodDeath: {
    description: 'Announce when you give first blood',
    label: 'First blood death',
    searchTerms: ['first', 'blood', 'death', 'give', 'kill'],
  },
  killstreak: {
    description: 'Announce kill streaks',
    label: 'Kill streaks',
    searchTerms: ['kill', 'streak', 'rampage', 'ultra'],
  },
  matchOutcome: {
    description: 'Announce match results',
    label: 'Match outcome',
    searchTerms: ['match', 'outcome', 'win', 'loss', 'result'],
  },
  midas: {
    description: 'Remind you when Hand of Midas is ready and unused',
    label: 'Midas reminder',
    searchTerms: ['midas', 'timer', 'item', 'gold'],
  },
  neutralItems: {
    description: 'Announce when neutral item tiers become available',
    label: 'Neutral items',
    searchTerms: ['neutral', 'items', 'tier', 'available', 'jungle'],
  },
  noTp: {
    description: "Alert when you don't have a TP scroll",
    label: 'No TP alert',
    searchTerms: ['no', 'tp', 'scroll', 'teleport', 'missing'],
  },
  passiveDeath: {
    description: 'Announce deaths with unused consumables',
    label: 'Passive death',
    searchTerms: ['passive', 'death', 'faerie', 'fire', 'stick', 'items'],
  },
  pause: {
    description: 'Announce when the game is paused',
    label: 'Pause announcements',
    searchTerms: ['pause', 'announcement', 'game'],
  },
  powerTreads: {
    description: 'Report mana saved by toggling power treads',
    label: 'Power treads toggle',
    searchTerms: ['power', 'treads', 'toggle', 'mana', 'save', 'stats'],
  },
  roshDeny: {
    description: 'Announce when the aegis is denied',
    label: 'Aegis deny',
    searchTerms: ['aegis', 'deny', 'roshan', 'rosh'],
  },
  roshPickup: {
    description: 'Announce when the aegis is picked up',
    label: 'Aegis pickup',
    searchTerms: ['aegis', 'pickup', 'roshan', 'rosh'],
  },
  roshanKilled: {
    description: 'Announce Roshan kills and the next respawn window',
    label: 'Roshan killed',
    searchTerms: ['roshan', 'killed', 'rosh', 'respawn'],
  },
  smoke: {
    description: 'Announce when your hero is smoked',
    label: 'Hero smoked',
    searchTerms: ['smoke', 'gank', 'alert', 'warning', 'deceit'],
  },
  tip: {
    description: 'React to tips in game',
    label: 'Tip messages',
    searchTerms: ['tip', 'reaction', 'message'],
  },
}

// Dashboard features that aren't backed by a key in defaultSettings.
const otherFeatures: SettingMetadata[] = [
  {
    category: 'display',
    description: 'Language Dotabod uses in Twitch chat',
    key: 'locale',
    label: 'Bot language',
    page: { path: OVERVIEW, section: 'language' },
    searchTerms: ['language', 'locale', 'translate', 'translation', 'internationalization', 'i18n'],
  },
  {
    category: 'overlay',
    description: 'Show your win/loss record on stream and in !wl',
    key: 'wl',
    label: 'Win/loss overlay',
    page: { path: OVERLAY, section: 'wl' },
    searchTerms: ['win', 'loss', 'wl', 'record', 'stats', 'score'],
  },
  {
    category: 'overlay',
    description: 'Add off-stream games or correct a missed result',
    key: 'wl-adjustment',
    label: 'Win/loss correction',
    page: { path: OVERLAY, section: 'wl' },
    searchTerms: ['win', 'loss', 'wl', 'record', 'adjust', 'fix', 'missed', 'ranked', 'unranked'],
  },
  {
    category: 'setup',
    description: 'Let Dotabod moderate your Twitch channel',
    key: 'setup-moderator',
    label: 'Twitch moderator access',
    page: { path: '/dashboard?step=1' },
    searchTerms: ['mod', 'moderator', 'twitch', 'permission', '/mod dotabod'],
  },
  {
    category: 'setup',
    description: 'Add the emotes Dotabod uses in chat',
    key: 'setup-7tv',
    label: '7TV emotes',
    page: { path: '/dashboard?step=1' },
    searchTerms: ['7tv', 'seventv', 'emotes', 'emote set', 'editor'],
  },
  {
    category: 'setup',
    description: 'Install the config file that sends Dota 2 game data to Dotabod',
    key: 'setup-gsi',
    label: 'Dota 2 game data (GSI)',
    page: { path: '/dashboard?step=2' },
    searchTerms: ['gsi', 'cfg', 'config', 'game state integration', 'installer', 'powershell'],
  },
  {
    category: 'setup',
    description: 'Add the Dotabod browser source to OBS',
    key: 'setup-overlay',
    label: 'OBS overlay setup',
    page: { path: '/dashboard?step=3' },
    searchTerms: [
      'overlay',
      'browser source',
      'url',
      'obs server url',
      'streamlabs',
      'websocket',
      'address',
    ],
  },
  {
    category: 'setup',
    description: 'Link the Steam account you play Dota 2 on',
    key: 'setup-steam',
    label: 'Connect Steam',
    page: { path: '/dashboard?step=4' },
    searchTerms: ['steam', 'link', 'account', 'connect'],
  },
]

// Synonyms that a command's own title, description and aliases don't cover.
const commandSynonyms: Partial<Record<CommandKeys, string[]>> = {
  commandAghs: ['aghanims', 'ability'],
  commandAvg: ['stats'],
  commandBeta: ['testing'],
  commandCommands: ['help'],
  commandDisable: ['status'],
  commandDotabod: ['info'],
  commandDotabuff: ['profile'],
  commandHero: ['character'],
  commandInnate: ['passive', 'skill'],
  commandItems: ['equipment'],
  commandLastFm: ['song', 'spotify', 'youtube', 'track'],
  commandLocale: ['language'],
  commandMmr: ['rating'],
  commandNP: ['notable'],
  commandOnline: ['force'],
  commandOnly: ['restriction'],
  commandOpendota: ['profile'],
  commandPing: ['test'],
  commandProfile: ['stats', 'check', 'player'],
  commandRanked: ['type'],
  commandRefresh: ['obs'],
  commandResetwl: ['reset win/loss'],
  commandRosh: ['timer'],
  commandSetmmr: ['manual'],
  commandShard: ['aghanims', 'ability'],
  commandSpectators: ['viewers'],
  commandSteam: ['profile', 'link'],
  commandVersion: ['update', 'build'],
  commandWL: ['record'],
  commandWinProbability: ['chance', 'prediction'],
}

const synonymsByCommand = new Map(Object.entries(commandSynonyms))

const commandEntries = Object.entries(CommandDetail).map(([key, command]): SettingMetadata => {
  const { alias = [], allowed, cmd, description, title } = command
  // Drop example arguments, e.g. "!aghs jug".
  const [name] = cmd.split(' ')
  return {
    category: 'commands',
    description,
    key,
    // Command suggestions is a toggle with no chat command of its own.
    label: name ? `${name} · ${title}` : title,
    page: { path: COMMANDS, section: key },
    searchTerms: [
      ...(name ? [name.slice(1)] : []),
      ...alias.map((value) => `!${value}`),
      ...alias,
      ...(synonymsByCommand.get(key) ?? []),
      'command',
      ...(allowed === 'mods' ? ['mod only'] : []),
    ].map((term) => term.toLowerCase()),
  }
})

export const settingsMetadata: SettingMetadata[] = [
  ...Object.entries(settings).flatMap(([key, entry]) =>
    key === 'lastFmOverlay' && !isFeatureEnabled('enableLastFmOverlay') ? [] : [{ ...entry, key }],
  ),
  ...otherFeatures,
  ...Object.entries(chatters).map(([key, entry]): SettingMetadata => ({
    ...entry,
    category: 'chat',
    key: `chatters.${key}`,
    page: { path: CHAT, section: `chatters.${key}` },
    searchTerms: [...entry.searchTerms, 'chat'],
  })),
  ...commandEntries,
]
