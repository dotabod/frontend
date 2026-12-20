import Link from 'next/link'

import CommandDetail from '@/components/Dashboard/command-detail'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { deepLinkLabel, entryToggleChecked } from '@/lib/whats-new'
import type { WhatsNewEntry } from '@/lib/whats-new'
import { formatDate } from '@/utils/format-date'

import { ControlledTierSwitch } from './tier-switch'

const CATEGORY_LABELS: Record<WhatsNewEntry['category'], string> = {
  advanced: 'Dashboard',
  bets: 'Predictions',
  chat: 'Chat',
  commands: 'Commands',
  mmr: 'MMR',
  overlay: 'Overlay',
  pages: 'Public page',
  stream: 'Stream setup',
}

const FeatureDemo = ({ entry }: { entry: WhatsNewEntry }) => {
  const { demo, demoCommand } = entry
  const hasChat = Boolean(demoCommand ?? demo?.chat)
  if (!hasChat && (demo?.exampleUrl ?? '') === '') {
    return null
  }
  return (
    <div className='mt-5 rounded-md border border-gray-700 bg-gray-950/40 p-4'>
      {hasChat && <div className='mb-2 text-xs font-medium text-gray-400'>Example in chat</div>}
      <div className='whats-new-command-demo text-sm text-gray-300'>
        {demoCommand && CommandDetail[demoCommand].response(null, false)}
        {!demoCommand && Boolean(demo?.chat) && (
          <p className='m-0! font-mono text-xs leading-5 text-gray-300'>{demo?.chat}</p>
        )}
        {Boolean(demo?.exampleUrl) && (
          <a
            href={demo?.exampleUrl}
            target='_blank'
            rel='noreferrer'
            className={`${hasChat ? 'mt-3' : ''} inline-block text-sm font-medium text-purple-400 hover:text-purple-300`}
          >
            {demo?.exampleLabel ?? 'See a live example'}
          </a>
        )}
      </div>
    </div>
  )
}

interface FeatureProps {
  entry: WhatsNewEntry
  master?: boolean
}

const FeatureToggle = ({
  entry,
  master,
  settingKey,
}: FeatureProps & { settingKey: NonNullable<WhatsNewEntry['settingKey']> }) => {
  const { data: value, updateSetting } = useUpdateSetting<boolean | null>(settingKey)
  return (
    <ControlledTierSwitch
      settingKey={settingKey}
      checked={entryToggleChecked(entry, value, master) ?? false}
      onChange={(enabled) => {
        updateSetting(enabled)
      }}
      label={`Use ${entry.title}`}
      hideTierBadge
    />
  )
}

const FeatureLinks = ({
  entry,
  readOnly = false,
  master,
}: FeatureProps & { readOnly?: boolean }) => {
  const settingKey = readOnly ? undefined : entry.settingKey
  const hasLinks = entry.deepLink !== undefined || Boolean(entry.blogSlug) || Boolean(entry.docsUrl)
  if (!settingKey && !hasLinks) {
    return null
  }
  const section = entry.deepLink?.section ?? ''
  const hash = section ? `#${section}` : ''
  return (
    <div className='mt-5 flex flex-col gap-4 border-t border-gray-700 pt-4 sm:flex-row sm:flex-wrap sm:items-center'>
      {settingKey && <FeatureToggle entry={entry} settingKey={settingKey} master={master} />}
      <div className='flex flex-wrap items-center gap-x-6 gap-y-2 sm:ms-auto'>
        {entry.deepLink && (
          <Link
            href={entry.deepLink.path + hash}
            className='text-sm font-medium text-purple-400 hover:text-purple-300'
          >
            {deepLinkLabel(entry.deepLink)}
          </Link>
        )}
        {Boolean(entry.blogSlug) && (
          <Link
            href={`/blog/${entry.blogSlug}`}
            className='text-sm font-medium text-purple-400 hover:text-purple-300'
          >
            Read announcement
          </Link>
        )}
        {Boolean(entry.docsUrl) && (
          <a
            href={entry.docsUrl}
            target='_blank'
            rel='noreferrer'
            className='text-sm font-medium text-purple-400 hover:text-purple-300'
          >
            Read documentation
          </a>
        )}
      </div>
    </div>
  )
}

// One feature in the release feed. The public route renders it read-only; the dashboard adds
// an inline control only when that release owns a setting.
const WhatsNewFeatureCard = ({
  entry,
  master,
  latest = false,
  readOnly,
  showDate = true,
}: {
  entry: WhatsNewEntry
  master?: boolean
  latest?: boolean
  readOnly?: boolean
  showDate?: boolean
}) => {
  const titleId = `${entry.id}-title`

  return (
    <article
      id={entry.id}
      aria-labelledby={titleId}
      className={`scroll-mt-6 rounded-lg border bg-gray-900 p-5 shadow-lg transition-colors duration-200 sm:p-6 ${
        latest ? 'border-purple-500/40' : 'border-gray-700/80 hover:border-gray-600'
      }`}
    >
      <div className='flex flex-wrap items-center gap-2 text-xs text-gray-400'>
        <span className='rounded-full border border-gray-700 bg-gray-800 px-2.5 py-1 font-medium text-gray-300'>
          {CATEGORY_LABELS[entry.category]}
        </span>
        {showDate && <time dateTime={entry.releaseDate}>{formatDate(entry.releaseDate)}</time>}
        {latest && (
          <span className='rounded-full border border-purple-500/40 bg-purple-950/40 px-2.5 py-1 font-medium text-purple-200'>
            Latest release
          </span>
        )}
        {entry.tier && (
          <span className='rounded-full border border-gray-700 px-2.5 py-1 font-medium text-gray-300'>
            {entry.tier === 'FREE' ? 'Free' : 'Pro'}
          </span>
        )}
        {Boolean(entry.command) && (
          <code className='rounded-md border border-gray-700 bg-gray-800 px-2 py-1 text-gray-200'>
            {entry.command}
          </code>
        )}
      </div>

      <div className='mt-4 max-w-3xl'>
        <h3 id={titleId} className='m-0! text-lg leading-7 font-semibold text-gray-100'>
          {entry.title}
        </h3>
        <p className='mt-2 mb-0! text-sm leading-6 text-gray-300'>{entry.description}</p>
      </div>

      <FeatureDemo entry={entry} />

      {entry.details && entry.details.length > 0 && (
        <details className='group mt-5 border-t border-gray-700 pt-4'>
          <summary className='flex w-fit cursor-pointer list-none items-center gap-2 rounded-sm text-sm font-medium text-gray-300 select-none hover:text-purple-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-purple-400 [&::-webkit-details-marker]:hidden'>
            <span
              aria-hidden='true'
              className='inline-block text-gray-500 transition-transform duration-200 group-open:rotate-90'
            >
              ›
            </span>
            Release details
          </summary>
          <div className='mt-3 max-w-3xl space-y-3 text-sm leading-6 text-gray-300'>
            {entry.details.map((paragraph, index) => (
              <p key={`${entry.id}-${index}`} className='m-0!'>
                {paragraph}
              </p>
            ))}
          </div>
        </details>
      )}

      <FeatureLinks entry={entry} readOnly={readOnly} master={master} />
    </article>
  )
}

export default WhatsNewFeatureCard
