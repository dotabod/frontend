import { CheckOutlined, CopyOutlined } from '@ant-design/icons'
import { Button, Tooltip, Typography } from 'antd'
import Link from 'next/link'
import { useState } from 'react'

const InstallerCommand = ({ onCopy }: { onCopy: () => void }) => {
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)

  const handleCopy = async () => {
    onCopy()
    setCopied(false)
    setCopyFailed(false)
    try {
      await navigator.clipboard.writeText(
        `powershell -c "irm https://${window.location.host}/install | iex"`,
      )
      setCopied(true)
      setTimeout(() => {
        setCopied(false)
      }, 2500)
    } catch {
      setCopyFailed(true)
    }
  }

  return (
    <div className='mt-0 mb-4 w-full max-w-full sm:max-w-sm lg:max-w-2xl'>
      <div className='xs:p-3 xs:text-sm mb-1 flex flex-row items-center justify-between gap-2 rounded-sm border-2 border-purple-400 p-4 text-base sm:p-4 sm:text-base'>
        <pre className='mb-0 min-w-0 flex-1 overflow-x-auto rounded-sm bg-gray-900 text-white'>
          <code>
            <span className='command-line'>
              <span style={{ color: '#F8F8F2' }}>powershell </span>
              <span style={{ color: 'var(--color-purple-400)' }}>-c</span>
              <span style={{ color: '#F8F8F2' }}> </span>
              <span style={{ color: '#E9F284' }}>&quot;</span>
              <span style={{ color: '#F1FA8C' }}>
                {/* oxlint-disable-next-line react-doctor/no-unguarded-browser-global-in-render-or-hook-init -- The dashboard renders this step after the session loads in the browser. */}
                irm https://{window.location.host}/install | iex
              </span>
              <span style={{ color: '#E9F284' }}>&quot;</span>
            </span>
          </code>
        </pre>
        <Tooltip title={copied ? 'Copied!' : 'Copy'}>
          <Button
            aria-label={copied ? 'Copied installer command' : 'Copy installer command'}
            type='link'
            onClick={() => {
              void handleCopy()
            }}
            icon={
              copied ? (
                <CheckOutlined className='text-white' />
              ) : (
                <CopyOutlined className='text-white' />
              )
            }
            className='text-white opacity-70 hover:opacity-100'
          />
        </Tooltip>
      </div>
      {copyFailed && (
        <output className='block text-sm text-amber-300'>
          Couldn&apos;t copy. Select the command above and copy it manually, or try again.
        </output>
      )}
      <div className='flex flex-row flex-wrap items-center justify-between gap-2'>
        <Link
          target='_blank'
          href='https://github.com/dotabod/frontend/blob/master/src/lib/private/install.ps1'
          className='text-gray-400!'
        >
          View source
        </Link>

        <div>
          Paste in <Typography.Text keyboard>⊞ Win</Typography.Text> +{' '}
          <Typography.Text keyboard>R</Typography.Text>
        </div>
      </div>
    </div>
  )
}

export default InstallerCommand
