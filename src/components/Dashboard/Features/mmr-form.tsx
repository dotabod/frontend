import { ExclamationTriangleIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useForm } from '@mantine/form'
import { Alert, Button, Form, InputNumber } from 'antd'
import { clsx } from 'clsx'
import { ExternalLinkIcon } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import useSWR from 'swr'
import { useDebouncedCallback } from 'use-debounce'

import { AccessibleEmoji } from '@/components/accessible-emoji'
import { Input } from '@/components/input'
import { MMRBadge } from '@/components/Overlay/rank/mmr-badge'
import { Settings } from '@/lib/default-settings'
import { fetcher } from '@/lib/fetcher'
import {
  SETTINGS_SWR_OPTIONS,
  useUpdateAccount,
  useUpdateSetting,
} from '@/lib/hooks/use-update-setting'
import type { SettingsSteamAccount } from '@/lib/hooks/use-update-setting'
import { getRankDetail } from '@/lib/ranks'

interface FormValues {
  accounts: (SettingsSteamAccount & { delete?: boolean })[]
}

interface SteamPlayer {
  id: number | string
  avatar?: string
  name?: string
}

const EmptyAccountsState = () => {
  const { data } = useSWR<{ stream_online?: boolean }>(
    '/api/settings',
    fetcher,
    SETTINGS_SWR_OPTIONS,
  )
  const isLive = data?.stream_online === true

  return (
    <div className='mb-4'>
      <Alert
        type='info'
        showIcon
        title='No Steam account detected yet'
        description={
          <div>
            <p className='mb-3'>
              <strong>To connect your Steam account:</strong>
            </p>
            <ol className='mb-3 list-inside list-decimal space-y-2'>
              <li>
                <strong>Run the setup</strong> - Go to{' '}
                <Link href='/dashboard?step=2' className='underline'>
                  Dashboard Setup (Step 2)
                </Link>{' '}
                and run the PowerShell script
              </li>
              <li>
                <strong>Start streaming</strong> - Your Twitch stream must be online{' '}
                {isLive ? (
                  <span className='inline-flex items-center gap-1 text-green-500'>
                    <AccessibleEmoji emoji='✅' label='Online' />
                    (currently online)
                  </span>
                ) : (
                  <span className='inline-flex items-center gap-1 text-red-500'>
                    <AccessibleEmoji emoji='❌' label='Offline' />
                    (currently offline)
                  </span>
                )}
              </li>
              <li>
                <strong>Play Dota 2</strong> - Play any match or demo a hero (2-minute test)
              </li>
              <li>
                <strong>Account appears here</strong> - Your Steam account will show automatically
              </li>
            </ol>
            <p className='mb-3 text-sm text-gray-400'>
              💡 After this first connection, all future matches and Steam accounts auto-connect
              forever!
            </p>
            <div className='flex flex-wrap gap-2'>
              <Link href='/dashboard?step=2'>
                <Button size='small' type='primary'>
                  Go to Setup
                </Button>
              </Link>
              <Link href='steam://run/570'>
                <Button size='small'>Launch Dota 2</Button>
              </Link>
              <Link href='/dashboard/help'>
                <Button size='small'>View Help</Button>
              </Link>
            </div>
          </div>
        }
      />
    </div>
  )
}

const ManualMmr = ({ hideText }: { hideText: boolean }) => {
  const { data: mmr, loading, updateSetting } = useUpdateSetting<number>(Settings.mmr)
  const debouncedMmr = useDebouncedCallback(
    (value: number | null) => {
      updateSetting(Number(value))
    },
    500,
    { flushOnExit: true },
  )

  return (
    <div className='mt-6'>
      {!hideText && <EmptyAccountsState />}
      <div className='flex flex-wrap items-center gap-4'>
        <MMRBadge
          leaderboard={null}
          image={getRankDetail(mmr, null)?.myRank?.image ?? '0.png'}
          rank={null}
          className='bg-transparent'
        />
        <div className='flex min-w-0 flex-1 flex-col'>
          {loading ? (
            <Input placeholder='Loading...' className='w-full! max-w-[200px]' disabled />
          ) : (
            <InputNumber
              placeholder='9000'
              className='w-full! max-w-[200px]'
              id='mmr'
              name='mmr'
              type='number'
              min={0}
              max={30_000}
              defaultValue={mmr}
              onChange={debouncedMmr}
            />
          )}
          <label htmlFor='mmr' className='order-first mb-2 text-sm font-medium text-gray-300'>
            Enter your current MMR
          </label>
        </div>
      </div>
    </div>
  )
}

