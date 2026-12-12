/**
 * HERO VIDEO
 *
 * Module for handling hero video elements with cover images, play/pause controls,
 * and responsive behavior.
 *
 * ## Example
 *
 *    const heroVideo = new HeroVideo(app, opts)
 */

import { animate } from 'motion'
import { applyNestedDefaults } from '../../utils/applyDefaults'
import * as Events from '../../events'
import prefersReducedMotion from '../../utils/prefersReducedMotion'
import imageIsLoaded from '../../utils/imageIsLoaded'
import { find } from '../Dom/query'
import { set, animateAutoAlpha } from '../../utils/motion-helpers'

/**
 * @typedef {Object} HeroVideoElementGenerators
 * @property {Function} [pause] - Function that returns the pause button HTML
 * @property {Function} [play] - Function that returns the play button HTML
 */

/**
 * @typedef {Object} HeroVideoOptions
 * @property {string|HTMLElement} [el='[data-hero-video]'] - Target element selector or element
 * @property {Function} [onFadeIn] - Called when video fades in
 * @property {Function} [onFadeInCover] - Called when cover fades in
 * @property {Function} [onFadeOutCover] - Called when cover fades out
 * @property {Function} [onPlayReady] - Called when video is ready to play
 * @property {Function} [onClickPlay] - Called when play button is clicked
 * @property {Function} [onClickPause] - Called when pause button is clicked
 * @property {string} [pauseParent='.hero-content'] - Selector for parent element to append pause button to
 * @property {HeroVideoElementGenerators} [elements] - Element generators for UI components
 */

/** @type {HeroVideoOptions} */
const DEFAULT_OPTIONS = {
  el: '[data-hero-video]',
  onFadeIn: (hero) => {
    animateAutoAlpha(hero.videoDiv, 1, { duration: 1 })
  },

  onFadeInCover: (hero) => {
    animateAutoAlpha(hero.cover, 1, { duration: 0.35 })
  },

  onFadeOutCover: (hero) => {
    animateAutoAlpha(hero.cover, 0, { duration: 0.35 })
  },

  onPlayReady: () => {},
  onClickPlay: () => {},
  onClickPause: () => {},

  /**
   * Where to attach the pause button
   */
  pauseParent: '.hero-content',

  elements: {
    pause: () => `
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 350 350"><circle cx="175" cy="175" r="172.5" stroke="#000" stroke-width="10"/><path stroke="#000" stroke-width="10" d="M227.5 100v150M127.5 100v150"/></svg>
    `,

    play: () => `
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 350 350"><circle cx="175" cy="175" r="172.5" stroke="#000" stroke-width="10"/><path stroke="#000" stroke-width="10" d="M240 174l-112-72v148l112-76z"/></svg>
    `,
  },
}

/**
 * HeroVideo component for handling responsive background videos with controls
 */
export default class HeroVideo {
  /**
   * Create a new HeroVideo instance
   * @param {Object} app - Application instance
   * @param {HeroVideoOptions} [opts={}] - HeroVideo options
   */
  constructor(app, opts = {}) {
    this.app = app
    this.booting = true
    this.playing = false
    this.forcePaused = false
    this.opts = applyNestedDefaults(opts, DEFAULT_OPTIONS)
    this.elements = {}

    if (typeof this.opts.el === 'string') {
      this.el = document.querySelector(this.opts.el)
    } else {
      this.el = this.opts.el
    }

    if (!this.el) {
      return
    }

    this.initialize()
  }

