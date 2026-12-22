import '@testing-library/jest-dom/vitest'

// Browsers mark `finished` as handled, so cancelling an animation is silent.
// happy-dom leaves the rejection unhandled, which fails the run.
if ('Element' in globalThis) {
  // oxlint-disable-next-line typescript/unbound-method -- re-applied with .apply(this) below
  const originalAnimate = Element.prototype.animate
  // oxlint-disable-next-line sonarjs/class-prototype -- Patches the test DOM only.
  Element.prototype.animate = function animate(...args) {
    let finishListener: AbortController | undefined
    const animation = originalAnimate.apply(this, args)
    animation.finished.catch(() => null)
    // happy-dom calls `onfinish` without `this`, which framer-motion reads.
    let onfinish: Animation['onfinish'] = null
    Object.defineProperty(animation, 'onfinish', {
      get: () => onfinish,
      set(listener: Animation['onfinish']) {
        onfinish = listener
        finishListener?.abort()
        finishListener = new AbortController()
        if (listener) {
          animation.addEventListener(
            'finish',
            (event) => {
              listener.call(animation, event)
            },
            { signal: finishListener.signal },
          )
        }
      },
    })
    return animation
  }
}
