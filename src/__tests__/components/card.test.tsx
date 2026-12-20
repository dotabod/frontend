import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Card } from '@/components/card'

describe(Card, () => {
  it('renders children correctly', () => {
    render(
      <Card>
        <div data-testid='child'>Test Content</div>
      </Card>,
    )

    const child = screen.getByTestId('child')
    expect(child).toBeInTheDocument()
    expect(child).toHaveTextContent('Test Content')
  })

  it('applies default classes', () => {
    render(
      <Card data-testid='card'>
        <div>Test Content</div>
      </Card>,
    )

    const card = screen.getByTestId('card')
    expect(card).toHaveClass(
      'flex',
      'flex-col',
      'items-center',
      'rounded-sm',
      'bg-slate-700/50',
      'p-1',
      'text-white/90',
    )
  })

  it('applies additional classes from className prop', () => {
    render(
      <Card className='custom-class' data-testid='card'>
        <div>Test Content</div>
      </Card>,
    )

    const card = screen.getByTestId('card')
    expect(card).toHaveClass('custom-class', 'flex', 'flex-col')
  })

  it('passes additional props to the div element', () => {
    render(
      <Card data-testid='card' id='custom-id' aria-label='Card component'>
        <div>Test Content</div>
      </Card>,
    )

    const card = screen.getByTestId('card')
    expect(card).toHaveAttribute('id', 'custom-id')
    expect(card).toHaveAttribute('aria-label', 'Card component')
  })
})
