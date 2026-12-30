import { getAllPosts } from '@/lib/blog'
import { pageMetadata } from '@/lib/page-metadata'

import BlogIndex from './blog-index'

export const metadata = pageMetadata({
  canonicalUrl: 'https://dotabod.com/blog',
  description: 'Latest news, updates, and insights from the Dotabod team',
  title: 'Blog | Dotabod',
})

const Page = () => <BlogIndex posts={getAllPosts()} />

export default Page
