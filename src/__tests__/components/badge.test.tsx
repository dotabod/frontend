import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Badge } from '@/components/badge'

describe(Badge, () => {
  it('renders correctly with image prop', () => {
    render(<Badge unoptimized image='test-image.png' alt='rank badge' data-testid='badge' />)

    const image = screen.getByTestId('badge')
    expect(image).toBeInTheDocument()
    expect(image).toHaveAttribute('src', '/images/ranks/test-image.png')
    expect(image).toHaveAttribute('alt', 'rank badge')
  })

  it('renders nothing when no image is provided', () => {
    const { container } = render(<Badge image={null} />)
    expect(container.firstChild).toBeNull()
  })

  it('passes additional props to the Image component', () => {
    render(
      <Badge
        image='test-image.png'
        alt='rank badge'
        className='custom-class'
        data-testid='badge'
      />,
    )

    const image = screen.getByTestId('badge')
    expect(image).toHaveAttribute('class', 'custom-class')
  })
})
