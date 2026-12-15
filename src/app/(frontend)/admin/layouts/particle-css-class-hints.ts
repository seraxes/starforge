/**
 * Public CSS class hooks shown in the particle config popup (before Particle CSS).
 * One canonical class per particle button/text control (override hooks; defaults may
 * still use --sf-* tokens). Do not list shared generic chrome or aliases.
 */

export type ParticleCssClassHint = {
  /** Short role label (e.g. Cookie settings). */
  label: string
  /** Selector to paste into Particle CSS (leading `.`). */
  className: string
}

/** Per-particle class lists for layout cog Particle CSS. */
export const PARTICLE_CSS_CLASS_HINTS: Readonly<Record<string, readonly ParticleCssClassHint[]>> = {
  'cookie-settings': [
    { label: 'Cookie settings button', className: '.sf-consent-btn-settings' },
    { label: 'Cookie icon', className: '.sf-consent-settings-icon' },
    { label: 'Expanding label', className: '.sf-consent-settings-label' },
    { label: 'Essential only', className: '.sf-consent-btn-essential' },
    { label: 'Customize', className: '.sf-consent-btn-customize' },
    { label: 'Accept all', className: '.sf-consent-btn-accept' },
    { label: 'Cancel', className: '.sf-consent-btn-cancel' },
    { label: 'Save choices', className: '.sf-consent-btn-save' },
  ],
  'social-search': [
    { label: 'Heading', className: '.sf-social-search-heading' },
    { label: 'Search field', className: '.sf-social-search-input' },
  ],
  'social-groups': [
    { label: 'Heading', className: '.sf-social-groups-heading' },
    { label: 'Browse groups', className: '.sf-social-groups-directory-link a' },
    { label: 'Group name', className: '.sf-social-groups-name' },
    { label: 'Show more', className: '.sf-social-groups-show-more' },
  ],
  'social-pages': [
    { label: 'Heading', className: '.sf-social-pages-heading' },
    { label: 'Browse pages', className: '.sf-social-pages-directory-link a' },
    { label: 'Page name', className: '.sf-social-pages-name' },
    { label: 'Show more', className: '.sf-social-pages-show-more' },
  ],
  'social-entity-header': [
    { label: 'Title', className: '.sf-social-entity-title' },
    { label: 'Meta', className: '.sf-social-entity-meta' },
    { label: 'Menu tab', className: '.sf-social-entity-tab' },
    { label: 'Cover button', className: '.sf-social-entity-cover-btn' },
  ],
}

export function particleCssClassHintsFor(moduleId: string): readonly ParticleCssClassHint[] {
  return PARTICLE_CSS_CLASS_HINTS[moduleId] ?? []
}
