// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReportDrawer } from './App'
import { dictionaries } from './i18n'
import { computeMetrics } from './lib/analysis'

const props = {
  open: true, onClose: () => {},
  metrics: computeMetrics(new Uint8Array([1, 2, 3, 3]), 4, 1, undefined, new Uint8Array([0, 0, 1, 2])),
  photo: { name: 'imagem.png', url: '', isDemo: false }, language: 'pt' as const, t: dictionaries.pt,
}

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('copying the simplified report', () => {
  it('copies exactly the visible report and confirms success', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    render(<ReportDrawer {...props} />)
    const text = screen.getByRole('textbox', { name: 'Texto do relatório' }) as HTMLTextAreaElement
    expect(text.value).toContain('Nome: imagem.png\n\nÁrea Total:')
    expect(screen.queryByText('ID DO PARTICIPANTE')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Copiar relatório' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(text.value))
    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Relatório copiado')
  })

  it('selects the report for manual copying when the clipboard is denied', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('Denied')) } })
    render(<ReportDrawer {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Copiar relatório' }))
    await screen.findByRole('alert')
    const text = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(document.activeElement).toBe(text)
    expect(text.selectionStart).toBe(0)
    expect(text.selectionEnd).toBe(text.value.length)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
