const PORTAL_ID = '39771134'
const TRACKER_ID = 'hs-script'
// HubSpot's tracker adds the chat script too, unless an element with this id exists.
const CHAT_ID = 'hubspot-messages-loader'

const appendScript = (id: string, src: string, data: Record<string, string> = {}) => {
  if (document.querySelector(`#${id}`)) {
    return
  }
  const script = document.createElement('script')
  script.id = id
  script.src = src
  script.async = true
  for (const [name, value] of Object.entries(data)) {
    script.setAttribute(`data-${name}`, value)
  }
  document.head.append(script)
}

/** The chat widget alone. HubSpot's standard embed also loads visitor tracking. */
export const loadChatScript = () => {
  appendScript(CHAT_ID, 'https://js.usemessages.com/conversations-embed.js', {
    'hsjs-env': 'prod',
    'hsjs-hublet': 'na1',
    'hsjs-portal': PORTAL_ID,
    loader: 'hs-scriptloader',
  })
}

export const startTracking = () => {
  window._hsq ??= []
  window._hsp ??= []
  if (document.cookie.includes('__hs_do_not_track')) {
    window._hsq.push(['doNotTrack', { track: true }])
  }
  window._hsp.push([
    'setHubSpotConsent',
    { advertisement: true, analytics: true, functionality: true },
  ])
  appendScript(TRACKER_ID, `https://js-na1.hs-scripts.com/${PORTAL_ID}.js`)
}

export const stopTracking = () => {
  // A loaded script can't be unloaded, so tell it to stop. It isn't loaded on the next visit.
  if (!document.querySelector(`#${TRACKER_ID}`)) {
    return
  }
  window._hsp?.push([
    'setHubSpotConsent',
    { advertisement: false, analytics: false, functionality: true },
  ])
  window._hsq?.push(['doNotTrack'])
}
