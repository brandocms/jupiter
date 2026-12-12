/** @type {Object<string, Partial<LooperStackSettings>>} */
export const PRESETS: {
    [x: string]: Partial<LooperStackSettings>;
};
export default class LooperStack {
    /**
     * @param {Partial<LooperStackOptions & LooperStackSettings>} opts
     */
    constructor(opts?: Partial<LooperStackOptions & LooperStackSettings>);
    preset: "tuck" | "recede" | "drift" | "deck" | "hinge" | "sink";
    all: boolean;
    attribute: string;
    overrides: {
        /**
         * - 0..1, how firmly an item is held at the edge (1 = stops dead, 0 = keeps sliding)
         */
        pin?: number;
        /**
         * - Scale lost per slot of depth (0.15 → 0.85 at depth 1)
         */
        scale?: number;
        /**
         * - Pixels pushed outwards per slot of depth (lets stacked layers peek out)
         */
        offset?: number;
        /**
         * - Degrees of rotateY per slot of depth, hinged on the edge (max 90)
         */
        rotate?: number;
        /**
         * - Perspective in pixels, used with rotate
         */
        perspective?: number;
        /**
         * - Depth where the fade-out starts
         */
        fadeFrom?: number;
        /**
         * - Depth where the item is fully faded (equal to fadeFrom = no fade)
         */
        fadeTo?: number;
        /**
         * - Brightness lost over the first slot (0..1)
         */
        dim?: number;
        /**
         * - Hide the item beyond this depth
         */
        maxDepth?: number;
        /**
         * - Curve over the first slot of depth
         */
        ease?: "linear" | "out" | "inOut";
        /**
         * - Which edges stack
         */
        edges?: "start" | "end" | "both";
        /**
         * - Transform origin: the stacking edge or the item centre
         */
        origin?: "edge" | "center";
        /**
         * - Move the stacking line inwards in pixels (negative: outwards)
         */
        inset?: number;
    };
    /**
     * Called by Looper for each looper. Returns a per-looper instance, or null
     * when this looper doesn't stack.
     * @param {Object} ctx - { el, track, wrapper, items, config, invalidate }
     */
    attach(ctx: any): {
        name: string;
        renderOnChange: boolean;
        readonly settings: any;
        /**
         * Retune live. Takes a preset name, or settings (optionally with a `preset` key).
         * @param {string|Partial<LooperStackSettings & { preset: string }>} next
         */
        set(next: string | Partial<LooperStackSettings & {
            preset: string;
        }>): void;
        render(item: any, style: any, view: any): void;
    };
}
export type LooperStackSettings = {
    /**
     * - 0..1, how firmly an item is held at the edge (1 = stops dead, 0 = keeps sliding)
     */
    pin: number;
    /**
     * - Scale lost per slot of depth (0.15 → 0.85 at depth 1)
     */
    scale: number;
    /**
     * - Pixels pushed outwards per slot of depth (lets stacked layers peek out)
     */
    offset: number;
    /**
     * - Degrees of rotateY per slot of depth, hinged on the edge (max 90)
     */
    rotate: number;
    /**
     * - Perspective in pixels, used with rotate
     */
    perspective: number;
    /**
     * - Depth where the fade-out starts
     */
    fadeFrom: number;
    /**
     * - Depth where the item is fully faded (equal to fadeFrom = no fade)
     */
    fadeTo: number;
    /**
     * - Brightness lost over the first slot (0..1)
     */
    dim: number;
    /**
     * - Hide the item beyond this depth
     */
    maxDepth: number;
    /**
     * - Curve over the first slot of depth
     */
    ease: "linear" | "out" | "inOut";
    /**
     * - Which edges stack
     */
    edges: "start" | "end" | "both";
    /**
     * - Transform origin: the stacking edge or the item centre
     */
    origin: "edge" | "center";
    /**
     * - Move the stacking line inwards in pixels (negative: outwards)
     */
    inset: number;
};
export type LooperStackOptions = {
    /**
     * - Preset used when the attribute has no value
     */
    preset: "tuck" | "recede" | "drift" | "deck" | "hinge" | "sink";
    /**
     * - Apply to every looper, not only those with data-looper-stack
     */
    all: boolean;
    /**
     * - Attribute that opts a looper in and names its preset
     */
    attribute: string;
};
