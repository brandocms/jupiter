/**
 * @file Main entry point for Jupiter - a frontend toolkit for animations and interactions
 * @module jupiter
 */

import { animate, scroll, stagger, motionValue } from 'motion'

import defaultsDeep from 'lodash.defaultsdeep'

import Application from './modules/Application'
import Breakpoints from './modules/Breakpoints'
import Cookies from './modules/Cookies'
import CoverOverlay from './modules/CoverOverlay'
import Dataloader from './modules/Dataloader'
import Dom from './modules/Dom'
import DoubleHeader from './modules/DoubleHeader'
import Dropdown from './modules/Dropdown'
import EqualHeightElements from './modules/EqualHeightElements'
import EqualHeightImages from './modules/EqualHeightImages'
import * as Events from './events'
import FixedHeader from './modules/FixedHeader'
import FooterReveal from './modules/FooterReveal'
import Parallax from './modules/Parallax'
import HeroSlider from './modules/HeroSlider'
import HeroVideo from './modules/HeroVideo'
import Lazyload from './modules/Lazyload'
import Lightbox from './modules/Lightbox'
import Links from './modules/Links'
import Looper from './modules/Looper'
import LooperStack from './modules/LooperStack'
import Marquee from './modules/Marquee'
import MobileMenu from './modules/MobileMenu'
import Moonwalk from './modules/Moonwalk'
import Popover from './modules/Popover'
import Popup from './modules/Popup'
import ScrollSpy from './modules/ScrollSpy'
import SmartVideo from './modules/SmartVideo'
import StackedBoxes from './modules/StackedBoxes'
import StickyHeader from './modules/StickyHeader'
import Toggler from './modules/Toggler'
import Typography from './modules/Typography'

import imageIsLoaded from './utils/imageIsLoaded'
import imagesAreLoaded from './utils/imagesAreLoaded'
import loadScript from './utils/loadScript'
import rafCallback from './utils/rafCallback'
import prefersReducedMotion from './utils/prefersReducedMotion'

/**
 * The public lodash helper accepts one or more default objects.
 * @type {<T, U = {}, V = {}, W = {}>(target: T, defaults?: U, more?: V, extra?: W, ...sources: any[]) => T & U & V & W}
 */
const _defaultsDeep = defaultsDeep

export {
  Application,
  Breakpoints,
  Cookies,
  CoverOverlay,
  Dataloader,
  Dom,
  DoubleHeader,
  Dropdown,
  EqualHeightElements,
  EqualHeightImages,
  Events,
  FixedHeader,
  FooterReveal,
  Parallax,
  HeroSlider,
  HeroVideo,
  Lazyload,
  Lightbox,
  Links,
  Looper,
  LooperStack,
  Marquee,
  MobileMenu,
  Moonwalk,
  Popover,
  Popup,
  ScrollSpy,
  SmartVideo,
  StackedBoxes,
  StickyHeader,
  Toggler,
  Typography,

  // Export utils
  imageIsLoaded,
  imagesAreLoaded,
  loadScript,
  prefersReducedMotion,
  rafCallback,
  _defaultsDeep,

  // Export Motion functions for animation
  animate,
  scroll,
  stagger,
  motionValue,
}
