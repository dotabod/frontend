import { useSession } from 'next-auth/react'
import { useRouter } from 'next/router'
import { useEffect, useEffectEvent, useRef } from 'react'
import { z } from 'zod'

import { useCookiePreferences } from '@/lib/cookie-manager'
import { loadChatScript, startTracking, stopTracking } from '@/lib/hubspot-scripts'
import { useChatRequested } from '@/lib/support-chat'

const visitorIdentity = z.object({ email: z.string(), token: z.string().min(1) })

const prepareWidget = () => {
  window.hsConversationsOnReady ??= []
  window.hsConversationsSettings = { ...window.hsConversationsSettings, loadImmediately: false }
  return window.hsConversationsOnReady
}

// HubSpot's visitor tracking is separate from chat and needs marketing consent.
const useHubSpotTracking = (enabled: boolean, email: string, name: string) => {
  const { loaded, preferences } = useCookiePreferences()
  const allowed = enabled && preferences.marketing
  const withdrawn = loaded && !preferences.marketing

  // A display-name change alone isn't worth another page view.
  const identify = useEffectEvent(() => {
    // The installed tracker handles one command at a time. identify is transmitted
    // on the next page view.
    for (const command of [['identify', { email, name }], ['trackPageView']]) {
      window._hsq?.push(command)
    }
  })

  useEffect(() => {
    if (withdrawn) {
      stopTracking()
    }
  }, [withdrawn])

  useEffect(() => {
    if (!allowed) {
      return
    }
    // The tracker brings the chat script along. Keep it from opening by itself.
    prepareWidget()
    startTracking()
    if (email !== '') {
      identify()
    }
  }, [allowed, email])
}

// oxlint-disable-next-line sonarjs/function-name -- This is a component, but it only loads scripts and renders nothing.
const HubSpot = () => {
  const { data, status } = useSession()
  const { pathname } = useRouter()
  const { loaded, preferences } = useCookiePreferences()
  const requested = useChatRequested()
  // /overlay is a dashboard page. Only /overlay/[userId] and its children run in OBS.
  const enabled =
    status !== 'loading' &&
    !pathname.startsWith('/overlay/[userId]') &&
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:'
  const chatEnabled = enabled && (preferences.preferences || requested)
  const chatWithdrawn = loaded && !preferences.preferences && !requested
  const email = status === 'authenticated' ? (data.user.email ?? '') : ''
  // null means the widget hasn't loaded yet. An empty email means it loaded anonymously.
  const loadedEmail = useRef<string | null>(null)

  useHubSpotTracking(enabled, email, data?.user.name ?? '')

  useEffect(() => {
    if (chatWithdrawn && loadedEmail.current !== null) {
      window.HubSpotConversations?.widget.remove()
      loadedEmail.current = null
    }
  }, [chatWithdrawn])

  useEffect(() => {
    const ready = chatEnabled && loadedEmail.current !== email ? prepareWidget() : null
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
      loadChatScript()
      const token = email === '' ? null : await requestVisitorToken()
      if (controller.signal.aborted) {
        return
      }
      if (token !== null) {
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
  }, [chatEnabled, email])

  return null
}

export default HubSpot
