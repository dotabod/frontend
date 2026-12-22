import { Space, Typography } from 'antd'
import type { GetStaticProps } from 'next'
import Link from 'next/link'
import type { ReactElement } from 'react'

import { Container } from '@/components/container'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { getAllPosts } from '@/lib/blog'
import type { Post } from '@/lib/blog'
import type { NextPageWithLayout } from '@/pages/_app'
import { Card } from '@/ui/card'
import { formatDate } from '@/utils/format-date'

const { Title, Text, Paragraph } = Typography

interface BlogIndexProps {
  posts: Post[]
}

const BlogIndex: NextPageWithLayout<BlogIndexProps> = ({ posts }) => (
  <Container className='pb-16'>
    <div className='mx-auto max-w-3xl'>
      <Title level={1}>Blog</Title>
      <Paragraph className='mb-8 text-lg'>
        Updates, announcements, and insights about Dotabod.
      </Paragraph>

      <Space orientation='vertical' size='large' className='w-full'>
        {posts.map((post) => (
          <Card key={post.slug}>
            <Space orientation='vertical' size='small'>
              <Text type='secondary' className='mb-2 block'>
                {formatDate(post.date)}
              </Text>
              <Link href={`/blog/${post.slug}`} className='no-underline'>
                <Title level={3} className='mb-2 text-purple-600 dark:text-purple-400'>
                  {post.title}
                </Title>
              </Link>
              <Paragraph className=' '>{post.description}</Paragraph>
              <Link
                href={`/blog/${post.slug}`}
                className='flex items-center font-medium text-purple-500'
              >
                Read article
                <svg
                  viewBox='0 0 16 16'
                  fill='none'
                  aria-hidden='true'
                  className='ms-1 h-4 w-4 stroke-current rtl:rotate-180'
                >
                  <path
                    d='M6.75 5.75 9.25 8l-2.5 2.25'
                    strokeWidth='1.5'
                    strokeLinecap='round'
                    strokeLinejoin='round'
                  />
                </svg>
              </Link>
            </Space>
          </Card>
        ))}
      </Space>
    </div>
  </Container>
)

BlogIndex.getLayout = function getLayout(page: ReactElement) {
  const pageTitle = 'Blog | Dotabod'
  const pageDescription = 'Latest news, updates, and insights from the Dotabod team'
  const canonicalUrl = 'https://dotabod.com/blog'

  return (
    <HomepageShell
      seo={{
        canonicalUrl,
        description: pageDescription,
        ogType: 'website',
        title: pageTitle,
      }}
    >
      {page}
    </HomepageShell>
  )
}

export const getStaticProps: GetStaticProps<BlogIndexProps> = () => ({
  props: {
    posts: getAllPosts(),
  },
})

export default BlogIndex
