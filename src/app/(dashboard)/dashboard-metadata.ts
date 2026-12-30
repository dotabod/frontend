import type { Metadata } from 'next'

import { pageMetadata } from '@/lib/page-metadata'

type Seo = Parameters<typeof pageMetadata>[0]

const defaultDescription =
  'Manage your Dotabod settings, commands, and features to enhance your Dota 2 streaming experience.'

export const dashboardMetadata = ({
  description = defaultDescription,
  noindex = false,
  ...seo
}: Omit<Seo, 'description'> & Partial<Pick<Seo, 'description'>>): Metadata => ({
  ...pageMetadata({ ...seo, description }),
  robots: noindex ? 'noindex, nofollow' : undefined,
})
