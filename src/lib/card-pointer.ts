interface PointerSample {
  clientX: number
  clientY: number
  currentTarget: HTMLElement
}

interface Frame {
  id: number
  x: number
  y: number
}

const frames = new WeakMap<HTMLElement, Frame>()

// Capture only the latest coordinates. Read geometry once, before any style
// writes, even when the browser delivers multiple samples between paints.
export const moveCard = (
  { currentTarget: card, clientX, clientY }: PointerSample,
  paint: (card: HTMLElement, x: number, y: number, rect: DOMRect) => void,
) => {
  const pending = frames.get(card)
  if (pending) {
    pending.x = clientX
    pending.y = clientY
    return
  }

  const frame: Frame = { id: 0, x: clientX, y: clientY }
  frames.set(card, frame)
  frame.id = requestAnimationFrame(() => {
    frames.delete(card)
    if (!card.isConnected) {
      return
    }
    const rect = card.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      paint(card, frame.x - rect.left, frame.y - rect.top, rect)
    }
  })
}

export const cancelCardMove = (card: HTMLElement) => {
  const pending = frames.get(card)
  if (pending) {
    cancelAnimationFrame(pending.id)
    frames.delete(card)
  }
}
