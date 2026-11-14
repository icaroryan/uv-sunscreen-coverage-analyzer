import { dictionaries, type Language } from '../i18n'
import type { CoverageMetrics } from './analysis'

export function createCoverageReport(input: { imageName: string; metrics: CoverageMetrics }) {
  const { metrics } = input
  return {
    imageName: input.imageName,
    totalAreaPx2: metrics.faceTotal,
    eyeAreaPx2: metrics.eyes,
    lipAreaPx2: metrics.lips,
    otherExcludedAreaPx2: metrics.otherExcluded,
    usableAreaPx2: metrics.total,
    appliedAreaPx2: metrics.covered,
    unappliedAreaPx2: metrics.gaps,
    appliedPercentage: metrics.percentage,
  }
}

export function formatCoverageReport(report: ReturnType<typeof createCoverageReport>, format: 'json' | 'csv' | 'txt', language: Language) {
  const { otherExcludedAreaPx2, unappliedAreaPx2, ...summary } = report
  if (format === 'json') return JSON.stringify(summary, null, 2)
  const t = dictionaries[language]
  if (format === 'txt') {
    return [
      `${t.reportName}: ${report.imageName}`,
      '',
      `${t.totalArea}: ${report.totalAreaPx2} px²`,
      `${t.eyeArea}: ${report.eyeAreaPx2} px²`,
      `${t.lipArea}: ${report.lipAreaPx2} px²`,
      `${t.otherExclusions}: ${otherExcludedAreaPx2} px²`,
      `${t.usefulArea}: ${report.usableAreaPx2} px²`,
      `${t.appliedArea}: ${report.appliedAreaPx2} px²`,
      `${t.gapArea}: ${unappliedAreaPx2} px²`,
      `${t.appliedPercentage}: ${report.appliedPercentage}%`,
    ].join('\n')
  }
  const rows = [
    [t.imageName, report.imageName],
    [t.totalArea, report.totalAreaPx2],
    [t.eyeArea, report.eyeAreaPx2],
    [t.lipArea, report.lipAreaPx2],
    [t.usefulArea, report.usableAreaPx2],
    [t.appliedArea, report.appliedAreaPx2],
    [t.appliedPercentage, report.appliedPercentage],
  ] as const
  const quote = (value: unknown) => {
    const raw = String(value)
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
    return `"${safe.replaceAll('"', '""')}"`
  }
  return `${rows.map(([label], i) => quote(`${label}${i > 0 && i < 6 ? ' (px²)' : i === 6 ? ' (%)' : ''}`)).join(',')}\n${rows.map(([, value]) => quote(value)).join(',')}\n`
}

export function reportFilename(imageName: string, format: 'json' | 'csv' | 'txt') {
  const stem = imageName.replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'image'
  return format === 'txt' ? `${stem}.txt` : `${stem.slice(0, 160)}-lume-uv.${format}`
}
