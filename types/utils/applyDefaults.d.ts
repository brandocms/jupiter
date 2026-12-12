/** Fill missing scalar and callback options on the caller's object. */
export default function applyDefaults(options: any, defaults: any): any;
/**
 * Walk only Jupiter's own option literals. Allocate fresh objects and arrays for
 * missing branches, filling existing arrays by index as defaultsDeep does.
 * Arbitrary user-to-user merges (header sections) still use Lodash.
 */
export function applyNestedDefaults(options: any, defaults: any): any;
