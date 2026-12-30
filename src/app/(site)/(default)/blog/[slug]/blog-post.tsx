import Link from 'next/link'
import Markdown from 'react-markdown'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'

import { Container } from '@/components/container'
import type { BlogArticle } from '@/lib/blog'
import { formatDate } from '@/utils/format-date'

// A server component, so the Markdown parser stays out of the browser bundle.
const BlogPost = ({ source, meta }: BlogArticle) => (
  <Container className='pb-16'>
    <div className='mx-auto max-w-3xl'>
      <div className='mb-8'>
        {/* The `!`s beat antd's reset for links. */}
        <Link
          href='/blog'
          className='inline-flex h-8 items-center gap-2 rounded-md border border-transparent px-[15px] transition-colors! duration-200 hover:bg-white/8! active:bg-white/18!'
        >
          <svg
            viewBox='0 0 16 16'
            fill='none'
            aria-hidden='true'
            className='h-4 w-4 stroke-current text-gray-200 rtl:rotate-180'
          >
            <path
              d='M7.25 11.25 3.75 8m0 0 3.5-3.25M3.75 8h8.5'
              strokeWidth='1.5'
              strokeLinecap='round'
              strokeLinejoin='round'
            />
          </svg>
          Back to blog
        </Link>
      </div>

      <article>
        {/* The system fonts antd's Typography used, written out so the header doesn't wait for antd. */}
        <header className="font-[-apple-system,BlinkMacSystemFont,'Segoe_UI',Roboto,'Helvetica_Neue',Arial,'Noto_Sans',sans-serif,'Apple_Color_Emoji','Segoe_UI_Emoji','Segoe_UI_Symbol','Noto_Color_Emoji']">
          <div className='mb-4 flex flex-col gap-2 text-white/45'>
            <div>{formatDate(meta.date)}</div>
            {Boolean(meta.author) && <div>By {meta.author}</div>}
          </div>

          {/* antd's reset outranks utilities. It gives the margin, and the weight needs `!`. */}
          <h1 className='text-[38px] leading-[46px] font-semibold! wrap-break-word'>
            {meta.title}
          </h1>
        </header>
        <div className='prose prose-invert prose-headings:font-bold prose-headings:text-gray-300 prose-h1:text-3xl prose-h2:text-2xl prose-h3:text-xl prose-h4:text-lg prose-p:text-gray-300 prose-a:text-blue-400 hover:prose-a:text-blue-300 prose-ul:list-disc prose-ol:list-decimal prose-li:marker:text-gray-500 prose-li:text-gray-300 prose-ul:ms-5 prose-ol:ms-5 prose-li:ps-0 prose-code:bg-gray-800 prose-code:text-gray-200 prose-pre:bg-gray-800 prose-pre:text-gray-200 prose-blockquote:text-gray-400 prose-blockquote:border-gray-600 max-w-none'>
          <Markdown rehypePlugins={[rehypeSlug]} remarkPlugins={[remarkGfm]}>
            {source}
          </Markdown>
        </div>
      </article>
    </div>
  </Container>
)

export default BlogPost
