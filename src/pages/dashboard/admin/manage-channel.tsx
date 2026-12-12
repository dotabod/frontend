import DashboardShell from '@/components/Dashboard/dashboard-shell'
import Header from '@/components/Dashboard/header'
import ModeratedChannels from '@/components/Dashboard/moderated-channels'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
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

ManageChannel.getLayout = function getLayout(page: React.ReactElement) {
  return (
    <DashboardShell
      seo={{
        canonicalUrl: 'https://dotabod.com/dashboard/admin/manage-channel',
        description: 'Manage the channel for a Dotabod user.',
        noindex: true,
        title: 'Manage Channel | Dotabod Dashboard',
      }}
    >
      {page}
    </DashboardShell>
  )
}

export const getServerSideProps = requireDashboardAccess({ requireAdmin: true })

export default ManageChannel
