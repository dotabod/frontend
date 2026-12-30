'use client'

import { domAnimation, LazyMotion } from 'framer-motion'
import { Provider } from 'react-redux'

import MainOverlay from '@/components/Overlay'
import store from '@/lib/redux/store'

const OverlayUserPage = () => {
  if (process.env.NEXT_PUBLIC_IS_IN_MAINTENANCE_MODE === 'true') {
    return null
  }

  return (
    <Provider store={store}>
      <LazyMotion features={domAnimation}>
        <MainOverlay />
      </LazyMotion>
    </Provider>
  )
}

export default OverlayUserPage
