import { describe, expect, it } from 'vitest'
import { computeMetrics } from './analysis'
import { createCoverageReport, formatCoverageReport, reportFilename } from './report'

const report = createCoverageReport({
  analysisDimensions: { width: 6, height: 1 },
  imageName: 'participante "A", sessão 2.png', participantId: 'UV-024',
  recordedAt: '2026-11-10T01:00:00Z', source: 'local-image',
  metrics: computeMetrics(new Uint8Array([1, 2, 3, 3, 3, 0]), 6, 1, undefined, new Uint8Array([0, 0, 1, 2, 3, 0])),
  mode: 'sample', sample: { count: 10, min: 20, max: 60 }, sampleTolerance: 12,
  threshold: 55, sensitivity: 50, faceGeometry: { analysisWidth: 6, analysisHeight: 1 }, language: 'pt',
})

describe('per-image report exports', () => {
  it('includes original filename and all requested measurements in Portuguese text', () => {
    const text = formatCoverageReport(report, 'txt', 'pt')
    for (const line of ['Nome original da imagem: participante "A", sessão 2.png', 'Área Total: 5 px²', 'Área dos Olhos: 1 px²', 'Área dos Lábios: 1 px²', 'Área Útil: 2 px²', 'Área Aplicada: 1 px²', 'Percentual Aplicado: 50%']) expect(text).toContain(line)
    expect(text).toContain('até 1400 px')
    expect(text).toContain('Imagem de análise: 6 × 1 px')
  })

  it('exports area accounting and reproducible selection settings in JSON and CSV', () => {
    const json = JSON.parse(formatCoverageReport(report, 'json', 'pt'))
    expect(json.imageName).toBe(report.imageName)
    expect(json.estimate).toMatchObject({ totalFacePixels: 5, eyePixels: 1, lipPixels: 1, otherExcludedPixels: 1, usablePixels: 2, coveredPixels: 1 })
    expect(json.settings).toMatchObject({ mode: 'sample', threshold: null, sample: { count: 10, min: 20, max: 60 } })
    const csv = formatCoverageReport(report, 'csv', 'pt')
    expect(csv).toContain('image_name,participant_id')
    expect(csv).toContain('"participante ""A"", sessão 2.png"')
    expect(csv).toContain('usable_pixels,applied_pixels')
  })

  it('uses the original image stem in a safe download filename', () => {
    expect(reportFilename('sessão 2.png', 'txt')).toBe('sessão 2-lume-uv.txt')
    expect(reportFilename('a/b:scan.webp', 'csv')).toBe('a_b_scan-lume-uv.csv')
  })
})
