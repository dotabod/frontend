'use client'

import Header from '@/components/Dashboard/header'
import ModeratedChannels from '@/components/Dashboard/moderated-channels'
import { Card } from '@/ui/card'

const ManageChannel = () => (
  <>
    {' '}
    <Header title='Manage channel' subtitle='Select the channel you want to manage.' />{' '}
    <Card className='max-w-2xl'>
      <ModeratedChannels />
    </Card>
  </>
)

export default ManageChannel
