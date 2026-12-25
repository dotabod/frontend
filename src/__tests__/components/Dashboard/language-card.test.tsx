import { act, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import LanguageCard from '@/components/Dashboard/Features/language-card'

import { renderDashboard } from './settings-api'

const progressResponse = {
  languageProgress: [
    { data: { languageId: 'en', translationProgress: 100 } },
    { data: { languageId: 'ru', translationProgress: 64 } },
  ],
  project: {
    targetLanguages: [
      { id: 'en', locale: 'en-US' },
      { id: 'ru', locale: 'ru-RU' },
    ],
  },
}

describe(LanguageCard, () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('requests progress once while the saved language loads', async () => {
    const savedLocale = Promise.withResolvers<Response>()
    const requests: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      requests.push(url)
      if (url === '/api/settings/locale') {
        return await savedLocale.promise
      }
      return url.startsWith('/api/get-language-progress')
        ? Response.json(progressResponse)
        : Response.json({ accounts: [], settings: [] })
    })
    const progressRequests = () =>
      requests.filter((url) => url.startsWith('/api/get-language-progress'))

    renderDashboard(<LanguageCard />)
    // English is complete, so its label shows until the saved language arrives.
    await screen.findByText('% translated')
    expect(screen.getByText('Suggest a translation on Crowdin')).toBeInTheDocument()
    expect(progressRequests()).toStrictEqual(['/api/get-language-progress'])

    await act(async () => {
      savedLocale.resolve(Response.json({ locale: 'ru-RU' }))
      await savedLocale.promise
    })
    await waitFor(() => {
      expect(screen.getByText('Help complete on Crowdin')).toBeInTheDocument()
    })
    expect(progressRequests()).toStrictEqual(['/api/get-language-progress'])
  })
})
