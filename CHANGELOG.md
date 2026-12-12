#### Unreleased

- Looper now ends a drag when the mouse button is released outside the browser, the window loses focus or the browser drops pointer capture. Returning with the button up no longer pulls the row along or blocks the next click. Snap rows settle on the nearest card if the release was missed.
- Plain looping rows and LooperStack skip idle frames. Custom effects still run continuously by default and can opt into `renderOnChange`.
- Looper reuses the original cards when a row is wide enough. It measures the visible wrapper and column gaps on resize and manual refresh, keeps paused rows paused and handles jumps across multiple cycles.
- Named imports load less JavaScript. Modules apply their own option defaults, while the public `_defaultsDeep` helper retains Lodash compatibility. Popup, Popover and Toggler use Web Animations and load Motion on demand in browsers that need it.
- EqualHeightElements, EqualHeightImages and Toggler batch layout measurements. Interrupting a native Toggler transition no longer fires a stale completion callback.
- Run `yarn benchmark:render` to compare standalone builds in Chromium. `yarn size` now handles symlinked temporary directories.

#### 5.0.0-beta.26

- Looper: items marked `data-panner-item` now get the hover slow-down and ignore the pointer while the row is dragged, like `data-looper-item`. Looper took either marker as an item, but the hover handlers and the injected `.looper-dragging` style only looked for `data-looper-item`. On rows built from `data-panner-item`, hovering a card never eased the crawl to `ease.mouseOver.speed`, and cards kept taking pointer events mid-drag, so their hover states flickered as they passed under the pointer. Both markers now share one selector

#### 5.0.0-beta.25

- Looper: new `effects` option, a render hook for per-item effects. Each effect is attached to every looper and decides per looper whether it applies. It then gets a callback per item per frame with the item's position relative to the edges, and returns extra transform / opacity / z-index / visibility / filter. Looper composes that with its own wrap offset and writes each item once per frame, skipping unchanged items. Runs in looping and non-looping rows. `loop.effects` lists the active instances. Experimental until a second effect has used it
- LooperStack: new tree-shakeable Looper effect. Items that reach an edge recede in behind their neighbour instead of sliding out of view. Enable with `new Looper(app, { effects: [new LooperStack()] })` and opt a looper in with `data-looper-stack="<preset>"` (or `all: true`). Presets: `tuck` (stops and slides in behind, no fade), `recede` (shrinks and fades), `drift` (keeps drifting outwards slowly), `deck` (piles up into a visible, peeking stack), `hinge` (folds away on rotateY) and `sink` (shrinks and darkens). Settings `pin`, `scale`, `offset`, `rotate`, `perspective`, `fadeFrom`, `fadeTo`, `dim`, `maxDepth`, `ease`, `edges`, `origin` and `inset` override a preset, also live through `loop.effects[0].set()`. Playground at `test-pages/looper/stack.html`

#### 5.0.0-beta.24

- SmartVideo: a new module for the `[data-smart-video]` wrappers Brando renders. It sets a lazy video's source as it nears the viewport and a non-lazy one's at once, marks the wrapper `data-revealed`, plays an autoplay video only while it is in view, and plays or pauses a video when its play button, or a video without native controls, is clicked. An HLS playlist plays through `hls.js` (a new dependency) where the browser has no native HLS. The library is imported dynamically, so a bundler keeps it out of the main bundle and a page loads it only for such a video. The standalone files in `test-pages/dist` inline it and grow from 239 kB to about 837 kB.

#### 5.0.0-beta.23

- Lazyload measures responsive image slots before assigning sources, shares observers across sections, and handles dynamically inserted images in native mode. In the Chromium fixture, a 240 px slot requests only the 320w candidate.
- Application uses Web Animations for its default fader and loads debug animations on demand. The initial Application and Lazyload import fell from 34.81 to 14.40 kB gzipped in the production consumer fixture. Lazyload and Dataloader also support standalone imports without pulling in Lodash.
- Dataloader preserves results after failed requests, retries the requested page, and coordinates the loading indicator across instances. Filter URLs round-trip multi-select values, encoded characters and empty intermediate filters through back and forward navigation.
- Application lifecycle callbacks return an unsubscribe function. Scroll release restores previous inline styles, and forced scrolling clears its state even when event emission is disabled. Multiple callers can now wait for the same image.
- Lightbox supports keyboard activation, moves focus into the dialog and restores focus on close. Captions render as text, and `onAfterClose` runs after the exit animation. Popup also cleans up its backdrop when switching between dialogs.
- Looper, Parallax, headers and the equal-height modules do less repeated layout work. Typography preserves existing child elements and their event handlers when preventing orphans.
- The published TypeScript entry point works in strict browser-only projects. `yarn size` reports the package download, standalone builds, initial imports and on-demand chunks.
- CI runs the Moonwalk contracts in Chromium, checks generated declarations and bundles, and compiles a consumer of the packed package. Browser-test jobs use Ubuntu 24.04 for the locked Playwright release. Publishing verifies that the Git tag matches the package version.
- The refreshed guides and demos document the current APIs. The [codebase audit](docs/codebase-audit.html) records all 40 findings, their fixes and the measurements.

