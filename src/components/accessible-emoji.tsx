interface AccessibleEmojiProps {
  emoji: string
  label: string
  className?: string
}

export const AccessibleEmoji = ({ emoji, label, className }: AccessibleEmojiProps) => (
  <span className={className}>
    <span aria-hidden='true'>{emoji}</span>
    <span className='sr-only'>{label}</span>
  </span>
)
