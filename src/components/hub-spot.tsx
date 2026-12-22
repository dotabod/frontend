import { useSession } from 'next-auth/react'
import { useRouter } from 'next/router'
import Script from 'next/script'
import { useEffect, useEffectEvent, useRef } from 'react'
import { z } from 'zod'

const visitorIdentity = z.object({ email: z.string(), token: z.string().min(1) })

const prepareWidget = () => {
  window._hsq ??= []
  window.hsConversationsOnReady ??= []
  window.hsConversationsSettings = { ...window.hsConversationsSettings, loadImmediately: false }
  return window.hsConversationsOnReady
}

const HubSpot = () => {
  const { data, status } = useSession()
  const { pathname } = useRouter()
  // /overlay is a dashboard page. Only /overlay/[userId] and its children run in OBS.
  const enabled =
    status !== 'loading' &&
    !pathname.startsWith('/overlay/[userId]') &&
    // oxlint-disable-next-line react-doctor/no-hydration-branch-on-browser-global -- The session is still loading while React hydrates, so both renders are empty.
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:'
  const email = status === 'authenticated' ? (data.user.email ?? '') : ''
  // null means the widget hasn't loaded yet. An empty email means it loaded anonymously.
  const loadedEmail = useRef<string | null>(null)

  // A display-name change doesn't invalidate an in-flight token for this email.
  const identify = useEffectEvent(() => {
    // The installed tracker handles one command at a time. identify is transmitted
    // on the next page view.
    for (const command of [['identify', { email, name: data?.user.name }], ['trackPageView']]) {
      window._hsq.push(command)
    }
  })

  useEffect(() => {
    const ready = enabled && loadedEmail.current !== email ? prepareWidget() : null
    const controller = new AbortController()

    const requestVisitorToken = async () => {
      try {
        const response = await fetch('/api/hubspot/visitor-token', { signal: controller.signal })
        if (!response.ok || response.status === 204 || controller.signal.aborted) {
          return null
        }
        const identity = visitorIdentity.safeParse(await response.json())
        return identity.success && identity.data.email === email ? identity.data.token : null
      } catch {
        // Identification is optional. A failed request must not block support chat.
        return null
      }
    }

    const loadWidget = () => {
      const api = window.HubSpotConversations
      if (controller.signal.aborted || !api) {
        return
      }
      if (loadedEmail.current !== null) {
        api.clear?.({ resetWidget: true })
      }
      api.widget.load()
      loadedEmail.current = window.hsConversationsSettings?.identificationEmail ?? ''
    }

    const configure = async () => {
      if (!ready || controller.signal.aborted) {
        return
      }
      const token = email === '' ? null : await requestVisitorToken()
      if (controller.signal.aborted) {
        return
      }
      if (token !== null) {
        identify()
        window.hsConversationsSettings = {
          identificationEmail: email,
          identificationToken: token,
          loadImmediately: false,
        }
      } else if (loadedEmail.current === '') {
        return
      } else {
        window.hsConversationsSettings = { loadImmediately: false }
      }

      if (window.HubSpotConversations) {
        loadWidget()
      } else {
        ready.push(loadWidget)
      }
    }

    if (email === '') {
      void configure()
    } else if (ready) {
      // Let a discarded mount clean up before starting the server-side contact sync.
      queueMicrotask(() => {
        void configure()
      })
    }
    return () => {
      controller.abort()
      if (ready) {
        const index = ready.indexOf(loadWidget)
        if (index !== -1) {
          ready.splice(index, 1)
        }
      }
    }
  }, [enabled, email])

  if (!enabled) {
    return null
  }

  return (
    <Script
      id='hs-script'
      strategy='afterInteractive'
      src='https://js-na1.hs-scripts.com/39771134.js'
    />
  )
}

export default HubSpot