#### 5.0.0-beta.22

- Looper: peek mode starts at the first item instead of the middle one. Peek turns on center mode, which opened on item 3 of 5, so a newest-first carousel hid its newest item off-screen or cut off at the left edge. The viewport now centres on the gap after item 1, which is the first full card. With loop on, the last item peeks in on the left. Plain `data-looper-center` still starts at the middle item

#### 5.0.0-beta.21

- Moonwalk: a page loaded with a hash that is not a valid CSS selector (`#1-intro`) no longer throws in the constructor, which stopped Moonwalk for the whole page. The anchor is looked up by id
- Moonwalk: a walk name missing from `walks` is logged instead of throwing. An element falls back to the `default` walk; a named section or a stage (also one whose walk has no `transition`) is treated as a plain section. Before, a missing section walk aborted `ready()` for every later section, and a missing element walk threw in the observer, skipping the other walks entering with it
- Application: remove `no-js` and add `js` on `<html>` itself, so `.no-js` rules stop applying when a CSP blocks the inline head script that usually does it
- README: correct Moonwalk's `clearMoonwalkOnAnchors` (default `true`, reveals up to the target) and `rootMargin` (`'-10% 0%'`, `'0px'` for the last section and run) defaults, and update the walk example to Motion easings and `transition: null`

#### 5.0.0-beta.20

- Links: fix a blank page after the browser's back button. Leaving through the default page transition put the page into the bfcache with `main`'s 0.8s `y` animation still running; on restore Motion completed it on the first frame and rendered `main` back at `opacity: 0` over the Application's visibility fix, leaving only header and footer. Links now animates `main`, header and footer to their resting values when such a page is restored, so Motion's own values match what is shown. Custom `onTransition` handlers are left alone

#### 5.0.0-beta.19

- Looper: a throw into either end of a non-looping row keeps its speed, runs past the edge and springs back. The inertia used to clamp its target to the row, so Motion rescaled the whole throw to the shorter distance and crawled the last stretch on the exponential tail — over two seconds. It now reaches the edge in under 100ms and settles in about half a second. New options `edgeStiffness` (260) and `edgeDamping` (29)
- Looper: dragging past either end of a non-looping row stretches with resistance instead of stopping dead, and a release past the edge springs back. The rubber band is iOS's curve; `edgeElasticity` (0.55) sets the give, `0` restores the hard stop. Grabbing the row mid-bounce continues from where it is shown

#### 5.0.0-beta.18

- StickyHeader, DoubleHeader: honour `headerHeightTracksPin` too — both published `--header-height` as `0px` while unpinned with no way to opt out, so a header that never retracts resized the document on every change of scroll direction
- DoubleHeader: document `headerHeightTracksPin` in the README, and point StickyHeader's "same options as FixedHeader" note at it

#### 5.0.0-beta.17

- FixedHeader: add `headerHeightTracksPin` option — `--header-height` drops to `0px` while unpinned, which resizes the document under a header configured never to retract. Set `false` to publish the measured height throughout

#### 5.0.0-beta.16

- Looper: bind drag listeners to the stationary wrapper — dragging translates the track, which took its hit area, `touch-action` and `grab` cursor out of the viewport and killed dragging between slides
- Looper: don't arm a drag from `[data-panner-next]` / `[data-panner-previous]` — they sit inside the wrapper, which is now the drag surface. `[data-looper-no-drag]` opts out anything else placed there
- Marquee: add `draggable` option — pointer drag with throw/inertia, sharing Looper's velocity sampling, axis locking and touch thresholds. Off by default
- Marquee: add `reversed` option for crawling rightward, and detect `scaleX(-1)` rows so drag and throw map to the marquee's own direction
- Marquee: rebuild position handling on a single `motionValue` — crawl, drag and inertia all write to it, and a modulo transform keeps the loop seamless from any position
- Marquee: duplicate holders until they cover the viewport plus one holder width instead of cloning exactly once
- Marquee: add `destroy()` — stops animations, disconnects the observer, unsubscribes the position listener and removes drag and window listeners
- Marquee: drop the 40s duration cap and derive duration from holder width alone
- Marquee: guard every `this.timeline` access so a killed tween can't throw
- Marquee: `destroy()` now removes the `slowDownOnHover` listeners — they were bound inline and could not be detached, so hover kept animating a destroyed instance
- Marquee: keep the hover slow-down across a drag or throw — the crawl is rebuilt from scratch on resume and used to ramp back to full speed while still hovered
- Marquee: stop publishing `window.timeline` / `window.marquee` — debug globals that pointed at whichever instance initialised last and outlived `destroy()`
- Marquee: catch the rejection from the pause ramp's `finished` promise, which is routinely stopped by `slowDown` / `play` / `resumeCrawl`
- Types: regenerate `types/` — stale for Marquee, Moonwalk and the DoubleHeader/FixedHeader/StickyHeader `destroy()` methods

