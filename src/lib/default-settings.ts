export const commands = {
  commandAPM: true,
  commandAghs: true,
  commandAvg: true,
  commandBeta: true,
  commandBuilds: true,
  commandCommands: true,
  commandCount: false,
  commandDelay: true,
  commandDisable: false,
  commandDotabod: true,
  commandDotabuff: true,
  commandFixdbl: true,
  commandFixparty: true,
  commandFriends: false,
  commandGM: true,
  commandGPM: true,
  commandGeo: true,
  commandHero: true,
  commandInnate: true,
  commandItems: true,
  commandLG: true,
  commandLGS: true,
  commandLastFm: false,
  commandLocale: true,
  commandLost: true,
  commandMatch: true,
  commandMmr: true,
  commandModsonly: true,
  commandMute: true,
  commandNP: true,
  commandOnline: true,
  commandOnly: true,
  commandOpendota: true,
  commandPing: true,
  commandPleb: true,
  commandProfile: true,
  commandRanked: true,
  commandRecent: true,
  commandRefresh: true,
  commandResetwl: true,
  commandRosh: true,
  commandSet: true,
  commandSetdelay: true,
  commandSetmmr: true,
  commandShard: true,
  commandSmurfs: true,
  commandSpectators: true,
  commandStats: true,
  commandSteam: true,
  commandStreamers: true,
  commandSuggestions: true,
  commandTest: false,
  commandToday: true,
  commandUnresolved: true,
  commandVersion: true,
  commandWL: true,
  commandWinProbability: true,
  commandWon: true,
  commandXPM: true,
}
export type CommandKeys = keyof typeof commands

interface ChallengeWindow {
  wlStatsDays: number | null
  wlStatsStartDate: string | null
}
const unsetDays: ChallengeWindow = {
  wlStatsDays: null,
  wlStatsStartDate: null,
}
interface FeatureOverrides {
  cosmeticsAnnounce: boolean | null
  smokeActivated: boolean | null
}
const featureOverrides: FeatureOverrides = {
  cosmeticsAnnounce: null,
  smokeActivated: null,
}
export const defaultSettings = {
  aegis: true,
  battlepass: false,
  bets: true,
  betsInfo: {
    duration: 4 * 60,
    no: 'No',
    title: 'Will we win with [heroname]?',
    yes: 'Yes',
  },
  chatter: true,
  chatters: {
    bounties: {
      enabled: true,
    },
    commandsReady: {
      enabled: true,
    },
    dotapatch: {
      enabled: true,
    },
    firstBloodDeath: {
      enabled: true,
    },
    killstreak: {
      enabled: true,
    },
    matchOutcome: {
      enabled: true,
    },
    midas: {
      enabled: true,
    },
    neutralItems: {
      enabled: false,
    },
    noTp: {
      enabled: true,
    },
    passiveDeath: {
      enabled: true,
    },
    pause: {
      enabled: true,
    },
    powerTreads: {
      enabled: true,
    },
    roshDeny: {
      enabled: true,
    },
    roshPickup: {
      enabled: true,
    },
    roshanKilled: {
      enabled: true,
    },
    smoke: {
      enabled: true,
    },
    tip: {
      enabled: true,
    },
  },
  customMmr: '[currentmmr] | [currentrank] | Next rank at [nextmmr] [wins]',
  'minimap-blocker': true,
  minimapRight: false,
  mmr: null,
  'mmr-tracker': true,
  obsServerPassword: '',
  obsServerPort: 4455,
  // A duration and start date together define a fixed challenge window.
  ...unsetDays,
  // Master switch: when on (default), features released after a streamer's last
  // visit are enabled by default. Per-feature toggles (e.g. cosmeticsAnnounce)
  // override this once explicitly set.
  autoOptInNewFeatures: true,
  autoTranslate: false,
  crypto_payment_interest: {
    interested: false,
    tier: 'PRO',
    transactionType: 'RECURRING',
  },
  disableAutoClipping: false,
  discardZeroBets: false,
  lastFmOverlay: false,
  // In seconds
  lastFmRefreshRate: 30,
  lastFmUsername: '',
  livePolls: true,
  'minimap-opacity': 0.7,
  'minimap-simple': false,
  'minimap-xl': false,
  notablePlayersOverlay: true,
  notablePlayersOverlayFlags: true,
  notablePlayersOverlayFlagsCmd: true,
  'obs-dc': '[dotabod] game disconnected',
  'obs-minimap': '[dotabod] blocking minimap',
  'obs-picks': '[dotabod] blocking picks',
  'obs-scene-switcher': true,
  'only-block-ranked': true,
  onlyParty: false,
  'picks-blocker': true,
  queueBlocker: false,
  queueBlockerFindMatch: false,
  queueBlockerFindMatchText: 'Ranked match / All pick / Europe East, Russia',
  rankOnly: {
    enabled: false,
    minimumRank: 'Herald',
    minimumRankTier: 0,
  },
  rosh: true,
  showRankImage: true,
  showRankLeader: true,
  showRankMmr: true,
  streamDelay: 0,
  streamersAnnounce: false,
  streamersNpSuffix: false,
  tellChatBets: true,
  tellChatNewMMR: true,
  translateOnOverlay: false,
  translationLanguage: 'en',
  winProbabilityOverlay: false,
  winProbabilityOverlayIntervalMinutes: 5,
  // null follows the master switch. Explicit selections always win.
  ...featureOverrides,
  ...commands,
  autoCommandsOnMatchStart: [],
}

export type SettingKeys = keyof typeof defaultSettings
type SettingNames = { [K in SettingKeys]: K }
const settingNames = Object.keys(defaultSettings)
const names = Object.fromEntries(settingNames.map((key) => [key, key]))
const isSettingMap = (entries: Record<string, string>): entries is SettingNames =>
  settingNames.every((key) => entries[key] === key)
if (!isSettingMap(names)) {
  throw new Error('Invalid setting name map')
}
export const Settings = names
