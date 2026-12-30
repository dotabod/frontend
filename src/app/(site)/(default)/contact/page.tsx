import { pageMetadata } from '@/lib/page-metadata'

import ContactPage from './contact-page'

export const metadata = pageMetadata({
  canonicalUrl: 'https://dotabod.com/contact',
  description: 'Get in touch with the Dotabod team. Send us your questions or feedback.',
  title: 'Contact Us | Dotabod',
})

const Page = () => <ContactPage />

export default Page
