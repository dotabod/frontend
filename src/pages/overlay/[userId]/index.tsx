import Head from 'next/head'
import { Provider } from 'react-redux'

import MainOverlay from '@/components/Overlay'
import store from '@/lib/redux/store'

const OverlayUserPage = () => {
  if (process.env.NEXT_PUBLIC_IS_IN_MAINTENANCE_MODE === 'true') {
    return null
  }

  return (
    <>
      <Head>
        <title>Dotabod | Stream overlays</title>
      </Head>
      <Provider store={store}>
        <MainOverlay />
      </Provider>
    </>
  )
}

export default OverlayUserPage
