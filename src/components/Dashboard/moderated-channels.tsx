import { Button, Select, Spin, Tooltip } from 'antd'
import { StopCircleIcon } from 'lucide-react'
import { signIn, useSession } from 'next-auth/react'
import { useState } from 'react'
import useSWR from 'swr'

import { fetcher } from '@/lib/fetcher'
import { sessionSynced, signOutAfterSync } from '@/lib/session-sync'
import { useTrack } from '@/lib/track'

import { channelLabel, useChannelSearch } from './channel-search'
import type { ChannelOption } from './channel-search'

interface Channel {
  providerAccountId: string
  name: string
  image: string | null
}

const switchChannel = async (channelToImpersonate: string) => {
  await sessionSynced()
  await signIn('impersonate', { callbackUrl: '/dashboard/features', channelToImpersonate })
}

const ModeratedChannels = () => {
  const { data } = useSession()
  const user = data?.user
  const track = useTrack()
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [switching, setSwitching] = useState(false)
  const canSearch = user?.role === 'admin'
  const { data: channels = [], isLoading } = useSWR<Channel[]>(
    user && !user.isImpersonating ? '/api/get-moderated-channels' : null,
    fetcher,
  )
  const { fetching, results, searchChannels } = useChannelSearch(canSearch)

  const handleOnChange = (value: string) => {
    if (value === user?.twitchId) {
      return
    }
    setSwitching(true)
    track('changed_moderated_channel')
    void switchChannel(value)
  }

  const options = new Map<string, ChannelOption>()
  if (user) {
    options.set(user.twitchId, { image: user.image, label: user.name, value: user.twitchId })
  }
  for (const channel of channels) {
    const { providerAccountId, name, image } = channel
    options.set(providerAccountId, { image, label: name, value: providerAccountId })
  }
  for (const option of results) {
    options.set(option.value, option)
  }

  return (
    <div className='moderated-channels flex grow flex-col items-center'>
      <Tooltip
        title='Choose a channel to manage. Only streamers with an active Dotabod subscription will be shown.'
        placement='right'
      >
        <Select
          onClick={() => {
            track('selected_moderated_channel')
          }}
          showSearch={canSearch && { onSearch: searchChannels, optionFilterProp: 'name' }}
          onChange={handleOnChange}
          notFoundContent={fetching ? <Spin size='small' /> : null}
          labelRender={() => channelLabel(user?.name ?? '', user?.image)}
          loading={isLoading || switching}
          defaultValue={user?.twitchId}
          className='text-sm! [&_.ant-select-content]:text-sm'
          style={{ height: 40, width: '90%' }}
          size='large'
          options={Array.from(options.values(), ({ image, label, value }) => ({
            label: channelLabel(label, image),
            name: label,
            value,
          }))}
        />
      </Tooltip>
      {user?.isImpersonating === true && (
        <Button
          onClick={() => {
            setIsSigningOut(true)
            void signOutAfterSync()
          }}
          loading={isSigningOut}
          style={{ marginTop: '10px' }}
        >
          <StopCircleIcon size={16} />
          <span>Stop managing</span>
        </Button>
      )}
    </div>
  )
}

export default ModeratedChannels
