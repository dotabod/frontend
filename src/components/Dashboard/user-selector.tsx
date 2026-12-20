import { Select, Spin, Tooltip } from 'antd'

import { channelLabel, useChannelSearch } from './channel-search'

const fullWidth = { width: '100%' }

interface UserSelectorProps {
  value?: string
  onChange?: (value: string) => void
  placeholder?: string
  style?: React.CSSProperties
  disabled?: boolean
  required?: boolean
}

/**
 * UserSelector component that allows searching and selecting users.
 * Note: This component returns the provider account ID (e.g., Twitch ID),
 * not the internal user ID from the database.
 */
const UserSelector = ({
  value,
  onChange,
  placeholder = 'Select a user',
  style = fullWidth,
  disabled = false,
  required = false,
}: UserSelectorProps) => {
  const { fetching, results, searchChannels } = useChannelSearch()
  const fullOptions = results.map((option) => ({
    label: channelLabel(option.label, option.image),
    name: option.label,
    value: option.value,
  }))

  return (
    <Tooltip title="This selector returns the user's provider account ID (e.g., Twitch ID)">
      <Select
        allowClear
        showSearch
        value={value}
        onChange={onChange}
        onSearch={searchChannels}
        notFoundContent={fetching ? <Spin size='small' /> : null}
        placeholder={placeholder}
        style={style}
        optionFilterProp='name'
        loading={fetching}
        options={fullOptions}
        disabled={disabled}
        status={required && (value === undefined || value === '') ? 'error' : undefined}
      />
    </Tooltip>
  )
}

export default UserSelector
