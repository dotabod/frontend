import { useTrack } from '@/lib/track'

import InstallerCommand from './installer-command'

const CodeBlock = () => {
  const track = useTrack()
  return (
    <InstallerCommand
      onCopy={() => {
        track('install/copy_windows_installer')
      }}
    />
  )
}

export default CodeBlock
