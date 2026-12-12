const running = new WeakMap()

/**
 * The disclosure widgets only animate CSS endpoints or explicit pairs. Use
 * one native animation per element, retaining Motion for older browsers.
 */
export default function animateStyles(element, keyframes, options) {
  if (typeof element.animate !== 'function') {
    return {
      finished: import('./animateFallback').then(({ default: animate }) =>
        animate(element, keyframes, options).finished
      ),
    }
  }

  const { duration = 0.3, delay = 0, ease } = options
  const easing = Array.isArray(ease)
    ? `cubic-bezier(${ease})`
    : ease === 'easeInOut' ? 'ease-in-out' : 'ease-out'

  // Read the current animated values before replacing an interrupted transition.
  let computed
  const from = {}
  const to = {}
  for (const [key, value] of Object.entries(keyframes)) {
    if (Array.isArray(value)) {
      from[key] = value[0]
      to[key] = value[1]
    } else {
      computed ??= getComputedStyle(element)
      from[key] = computed[key]
      to[key] = value
    }
  }

  running.get(element)?.cancel()
  const animation = element.animate([from, to], {
    duration: duration * 1000,
    delay: delay * 1000,
    easing,
    fill: 'both',
  })
  running.set(element, animation)
  const finished = animation.finished.then(() => {
    if (running.get(element) !== animation) return false
    running.delete(element)
    Object.assign(element.style, to)
    animation.cancel()
    return true
  }, () => {
    if (running.get(element) === animation) running.delete(element)
    return false
  })
  return { finished }
}
