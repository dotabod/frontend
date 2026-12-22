interface HubSpotConversationsWidget {
  load: (options?: { widgetOpen?: boolean }) => void
  refresh: (options?: { openToNewThread?: boolean }) => void
  remove: () => void
  open: () => void
  close: () => void
  status: () => { loaded: boolean; pending?: boolean }
}

interface HubSpotConversations {
  widget: HubSpotConversationsWidget
  clear: (options?: { resetWidget?: boolean }) => void
}

interface HubSpotConversationsSettings {
  loadImmediately?: boolean
  identificationEmail?: string
  identificationToken?: string
}

interface Window {
  _hsp?: unknown[]
  _hsq?: unknown[]
  hsConversationsOnReady?: (() => void)[]
  hsConversationsSettings?: HubSpotConversationsSettings
  HubSpotConversations?: HubSpotConversations
}
