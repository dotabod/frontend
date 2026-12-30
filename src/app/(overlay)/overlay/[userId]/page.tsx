import type { Metadata } from 'next'

import OverlayUserPage from './overlay-page'

export const metadata: Metadata = { title: 'Dotabod | Stream overlays' }

const OverlayRoute = () => <OverlayUserPage />

export default OverlayRoute
