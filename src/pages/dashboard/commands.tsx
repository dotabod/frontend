import { Empty, Input, Segmented } from 'antd'
import Head from 'next/head'
import { useState } from 'react'
import type { ReactElement } from 'react'

import DashboardShell from '@/components/Dashboard/dashboard-shell'
import { CommandRow } from '@/components/Dashboard/Features/commands-card'
import Header from '@/components/Dashboard/header'
import { matchesCommand } from '@/components/Dashboard/matches-command'
import ErrorBoundary from '@/components/error-boundary'
import { useUpdate } from '@/lib/hooks/use-update-setting'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import { getValueOrDefault } from '@/lib/settings'

import CommandDetail from '../../components/Dashboard/command-detail'

const commandKeys = Object.keys(CommandDetail) as (keyof typeof CommandDetail)[]

// Filtering should not tear down switches, abort pending saves or rebuild the
// same row subtrees. Settings and tier changes still flow through their hooks.
const rows = commandKeys.map((key) => ({ key, row: <CommandRow command={CommandDetail[key]} /> }))

const CommandsPage = () => {
  const [permission, setPermission] = useState('All')
  const [enabled, setEnabled] = useState('All')
  const { data } = useUpdate({ path: '/api/settings' })
  const settings = data?.settings as { key: string; value: unknown }[] | undefined

  const [searchTerm, setSearchTerm] = useState('')

  const filteredCommands = new Set(
    commandKeys.filter((key) => {
      const command = CommandDetail[key]
      const active =
        enabled === 'All' || !command.key || getValueOrDefault(command.key, settings) === true
      if (enabled === 'Enabled' && !active) {
        return false
      }
      if (enabled === 'Disabled' && active) {
        return false
      }
      if (permission === 'Mods' && command.allowed !== 'mods') {
        return false
      }
      if (permission === 'Everyone' && command.allowed !== 'all') {
        return false
      }
      return matchesCommand(command, searchTerm)
    }),
  )

  const hasFilters = searchTerm.length > 0 || permission !== 'All' || enabled !== 'All'

  return (
    <>
      <Head>
        <title>Dotabod | Commands</title>
      </Head>
      <Header
        title='Commands'
        subtitle='Choose which commands are active in chat. Open a command to see its reply and aliases.'
      />
      <div className='flex flex-wrap items-end gap-4'>
        <div className='min-w-0 grow basis-64 space-y-2'>
          <label className='block text-sm text-gray-300' htmlFor='command-search'>
            Search
          </label>
          <Input
            id='command-search'
            allowClear
            placeholder='Command, alias, or description'
            value={searchTerm}
            maxLength={200}
            onChange={(e) => {
              setSearchTerm(e.target.value)
            }}
          />
        </div>
        <div className='min-w-0 grow basis-64 space-y-2'>
          <div className='text-sm text-gray-300'>Status</div>
          <Segmented
            block
            aria-label='Status'
            value={enabled}
            onChange={setEnabled}
            options={['All', 'Enabled', 'Disabled']}
          />
        </div>
        <div className='min-w-0 grow basis-64 space-y-2'>
          <div className='text-sm text-gray-300'>Audience</div>
          <Segmented
            block
            aria-label='Audience'
            value={permission}
            onChange={setPermission}
            options={['All', 'Mods', 'Everyone']}
          />
        </div>
      </div>
      <div className='flex items-center justify-between text-sm text-gray-300'>
        <output>
          {filteredCommands.size} of {commandKeys.length} commands
        </output>
        {hasFilters && (
          <button
            type='button'
            className='text-purple-300 hover:underline'
            onClick={() => {
              setEnabled('All')
              setPermission('All')
              setSearchTerm('')
            }}
          >
            Reset filters
          </button>
        )}
      </div>
      {filteredCommands.size === 0 && <Empty description='No matching commands' />}
      <ErrorBoundary>
        <div className='divide-y divide-white/8 rounded-xl border border-white/10 bg-gray-900'>
          {rows.map(({ key, row }) => (
            <div key={key} hidden={!filteredCommands.has(key)}>
              {row}
            </div>
          ))}
        </div>
      </ErrorBoundary>
    </>
  )
}

CommandsPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <DashboardShell
      seo={{
        canonicalUrl: 'https://dotabod.com/dashboard/commands',
        description: 'Manage your Dotabod chat commands for your Dota 2 stream.',
        noindex: true,
        title: 'Commands | Dotabod Dashboard',
      }}
    >
      {page}
    </DashboardShell>
  )
}

export const getServerSideProps = requireDashboardAccess()

export default CommandsPage
