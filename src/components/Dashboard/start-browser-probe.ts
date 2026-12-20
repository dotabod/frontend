import { io } from 'socket.io-client'

import { isCompleteDiagnosticPayload } from '@/lib/diagnostics/diagnose-setup'

interface ProbeSocket {
  once: (event: 'diagnostic-ready' | 'connect_error', callback: () => void) => void
  disconnect: () => void
}

type Connect = (endpoint: string, options: Parameters<typeof io>[1]) => ProbeSocket

interface ProbeOptions {
  endpoint: string
  token: string
  onComplete: (result: 'passed' | 'failed') => void
}

const checkPayload = async (endpoint: string, signal: AbortSignal) => {
  const response = await fetch(`${endpoint.replace(/\/$/u, '')}/diagnostics/payload`, {
    cache: 'no-store',
    signal,
  })
  if (!response.ok) {
    return false
  }
  const payload = await response.arrayBuffer()
  return isCompleteDiagnosticPayload(payload.byteLength)
}

// One deadline owns both checks. Even if the HTTP body has finished, a socket
// which connects but never emits diagnostic-ready must still hit the deadline.
export const startBrowserProbe = (
  { endpoint, token, onComplete }: ProbeOptions,
  connect: Connect = io,
) => {
  const controller = new AbortController()
  const socket = connect(endpoint, {
    auth: { client: 'setup-diagnostic', token },
    forceNew: true,
    reconnection: false,
    timeout: 12_000,
    transports: ['polling', 'websocket'],
  })
  let payloadReady = false
  let socketReady = false
  const stop = () => {
    if (controller.signal.aborted) {
      return
    }
    controller.abort()
    socket.disconnect()
  }
  const finish = (result: 'passed' | 'failed') => {
    if (!controller.signal.aborted) {
      stop()
      onComplete(result)
    }
  }
  const fail = () => {
    finish('failed')
  }
  const check = async () => {
    try {
      payloadReady = await checkPayload(endpoint, controller.signal)
      if (!payloadReady) {
        fail()
      } else if (socketReady) {
        finish('passed')
      }
    } catch {
      fail()
    }
  }

  const timeout = window.setTimeout(fail, 15_000)
  controller.signal.addEventListener(
    'abort',
    () => {
      window.clearTimeout(timeout)
    },
    { once: true },
  )
  socket.once('diagnostic-ready', () => {
    socketReady = true
    if (payloadReady) {
      finish('passed')
    }
  })
  socket.once('connect_error', fail)
  void check()
  return stop
}
