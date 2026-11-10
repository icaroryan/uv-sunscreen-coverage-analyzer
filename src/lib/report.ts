import { dictionaries, type Language } from '../i18n'
import type { CoverageMetrics, CoverageMode, CoverageSample } from './analysis'

export interface ReportInput {
  analysisDimensions?: { width: number; height: number } | null
  imageName: string
  participantId: string
  recordedAt: string
  source: string
  metrics: CoverageMetrics
  mode: CoverageMode
  sample: CoverageSample | null
  sampleTolerance: number
  sensitivity: number
  threshold: number
  faceGeometry: unknown
  language: Language
}

export function createCoverageReport(input: ReportInput) {
  const { metrics } = input
  return {
    product: 'Lume UV',
    version: '10.0',
    algorithmVersion: 'reviewed-face-manual-sample-v10',
    recordedAt: input.recordedAt,
    participantId: input.participantId || null,
    imageName: input.imageName,
    source: input.source,
    analysisImageDimensions: input.analysisDimensions ?? null,
    areaUnit: 'analysis-pixels-squared',
    areaDefinition: dictionaries[input.language].areaExplanation,
    areaResolution: dictionaries[input.language].areaUnits,
    estimate: {
      totalFacePixels: metrics.faceTotal,
      eyePixels: metrics.eyes,
      lipPixels: metrics.lips,
      otherExcludedPixels: metrics.otherExcluded,
      usablePixels: metrics.total,
      coveredPixels: metrics.covered,
      gapPixels: metrics.gaps,
      excludedPixels: metrics.ignored,
      visibleCoveragePercentage: metrics.percentage,
      zones: metrics.zones,
    },
    settings: {
      mode: input.mode,
      threshold: input.mode === 'automatic' ? input.threshold : null,
      sensitivity: input.mode === 'automatic' ? input.sensitivity : null,
      sample: input.mode === 'sample' ? input.sample : null,
      sampleTolerance: input.mode === 'sample' ? input.sampleTolerance : null,
    },
    faceGeometry: input.faceGeometry,
    limitation: dictionaries[input.language].exportLimitation,
  }
}

export function formatCoverageReport(report: ReturnType<typeof createCoverageReport>, format: 'json' | 'csv' | 'txt', language: Language) {
  if (format === 'json') return JSON.stringify(report, null, 2)
  const t = dictionaries[language]
  const e = report.estimate
  if (format === 'txt') {
    const method = report.settings.mode === 'manual' ? t.manualMode : report.settings.mode === 'sample' ? t.sampleMode : t.automaticMode
    return [
      `Lume UV — ${t.reportTitle}`,
      `${t.imageName}: ${report.imageName}`,
      ...(report.analysisImageDimensions ? [`${t.analysisDimensions}: ${report.analysisImageDimensions.width} × ${report.analysisImageDimensions.height} px`] : []),
      `${t.participantId}: ${report.participantId ?? '—'}`,
      `${t.recordedAt}: ${report.recordedAt}`,
      `${t.selectionRecorded}: ${method}`,
      '',
      `${t.totalArea}: ${e.totalFacePixels} px²`,
      `${t.eyeArea}: ${e.eyePixels} px²`,
      `${t.lipArea}: ${e.lipPixels} px²`,
      `${t.otherExclusions}: ${e.otherExcludedPixels} px²`,
      `${t.usefulArea}: ${e.usablePixels} px²`,
      `${t.appliedArea}: ${e.coveredPixels} px²`,
      `${t.gapArea}: ${e.gapPixels} px²`,
      `${t.appliedPercentage}: ${e.visibleCoveragePercentage}%`,
      '', t.areaExplanation, t.areaUnits,
      '', `${t.coverageMethod}: ${JSON.stringify(report.settings)}`,
      '', report.limitation, '',
    ].join('\n')
  }
  const columns = {
    image_name: report.imageName,
    participant_id: report.participantId ?? '',
    recorded_at: report.recordedAt,
    area_unit: report.areaUnit,
    analysis_width: report.analysisImageDimensions?.width ?? '',
    analysis_height: report.analysisImageDimensions?.height ?? '',
    total_face_pixels: e.totalFacePixels,
    eye_pixels: e.eyePixels,
    lip_pixels: e.lipPixels,
    other_excluded_pixels: e.otherExcludedPixels,
    usable_pixels: e.usablePixels,
    applied_pixels: e.coveredPixels,
    gap_pixels: e.gapPixels,
    overall_pct: e.visibleCoveragePercentage,
    forehead_pct: e.zones.forehead.percentage,
    nose_philtrum_pct: e.zones.nose.percentage,
    left_cheek_pct: e.zones.leftCheek.percentage,
    right_cheek_chin_pct: e.zones.rightCheek.percentage,
    mode: report.settings.mode,
    threshold: report.settings.threshold ?? '',
    sensitivity: report.settings.sensitivity ?? '',
    sample_pixels: report.settings.sample?.count ?? '',
    sample_min: report.settings.sample?.min ?? '',
    sample_max: report.settings.sample?.max ?? '',
    sample_tolerance: report.settings.sampleTolerance ?? '',
  }
  const quote = (value: unknown) => {
    const raw = String(value)
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
    return `"${safe.replaceAll('"', '""')}"`
  }
  return `${Object.keys(columns).join(',')}\n${Object.values(columns).map(quote).join(',')}\n`
}

export function reportFilename(imageName: string, format: 'json' | 'csv' | 'txt') {
  const stem = imageName.replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 160) || 'image'
  return `${stem}-lume-uv.${format}`
}
