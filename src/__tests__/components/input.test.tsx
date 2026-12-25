import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Input } from '@/components/input'

describe(Input, () => {
  it('passes props to the input element', () => {
    render(
      <Input
        placeholder='Enter text'
        className='custom-class'
        id='test-input'
        data-testid='input'
      />,
    )

    const input = screen.getByTestId('input')
    expect(input).toHaveAttribute('placeholder', 'Enter text')
    expect(input).toHaveClass('custom-class', 'ant-input')
    expect(input).toHaveAttribute('id', 'test-input')
  })
})
