/** Fill missing scalar and callback options on the caller's object. */
export default function applyDefaults(options, defaults) {
  const target = Object(options)
  for (const key of Object.keys(defaults)) {
    if (target[key] === undefined) Reflect.set(target, key, defaults[key])
  }
  return target
}

/**
 * Walk only Jupiter's own option literals. Allocate fresh objects and arrays for
 * missing branches, filling existing arrays by index as defaultsDeep does.
 * Arbitrary user-to-user merges (header sections) still use Lodash.
 */
export function applyNestedDefaults(options, defaults) {
  const target = Object(options)
  for (const key of Object.keys(defaults)) {
    const value = defaults[key]
    const current = target[key]
    if (value !== null && typeof value === 'object') {
      if (current === undefined) {
        const branch = Array.isArray(value) ? [] : {}
        Reflect.set(target, key, applyNestedDefaults(branch, value))
      } else if (current !== null && typeof current === 'object') {
        applyNestedDefaults(current, value)
      }
    } else if (current === undefined) {
      Reflect.set(target, key, value)
    }
  }
  return target
}
