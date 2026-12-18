export async function connectPage(cdpUrl) {
  const tabs = await fetch(`${cdpUrl}/json/list`).then((response) => response.json())
  const tab = tabs.find((candidate) => candidate.type === 'page')
  if (!tab) {
    throw new Error(`No Chromium page target found at ${cdpUrl}`)
  }

  const socket = new WebSocket(tab.webSocketDebuggerUrl)
  const pending = new Map()
  let commandId = 0

  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })

  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    const request = pending.get(message.id)
    if (!request) {
      return
    }
    pending.delete(message.id)
    if (message.error) {
      request.reject(new Error(message.error.message))
    } else {
      request.resolve(message.result)
    }
  })

  function send(method, params = {}) {
    commandId += 1
    socket.send(JSON.stringify({ id: commandId, method, params }))
    return new Promise((resolve, reject) => pending.set(commandId, { reject, resolve }))
  }

  const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))

  async function evaluate(expression, awaitPromise = false) {
    const result = await send('Runtime.evaluate', { awaitPromise, expression, returnByValue: true })
    if (result.exceptionDetails) {
      const description = result.exceptionDetails.exception?.description
      throw new Error(description || result.exceptionDetails.text || 'Browser evaluation failed')
    }
    return result.result.value
  }

  async function waitFor(expression, label) {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (await evaluate(expression)) {
        return
      }
      await delay(200)
    }
    throw new Error(`Timed out waiting for ${label}`)
  }

  return { evaluate, send, socket, waitFor }
}
