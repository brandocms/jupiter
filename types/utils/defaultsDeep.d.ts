export default _defaultsDeep;
/**
 * The public lodash helper accepts one or more default objects.
 * @type {<T, U = {}, V = {}, W = {}>(target: T, defaults?: U, more?: V, extra?: W, ...sources: any[]) => T & U & V & W}
 */
declare const _defaultsDeep: <T, U = {}, V = {}, W = {}>(target: T, defaults?: U, more?: V, extra?: W, ...sources: any[]) => T & U & V & W;