#### 5.0.0-beta.15

- Looper: replace pointer capture with window-level event listeners for reliable drag tracking
- Looper: add `onReveal` callback option for custom reveal animation control

#### 5.0.0-beta.14

- Looper: fix tap-to-stop firing unwanted clicks on mobile (silent stop like native iOS scroll)
- Looper: fix velocity reversal on iOS caused by pointercancel reporting clientX=0
- Looper: fix "super fast" inertia from small diagonal gestures by using last pointermove for direction
- Looper: add axis locking — vertical swipes pass through to page scroll, horizontal commits to drag
- Looper: add pointer capture for reliable drag tracking when finger leaves container bounds
- Looper: add touch-specific drag threshold (10px vs 3px for mouse) to prevent accidental drags
- Looper: improve velocity tracking — use e.timeStamp, widen sample window to 150ms, 6-point average
- Looper: reduce throwVelocityMultiplier to 0.8 for more natural inertia feel on release
- Looper: delay crawl resume by 5s after tap-to-stop instead of immediately restarting
- Looper: only preventDefault on pointerdown for mouse (allows browser scroll on touch)
- Looper: remove dead `calculateInertiaTarget` function and fix inertia target formula
- Looper: remove dead `scrollDirection` tracking (set but never read)
- Looper: remove unused test-pages/looper.html, update index links

#### 5.0.0-beta.13

- Moonwalk: add `destroy()` method — disconnects all IntersectionObservers, removes event listeners, releases DOM references
- Moonwalk: fix event listener leak — store bound handler for proper removal
- Moonwalk: fix `on` option — use `null` instead of no-op function for non-body containers
- Moonwalk: warn on unknown run names instead of silently returning null
- Moonwalk: filter null runs during initialization instead of null-guarding in loops
- Moonwalk: remove unused `animateAutoAlpha` import
- Moonwalk: remove dead `section.running` flag (set but never read)
- Moonwalk: replace `Math.random()` IDs with deterministic counter-based IDs
- Moonwalk: extract shared `MOONWALK_ATTRS` constant for `removeAllWalks`/`removeFor`
- Moonwalk: export `normalizeAlphaTween` for testability
- Moonwalk: add `AlphaTweenConfig` and `MoonwalkRunMeta` types, refine callback signatures
- Moonwalk: make `walks` optional and `transition` nullable in type definitions
- Moonwalk: add JSDoc for `data-moonwalk-stage`, `data-moonwalk-order`, `data-moonwalk-children`, CSS-only mode, `alphaTween` object form
- Application: fix `opts.bindScroll`/`opts.bindResize` reading raw input instead of merged opts
- Application: fix `CustomEvent` constructor — second arg must be `{detail}`
- Application: fix passive listener `preventDefault()` conflict
- Application: fix `FeatureTests` `deviceLastTouched` typo
- Application: replace broken `pollForVar` (pass-by-value) with getter function
- Application: convert `window.onpageshow`/`document.onkeydown` to `addEventListener`
- Application: wire up unused ease parameter in `scrollTo`
- Application: replace deprecated `execCommand` with Clipboard API
- Application: remove dead code (`fader`, `_lastWindowHeight`, `getIOSCurrentInnerHeight`)
- Looper: preserve scroll position across resize instead of resetting to start
- Looper: fix `next`/`prev` buttons on narrow scroll ranges via navigation index tracking
- Looper: add `symmetricMod` for shortest-distance wrap calculation
- Looper: fix hover/nav listener leaks — use event delegation, store cleanup refs
- Looper: fix `resumeCrawl` race condition with generation counter
- Looper: fix reversed crawl resume calculating wrong remaining distance
- Looper: add `prefersReducedMotion` support (disable crawl, instant snaps, less inertia)
- Looper: clean up clones, inline styles, and all animations in `destroy()`
- Looper: replace magic numbers with named constants, remove dead code
- Dataloader: fix `replaceInnerHTML` Promise constructor anti-pattern
- Dataloader: add error handling to `fetch()` — loading state now clears on failure
- Dataloader: replace `innerHTML +=` with `insertAdjacentHTML` to preserve existing DOM state
- Dataloader: add `AbortController` to cancel in-flight requests on new fetch
- Dataloader: add `destroy()` method for full event listener and URL sync cleanup
- Dataloader: add configurable `filterDebounce` option (default: 650ms)
- Dataloader: refactor `onParam` into smaller handler methods
- Dataloader: store bound handlers for proper cleanup and GC

