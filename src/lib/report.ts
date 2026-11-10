import { dictionaries, type Language } from '../i18n'
import type { CoverageMetrics } from './analysis'

export function createCoverageReport(input: { imageName: string; metrics: CoverageMetrics }) {
  const { metrics } = input
  return {
    imageName: input.imageName,
    totalAreaPx2: metrics.faceTotal,
    eyeAreaPx2: metrics.eyes,
    lipAreaPx2: metrics.lips,
    usableAreaPx2: metrics.total,
    appliedAreaPx2: metrics.covered,
    appliedPercentage: metrics.percentage,
  }
}

export function formatCoverageReport(report: ReturnType<typeof createCoverageReport>, format: 'json' | 'csv' | 'txt', language: Language) {
  if (format === 'json') return JSON.stringify(report, null, 2)
  const t = dictionaries[language]
  const rows = [
    [t.imageName, report.imageName],
    [t.totalArea, report.totalAreaPx2],
    [t.eyeArea, report.eyeAreaPx2],
    [t.lipArea, report.lipAreaPx2],
    [t.usefulArea, report.usableAreaPx2],
    [t.appliedArea, report.appliedAreaPx2],
    [t.appliedPercentage, report.appliedPercentage],
  ] as const
  if (format === 'txt') {
    return rows.map(([label, value], i) => `${label}: ${value}${i === 0 ? '' : i === 6 ? '%' : ' px²'}`).join('\n')
  }
  const quote = (value: unknown) => {
    const raw = String(value)
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
    return `"${safe.replaceAll('"', '""')}"`
  }
  return `${rows.map(([label], i) => quote(`${label}${i > 0 && i < 6 ? ' (px²)' : i === 6 ? ' (%)' : ''}`)).join(',')}\n${rows.map(([, value]) => quote(value)).join(',')}\n`
}

export function reportFilename(imageName: string, format: 'json' | 'csv' | 'txt') {
  const stem = imageName.replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 160) || 'image'
  return `${stem}-lume-uv.${format}`
}
