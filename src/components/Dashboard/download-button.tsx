import { Button } from 'antd'

import { buildGsiConfig } from '@/lib/gsi-config'

const DownloadButton = ({
  user,
  data,
}: {
  user: { name: string; id: string }
  data?: { beta_tester?: boolean }
}) => {
  const download = () => {
    const link = document.createElement('a')
    const url = URL.createObjectURL(new Blob([buildGsiConfig(user.id)], { type: 'text/plain' }))
    link.href = url
    link.download = `gamestate_integration_dotabod-${user.name}.cfg`
    link.click()
    window.setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 1000)
  }

  return (
    <div className='ms-4 inline-block max-w-full'>
      {data?.beta_tester === true ? (
        <>
          <Button type='primary' onClick={download}>
            Download beta config file
          </Button>
          <p className='text-xs text-gray-500'>To opt out of the beta type !beta in your chat</p>
        </>
      ) : (
        <Button onClick={download}>Download config file</Button>
      )}
    </div>
  )
}

export default DownloadButton