#### 5.0.0-beta.12

- Add `peek` option to Looper — centers viewport on the gap between two items (half | full | full | half)
- Warn when `[data-looper]` has `overflow-x: clip` which hides looped items

#### 5.0.0-beta.11

- Add `reconfigure()` method to FixedHeader for SPA/view transition navigation — re-resolves section options, dynamic offsets, and resets scroll tracking state

#### 5.0.0-beta.10

- Defer reveal of Looper viewport images until after wrapper fade-in for nice per-image CSS transition
- Pre-reveal off-screen Looper clone images immediately to prevent flash on scroll/loop
- Add `reveal` option to Lazyload `forceLoad()` for loading without revealing
- Update Motion.js to 12.35.1

#### 5.0.0-beta.9

- Add cookie consent toggle button for post-consent state changes
- Force-load Looper clone images immediately to prevent flash on loop wrap
- Fix Lazyload `forceLoad` not loading srcset sources before revealing
- Add Playwright tests for cookie consent toggle and Looper lazyload clone behavior
- Split Looper test pages into individual focused pages for test stability

#### 5.0.0-beta.8

- Rewrite Looper logic - place clones at front of container for more reliable wrapping
- Add Playwright tests for Looper module

#### 5.0.0-beta.7

- Fix Looper wrap detection causing visual flash - no longer resets item transforms between render frames
- Fix Looper position sync guard to prevent inertia bugs while dragging

#### 5.0.0-beta.6

- Remove unused dependencies: `body-scroll-lock`, `virtual-scroll`
- Update dependencies: `motion`, `@playwright/test`, `typescript`, `vite`, `@types/node`

#### 5.0.0-beta.5

- Add `observe()` method to Lazyload for registering dynamically added elements
- Fix Looper cloned images not being lazyloaded - clones now properly register with Lazyload observers

#### 5.0.0-beta.4

- Fix HeroSlider animations breaking after one cycle by using `animate()` with `duration: 0` instead of `set()` for proper Motion.js state synchronization
- Fix Looper reverse scroll bug where items would disappear when dragging right - now tracks scroll direction and only wraps items during forward scroll

#### 5.0.0-beta.3

- Fix `yPercent` usage in header modules (GSAP-ism not supported by Motion)

#### 5.0.0-beta.2

- Remove GSAP dependency from package.json

#### 5.0.0-beta.1

- **BREAKING** Replace GSAP with Motion.js
  - All animations now use Motion.js instead of GSAP
  - Significantly smaller bundle size
  - Native browser APIs for better performance
  - GSAP exports removed - update imports if you were using GSAP directly from Jupiter
- **FEATURE** New `Looper` module - horizontal infinite scrolling carousels
  - Seamless horizontal looping with Motion.js (replaces GSAP Draggable + InertiaPlugin)
  - Draggable interaction with momentum/inertia
  - Auto-crawl (continuous scrolling) with configurable speed
  - Snap-to-item behavior with `data-looper-snap`
  - Next/Previous navigation buttons
  - Responsive resize handling
  - Moonwalk integration (play/pause on viewport entry/exit)
  - Supports both looping and non-looping modes
  - Configurable: `crawl`, `snap`, `loop`, `reverse`, `autoplay`, `centerSlide`
- **BREAKING** Renamed `StickyHeader` to `DoubleHeader`
  - The old StickyHeader module cloned the header element (dual-header architecture)
  - Renamed to better reflect its behavior - it creates a clone/double of the header
  - Update imports: `import { StickyHeader } from 'jupiter'` → `import { DoubleHeader } from 'jupiter'`
- **FEATURE** New `StickyHeader` module based on FixedHeader
  - Uses `position: sticky` instead of `position: fixed`
  - Header stays in document flow - space is reserved even when hidden
  - No padding-top needed on content below
  - Same API as FixedHeader (hide on scroll down, reveal on scroll up)
- **BREAKING** Lightbox: Removed Hammer.js dependency and swipe functionality
  - The `swipe` option has been removed from LightboxOptions
  - Swipe gestures are no longer supported - use keyboard arrows, click navigation, or native touch gestures
  - This removes the @egjs/hammerjs dependency, reducing bundle size
  - Lightbox now relies on click (arrows/dots), keyboard (arrow keys/ESC), and mouse-based navigation
