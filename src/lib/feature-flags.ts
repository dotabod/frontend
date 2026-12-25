/**
 * Feature flags configuration
 *
 * Add feature flags here and set their default values.
 * Features should be disabled by default unless explicitly enabled.
 */

/**
 * Type definition for all feature flags
 */
export interface FeatureFlags {
  enableCryptoPayments: boolean
  enableLastFmOverlay: boolean
  enablePaypalPayments: boolean
}

/**
 * Default feature flags configuration
 */
const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  enableCryptoPayments: true,
  // Last.fm rejects the site's API key (403, "Pro Required"), so the now-playing overlay can't load
  // a song. Set this to true once the key works again. Saved settings are kept, and the !song
  // command still uses the username.
  enableLastFmOverlay: false,
  enablePaypalPayments: true,
}

/**
 * Current feature flags (can be overridden at runtime)
 */
export const featureFlags: FeatureFlags = { ...DEFAULT_FEATURE_FLAGS }

export const isFeatureEnabled = function isFeatureEnabled(flagName: keyof FeatureFlags): boolean {
  return featureFlags[flagName]
}
