// Keep the CommonJS import behind a tree-shakeable ESM boundary.
import defaultsDeep from 'lodash.defaultsdeep'

/**
 * The public lodash helper accepts one or more default objects.
 * @type {<T, U = {}, V = {}, W = {}>(target: T, defaults?: U, more?: V, extra?: W, ...sources: any[]) => T & U & V & W}
 */
const _defaultsDeep = defaultsDeep

export default _defaultsDeep
