import Image from 'next/image'

import { useTransformRes } from '@/lib/hooks/use-transform-res'

interface BadgeProps {
  image?: string | null
  alt?: string
}

export const Badge = ({
  image,
  alt = 'rank badge',
  width,
  height,
  ...props
}: BadgeProps & Omit<React.ComponentProps<typeof Image>, 'src' | 'alt'>) => {
  const res = useTransformRes()

  if (image === undefined || image === null || image === '') {
    return null
  }

  return (
    <Image
      priority
      alt={alt}
      width={width ?? res({ w: 72 })}
      height={height ?? res({ h: 72 })}
      src={`/images/ranks/${image}`}
      {...props}
    />
  )
}
