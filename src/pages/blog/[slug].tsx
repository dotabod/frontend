import { Button, Space, Typography } from 'antd'
import type { GetStaticPaths, GetStaticProps } from 'next'
import Link from 'next/link'
import type { ReactElement } from 'react'
import Markdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'

import { Container } from '@/components/container'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { getAllPosts, getPublishedPost } from '@/lib/blog'
import type { BlogArticle } from '@/lib/blog'
import { formatDate } from '@/utils/format-date'

const { Title, Text } = Typography

const BlogPost = ({ source, meta }: BlogArticle) => (
  <Container className='pb-16'>
    <div className='mx-auto max-w-3xl'>
      <div className='mb-8'>
        <Button
          type='text'
          icon={
            <svg
              viewBox='0 0 16 16'
              fill='none'
              aria-hidden='true'
              className='h-4 w-4 stroke-current rtl:rotate-180'
            >
              <path
                d='M7.25 11.25 3.75 8m0 0 3.5-3.25M3.75 8h8.5'
                strokeWidth='1.5'
                strokeLinecap='round'
                strokeLinejoin='round'
              />
            </svg>
          }
        >
          <Link href='/blog'>Back to blog</Link>
        </Button>
      </div>

      <article>
        <Space orientation='vertical' size='small' className='mb-4'>
          <Text type='secondary'>{formatDate(meta.date)}</Text>
          {Boolean(meta.author) && <Text type='secondary'>By {meta.author}</Text>}
        </Space>

        <Title level={1} className='mb-8'>
          {meta.title}
        </Title>
        <div className='prose prose-invert prose-headings:font-bold prose-headings:text-gray-300 prose-h1:text-3xl prose-h2:text-2xl prose-h3:text-xl prose-h4:text-lg prose-p:text-gray-300 prose-a:text-blue-400 hover:prose-a:text-blue-300 prose-ul:list-disc prose-ol:list-decimal prose-li:marker:text-gray-500 prose-li:text-gray-300 prose-ul:ms-5 prose-ol:ms-5 prose-li:ps-0 prose-code:bg-gray-800 prose-code:text-gray-200 prose-pre:bg-gray-800 prose-pre:text-gray-200 prose-blockquote:text-gray-400 prose-blockquote:border-gray-600 max-w-none'>
          <Markdown rehypePlugins={[rehypeSlug, rehypeHighlight]} remarkPlugins={[remarkGfm]}>
            {source}
          </Markdown>
        </div>
      </article>
    </div>
  </Container>
)

BlogPost.getLayout = function getLayout(page: ReactElement<BlogArticle>) {
  const { meta } = page.props
  const pageTitle = `${meta.title} | Dotabod Blog`
  const canonicalUrl = `https://dotabod.com/blog/${meta.slug}`

  return (
    <HomepageShell
      seo={{
        canonicalUrl,
        description: meta.description,
        ogType: 'article',
        title: pageTitle,
      }}
    >
      {page}
    </HomepageShell>
  )
}

export const getStaticPaths: GetStaticPaths = () => {
  const paths = getAllPosts().map((post) => ({
    params: {
      slug: post.slug,
    },
  }))

  return {
    fallback: false,
    paths,
  }
}

export const getStaticProps: GetStaticProps<BlogArticle> = ({ params }) => {
  const slug = params?.slug
  const post = slug === undefined || Array.isArray(slug) ? null : getPublishedPost(slug)
  return post ? { props: post } : { notFound: true }
}

export default BlogPost
