import { describe, expect, it } from 'vitest'
import { computeMetrics } from './analysis'
import { createCoverageReport, formatCoverageReport, reportFilename } from './report'

const report = createCoverageReport({
  imageName: 'participante "A", sessão 2.png',
  metrics: computeMetrics(new Uint8Array([1, 2, 3, 3, 3, 0]), 6, 1, undefined, new Uint8Array([0, 0, 1, 2, 3, 0])),
})

describe('minimal per-image reports', () => {
  it('matches the requested Portuguese text layout and values', () => {
    expect(formatCoverageReport(report, 'txt', 'pt')).toBe([
      'Nome: participante "A", sessão 2.png',
      '',
      'Área Total: 5 px²', 'Área dos Olhos: 1 px²', 'Área dos Lábios: 1 px²',
      'Outras exclusões: 1 px²', 'Área Útil: 2 px²', 'Área Aplicada: 1 px²',
      'Área sem aplicação: 1 px²', 'Percentual Aplicado: 50%',
    ].join('\n'))
  })

  it('keeps JSON and CSV limited to the same seven fields and preserves quoted filenames', () => {
    const json = JSON.parse(formatCoverageReport(report, 'json', 'pt'))
    expect(json).toEqual({ imageName: report.imageName, totalAreaPx2: 5, eyeAreaPx2: 1, lipAreaPx2: 1, usableAreaPx2: 2, appliedAreaPx2: 1, appliedPercentage: 50 })
    const csv = formatCoverageReport(report, 'csv', 'pt')
    expect(csv.split('\n')[0]).toBe('"Nome original da imagem","Área Total (px²)","Área dos Olhos (px²)","Área dos Lábios (px²)","Área Útil (px²)","Área Aplicada (px²)","Percentual Aplicado (%)"')
    expect(csv).toContain('"participante ""A"", sessão 2.png","5","1","1","2","1","50"')
  })

  it('retains precise percentages and supports English copy text', () => {
    const text = formatCoverageReport({ ...report, appliedPercentage: 81.93 }, 'txt', 'en')
    expect(text).toContain('Name: participante "A", sessão 2.png\n\nTotal area: 5 px²')
    expect(text).toContain('Applied percentage: 81.93%')
  })

  it('uses the original image stem in a safe download filename', () => {
    expect(reportFilename('sessão 2.png', 'txt')).toBe('sessão 2.txt')
    expect(reportFilename('scan..jpg.jpeg', 'txt')).toBe('scan..jpg.txt')
    expect(reportFilename('a/b:scan.webp', 'csv')).toBe('a_b_scan-lume-uv.csv')
  })
})