- **POTENTIALLY BREAKING** Toggler: Padding/margins on `[data-toggle-content]` may cause animation glitches
  - For smooth animations, avoid applying padding/margins directly to `[data-toggle-content]` elements
  - Instead, wrap content in a child element and apply padding/margins to that child
  - Example: `<div data-toggle-content><div style="padding: 20px">Content</div></div>`
  - This is a common pattern for height-based accordion animations
- **FEATURE** Toggler: Add accordion functionality with group support
  - New `data-toggle-group` attribute enables accordion-like behavior where only one item can be open at a time
  - Add callbacks: `onOpen`, `onClose`, `onBeforeOpen`, `onBeforeClose` with toggler instance and group index
  - Add `data-toggle-trigger-active` attribute for active state styling
  - Multiple independent groups can exist on the same page
  - Items without groups continue to work independently
- **FEATURE** Dataloader: Add URL synchronization support
  - New `urlSync` configuration option enables bidirectional sync between dataloader parameters and browser URL
  - Template-based URL patterns with multilingual support (e.g., `/events/:location/:type`)
  - Browser history support with back/forward navigation
  - Language-aware URLs with optional language prefixes
  - Configurable options: `updateOnInit`, `languageInPath`, `hideDefaultLanguage`, `defaultLanguage`
  - Optional `buildUrl` and `parseUrl` callbacks for custom URL logic
  - Centralized configuration - pass all URL configs once and dataloaders pick their config by ID


#### 4.0.0-beta.2

- Update gsap - export InertiaPlugin, SplitText <3


#### 4.0.0-beta.1

- **BREAKING** Popup: Refactor to accept a specific CSS selector in constructor
  - Popups now require a custom selector to target specific popups
  - This allows multiple independent popups to be managed separately
  - New syntax: `new Popup(app, '[data-popup][data-popup-custom]', opts)`
  - Updated tests to demonstrate isolated popup functionality
- **BREAKING** Parallax: Complete rewrite.
  - Significant improvements in parallax performance and appearance
  - New `scale` option (default: 1.2) to prevent gaps during parallax movement
  - New `orientation` option ('up', 'down', 'left', 'right') for movement direction
  - Support for multi-element parallax with `data-parallax-parent`
  - Individual elements can use `data-parallax-factor` to set custom movement factor
  - Optional `data-parallax-fade` attribute enables fade effect for individual elements
  - Optional `data-parallax-orientation` to override movement direction per element
  - Added `destroy()` method for proper cleanup
  - Simplified implementation with better performance
  - Updated tests and documentation for the new features
- **FEATURE** Added type definitions for auto-complete
- **FEATURE** Popup: Add key-based popup management through `data-popup-key`
  - Triggers, popups, and close buttons can now be properly associated
  - Each popup gets its own backdrop element
  - Improved trigger/closer targeting based on selectors
- **FEATURE** Moonwalk: Add direction information to run callbacks
  - Both `callback` and `onExit` functions now receive a third `meta` parameter with direction information
  - For entry callbacks: `meta.direction` indicates which side the element entered the viewport from
  - For exit callbacks: `meta.direction` indicates which side the element exited the viewport to
  - Possible values are 'top', 'bottom', 'left', 'right', or null
  - Direction detection uses Application's scroll direction for greater accuracy
  - Added TypeScript definitions for the new `MoonwalkRunMeta` type
- **FEATURE** Application: Add scroll direction tracking
  - Application now tracks vertical and horizontal scroll direction
  - Direction is stored in `app.state.scrollDirection` as 'up', 'down', 'left', or 'right'
  - Enhanced APPLICATION_SCROLL event includes scrollDirection in event details
- **FEATURE** Popover: Add click toggle functionality
  - New option `clickToggle: false` enables click-based popover interaction instead of hover
  - Click outside popover closes it automatically
  - New option `allowMultiple: false` controls whether multiple popovers can be open at once
  - New option `followTrigger: false` makes popovers follow their triggers during scroll
  - New option `followSpeed: 0.3` controls the animation speed when following triggers
  - New option `onShow: callback` provides hook for custom actions when popover is shown
  - Improved handling of popover stacking and management
  - Popovers now inherit custom classes from their template elements


#### 3.55.0

- Application: Set `respectReducedMotion: false` as default, since there
  are more cases of where there are subtle bugs with this, and if we
  explicitly set it to `true`, we are at least aware of the issue.


#### 3.54.4

- Dropdown: Click outside to close
- Moonwalk: Warn if data-moonwalk-section and data-moonwalk-run
  on the same element.


#### 3.54.3

- Dropdown: Add some callbacks.


#### 3.54.2

- FixedHeader: Allow ignoring forced scroll
- Links: Respect header pin settings when scrolling anchors
- Lazyload: add forceLoad


#### 3.54.1

- Moonwalk: Fix typo in clearing moonwalks for reduced motion targets


