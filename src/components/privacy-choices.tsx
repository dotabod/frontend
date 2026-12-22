import Image from 'next/image'

import { showCookieConsentSettings, useCookiePreferences } from '@/lib/cookie-manager'

// California prescribes this link title, the icon and a visible status for opt-out signals.
export const PrivacyChoices = () => {
  const { optedOut } = useCookiePreferences()
  return (
    <div className='flex flex-wrap items-center justify-center gap-x-4 gap-y-2'>
      <button
        type='button'
        onClick={showCookieConsentSettings}
        className='inline-flex cursor-pointer items-center gap-2 rounded text-gray-300 underline underline-offset-2 hover:text-white'
      >
        Your Privacy Choices
        <Image alt='' src='/images/privacy-options.svg' width={30} height={14} unoptimized />
      </button>
      {optedOut && <span>Opt-Out Request Honored</span>}
    </div>
  )
}