  initialize() {
    this.events = new AbortController()
    if (this._resize !== HeroVideo.prototype._resize) this._addResizeHandler()
    // style the container
    set(this.el, {
      position: 'absolute',
      top: 0,
      left: 0,
      width: '100%',
      height: '100%',
      overflow: 'hidden',
    })

    this.cover = find(this.el, '[data-cover]')
    if (this.cover) {
      animateAutoAlpha(this.cover, 0, { duration: 0 })
    }

    const pauseParent = document.querySelector(this.opts.pauseParent)
    const pauseButton = document.createRange().createContextualFragment(`
      <button data-hero-video-pause></button>
    `)

    if (pauseParent) {
      pauseParent.append(pauseButton)
      this.elements.pause = pauseParent.querySelector('[data-hero-video-pause]')
      this.elements.pause.innerHTML = this.opts.elements.pause()
    }

    this.videoDiv = this.el.querySelector('[data-hero-video-content]')
    this.video = this.videoDiv.querySelector('video')

    this.addObserver()
    this.addEvents()
    this.setSrc()

    set(this.videoDiv, {
      position: 'absolute',
      top: 0,
      left: 0,
      width: '100%',
      height: '100%',
      opacity: 0,
    })

    if (!this.video) {
      console.error(
        '==> JUPITER/HEROVIDEO: MISSING <video> INSIDE [data-hero-video-content]'
      )
      return
    }
    this.video.muted = true

    set(this.video, {
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      position: 'absolute',
      top: 0,
      left: 0,
    })

    if (this.cover) {
      imageIsLoaded(this.cover).then(() => {
        if (!this.events.signal.aborted) this.fadeInCover()
      })
    }

    window.addEventListener(Events.APPLICATION_READY, () => {
      /* Wait for the video to load, then fade in container element */
      if (
        !this.video.playing &&
        !prefersReducedMotion() &&
        this.video.readyState >= 3
      ) {
        this.play()
        this.fadeIn()
        this.booting = false
      }

      if (this.app.featureTests.results.ie11) {
        if (window.objectFitPolyfill) {
          window.objectFitPolyfill()
        }
      }
    }, { signal: this.events.signal })
  }

  setSrc() {
    const dataSrc = this.video.getAttribute('data-src')
    if (!dataSrc) {
      return
    }
    const dataObj = JSON.parse(dataSrc)
    if (
      this.app.breakpoints.mediaQueries.iphone.matches ||
      this.app.breakpoints.mediaQueries.mobile.matches
    ) {
      this.video.setAttribute('src', dataObj.phone)
    } else {
      this.video.setAttribute('src', dataObj.desktop)
    }
  }

  addEvents() {
    this.video.addEventListener('canplay', () => {
      if (!this.playing) {
        if (!prefersReducedMotion()) {
          this.opts.onPlayReady(this)
          this.play()
          this.fadeIn()
          this.booting = false
        } else {
          set(this.videoDiv, { opacity: 1 })
        }
      }
    }, { signal: this.events.signal })
    if (this.elements.pause) {
      this.elements.pause.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        if (this.playing) {
          this.opts.onClickPause(this)
          this.pause()
          this.forcePaused = true
          this.elements.pause.innerHTML = this.opts.elements.play()
        } else {
          this.opts.onClickPlay(this)
          this.play()
          this.forcePaused = false
          this.elements.pause.innerHTML = this.opts.elements.pause()
        }
      }, { signal: this.events.signal })
    }
  }

  play() {
    if (this.cover) {
      this.opts.onFadeOutCover(this)
    }
    this.video.play()
    this.playing = true
  }

  pause() {
    this.video.pause()
    this.playing = false
  }

  fadeIn() {
    this.opts.onFadeIn(this)
  }

  fadeInCover() {
    this.opts.onFadeInCover(this)
  }

  addObserver() {
    this.visibilityObserver = new IntersectionObserver((entries) => {
      const [{ isIntersecting }] = entries
      if (isIntersecting) {
        if (this.forcePaused) {
          return
        }

        if (!this.booting && !this.playing) {
          this.play()
        }
      } else if (this.playing) {
        this.pause()
      }
    })

    this.visibilityObserver.observe(this.el)
  }

  /**
   * Add a window resize handler that resizes video width
   */
  _addResizeHandler() {
    this.resizeHandler = this._resize.bind(this)
    this.observer = new IntersectionObserver((entries) => {
      const [{ isIntersecting }] = entries
      if (isIntersecting) {
        this._resize()
        window.addEventListener(
          Events.APPLICATION_RESIZE,
          this.resizeHandler
        )
      } else {
        window.removeEventListener(
          Events.APPLICATION_RESIZE,
          this.resizeHandler
        )
      }
    })

    this.observer.observe(this.el)
  }

  destroy() {
    this.events?.abort()
    this.visibilityObserver?.disconnect()
    this.observer?.disconnect()
    window.removeEventListener(Events.APPLICATION_RESIZE, this.resizeHandler)
    this.video?.pause()
    this.elements.pause?.remove()
  }

  _resize() {
    // Video uses object-fit: cover, so no manual sizing needed
    // This method is kept for compatibility but does nothing
  }
}