#### 3.54.0

- ScrollSpy: Add `onIntersect(target, shouldBeActive)` to opts
- Moonwalk: If all images within a mw element should be lazyloaded, don't wait for
  them to load before revealing the element


#### 3.53.0

- Moonwalk: When `clearMoonwalkOnAnchors`, run all moonwalks up to the anchor point
  instead of clearing them.


#### 3.52.0

- Moonwalk: Add `clearNestedWalks: true` to default config to prevent slow moonwalks.


#### 3.51.1

- Cookies: Verify we have btnRefuse


#### 3.51.0

- Links: Add anchor to browser history. Allow skipping with `data-skip-history`
  on link target
- Dataloader: Allow multiple selected params across different keys
- Dataloader: Add static `replaceInnerHTML(el, url)`


#### 3.50.1

- Links: Add `openExternalInWindow` to force external links to open in new window


#### 3.50.0

- Popover: Add initial version
- Breakpoints: Rerun initialization on REVEAL
- Moonwalk: Add `initialize` callback to runs
- Dataloader: Allow setting custom key per param
- EqualHeightImages: Recalculate on resize
- Dropdown: Update dataset status on a lower level
- Defaults: Don't set overwrite auto on tweens by default.


#### 3.49.0

- Lazyload: Add MutationObserver that will check for loading after initial try


#### 3.48.4

- Lazyload: Start watching if called when application is already revealed


#### 3.48.3

- Lightbox: Add index numbers (numbers: true)


#### 3.48.2

- Get vh100 by screen on iPhone/iOS


#### 3.48.1

- Force `main` visible on back button


#### 3.48.0

- Add `Dataloader`
- Add `EqualHeightElements`
- Lazyload: Rewritten to use 2 observers. One for loading which will load more
  eagerly and one for revealing which will react from bottom of viewport.
  Now sets `data-ll-ready` when ready to reveal and `data-ll-loaded` when revealed
- Moonwalk: Tweaks to the tween code.
- Application: Set `scrollHeight` as CSS var
- Application: Add `ease` param to `scrollTo`


#### 3.47.0

- Application: Ensure header and footer's opacity is cleared out when arriving
  at page from using back button.
- Marquee: Add `spacer` option to allow overriding
- Add `EqualHeightImages` module


#### 3.46.4

- Typography: Allow multiple `data-typo-children` selectors on same page.


#### 3.46.3

- Moonwalk: Set `data-moonwalk-section-ready` instead of tweening element.
  EuropaCSS will add a rule for this attribute with opacity: 1. If you're
  not using EuropaCSS, add this to your stylesheet if you want to use
  Moonwalk without initial flickering:

      html.moonwalk [data-moonwalk-section][data-moonwalk-section-ready] {
        opacity: 1;
      }


#### 3.46.2

- Moonwalk: Set autoRemoveChildren to false to fix jumbled timelines.


#### 3.46.1

- Lazyload: Fix loading loop for Chrome. Only reset `sizes` on load for firefox browsers,
  and when the image has not been loaded before.


#### 3.46.0

- **BREAKING** Marquee: Drop `paddingLeft` -- add `startProgress`. This sets where in the
  timeline we should start. Default is `0.5`
- Application: Add `hardScrollToTop()`
- Zoom: Try to improve zoom handling for chrome


#### 3.45.0

- Marquee: Reveal on `APPLICATION:REVEALED`
- Add Toggler module


#### 3.44.0

- Moonwalk: Add `data-moonwalked` to walked elements. Don't run again on
  already walked elements.
- Dom: Add `hasAttribute`


#### 3.43.0

- **BREAKING** Marquee: More consistent `speed`. This means you should probably
  verify that the speed you set looks ok with the new config
- Marquee: Add `paddingLeft` and `slowDownOnHover` options
- Application: send `widthChanged` and `heightChanged` booleans
  in `APPLICATION:RESIZE` event detail


#### 3.42.7

- Links: Check for zero opacity body element on back/forward nav


#### 3.42.6

- Typography: Better defaults
- MobileMenu: set `this.open` boolean on opening/closing


#### 3.42.5

- Links: Fade out header/footer (if found) in default transition
- Moonwalk: Don't wait for images with `data-placeholder`, render right away
  and let Lazyload do the image reveal.

#### 3.42.4

- Moonwalk: Fix fallback selector. This could have broken devices with
  prefer reduced motion enabled.

#### 3.42.3

- Zoom: Change logic for Chrome/Safari

#### 3.42.2

- Popup: Listen for ESC to close popup

#### 3.42.1

- Moonwalk: Also remove `-children` when resetting
- FixedHeader: Only run `onAltBg` and `onNotAltBg` if `altBgColor` is set
- Application: Set browser zoom as `--ec-zoom` variable. This is used
  in EuropaCSS for scaling/zooming vw fontsizes.

