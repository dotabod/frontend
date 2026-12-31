import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { getAllPosts, getPublishedPost } from '@/lib/blog'
import { pageMetadata } from '@/lib/page-metadata'

import BlogPost from './blog-post'

interface BlogPostProps {
  params: Promise<{ slug: string }>
}

export const dynamicParams = false

export const generateStaticParams = () => getAllPosts().map(({ slug }) => ({ slug }))

const readPost = async (params: BlogPostProps['params']) => {
  const { slug } = await params
  return getPublishedPost(slug) ?? notFound()
}

export const generateMetadata = async ({ params }: BlogPostProps): Promise<Metadata> => {
  const { meta } = await readPost(params)
  return pageMetadata({
    canonicalUrl: `https://dotabod.com/blog/${meta.slug}`,
    description: meta.description,
    image:
      meta.image === null || meta.image === '' ? undefined : { alt: meta.title, url: meta.image },
    ogType: 'article',
    title: `${meta.title} | Dotabod Blog`,
  })
}

const Page = async ({ params }: BlogPostProps) => <BlogPost {...await readPost(params)} />

export default Page
