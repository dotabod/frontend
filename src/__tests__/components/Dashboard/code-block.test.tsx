import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import InstallerCommand from '@/components/Dashboard/installer-command'

const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

const renderCodeBlock = (writeText?: (text: string) => Promise<void>) => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  })
  render(<InstallerCommand onCopy={vi.fn<() => void>()} />)
}

describe(InstallerCommand, () => {
  afterEach(() => {
    if (clipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', clipboardDescriptor)
    } else {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('copies the installer command and confirms success', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue()
    renderCodeBlock(writeText)
    fireEvent.click(screen.getByRole('button', { name: 'Copy installer command' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copied installer command' })).toBeInTheDocument()
    })
    expect(writeText).toHaveBeenCalledWith(
      `powershell -c "irm https://${window.location.host}/install | iex"`,
    )
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('handles a rejected clipboard write and allows another attempt', async () => {
    const writeText = vi
      .fn<(text: string) => Promise<void>>()
      .mockRejectedValueOnce(new DOMException('Document is not focused', 'NotAllowedError'))
      .mockResolvedValueOnce()
    renderCodeBlock(writeText)
    fireEvent.click(screen.getByRole('button', { name: 'Copy installer command' }))
    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent('copy it manually')
    fireEvent.click(screen.getByRole('button', { name: 'Copy installer command' }))
    await waitFor(() => {
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Copied installer command' })).toBeInTheDocument()
    })
  })

  it('offers manual copy when the clipboard API is unavailable', async () => {
    renderCodeBlock()
    fireEvent.click(screen.getByRole('button', { name: 'Copy installer command' }))
    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent('copy it manually')
  })
})