#### 3.42.0

- FixedHeader: Try to fix scroll jank with content-visibility
- General: Better checking for existing elements before proceeding

#### 3.41.3

- CoverOverlay: Check that iframe exists
- Lazyload: Ensure parent node exists before setting sizes
- General: Switch package scope to brandocms

#### 3.41.2

- Marquee: Play when in viewport initially. Fixes resize bug.

#### 3.41.1

- Marquee: Update marquee dimensions on resize

#### 3.41.0

- Marquee: New module

#### 3.40.1

- FixedHeader: Check props as preflight
- FixedHeader: Set data-header-transitions after initial preflight

#### 3.40.0

- Dropdown: New module
- Scrollspy: New module

#### 3.39.1

- FixedHeader: Fix `onOutline` callback
- Lazyload: Also set `sizes` on `source` tags


#### 3.39.0

- Lightbox: Add support for srcset. Add `data-srcset` to your anchor tag with `data-lightbox`
- FixedHeader: Remove unused intersect logic.
- Lazyload: Fix setting `srcset` on `source` tags that have `data-srcset`


#### 3.38.0

- Application: Prevent scrollLock running while already locked, since this would reset scrollbar
  width padding compensation
- Application: Add `extraPaddedElements` param to `scrollLock`. If for instance your nav needs
  the same padding as the body element when compensating for scrollbar width.
  `app.scrollLock(['header[data-nav] nav']);`
- Cookies: Expire cookie law cookie one year in the future.
- Dom: Add `Dom.inViewport(el)` to check if parts of `el` is currently visible
- Dom: Add `Dom.create('div', ['my-class1', 'my-class2'])` convenience function
- Dom: Add `Dom.remove(el)` convenience function for removing `el` from document
- Dom: Add `Dom.append(el)` convenience function for appending `el` to `body`
- Lazyload: Set `data-ll-loaded` on finished lazy loaded images.
- Lazyload: Prevent repeat lazyloading already loaded image
- Lazyload: Prevent repeat lazyloading already loaded image
- Lazyload: Dynamically set `sizes` for images with `[data-sizes="auto"]`
- Moonwalk: Add `container` param to constructor. For instance if we want to run Moonwalk
  on a json loaded doc.


#### 3.37.0

- update GSAP, export ScrollTrigger
- Application: add `app.section`
- HeroSlider: add `lazyImages` config. If true, tries to lazyload first image before
  setting slider as ready


#### 3.36.0

- Moonwalk: Fix space in class name when css tweening
- Moonwalk: add `clearMoonwalkOnAnchors`. Removes all moonwalks if called from a link with hash/anchor.
I.e if the URL is `/news#latest`, all moonwalks are removed. This can sort out a rendering bug with
IntersectionObserver that sometimes happens.
- Application: add `respectReducedMotion`. Set to false if you don't want to respect the user's
reduced-motion settings. May prevent some rendering bugs in extreme cases, but not recommended.
- General: Don't include polyfills in package, include from application
- General: Only try to call object-fit polyfill on IE11
- General: Set capture/passive for events where applicable.
- Lazyload: Force picturefill after lazyload on IE11


#### 3.35.0

- Dom: `setCSSVar`
- FixedHeader: fix `onOutline` event
- Lightbox: `swipe: true/false` cfg setting. If swipe is true, native zoom won't work, so allow to choose.
- Moonwalk: add `clearNestedSections` -- NOTE: This is enabled by default, since nested sections
  usually leads to trouble!
- StickyHeader: add `beforeEnter` event
- StickyHeader: add `unPinOnResize` cfg.


#### 3.34.1

- Cookies: Set `cookielaw` cookie to ROOT


#### 3.34.0

- Lightbox: Add `trigger` to opts.
- Drop node 8 from travis


#### 3.33.0

- Add `APPLICATION_REVEALED` to registerable callbacks.
  app.registerCallback(Events.APPLICATION_REVEALED, () => {})


#### 3.32.0

- FixedHeader: Add `onOutline` event that pins header when outline is enabled. Replaces `pinOnOutline`.
- Moonwalk: Change default starting style to be `opacity 0` instead of `visibility: hidden`, since the latter
screws up tabbing. Make sure your css reflects this by setting `[data-moonwalk], [data-moonwalk-section], ...`
to `opacity: 0` instead of `visibility: hidden`. If you update `europacss` this is fixed automatically.


#### 3.31.0

- Fix cookielaw banner not respecting cookie set


#### 3.30.0

- Kill all faders


#### 3.29.0

- HeroVideo: Add `data-src` option for choosing mobile/desktop versions.


#### 3.28.0

