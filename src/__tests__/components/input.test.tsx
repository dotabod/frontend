import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { Input } from '@/components/input'

describe(Input, () => {
  it('renders an input element', () => {
    render(<Input data-testid='input' />)

    const input = screen.getByTestId('input')
    expect(input).toBeInTheDocument()
    expect(input.tagName).toBe('INPUT')
  })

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

  it('handles input changes', () => {
    const handleChange = vi.fn<React.ChangeEventHandler<HTMLInputElement>>()

    render(<Input onChange={handleChange} data-testid='input' />)

    const input = screen.getByTestId('input')
    fireEvent.change(input, { target: { value: 'test value' } })

    expect(handleChange).toHaveBeenCalledOnce()
  })
})
