import { StrictMode } from 'react'
import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Modal } from './Modal'

const tick = () => act(() => new Promise((resolve) => setTimeout(resolve, 10)))

describe('Modal', () => {
  // Real browsers dispatch `close` asynchronously after dialog.close(). The shared jsdom
  // stub dispatches it synchronously, which hid the bug below, so mirror browsers here.
  beforeEach(() => {
    vi.spyOn(HTMLDialogElement.prototype, 'close').mockImplementation(function (this: HTMLDialogElement) {
      if (!this.hasAttribute('open')) return
      this.removeAttribute('open')
      setTimeout(() => this.dispatchEvent(new Event('close')), 0)
    })
  })

  // Regression: in development, StrictMode runs effects twice. The first cleanup's
  // close() delivered its `close` event after the dialog had reopened, which called
  // onClose and made the Add robot / Edit dialogs vanish instantly.
  it('stays open under StrictMode double-mounting', async () => {
    const onClose = vi.fn()
    render(
      <StrictMode>
        <Modal labelledBy="t" onClose={onClose}>
          <h2 id="t">Add robot</h2>
        </Modal>
      </StrictMode>,
    )

    await tick()

    expect(document.querySelector('dialog')?.hasAttribute('open')).toBe(true)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('calls onClose once when the dialog is actually closed', async () => {
    const onClose = vi.fn()
    render(
      <Modal labelledBy="t" onClose={onClose}>
        <h2 id="t">Add robot</h2>
      </Modal>,
    )

    document.querySelector('dialog')!.close()
    await tick()

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
