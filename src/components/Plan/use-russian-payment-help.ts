import { useSyncExternalStore } from 'react'

import { isRussianLocale } from './resolve-payment-method'

const subscribeToLanguage = function subscribeToLanguage(onChange: () => void): () => void {
  window.addEventListener('languagechange', onChange)
  return () => {
    window.removeEventListener('languagechange', onChange)
  }
}

const readLanguage = (): string => navigator.language
const readNoLanguage = (): null => null

// Language only affects help text. It tells us nothing about card issuers or provider access.
export const useRussianPaymentHelp = function useRussianPaymentHelp(locale?: string | null) {
  const browserLanguage = useSyncExternalStore(subscribeToLanguage, readLanguage, readNoLanguage)
  return isRussianLocale(locale, browserLanguage)
}
