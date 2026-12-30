'use client'

import { Alert } from 'antd'

import { Container } from '@/components/container'

const MaintenancePage = () => (
  <Container className='py-24'>
    <Alert
      description='Dotabod is temporarily offline. Check back soon.'
      title='Scheduled maintenance'
      type='warning'
      showIcon
    />
  </Container>
)

export default MaintenancePage