- Bug fixes
- Update GSAP to 3.1.1
- Moonwalk: Fix CSS transitions


#### 3.27.0

- Moonwalk: Allow setting named children - `data-moonwalk-children="slide"`
- Moonwalk: Clear out more keys on reduced-motion. Update EuropaCSS too for fixes.
- HeroVideo: Add `data-cover` for cover image.


#### 3.26.0

- Links: Add `triggerEvents` and `scrollDuration` to config.


#### 3.25.0

- Fix Safari back button bug where fader would stay activated.


#### 3.24.2

- Lock GSAP to 3.0.4 due to a timeline regression.


#### 3.24.1

- Remove debug log


#### 3.24.0

- MobileMenu: Fix: Prevent default when binding click event


#### 3.23.0

- MobileMenu: Fix: Pass self to `onResize` event.


#### 3.22.0

- Moonwalk: Fix visual bug
- Moonwalk: Add runs. Runs a function when element comes into view.


#### 3.21.0

- gsap 3!
- FixedHeader: Allow function as `offset` and `offsetBg`


#### 3.20.0

- FixedHeader: Allow element as `offset`
- Move `unPinOnResize` to section config!


#### 3.19.0

- HeroVideo: Don't autoplay when in viewport if pause is pressed
- Links: Ignore `noanim` classed anchors


#### 3.18.0

- Applicaton: Add `Application.pollForElement` and `Application.pollForVariable`
- FixedHeader: Add `onMobileMenuOpen` and `onMobileMenuClose` callbacks
- Dom: Add `Dom.offset` and `Dom.position`


#### 3.17.0

- StickyHeader: Add `opts.pinOnForcedScroll`
- Application: Add `Application.scrollTo`
- HeroVideo: Add pause/play.
  `opts.elements.play` and `opts.elements.pause` are strings representing the SVG icons.
  They get wrapped in a button with `[data-hero-video-pause].


#### 3.16.0

- Lightbox: track pointer direction in `pointerDirection`
- Lightbox: expose `onClick`, `onPointerLeft` and `onPointerRight` events.
- StickyHeader: add `onClone` event to customize how the auxillary header is created.

#### 3.15.0

- HeroSlider: better initialization. Expose `onFadeIn` event
- Export `_defaultsDeep`


#### 3.14.0

- StickyHeader: reveals on `Events.APPLICATION_REVEALED`. Can be set with `opts.on`
- Moonwalk: Force section element to be visible (Set `visibility: hidden`
  in pcss for `[data-moonwalk-section]`)
- Application: remove default fader delay.


#### 3.13.0

- Lightbox: Add keyboard navigation


#### 3.12.0

- Lightbox: Use timelines for even more flexibility with captions


#### 3.11.0

- Lightbox: Rewritten to be more flexible. Exposes more events. Preloads more images.


#### 3.10.0

- Moonwalk: Removed `opts.fireOnReady`. Added `opts.on` option instead. Pass the event
  we should listen for. The default is `on: Events.APPLICATION_REVEALED`
- Moonwalk: add `opts.initialDelay`. This is an added delay before `ready()` is fired.
- FixedHeader: add `opts.on` option for listening to an event before firing `enter()`
- FixedHeader: added `opts.<section>.beforeEnter`. This gets called during init, so
  it's a good place to hide items that should be revealed in `opts.<section>.enter`.


#### 3.9.0

- FixedHeader: Allow locking/unlocking pin/unpin
- StickyHeader: Allow locking/unlocking pin/unpin


#### 3.8.0

- Lightbox: Lock scroll
- Lightbox: Ensure image is loaded before fading in


#### 3.7.0

- Cookielaw: Show after application is revealed. Delay by 0.5 as standard.
- Fontloader: Check that fonts are loaded before calling fadeIn() / revealed event


#### 3.6.0

- Lightbox: More hooks
- Breakpoints: Initialize earlier to ensure breakpoints are available to other modules
- Remove `no-js`/`js` feature test. Handle this at the application
level instead to try and avoid fouc. Newest Brando version does this for us
in the `render_meta`.


#### 3.5.0

- Dom: Add `overlapsVertically` function
- FixedHeader: Add `unPinOnResize` boolean switch
- Export `rafCallback` function


#### 3.4.0

- Add `Dom` class


#### 3.3.0

- Force update Parallax after Git tries to ruin everything


#### 3.2.0

- Popup: Add triggers for opening and closing popups. Add docs in README


#### 3.1.0

- Application: Set dimensions on application init
- Application: Extended debug info (screen size, viewport, features)
- Moonwalk: Clean up Moonwalk code
- Parallax: Fix parallax up a bit. Still mainly for hero usage.
- Parallax: Fix parallax up a bit. Still mainly for hero usage.