const AccountEditor = ({
  accounts,
  update,
  saving,
}: {
  accounts: SettingsSteamAccount[]
  update: ReturnType<typeof useUpdateAccount>['update']
  saving: boolean
}) => {
  const form = useForm<FormValues>({ initialValues: { accounts } })
  const steamIds = accounts.map((account) => account.steam32Id)
  const { data: steamData } = useSWR<{ data: SteamPlayer[] }>(
    `/api/steam/${steamIds.join('/')}`,
    fetcher,
    SETTINGS_SWR_OPTIONS,
  )
  const players = new Map(steamData?.data.map((player) => [String(player.id), player]))
  const removalCount = form.values.accounts.filter((account) => account.delete === true).length
  return (
    <form
      onSubmit={form.onSubmit((values) => {
        update(
          values.accounts.flatMap((account) =>
            account.canEdit ? [{ ...account, mmr: account.mmr || 0 }] : [],
          ),
        )
        form.resetDirty()
      })}
      className='mt-6 flex flex-col gap-2'
    >
      {form.values.accounts.map((account, index) => {
        const rank = getRankDetail(account.mmr, account.leaderboard_rank)
        const player = players.get(String(account.steam32Id))
        const multiUsedBy = account.connectedUserIds?.[0]
        const removed = account.delete === true
        return (
          <div key={account.steam32Id}>
            <Form.Item
              className={clsx(
                'max-w-[327px]',
                Boolean(multiUsedBy) && 'rounded-sm border border-solid border-yellow-500/40 p-4!',
                removed && 'rounded-sm border border-dashed border-red-500/80 p-4!',
              )}
              help={
                Boolean(multiUsedBy) && (
                  <p>
                    <ExclamationTriangleIcon className='me-1 inline h-4 w-4 text-yellow-500' />
                    You will not be able to use this account until{' '}
                    <a
                      target='_blank'
                      href={`https://twitch.tv/${multiUsedBy}`}
                      rel='noreferrer'
                      className='mx-1 inline'
                    >
                      {multiUsedBy}
                      <ExternalLinkIcon className='ms-1 inline h-4 w-4' />
                    </a>
                    removes it from their dashboard. Or, join our{' '}
                    <Link href='/dashboard/help'>help page</Link> for support.
                  </p>
                )
              }
            >
              <div className='flex flex-col justify-center sm:items-start'>
                <div
                  className={clsx(
                    'flex flex-col items-center sm:flex-row sm:items-start sm:justify-start sm:gap-2',
                    (removed || !account.canEdit) && 'opacity-40',
                  )}
                >
                  <div className='h-12! w-12!'>
                    <MMRBadge
                      leaderboard={null}
                      image={rank?.myRank?.image ?? '0.png'}
                      rank={null}
                      key={account.steam32Id}
                      className='rounded-md! bg-transparent p-0!'
                    />
                  </div>
                  {steamData ? (
                    <Image
                      width={45}
                      height={45}
                      className='rounded-sm'
                      src={
                        player?.avatar ??
                        'https://avatars.cloudflare.steamstatic.com/fe7c264f9d2b435dfc2c4e099e3a5fc0ab71f492.jpg'
                      }
                      alt='Steam avatar'
                    />
                  ) : (
                    <p>Loading...</p>
                  )}
                  <Form.Item
                    help={
                      <a
                        target='_blank'
                        href={`https://steamid.xyz/${account.steam32Id}`}
                        rel='noreferrer'
                        className='flex items-center gap-2'
                      >
                        <span className='max-w-[90px] overflow-hidden text-ellipsis whitespace-nowrap'>
                          {player?.name ?? account.name ?? 'Unknown steam name'}
                        </span>
                        <ExternalLinkIcon className='h-4 w-4' />
                      </a>
                    }
                  >
                    <InputNumber
                      disabled={removed || !account.canEdit}
                      id={`${account.steam32Id}-mmr`}
                      placeholder='9000'
                      type='number'
                      min={0}
                      max={30_000}
                      className='w-[120px]!'
                      {...form.getInputProps(`accounts.${index}.mmr`)}
                    />
                  </Form.Item>

                  <Button
                    disabled={removed || !account.canEdit}
                    danger
                    onClick={() => {
                      form.setFieldValue(`accounts.${index}.delete`, true)
                    }}
                  >
                    <TrashIcon height={16} />
                  </Button>
                </div>
              </div>
            </Form.Item>
          </div>
        )
      })}
      {form.isDirty() && (
        <div className='flex flex-wrap gap-3'>
          <Button htmlType='submit' type='primary' loading={saving} danger={removalCount > 0}>
            {removalCount > 0 ? `Confirm remove ${removalCount}` : 'Save'} account
            {removalCount > 1 ? 's' : ''}
          </Button>
          <Button
            onClick={() => {
              form.reset()
            }}
          >
            Cancel
          </Button>
        </div>
      )}
    </form>
  )
}

const MmrForm = ({ hideText = false }) => {
  const { data, loading, isSaving, update } = useUpdateAccount()
  if (loading) {
    return <Input placeholder='Loading...' className='w-full! max-w-[200px]' disabled />
  }
  const accounts = data?.accounts ?? []
  if (accounts.length === 0) {
    return <ManualMmr hideText={hideText} />
  }

  // Only a different editable account snapshot should reset an unsaved draft.
  const version = accounts
    .map(({ steam32Id, mmr, canEdit }) => `${steam32Id}:${mmr}:${canEdit}`)
    .join('/')
  return <AccountEditor key={version} accounts={accounts} saving={isSaving} update={update} />
}

export default MmrForm
