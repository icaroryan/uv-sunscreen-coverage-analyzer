import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileDown,
  FlaskConical,
  ImagePlus,
  Info,
  LockKeyhole,
  LoaderCircle,
  Minus,
  Move,
  MoveUp,
  MousePointer2,
  Paintbrush,
  Plus,
  Redo2,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import {
  ChangeEvent,
  DragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { dictionaries, Dictionary, Language } from './i18n'
import { createCoverageReport, formatCoverageReport, reportFilename } from './lib/report'
import {
  AnalysisResult,
  CoverageMetrics,
  CoverageMode,
  CoverageSample,
  analyzeImageData,
  createOverlayImageData,
  detectGlareCandidates,
  paintOverrideSegment,
} from './lib/analysis'
import {
  ContourKey,
  EditableContourKey,
  FaceGeometry,
  addCustomExclusion,
  contourControlIndices,
  contourPoints,
  createFaceMasks,
  createManualGeometry,
  editableContourKeys,
  extendForehead,
  insertContourPoint,
  moveContourHandle,
  nearestPromotableContourPoint,
  polygonBounds,
  promoteContourHandle,
  removeContourPoint,
  sampleSmoothContour,
  scaleFaceBoundary,
  smoothFaceBoundary,
} from './lib/faceGeometry'
import {
  MAX_EDITOR_ZOOM,
  MIN_EDITOR_ZOOM,
  clampViewTransform,
  fitContentWithinViewport,
  panViewTransform,
  zoomAtViewportPoint,
  type ViewTransform,
} from './lib/editorViewport'
import {
  FACE_LANDMARKER_MODEL,
  FACE_LANDMARKER_RUNTIME,
  FACE_LANDMARKER_SHA256,
  detectFaceGeometries,
} from './lib/faceLandmarker'

type Screen = 'home' | 'processing' | 'workspace'
type ViewMode = 'original' | 'split' | 'coverage'
type BrushTool = 'covered' | 'gap' | 'exclude' | 'restore' | 'sample'

interface PaintSnapshot { overrides: Int8Array; sample: Int8Array }

interface GeometryReviewMeta {
  source: FaceGeometry['source']
  detectionPass: FaceGeometry['pass']
  qualityScore: number
  qualityIssues: FaceGeometry['quality']['issues']
  reviewerConfirmed: boolean
  manuallyEdited: boolean
  faceIndex: number
  faceCount: number
  model: string
  modelSha256: string
  runtime: string
  analysisWidth: number
  analysisHeight: number
  addedReviewControls: Record<string, number>
}

interface PhotoSource {
  url: string
  name: string
  isDemo: boolean
  objectUrl?: string
  mimeType?: string
  size?: number
}

interface AppFailure {
  stage: string
  technicalMessage: string
  details: Record<string, string | number | boolean | null>
}

const MAX_FILE_SIZE = 15 * 1024 * 1024
const VALID_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const LANGUAGE_STORAGE_KEY = 'lume-uv-language'

function preferredLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY)
    if (saved === 'en' || saved === 'pt') return saved
  } catch {
    // Storage can be unavailable in strict privacy modes; browser locale is a safe fallback.
  }
  return navigator.language.toLowerCase().startsWith('pt') ? 'pt' : 'en'
}

function LogoMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`logo-mark ${compact ? 'is-compact' : ''}`} aria-hidden="true">
      <img src="/lume-mark.svg" alt="" width={compact ? 28 : 36} height={compact ? 28 : 36} />
    </span>
  )
}

function LanguageToggle({ language, onChange }: { language: Language; onChange: (language: Language) => void }) {
  return (
    <div className="language-toggle" aria-label="Language / Idioma">
      {(['en', 'pt'] as const).map((item) => (
        <button
          key={item}
          className={language === item ? 'active' : ''}
          onClick={() => onChange(item)}
          aria-pressed={language === item}
        >
          {item === 'en' ? 'EN' : 'PT'}
        </button>
      ))}
    </div>
  )
}

function HomeHeader({ language, onLanguage, t }: { language: Language; onLanguage: (value: Language) => void; t: Dictionary }) {
  return (
    <header className="home-header page-shell">
      <a className="brand" href="#top" aria-label={t.logoLabel}>
        <LogoMark />
        <span className="brand-name">Lume <strong>UV</strong></span>
        <span className="brand-tag">{t.researchTool}</span>
      </a>
      <nav className="home-nav" aria-label={t.primaryNav}>
        <a href="#how">{t.navHow}</a>
        <a href="#method">{t.navScience}</a>
        <a href="#privacy">{t.navPrivacy}</a>
      </nav>
      <LanguageToggle language={language} onChange={onLanguage} />
    </header>
  )
}

function HeroPreview({ t }: { t: Dictionary }) {
  return (
    <figure className="lab-preview">
      <header className="lab-preview-header">
        <span><span className="status-dot" />{t.sampleLabel}</span>
        <span className="preview-local"><LockKeyhole size={14} />{t.localBadge}</span>
      </header>
      <div className="lab-preview-stage">
        <div className="lab-preview-rail" aria-hidden="true">
          <span>UV</span>
          <span className="active">MAP</span>
          <span>REVIEW</span>
          <i />
        </div>
        <div className="preview-image">
          <img
            className="preview-aligned-image"
            src="/demo-coverage-aligned.png"
            width="1231"
            height="1456"
            alt={t.sampleAlt}
          />
          <div className="preview-image-label label-before"><Sparkles size={12} />{t.previewReviewed}</div>
          <div className="preview-image-label label-after">{t.previewOriginal}</div>
        </div>
      </div>
      <div className="lab-preview-states" role="list">
        <span role="listitem"><MousePointer2 size={15} />{t.previewBoundary}</span>
        <span role="listitem"><Paintbrush size={15} />{t.previewBrush}</span>
        <span role="listitem"><FileDown size={15} />{t.researchWorkflow}</span>
      </div>
      <figcaption>{t.previewCaption}</figcaption>
    </figure>
  )
}

interface HomeProps {
  language: Language
  onLanguage: (value: Language) => void
  t: Dictionary
  onDemo: () => void
  onFile: (file: File) => void
  error: string
}

function Home({ language, onLanguage, t, onDemo, onFile, error }: HomeProps) {
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    const file = event.dataTransfer.files[0]
    if (file) onFile(file)
  }

  return (
    <div id="top" className="home-page">
      <a className="skip-link" href="#main">{t.skip}</a>
      <HomeHeader language={language} onLanguage={onLanguage} t={t} />
      <main id="main">
        <section className="hero page-shell">
          <div className="hero-copy">
            <div className="hero-trust-strip"><span><LockKeyhole size={14} />{t.localBadge}</span><i />{t.researchWorkflow}</div>
            <p className="hero-overline">{t.heroEyebrow}</p>
            <h1>{t.heroTitle1}<br /><span>{t.heroTitle2}</span></h1>
            <p className="hero-body">{t.heroBody}</p>
            <div
              className={`upload-card ${isDragging ? 'dragging' : ''}`}
              onDragEnter={(event) => { event.preventDefault(); setIsDragging(true) }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={() => setIsDragging(false)}
              onDrop={drop}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  const file = event.target.files?.[0]
                  if (file) onFile(file)
                  event.target.value = ''
                }}
                className="sr-only"
              />
              <button type="button" className="primary-cta" onClick={() => fileInputRef.current?.click()}>
                <span className="cta-icon"><Upload size={19} /></span>
                <span><strong>{t.choosePhoto}</strong><small>{t.dropPhoto}</small></span>
                <ArrowRight size={18} />
              </button>
              <span className="file-types">{t.imageTypes}</span>
              <span className="upload-divider">{t.or}</span>
              <button type="button" className="demo-button" onClick={onDemo}>
                <ScanFace size={18} />{t.tryDemo}<ChevronRight size={16} />
              </button>
            </div>
            {error && <div className="inline-error" role="alert"><CircleAlert size={16} />{error}</div>}
            <div className="privacy-line"><LockKeyhole size={17} /><span><strong>{t.localOnly}</strong>{t.localDetail}</span></div>
            <ul className="hero-proof" role="list">
              <li><strong>478</strong><span>{t.proofLandmarks}</span></li>
              <li><strong>1 px</strong><span>{t.proofPrecision}</span></li>
              <li><strong>0</strong><span>{t.proofUploads}</span></li>
            </ul>
          </div>
          <HeroPreview t={t} />
        </section>

        <section id="how" className="steps-section page-shell">
          {[
            [ImagePlus, '01', t.step1, t.step1Body],
            [ScanFace, '02', t.step2, t.step2Body],
            [Paintbrush, '03', t.step3, t.step3Body],
          ].map(([Icon, number, title, body]) => {
            const StepIcon = Icon as typeof ImagePlus
            return (
              <article className="step-card" key={String(number)}>
                <div className="step-number">{String(number)}</div>
                <div className="step-icon"><StepIcon size={22} /></div>
                <h2>{String(title)}</h2>
                <p>{String(body)}</p>
              </article>
            )
          })}
        </section>

        <section id="method" className="method-section page-shell">
          <div className="method-heading">
            <p className="section-eyebrow">{t.methodEyebrow}</p>
            <h2>{t.methodTitle}</h2>
            <p>{t.methodBody}</p>
          </div>
          <div className="feature-grid">
            {[
              [LockKeyhole, t.featureLocal, t.featureLocalBody, 'mint'],
              [MousePointer2, t.featureEditable, t.featureEditableBody, 'amber'],
              [FlaskConical, t.featureClear, t.featureClearBody, 'lilac'],
            ].map(([Icon, title, body, tone]) => {
              const FeatureIcon = Icon as typeof LockKeyhole
              return (
                <article className="feature" key={String(title)}>
                  <span className={`feature-icon ${tone}`}><FeatureIcon size={22} /></span>
                  <h3>{String(title)}</h3>
                  <p>{String(body)}</p>
                </article>
              )
            })}
          </div>
        </section>

        <section id="privacy" className="safety-section page-shell">
          <div className="safety-symbol"><Info size={26} /></div>
          <div><h2>{t.safety}</h2><p>{t.safetyBody}</p></div>
        </section>
      </main>
      <footer className="home-footer page-shell">
        <div className="brand"><LogoMark compact /><span className="brand-name">Lume <strong>UV</strong></span></div>
        <span>{t.footerMade}</span><span>{t.footerDisclaimer}</span>
      </footer>
    </div>
  )
}

function ProcessingScreen({ photo, t, onCancel, progressStep }: { photo: PhotoSource; t: Dictionary; onCancel: () => void; progressStep: number }) {
  const steps = [t.loading1, t.loading2, t.loading3]
  return (
    <main className="processing-screen">
      <div className="processing-glow" />
      <div className="processing-card">
        <div className="processing-visual">
          <img src={photo.url} alt={photo.isDemo ? t.sampleAlt : t.uploadedAlt} />
          <div className="processing-vignette" />
          <div className="processing-scan"><span /></div>
          <div className="face-guide"><i /><i /><i /><i /></div>
          <div className="processing-badge"><ScanFace size={15} />{photo.isDemo ? t.loadingDemo : t.localBadge}</div>
        </div>
        <div className="processing-content">
          <div className="brand processing-brand"><LogoMark /><span className="brand-name">Lume <strong>UV</strong></span></div>
          <div className="processing-aperture"><span /><span /><span /></div>
          <p className="section-eyebrow">{t.analysis}</p>
          <h1>{t.loadingTitle}</h1>
          <p>{t.loadingSubtitle}</p>
          <ol className="processing-steps">
            {steps.map((step, index) => (
              <li key={step} className={index < progressStep ? 'done' : index === progressStep ? 'active' : ''}>
                <span>{index < progressStep ? <Check size={14} /> : index + 1}</span>
                <strong>{step}</strong>
                {index === progressStep && <i />}
              </li>
            ))}
          </ol>
          <button className="text-button" onClick={onCancel}>{t.cancel}</button>
        </div>
      </div>
    </main>
  )
}

function ScoreRing({ value, small = false, locale = 'en-CA' }: { value: number; small?: boolean; locale?: string }) {
  const circumference = 2 * Math.PI * 52
  const offset = circumference - (value / 100) * circumference
  return (
    <div className={`score-ring ${small ? 'small' : ''}`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="score-track" cx="60" cy="60" r="52" />
        <circle className="score-value" cx="60" cy="60" r="52" strokeDasharray={circumference} strokeDashoffset={offset} />
        <path className="score-break" d="M60 0v17" />
      </svg>
      <span><strong>{value.toLocaleString(locale)}</strong><small>%</small></span>
    </div>
  )
}

const emptyMetrics: CoverageMetrics = {
  faceTotal: 0,
  eyes: 0,
  lips: 0,
  otherExcluded: 0,
  covered: 0,
  gaps: 0,
  ignored: 0,
  total: 0,
  percentage: 0,
  zones: {
    forehead: { covered: 0, total: 0, percentage: 0 },
    nose: { covered: 0, total: 0, percentage: 0 },
    leftCheek: { covered: 0, total: 0, percentage: 0 },
    rightCheek: { covered: 0, total: 0, percentage: 0 },
  },
}

const cloneGeometry = (geometry: FaceGeometry) => ({
  ...geometry,
  faceOval: geometry.faceOval.map((point) => ({ ...point })),
  leftEye: geometry.leftEye.map((point) => ({ ...point })),
  rightEye: geometry.rightEye.map((point) => ({ ...point })),
  lips: geometry.lips.map((point) => ({ ...point })),
  leftEyebrow: geometry.leftEyebrow.map((point) => ({ ...point })),
  rightEyebrow: geometry.rightEyebrow.map((point) => ({ ...point })),
  leftNostril: geometry.leftNostril.map((point) => ({ ...point })),
  rightNostril: geometry.rightNostril.map((point) => ({ ...point })),
  customExclusions: geometry.customExclusions.map((exclusion) => ({
    ...exclusion,
    points: exclusion.points.map((point) => ({ ...point })),
  })),
  anchors: { ...geometry.anchors },
  quality: { ...geometry.quality, issues: [...geometry.quality.issues] },
})

function ContourLayer({
  width,
  height,
  zoom,
  geometry,
  candidates,
  selectedFaceIndex,
  editing,
  addPointMode,
  onSelectFace,
  onGeometry,
  onBeginEdit,
  onCommit,
  selectFaceLabel,
  adjustPointLabel,
  contourLabels,
  pointKeyboardHint,
  removePointLabel,
  draftExclusionHint,
  customExclusionLabel,
}: {
  width: number
  height: number
  zoom: number
  geometry: FaceGeometry | null
  candidates: FaceGeometry[]
  selectedFaceIndex: number | null
  editing: boolean
  addPointMode: boolean
  onSelectFace: (index: number) => void
  onGeometry: (geometry: FaceGeometry) => void
  onBeginEdit: () => void
  onCommit: () => void
  selectFaceLabel: string
  adjustPointLabel: string
  contourLabels: Record<ContourKey, string>
  pointKeyboardHint: string
  removePointLabel: string
  draftExclusionHint: string
  customExclusionLabel: string
}) {
  const [dragVisual, setDragVisual] = useState<{
    contour: EditableContourKey
    index: number
    points: FaceGeometry['faceOval']
  } | null>(null)
  const [draftExclusion, setDraftExclusion] = useState<FaceGeometry['faceOval']>([])
  const [selectedHandle, setSelectedHandle] = useState<{ contour: EditableContourKey; index: number } | null>(null)
  const dragRef = useRef<{
    contour: EditableContourKey
    index: number
    pointerId: number
    startX: number
    startY: number
    origin: FaceGeometry
    moved: boolean
  } | null>(null)
  const smartGestureRef = useRef<{
    pointerId: number
    points: FaceGeometry['faceOval']
    moved: boolean
  } | null>(null)
  const exclusionIdRef = useRef(0)
  const svgRef = useRef<SVGSVGElement>(null)
  const path = (points: FaceGeometry['faceOval']) => points.length
    ? `M ${sampleSmoothContour(points).map((point) => `${point.x * width} ${point.y * height}`).join(' L ')} Z`
    : ''
  const toNormalized = (event: ReactPointerEvent<SVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return null
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    }
  }

  const contourLabel = (contour: EditableContourKey) => contour.startsWith('custom:')
    ? customExclusionLabel
    : contourLabels[contour as ContourKey]

  const finishDraftExclusion = (points = draftExclusion) => {
    if (!geometry || points.length < 3) return
    exclusionIdRef.current += 1
    const id = `review-${exclusionIdRef.current}`
    onBeginEdit()
    onGeometry(addCustomExclusion(geometry, id, points))
    onCommit()
    setDraftExclusion([])
  }

  const nearestContour = (target: { x: number; y: number }) => {
    if (!geometry) return null
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return null
    let best: { contour: EditableContourKey; distance: number } | null = null
    for (const contour of editableContourKeys(geometry)) {
      const sampled = sampleSmoothContour(contourPoints(geometry, contour))
      for (const point of sampled) {
        const distance = Math.hypot((point.x - target.x) * rect.width, (point.y - target.y) * rect.height)
        if (!best || distance < best.distance) best = { contour, distance }
      }
    }
    return best
  }

  const addControlAt = (contour: EditableContourKey, point: { x: number; y: number }) => {
    if (!geometry) return
    const points = contourPoints(geometry, contour)
    const index = nearestPromotableContourPoint(points, contour, point, width / Math.max(1, height))
    const next = index === null
      ? insertContourPoint(geometry, contour, point, width / Math.max(1, height))
      : promoteContourHandle(geometry, contour, index)
    onBeginEdit()
    onGeometry(next)
    onCommit()
  }

  const moveHandle = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current
    const point = toNormalized(event)
    if (!drag || event.pointerId !== drag.pointerId || !point) return
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return
    if (!drag.moved) {
      const distance = Math.hypot((point.x - drag.startX) * rect.width, (point.y - drag.startY) * rect.height)
      if (distance < 2) return
      onBeginEdit()
      drag.moved = true
    }
    onGeometry(moveContourHandle(
      drag.origin,
      drag.contour,
      drag.index,
      point.x - drag.startX,
      point.y - drag.startY,
      { imageAspect: width / Math.max(1, height) },
    ))
  }

  const finishHandle = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current
    if (!drag || event.pointerId !== drag.pointerId) return
    dragRef.current = null
    setDragVisual(null)
    if (drag.moved) onCommit()
  }

  const startDrag = (
    contour: EditableContourKey,
    index: number,
    event: ReactPointerEvent<SVGElement>,
  ) => {
    const point = toNormalized(event)
    if (!point || !geometry) return
    event.preventDefault()
    event.stopPropagation()
    setSelectedHandle({ contour, index })
    svgRef.current?.setPointerCapture(event.pointerId)
    dragRef.current = {
      contour,
      index,
      pointerId: event.pointerId,
      startX: point.x,
      startY: point.y,
      origin: cloneGeometry(geometry),
      moved: false,
    }
    setDragVisual({
      contour,
      index,
      points: contourPoints(geometry, contour).map((sourcePoint) => ({ ...sourcePoint })),
    })
  }

  const nudgeHandle = (contour: EditableContourKey, index: number, event: ReactKeyboardEvent<SVGGElement>) => {
    if ((event.key === 'Delete' || event.key === 'Backspace') && geometry) {
      event.preventDefault()
      setSelectedHandle(null)
      onBeginEdit()
      onGeometry(removeContourPoint(geometry, contour, index))
      onCommit()
      return
    }
    const directions: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }
    const direction = directions[event.key]
    if (!direction || !geometry || event.repeat) return
    event.preventDefault()
    const step = event.shiftKey ? 5 : 1
    onBeginEdit()
    onGeometry(moveContourHandle(
      geometry,
      contour,
      index,
      direction[0] * step / Math.max(1, width),
      direction[1] * step / Math.max(1, height),
      { imageAspect: width / Math.max(1, height) },
    ))
    onCommit()
  }

  const startSmartGesture = (event: ReactPointerEvent<SVGSVGElement>) => {
    if ((!addPointMode && !event.ctrlKey && !event.metaKey) || !editing || !geometry || dragRef.current) return
    const point = toNormalized(event)
    if (!point) return
    event.preventDefault()
    event.stopPropagation()
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return

    if (draftExclusion.length >= 3) {
      const first = draftExclusion[0]
      if (Math.hypot((first.x - point.x) * rect.width, (first.y - point.y) * rect.height) <= 16) {
        finishDraftExclusion()
        return
      }
    }

    if (!draftExclusion.length) {
      const nearest = nearestContour(point)
      if (nearest && nearest.distance <= 18) {
        addControlAt(nearest.contour, point)
        return
      }
    }

    const points = [...draftExclusion, point]
    smartGestureRef.current = { pointerId: event.pointerId, points, moved: false }
    setDraftExclusion(points)
    svgRef.current?.setPointerCapture(event.pointerId)
  }

  const moveSmartGesture = (event: ReactPointerEvent<SVGSVGElement>) => {
    const gesture = smartGestureRef.current
    const point = toNormalized(event)
    const rect = svgRef.current?.getBoundingClientRect()
    if (!gesture || gesture.pointerId !== event.pointerId || !point || !rect) return false
    const last = gesture.points[gesture.points.length - 1]
    const distance = Math.hypot((last.x - point.x) * rect.width, (last.y - point.y) * rect.height)
    if (distance < 6) return true
    gesture.moved = true
    gesture.points = [...gesture.points, point]
    setDraftExclusion(gesture.points)
    return true
  }

  const finishSmartGesture = (event: ReactPointerEvent<SVGSVGElement>) => {
    const gesture = smartGestureRef.current
    if (!gesture || gesture.pointerId !== event.pointerId) return false
    smartGestureRef.current = null
    if (gesture.moved && gesture.points.length >= 3) finishDraftExclusion(gesture.points)
    return true
  }

  useEffect(() => {
    if (!editing) {
      setDraftExclusion([])
      setSelectedHandle(null)
    }
  }, [editing])

  useEffect(() => {
    if (!draftExclusion.length) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Enter' && draftExclusion.length >= 3) {
        event.preventDefault()
        finishDraftExclusion()
      } else if (event.key === 'Escape') {
        setDraftExclusion([])
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const contours = geometry ? editableContourKeys(geometry) : []
  const featureContours = contours.filter((contour) => contour !== 'faceOval')

  return (
    <svg
      ref={svgRef}
      className={`contour-layer ${editing ? 'is-editing' : ''} ${addPointMode ? 'is-adding-points' : ''} ${selectedFaceIndex === null ? 'is-selecting' : ''}`}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      onPointerDown={startSmartGesture}
      onPointerMove={(event) => { if (!moveSmartGesture(event)) moveHandle(event) }}
      onPointerUp={(event) => { if (!finishSmartGesture(event)) finishHandle(event) }}
      onPointerCancel={(event) => { if (!finishSmartGesture(event)) finishHandle(event) }}
      onLostPointerCapture={(event) => { if (!finishSmartGesture(event)) finishHandle(event) }}
      aria-label={editing ? adjustPointLabel : selectFaceLabel}
    >
      {selectedFaceIndex === null && candidates.map((candidate, index) => {
        const bounds = polygonBounds(candidate.faceOval)
        return (
          <g
            className="candidate-face"
            key={index}
            role="button"
            tabIndex={0}
            aria-label={`${selectFaceLabel} ${index + 1}`}
            onPointerDown={(event) => { event.stopPropagation(); onSelectFace(index) }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onSelectFace(index)
              }
            }}
          >
            <path d={path(candidate.faceOval)} />
            <circle cx={((bounds.minX + bounds.maxX) / 2) * width} cy={((bounds.minY + bounds.maxY) / 2) * height} r={20} />
            <text x={((bounds.minX + bounds.maxX) / 2) * width} y={((bounds.minY + bounds.maxY) / 2) * height + 6}>{index + 1}</text>
          </g>
        )
      })}
      {geometry && selectedFaceIndex !== null && (
        <>
          {editing && <rect className="contour-smart-surface" x="0" y="0" width={width} height={height} />}
          {editing && dragVisual && <path className="contour-ghost" d={path(dragVisual.points)} />}
          <path className="face-contour" d={path(geometry.faceOval)} />
          {featureContours.map((contour) => (
            <path className={`feature-contour ${contour.startsWith('custom:') ? 'custom-exclusion' : ''}`} d={path(contourPoints(geometry, contour))} key={`feature-${contour}`} />
          ))}
          {editing && contours.map((contour) => (
            <path
              className={`contour-add-hit ${addPointMode ? 'is-active' : ''}`}
              d={path(contourPoints(geometry, contour))}
              key={`add-${contour}`}
            />
          ))}
          {editing && draftExclusion.length > 0 && (
            <g className="draft-exclusion" aria-label={draftExclusionHint}>
              <polyline points={draftExclusion.map((point) => `${point.x * width},${point.y * height}`).join(' ')} />
              {draftExclusion.map((point, index) => (
                <circle className={index === 0 ? 'draft-start' : ''} cx={point.x * width} cy={point.y * height} r={index === 0 ? 7 : 4} key={`draft-${index}`} />
              ))}
              <text x={draftExclusion[draftExclusion.length - 1].x * width + 10} y={draftExclusion[draftExclusion.length - 1].y * height - 10}>{draftExclusionHint}</text>
            </g>
          )}
          {editing && contours.flatMap((contour) => {
            const points = contourPoints(geometry, contour)
            const controls = contourControlIndices(points, contour)
            const featureHandle = contour !== 'faceOval'
            const safeZoom = Math.max(1, zoom)
            const visualRadius = (featureHandle ? 3.25 : 4.25) / safeZoom
            const hitRadius = (featureHandle ? 7 : 9) / safeZoom
            const guideInner = 2.1 / safeZoom
            const guideOuter = (featureHandle ? 6.25 : 7.25) / safeZoom
            return points.map((point, index) => controls.includes(index) && (
              <g
                className={`contour-handle-group ${contour === 'faceOval' ? 'handle-faceOval' : 'handle-feature'} ${point.reviewControl ? 'is-review-control' : ''} ${(dragVisual?.contour === contour && dragVisual.index === index) || (selectedHandle?.contour === contour && selectedHandle.index === index) ? 'is-active' : ''}`}
                key={`${contour}-${index}`}
                role="button"
                tabIndex={0}
                aria-label={`${adjustPointLabel}: ${contourLabel(contour)} ${controls.indexOf(index) + 1} / ${controls.length}`}
                aria-description={`${pointKeyboardHint} ${removePointLabel}`}
                aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight Delete Backspace"
                onPointerDown={(event) => startDrag(contour, index, event)}
                onKeyDown={(event) => nudgeHandle(contour, index, event)}
              >
                <circle
                  className="contour-handle-hit"
                  cx={point.x * width}
                  cy={point.y * height}
                  r={hitRadius}
                />
                <circle
                  className="contour-handle"
                  cx={point.x * width}
                  cy={point.y * height}
                  r={visualRadius}
                />
                <path
                  className="contour-precision-guide"
                  d={`M ${point.x * width - guideOuter} ${point.y * height} H ${point.x * width - guideInner} M ${point.x * width + guideInner} ${point.y * height} H ${point.x * width + guideOuter} M ${point.x * width} ${point.y * height - guideOuter} V ${point.y * height - guideInner} M ${point.x * width} ${point.y * height + guideInner} V ${point.y * height + guideOuter}`}
                />
              </g>
            ))
          })}
        </>
      )}
    </svg>
  )
}

interface AnalysisStageProps {
  photo: PhotoSource
  t: Dictionary
  view: ViewMode
  onView: (view: ViewMode) => void
  sensitivity: number
  mode: CoverageMode
  sampleTolerance: number
  onMetrics: (metrics: CoverageMetrics, threshold: number, sample?: CoverageSample | null) => void
  overlayStrength: number
  tool: BrushTool
  onTool: (tool: BrushTool) => void
  brushSize: number
  onBrushSize: (value: number) => void
  onReviewState: (ready: boolean, meta: GeometryReviewMeta | null) => void
  onFailure: (failure: AppFailure) => void
}

function AnalysisStage({
  photo,
  t,
  view,
  onView,
  sensitivity,
  mode,
  sampleTolerance,
  onMetrics,
  overlayStrength,
  tool,
  onTool,
  brushSize,
  onBrushSize,
  onReviewState,
  onFailure,
}: AnalysisStageProps) {
  const canvasStackRef = useRef<HTMLDivElement>(null)
  const canvasContentRef = useRef<HTMLDivElement>(null)
  const baseCanvasRef = useRef<HTMLCanvasElement>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null)
  const imageDataRef = useRef<ImageData | null>(null)
  const analysisRef = useRef<AnalysisResult | null>(null)
  const overridesRef = useRef<Int8Array | null>(null)
  const sampleMaskRef = useRef<Int8Array | null>(null)
  const historyRef = useRef<PaintSnapshot[]>([])
  const futureRef = useRef<PaintSnapshot[]>([])
  const snapshotPaint = (): PaintSnapshot => ({ overrides: overridesRef.current!.slice(), sample: sampleMaskRef.current!.slice() })
  const masksRef = useRef<ReturnType<typeof createFaceMasks> | null>(null)
  const geometryRef = useRef<FaceGeometry | null>(null)
  const geometryHistoryRef = useRef<FaceGeometry[]>([])
  const geometryFutureRef = useRef<FaceGeometry[]>([])
  const geometryEditActiveRef = useRef(false)
  const acceptedRef = useRef(false)
  const initialGeometryRef = useRef<FaceGeometry | null>(null)
  const drawingRef = useRef(false)
  const drawingPointerRef = useRef<number | null>(null)
  const lastPaintPointRef = useRef<{ x: number; y: number } | null>(null)
  const panGestureRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    origin: ViewTransform
  } | null>(null)
  const spacePressedRef = useRef(false)
  const [historyVersion, setHistoryVersion] = useState(0)
  const [geometryHistoryVersion, setGeometryHistoryVersion] = useState(0)
  const [splitPosition, setSplitPosition] = useState(53)
  const [viewTransform, setViewTransform] = useState<ViewTransform>({ zoom: 1, panX: 0, panY: 0 })
  const [panMode, setPanMode] = useState(false)
  const [addPointMode, setAddPointMode] = useState(false)
  const [brushCursor, setBrushCursor] = useState({ x: 0, y: 0, diameter: 0, visible: false })
  const [editorNotice, setEditorNotice] = useState('')
  const [imageReady, setImageReady] = useState(false)
  const [imageDimensions, setImageDimensions] = useState({ width: 1, height: 1 })
  const [fittedImageSize, setFittedImageSize] = useState({ width: 0, height: 0 })
  const [detectionStatus, setDetectionStatus] = useState<'loading' | 'ready' | 'manual' | 'error'>('loading')
  const [candidates, setCandidates] = useState<FaceGeometry[]>([])
  const [selectedFaceIndex, setSelectedFaceIndex] = useState<number | null>(null)
  const [geometry, setGeometry] = useState<FaceGeometry | null>(null)
  const [boundaryAccepted, setBoundaryAccepted] = useState(false)
  const [editingBoundary, setEditingBoundary] = useState(false)
  const [manuallyEdited, setManuallyEdited] = useState(false)

  const renderOverlay = useCallback((result: AnalysisResult) => {
    const canvas = overlayCanvasRef.current
    if (!canvas) throw new Error('Overlay canvas was not available')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('The browser could not create the overlay canvas context')
    context.clearRect(0, 0, canvas.width, canvas.height)
    const overlay = createOverlayImageData(result.classes, canvas.width, canvas.height, overlayStrength / 100)
    if (mode === 'sample' && tool === 'sample' && sampleMaskRef.current) {
      for (let i = 0; i < result.classes.length; i += 1) {
        if (sampleMaskRef.current[i] !== 1 || result.structuralMask[i] !== 1 || result.classes[i] === 3) continue
        overlay.data.set([247, 198, 69, 210], i * 4)
      }
    }
    context.putImageData(overlay, 0, 0)
  }, [overlayStrength, mode, tool])

  const recalculate = useCallback(() => {
    const imageData = imageDataRef.current
    const masks = masksRef.current
    if (!imageData || !masks) return
    try {
      const result = analyzeImageData(imageData, sensitivity, overridesRef.current ?? undefined, masks, { mode, sampleMask: sampleMaskRef.current ?? undefined, tolerance: sampleTolerance })
      analysisRef.current = result
      renderOverlay(result)
      if (acceptedRef.current) onMetrics(result.metrics, result.threshold, result.sample)
      else onMetrics(emptyMetrics, 0)
    } catch (cause) {
      onFailure({
        stage: 'analysis-recalculation',
        technicalMessage: cause instanceof Error ? cause.message : String(cause),
        details: {
          fileName: photo.name,
          width: imageData.width,
          height: imageData.height,
          sensitivity,
          userAgent: navigator.userAgent,
        },
      })
    }
  }, [onFailure, onMetrics, photo.name, renderOverlay, sensitivity, mode, sampleTolerance])

  useEffect(() => {
    let cancelled = false
    const fail = (stage: string, cause: unknown, details: Record<string, string | number | boolean | null> = {}) => {
      if (cancelled) return
      const technicalMessage = cause instanceof Error ? cause.message : String(cause)
      console.error(`[${stage}]`, cause)
      setImageReady(false)
      onFailure({
        stage,
        technicalMessage,
        details: {
          fileName: photo.name,
          mimeType: photo.mimeType ?? (photo.isDemo ? 'image/webp' : 'unknown'),
          fileSize: photo.size ?? null,
          objectUrl: Boolean(photo.objectUrl),
          userAgent: navigator.userAgent,
          ...details,
        },
      })
    }
    setImageReady(false)
    setDetectionStatus('loading')
    setCandidates([])
    setSelectedFaceIndex(null)
    setGeometry(null)
    geometryRef.current = null
    geometryHistoryRef.current = []
    geometryFutureRef.current = []
    geometryEditActiveRef.current = false
    setGeometryHistoryVersion((value) => value + 1)
    masksRef.current = null
    acceptedRef.current = false
    setBoundaryAccepted(false)
    setEditingBoundary(false)
    setAddPointMode(false)
    setPanMode(false)
    setViewTransform({ zoom: 1, panX: 0, panY: 0 })
    setFittedImageSize({ width: 0, height: 0 })
    setBrushCursor((cursor) => ({ ...cursor, visible: false }))
    setEditorNotice('')
    setManuallyEdited(false)
    onReviewState(false, null)
    const image = new Image()
    image.onload = async () => {
      if (cancelled) return
      try {
      if (!image.naturalWidth || !image.naturalHeight) {
        fail('workspace-image-dimensions', new Error('Decoded image has zero width or height'))
        return
      }
      const maxSide = 1400
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
      const width = Math.round(image.naturalWidth * scale)
      const height = Math.round(image.naturalHeight * scale)
      const baseCanvas = baseCanvasRef.current
      const overlayCanvas = overlayCanvasRef.current
      if (!baseCanvas || !overlayCanvas) {
        fail('workspace-canvas-mount', new Error('Analysis canvases were not available'))
        return
      }
      baseCanvas.width = overlayCanvas.width = width
      baseCanvas.height = overlayCanvas.height = height
      setImageDimensions({ width, height })
      const context = baseCanvas.getContext('2d', { willReadFrequently: true })
      if (!context) {
        fail('workspace-canvas-context', new Error('The browser could not create a 2D canvas context'), { width, height })
        return
      }
      let imageData: ImageData
      try {
        context.drawImage(image, 0, 0, width, height)
        imageData = context.getImageData(0, 0, width, height)
      } catch (cause) {
        fail('workspace-pixel-read', cause, { width, height })
        return
      }
      imageDataRef.current = imageData
      overridesRef.current = new Int8Array(width * height).fill(-1)
      sampleMaskRef.current = new Int8Array(width * height).fill(-1)
      historyRef.current = []
      futureRef.current = []
      setHistoryVersion((value) => value + 1)
      try {
        const detected = await detectFaceGeometries(baseCanvas)
        if (cancelled) return
        setCandidates(detected)
        if (detected.length === 1) {
          const selected = cloneGeometry(detected[0])
          setSelectedFaceIndex(0)
          setGeometry(selected)
          geometryRef.current = selected
          initialGeometryRef.current = cloneGeometry(selected)
          masksRef.current = createFaceMasks(selected, width, height)
          setDetectionStatus('ready')
          setEditingBoundary(true)
        } else if (detected.length > 1) {
          setDetectionStatus('ready')
        } else {
          const manual = createManualGeometry()
          setSelectedFaceIndex(0)
          setGeometry(manual)
          geometryRef.current = manual
          initialGeometryRef.current = cloneGeometry(manual)
          masksRef.current = createFaceMasks(manual, width, height)
          setDetectionStatus('manual')
          setEditingBoundary(true)
        }
      } catch (error) {
        if (cancelled) return
        console.error('Face landmark detection failed', error)
        const manual = createManualGeometry()
        setSelectedFaceIndex(0)
        setGeometry(manual)
        geometryRef.current = manual
        initialGeometryRef.current = cloneGeometry(manual)
        masksRef.current = createFaceMasks(manual, width, height)
        setDetectionStatus('error')
        setEditingBoundary(true)
      }
      setImageReady(true)
      } catch (cause) {
        fail('workspace-initialization', cause, {
          naturalWidth: image.naturalWidth,
          naturalHeight: image.naturalHeight,
        })
      }
    }
    image.onerror = () => {
      fail('workspace-image-load', new Error('The selected image URL could not be decoded in the workspace'))
    }
    image.src = photo.url
    return () => {
      cancelled = true
      image.onload = null
      image.onerror = null
    }
  }, [onFailure, photo.isDemo, photo.mimeType, photo.name, photo.objectUrl, photo.size, photo.url, onReviewState])

  useEffect(() => {
    const stack = canvasStackRef.current
    if (!stack) return
    const resize = () => {
      const rect = stack.getBoundingClientRect()
      const next = fitContentWithinViewport(
        rect.width,
        rect.height,
        imageDimensions.width / Math.max(1, imageDimensions.height),
      )
      setFittedImageSize(next)
      setViewTransform((current) => clampViewTransform(
        current,
        rect.width,
        rect.height,
        next.width,
        next.height,
      ))
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(stack)
    return () => observer.disconnect()
  }, [imageDimensions.height, imageDimensions.width])

  useEffect(() => {
    if (imageReady) recalculate()
  }, [imageReady, recalculate, sensitivity, overlayStrength])

  const selectFace = (index: number) => {
    const selected = candidates[index]
    if (!selected) return
    const next = cloneGeometry(selected)
    setSelectedFaceIndex(index)
    setGeometry(next)
    geometryRef.current = next
    initialGeometryRef.current = cloneGeometry(next)
    geometryHistoryRef.current = []
    geometryFutureRef.current = []
    geometryEditActiveRef.current = false
    setGeometryHistoryVersion((value) => value + 1)
    masksRef.current = createFaceMasks(next, imageDimensions.width, imageDimensions.height)
    overridesRef.current?.fill(-1)
    sampleMaskRef.current?.fill(-1)
    acceptedRef.current = false
    setBoundaryAccepted(false)
    setEditingBoundary(true)
    setManuallyEdited(false)
    onReviewState(false, null)
    window.requestAnimationFrame(recalculate)
  }

  const clearPixelEditsForGeometry = () => {
    overridesRef.current?.fill(-1)
    sampleMaskRef.current?.fill(-1)
    historyRef.current = []
    futureRef.current = []
    setHistoryVersion((value) => value + 1)
  }

  const beginGeometryEdit = () => {
    const current = geometryRef.current
    if (!current || geometryEditActiveRef.current) return
    geometryHistoryRef.current.push(cloneGeometry(current))
    if (geometryHistoryRef.current.length > 20) geometryHistoryRef.current.shift()
    geometryFutureRef.current = []
    geometryEditActiveRef.current = true
    setGeometryHistoryVersion((value) => value + 1)
  }

  const updateGeometry = (next: FaceGeometry) => {
    if (geometryEditActiveRef.current) {
      clearPixelEditsForGeometry()
      geometryEditActiveRef.current = false
    }
    setGeometry(next)
    geometryRef.current = next
    setManuallyEdited(true)
    if (acceptedRef.current) {
      acceptedRef.current = false
      setBoundaryAccepted(false)
      onReviewState(false, null)
    }
  }

  const commitGeometry = () => {
    geometryEditActiveRef.current = false
    const current = geometryRef.current
    if (!current) return
    masksRef.current = createFaceMasks(current, imageDimensions.width, imageDimensions.height)
    recalculate()
  }

  const applyGeometryAction = (transform: (current: FaceGeometry) => FaceGeometry) => {
    const current = geometryRef.current
    if (!current) return
    beginGeometryEdit()
    updateGeometry(transform(cloneGeometry(current)))
    commitGeometry()
  }

  const restoreGeometrySnapshot = (next: FaceGeometry) => {
    const restored = cloneGeometry(next)
    geometryEditActiveRef.current = false
    clearPixelEditsForGeometry()
    setGeometry(restored)
    geometryRef.current = restored
    masksRef.current = createFaceMasks(restored, imageDimensions.width, imageDimensions.height)
    acceptedRef.current = false
    setBoundaryAccepted(false)
    setEditingBoundary(true)
    setManuallyEdited(true)
    onReviewState(false, null)
    window.requestAnimationFrame(recalculate)
  }

  const undoGeometry = () => {
    const previous = geometryHistoryRef.current.pop()
    const current = geometryRef.current
    if (!previous || !current) return
    geometryFutureRef.current.push(cloneGeometry(current))
    restoreGeometrySnapshot(previous)
    setGeometryHistoryVersion((value) => value + 1)
  }

  const redoGeometry = () => {
    const next = geometryFutureRef.current.pop()
    const current = geometryRef.current
    if (!next || !current) return
    geometryHistoryRef.current.push(cloneGeometry(current))
    restoreGeometrySnapshot(next)
    setGeometryHistoryVersion((value) => value + 1)
  }

  const acceptBoundary = () => {
    const current = geometryRef.current
    if (!current || selectedFaceIndex === null) return
    masksRef.current = createFaceMasks(current, imageDimensions.width, imageDimensions.height)
    acceptedRef.current = true
    setBoundaryAccepted(true)
    setEditingBoundary(false)
    setAddPointMode(false)
    const meta: GeometryReviewMeta = {
      source: current.source,
      detectionPass: current.pass,
      qualityScore: current.quality.score,
      qualityIssues: current.quality.issues,
      reviewerConfirmed: true,
      manuallyEdited,
      faceIndex: selectedFaceIndex,
      faceCount: Math.max(1, candidates.length),
      model: FACE_LANDMARKER_MODEL,
      modelSha256: FACE_LANDMARKER_SHA256,
      runtime: FACE_LANDMARKER_RUNTIME,
      analysisWidth: imageDimensions.width,
      analysisHeight: imageDimensions.height,
      addedReviewControls: Object.fromEntries(
        editableContourKeys(current).map((contour) => [
          contour,
          contourPoints(current, contour).filter((point) => point.reviewControl).length,
        ]),
      ) as Record<string, number>,
    }
    onReviewState(true, meta)
    window.requestAnimationFrame(recalculate)
  }

  const adjustBoundary = () => {
    acceptedRef.current = false
    setBoundaryAccepted(false)
    setEditingBoundary(true)
    onReviewState(false, null)
    onMetrics(emptyMetrics, 0)
  }

  const resetBoundary = () => {
    if (!initialGeometryRef.current) return
    const current = geometryRef.current
    if (current) {
      geometryHistoryRef.current.push(cloneGeometry(current))
      if (geometryHistoryRef.current.length > 20) geometryHistoryRef.current.shift()
      geometryFutureRef.current = []
      setGeometryHistoryVersion((value) => value + 1)
    }
    const next = cloneGeometry(initialGeometryRef.current)
    setGeometry(next)
    geometryRef.current = next
    masksRef.current = createFaceMasks(next, imageDimensions.width, imageDimensions.height)
    overridesRef.current?.fill(-1)
    sampleMaskRef.current?.fill(-1)
    historyRef.current = []
    futureRef.current = []
    geometryEditActiveRef.current = false
    setHistoryVersion((value) => value + 1)
    acceptedRef.current = false
    setBoundaryAccepted(false)
    setEditingBoundary(true)
    setManuallyEdited(false)
    onReviewState(false, null)
    window.requestAnimationFrame(recalculate)
  }

  const toCanvasPoint = (clientX: number, clientY: number) => {
    const canvas = overlayCanvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const x = ((clientX - rect.left) / rect.width) * canvas.width
    const y = ((clientY - rect.top) / rect.height) * canvas.height
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return null
    return { x, y }
  }

  const brushValue = () => tool === 'covered' ? 1 as const
    : tool === 'gap' ? 2 as const
      : tool === 'exclude' ? 3 as const
        : -1 as const

  const refreshPaintPreview = (start: { x: number; y: number }, end: { x: number; y: number }, radius: number) => {
    const result = analysisRef.current
    const overrides = overridesRef.current
    const canvas = overlayCanvasRef.current
    if (!result || !overrides || !canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    const minX = Math.max(0, Math.floor(Math.min(start.x, end.x) - radius - 1))
    const maxX = Math.min(canvas.width - 1, Math.ceil(Math.max(start.x, end.x) + radius + 1))
    const minY = Math.max(0, Math.floor(Math.min(start.y, end.y) - radius - 1))
    const maxY = Math.min(canvas.height - 1, Math.ceil(Math.max(start.y, end.y) + radius + 1))
    const width = maxX - minX + 1
    const height = maxY - minY + 1
    const preview = context.createImageData(width, height)
    const alpha = Math.round(255 * overlayStrength / 100)
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const sourceIndex = y * canvas.width + x
        const kind = result.structuralMask[sourceIndex] === 1
          ? (overrides[sourceIndex] >= 1 ? overrides[sourceIndex] : result.automaticClasses[sourceIndex])
          : result.classes[sourceIndex]
        result.classes[sourceIndex] = kind
        const offset = ((y - minY) * width + x - minX) * 4
        if (mode === 'sample' && tool === 'sample' && sampleMaskRef.current?.[sourceIndex] === 1 && result.structuralMask[sourceIndex] === 1 && kind !== 3) {
          preview.data.set([247, 198, 69, 210], offset)
        } else if (kind === 1) {
          preview.data[offset] = 31; preview.data[offset + 1] = 207; preview.data[offset + 2] = 181; preview.data[offset + 3] = alpha
        } else if (kind === 2) {
          preview.data[offset] = 250; preview.data[offset + 1] = 105; preview.data[offset + 2] = 91; preview.data[offset + 3] = alpha
        } else if (kind === 3) {
          preview.data[offset] = 185; preview.data[offset + 1] = 181; preview.data[offset + 2] = 193; preview.data[offset + 3] = Math.round(alpha * .65)
        }
      }
    }
    context.putImageData(preview, minX, minY)
  }

  const paintSegment = (start: { x: number; y: number }, end: { x: number; y: number }) => {
    const result = analysisRef.current
    const overrides = tool === 'sample' && mode === 'sample' ? sampleMaskRef.current : overridesRef.current
    const canvas = overlayCanvasRef.current
    if (!result || !overrides || !canvas) return
    const radius = brushSize / 2
    paintOverrideSegment(
      overrides,
      result.structuralMask,
      canvas.width,
      canvas.height,
      start.x,
      start.y,
      end.x,
      end.y,
      radius,
      tool === 'sample' && mode === 'sample' ? 1 : brushValue(),
    )
    refreshPaintPreview(start, end, radius)
  }

  const updateBrushCursor = (clientX: number, clientY: number, visible = true) => {
    const stack = canvasStackRef.current
    const canvas = overlayCanvasRef.current
    if (!stack || !canvas) return
    const stackRect = stack.getBoundingClientRect()
    const canvasRect = canvas.getBoundingClientRect()
    const within = clientX >= stackRect.left && clientX <= stackRect.right && clientY >= stackRect.top && clientY <= stackRect.bottom
    const trueDiameter = brushSize * canvasRect.width / Math.max(1, canvas.width)
    setBrushCursor({
      x: clientX - stackRect.left,
      y: clientY - stackRect.top,
      diameter: Math.max(6, trueDiameter),
      visible: visible && within && view === 'coverage' && boundaryAccepted && !editingBoundary && !panMode,
    })
  }

  const paint = (event: ReactPointerEvent<HTMLDivElement>) => {
    updateBrushCursor(event.clientX, event.clientY)
    if (!drawingRef.current || drawingPointerRef.current !== event.pointerId || view !== 'coverage' || !boundaryAccepted || editingBoundary) return
    const nativePoints = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent]
    for (const nativePoint of nativePoints) {
      const point = toCanvasPoint(nativePoint.clientX, nativePoint.clientY)
      const previous = lastPaintPointRef.current
      if (!point || !previous) continue
      paintSegment(previous, point)
      lastPaintPointRef.current = point
    }
  }

  const startDrawing = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (view !== 'coverage' || !overridesRef.current || !boundaryAccepted || editingBoundary) return
    const point = toCanvasPoint(event.clientX, event.clientY)
    if (!point) return
    event.currentTarget.setPointerCapture(event.pointerId)
    historyRef.current.push(snapshotPaint())
    if (historyRef.current.length > 20) historyRef.current.shift()
    futureRef.current = []
    setHistoryVersion((value) => value + 1)
    drawingRef.current = true
    drawingPointerRef.current = event.pointerId
    lastPaintPointRef.current = point
    paintSegment(point, point)
  }

  const stopDrawing = (event?: ReactPointerEvent<HTMLDivElement>) => {
    if (!drawingRef.current || (event && drawingPointerRef.current !== event.pointerId)) return
    drawingRef.current = false
    drawingPointerRef.current = null
    lastPaintPointRef.current = null
    recalculate()
  }

  const getViewportGeometry = () => {
    const stack = canvasStackRef.current
    const content = canvasContentRef.current
    if (!stack) return null
    const rect = stack.getBoundingClientRect()
    return {
      rect,
      contentWidth: content?.offsetWidth ?? rect.width,
      contentHeight: content?.offsetHeight ?? rect.height,
    }
  }

  const setZoomAt = (requestedZoom: number, clientX?: number, clientY?: number) => {
    const viewport = getViewportGeometry()
    if (!viewport) return
    const { rect, contentWidth, contentHeight } = viewport
    const cursorX = clientX === undefined ? rect.width / 2 : clientX - rect.left
    const cursorY = clientY === undefined ? rect.height / 2 : clientY - rect.top
    setViewTransform((current) => zoomAtViewportPoint(
      current,
      requestedZoom,
      cursorX,
      cursorY,
      rect.width,
      rect.height,
      contentWidth,
      contentHeight,
    ))
  }

  useEffect(() => {
    const stack = canvasStackRef.current
    if (!stack) return
    const handleWheel = (event: globalThis.WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      event.stopPropagation()
      const viewport = getViewportGeometry()
      if (!viewport) return
      const { rect, contentWidth, contentHeight } = viewport
      const factor = Math.exp(-event.deltaY * .0024)
      setViewTransform((current) => zoomAtViewportPoint(
        current,
        current.zoom * factor,
        event.clientX - rect.left,
        event.clientY - rect.top,
        rect.width,
        rect.height,
        contentWidth,
        contentHeight,
      ))
    }
    stack.addEventListener('wheel', handleWheel, { passive: false })
    return () => stack.removeEventListener('wheel', handleWheel)
  }, [])

  const startPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const wantsPan = panMode || spacePressedRef.current || event.button === 1
    if (!wantsPan || viewTransform.zoom <= 1) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    panGestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: viewTransform,
    }
    setBrushCursor((cursor) => ({ ...cursor, visible: false }))
  }

  const movePan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = panGestureRef.current
    const viewport = getViewportGeometry()
    if (!gesture || gesture.pointerId !== event.pointerId || !viewport) return
    event.preventDefault()
    event.stopPropagation()
    const { rect, contentWidth, contentHeight } = viewport
    setViewTransform(panViewTransform(
      gesture.origin,
      event.clientX - gesture.startX,
      event.clientY - gesture.startY,
      rect.width,
      rect.height,
      contentWidth,
      contentHeight,
    ))
  }

  const stopPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = panGestureRef.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    event.preventDefault()
    event.stopPropagation()
    panGestureRef.current = null
  }

  const applyGlareAssist = () => {
    const imageData = imageDataRef.current
    const result = analysisRef.current
    const overrides = overridesRef.current
    if (!imageData || !result || !overrides) return
    const candidates = detectGlareCandidates(imageData, result.structuralMask, result.automaticClasses)
    let count = 0
    for (let index = 0; index < candidates.length; index += 1) {
      if (candidates[index] && overrides[index] !== 3) count += 1
    }
    if (!count) {
      setEditorNotice(t.noGlareFound)
      return
    }
    historyRef.current.push(snapshotPaint())
    if (historyRef.current.length > 20) historyRef.current.shift()
    futureRef.current = []
    for (let index = 0; index < candidates.length; index += 1) {
      if (candidates[index] && overrides[index] !== 3) overrides[index] = 3
    }
    setHistoryVersion((value) => value + 1)
    setEditorNotice(t.glareApplied.replace('{count}', count.toLocaleString()))
    recalculate()
  }

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => target instanceof HTMLInputElement
      || target instanceof HTMLTextAreaElement
      || target instanceof HTMLSelectElement
      || (target instanceof HTMLElement && target.isContentEditable)
    const keyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAddPointMode(false)
        setPanMode(false)
        return
      }
      if (isTypingTarget(event.target)) return
      if (event.code === 'Space') {
        spacePressedRef.current = true
        if (viewTransform.zoom > 1) event.preventDefault()
        return
      }
      if (event.key === '[' || event.key === ']') {
        event.preventDefault()
        onBrushSize(Math.max(1, Math.min(96, brushSize + (event.key === '[' ? -1 : 1))))
      }
      if (boundaryAccepted && ['1', '2', '3', '4'].includes(event.key)) {
        const tools: BrushTool[] = ['covered', 'gap', 'exclude', 'restore']
        onTool(tools[Number(event.key) - 1])
      }
    }
    const keyUp = (event: globalThis.KeyboardEvent) => {
      if (event.code === 'Space') spacePressedRef.current = false
    }
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    return () => {
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
    }
  }, [boundaryAccepted, brushSize, onBrushSize, onTool, viewTransform.zoom])

  useEffect(() => {
    if (!editorNotice) return
    const timer = window.setTimeout(() => setEditorNotice(''), 5200)
    return () => window.clearTimeout(timer)
  }, [editorNotice])

  useEffect(() => {
    if (viewTransform.zoom <= 1 && panMode) setPanMode(false)
  }, [panMode, viewTransform.zoom])

  const undo = () => {
    const previous = historyRef.current.pop()
    if (!previous || !overridesRef.current) return
    futureRef.current.push(snapshotPaint())
    overridesRef.current = previous.overrides
    sampleMaskRef.current = previous.sample
    setHistoryVersion((value) => value + 1)
    recalculate()
  }

  const redo = () => {
    const next = futureRef.current.pop()
    if (!next || !overridesRef.current) return
    historyRef.current.push(snapshotPaint())
    overridesRef.current = next.overrides
    sampleMaskRef.current = next.sample
    setHistoryVersion((value) => value + 1)
    recalculate()
  }

  const reset = () => {
    if (!overridesRef.current) return
    historyRef.current.push(snapshotPaint())
    overridesRef.current.fill(-1)
    sampleMaskRef.current?.fill(-1)
    futureRef.current = []
    setHistoryVersion((value) => value + 1)
    recalculate()
  }

  const toolOptions: Array<[BrushTool, typeof Paintbrush, string]> = [
    ['covered', Paintbrush, t.markCovered],
    ['gap', EyeOff, t.markGap],
    ['exclude', Eraser, t.exclude],
    ['restore', RotateCcw, mode === 'automatic' ? t.restoreAuto : t.restoreBase],
  ]

  if (mode === 'sample') toolOptions.unshift(['sample', Paintbrush, t.sampleBrush])

  return (
    <section className="analysis-stage" aria-label={t.analysis}>
      <div className="stage-topbar">
        <div className="view-switcher" role="group" aria-label={t.analysis}>
          {([
            ['original', Eye, t.original],
            ['split', SlidersHorizontal, t.split],
            ['coverage', Sparkles, t.coverage],
          ] as const).map(([mode, Icon, label]) => (
            <button key={mode} className={view === mode ? 'active' : ''} onClick={() => onView(mode)} aria-pressed={view === mode}>
              <Icon size={15} />{label}
            </button>
          ))}
        </div>
        <div className={`image-status detection-${detectionStatus}`}>
          {detectionStatus === 'loading' ? <LoaderCircle className="spin" size={14} /> : <span className="status-dot" />}
          {detectionStatus === 'loading' ? t.detectingFace : boundaryAccepted ? t.boundaryConfirmed : t.boundaryReview}
        </div>
      </div>

      <div className={`canvas-well view-${view} tool-${tool} ${boundaryAccepted ? 'boundary-accepted' : 'boundary-pending'} ${editingBoundary ? 'boundary-editing' : ''}`}>
        <div className={`boundary-review-card ${boundaryAccepted ? 'is-confirmed' : ''}`} role="status">
          <div className="boundary-review-icon">
            {detectionStatus === 'loading' ? <LoaderCircle className="spin" size={19} /> : boundaryAccepted ? <CircleCheck size={19} /> : <ScanFace size={19} />}
          </div>
          <div className="boundary-review-copy">
            <strong>
              {detectionStatus === 'loading'
                ? t.detectingFaceTitle
                : selectedFaceIndex === null
                  ? t.multipleFacesTitle
                  : detectionStatus === 'manual' || detectionStatus === 'error'
                    ? t.noFaceTitle
                    : boundaryAccepted ? t.boundaryConfirmed : t.reviewBoundaryTitle}
            </strong>
            <span>
              {detectionStatus === 'loading'
                ? t.detectingFaceBody
                : selectedFaceIndex === null
                  ? t.multipleFacesBody.replace('{count}', String(candidates.length))
                  : boundaryAccepted
                    ? t.boundaryConfirmedBody
                    : editingBoundary ? t.dragNodesHint : t.reviewBoundaryBody}
            </span>
          </div>
          {selectedFaceIndex !== null && geometry && detectionStatus !== 'loading' && (
            <div className="boundary-review-actions">
              {boundaryAccepted ? (
                <button onClick={adjustBoundary}><Move size={15} />{t.adjustBoundary}</button>
              ) : (
                <button className="confirm-boundary" onClick={acceptBoundary}><Check size={15} />{t.confirmBoundary}</button>
              )}
              <button className="boundary-reset" onClick={resetBoundary} title={t.resetBoundary} aria-label={t.resetBoundary}><RotateCcw size={15} /></button>
            </div>
          )}
        </div>
        <div
          ref={canvasStackRef}
          className={`canvas-stack ${panMode ? 'is-pan-mode' : ''} ${panGestureRef.current ? 'is-panning' : ''} ${viewTransform.zoom >= 4 ? 'is-pixel-zoom' : ''}`}
          onPointerDownCapture={startPan}
          onPointerMoveCapture={movePan}
          onPointerUpCapture={stopPan}
          onPointerCancelCapture={stopPan}
          onPointerDown={startDrawing}
          onPointerMove={paint}
          onPointerUp={stopDrawing}
          onPointerCancel={stopDrawing}
          onPointerLeave={() => !drawingRef.current && setBrushCursor((cursor) => ({ ...cursor, visible: false }))}
          role="group"
          aria-label={photo.isDemo ? t.sampleAlt : t.uploadedAlt}
        >
          <div
            ref={canvasContentRef}
            className="canvas-content"
            style={{
              width: fittedImageSize.width,
              height: fittedImageSize.height,
              visibility: fittedImageSize.width > 0 ? 'visible' : 'hidden',
              transform: `translate3d(${viewTransform.panX}px, ${viewTransform.panY}px, 0) scale(${viewTransform.zoom})`,
            }}
          >
            <canvas ref={baseCanvasRef} className="base-canvas" />
            <canvas
              ref={overlayCanvasRef}
              className="overlay-canvas"
              style={{ clipPath: view === 'split' ? `inset(0 ${100 - splitPosition}% 0 0)` : undefined }}
            />
            {detectionStatus !== 'loading' && (
              <ContourLayer
                width={imageDimensions.width}
                height={imageDimensions.height}
                zoom={viewTransform.zoom}
                geometry={geometry}
                candidates={candidates}
                selectedFaceIndex={selectedFaceIndex}
                editing={editingBoundary}
                addPointMode={addPointMode}
                onSelectFace={selectFace}
                onGeometry={updateGeometry}
                onBeginEdit={beginGeometryEdit}
                onCommit={commitGeometry}
                selectFaceLabel={t.selectFace}
                adjustPointLabel={t.adjustPoint}
                contourLabels={{
                  faceOval: t.contourFace,
                  leftEye: t.contourLeftEye,
                  rightEye: t.contourRightEye,
                  lips: t.contourLips,
                  leftEyebrow: t.contourLeftEyebrow,
                  rightEyebrow: t.contourRightEyebrow,
                  leftNostril: t.contourLeftNostril,
                  rightNostril: t.contourRightNostril,
                }}
                pointKeyboardHint={t.pointKeyboardHint}
                removePointLabel={t.removePointHint}
                draftExclusionHint={t.draftExclusionHint}
                customExclusionLabel={t.contourCustomExclusion}
              />
            )}
            {view === 'split' && (
              <>
                <div className="split-divider" style={{ left: `${splitPosition}%` }}><span><ChevronRight size={14} /></span></div>
                <input
                  className="split-range"
                  type="range"
                  min="5"
                  max="95"
                  value={splitPosition}
                  onChange={(event) => setSplitPosition(Number(event.target.value))}
                  aria-label={t.split}
                />
              </>
            )}
          </div>
          {view === 'coverage' && boundaryAccepted && !editingBoundary && (
            <div
              className="brush-cursor"
              style={{
                left: brushCursor.x,
                top: brushCursor.y,
                width: brushCursor.diameter,
                height: brushCursor.diameter,
                opacity: brushCursor.visible ? 1 : 0,
              }}
              aria-hidden="true"
            />
          )}
        </div>
        <div className="viewport-controls" role="group" aria-label={t.zoomLevel}>
          <button
            className={panMode ? 'active' : ''}
            onClick={() => setPanMode((active) => !active)}
            disabled={viewTransform.zoom <= 1}
            aria-pressed={panMode}
            title={`${t.panMode} · Space`}
          ><Move size={15} /></button>
          <button onClick={() => setZoomAt(viewTransform.zoom / 1.35)} disabled={viewTransform.zoom <= MIN_EDITOR_ZOOM} title={t.zoomOut}><Minus size={15} /></button>
          <button className="zoom-readout" onClick={() => setZoomAt(1)} title={t.resetZoom}>{Math.round(viewTransform.zoom * 100)}%</button>
          <button onClick={() => setZoomAt(viewTransform.zoom * 1.35)} disabled={viewTransform.zoom >= MAX_EDITOR_ZOOM} title={t.zoomIn}><Plus size={15} /></button>
        </div>
        {editorNotice && <div className="editor-notice" role="status"><Info size={15} />{editorNotice}</div>}
        {editingBoundary && geometry && selectedFaceIndex !== null && (
          <div className="smart-boundary-tools" data-version={geometryHistoryVersion}>
            <span className="smart-boundary-label"><Sparkles size={14} />{t.smartBoundary}</span>
            <div className="smart-boundary-actions" role="group" aria-label={`${t.adjustBoundary} · ${t.smartBoundary}`}>
              <button
                className="boundary-confirm-tool"
                onClick={acceptBoundary}
              ><Check size={15} /><span>{t.confirmBoundary}</span></button>
              <button
                onClick={resetBoundary}
                title={t.resetBoundary}
                aria-label={t.resetBoundary}
              ><RotateCcw size={15} /></button>
              <button
                className={addPointMode ? 'is-active' : ''}
                onClick={() => setAddPointMode((active) => !active)}
                title={t.addPointHint}
                aria-pressed={addPointMode}
              ><Plus size={15} /><span>{t.addPoint}</span></button>
              <span className="smart-boundary-divider" aria-hidden="true" />
              <button
                onClick={() => applyGeometryAction((current) => extendForehead(current, 0.03, imageDimensions.width / Math.max(1, imageDimensions.height)))}
                title={t.extendForeheadHint}
              ><MoveUp size={15} /><span>{t.extendForehead}</span></button>
              <button
                onClick={() => applyGeometryAction((current) => scaleFaceBoundary(current, 0.015, imageDimensions.width / Math.max(1, imageDimensions.height)))}
                title={t.expandBoundaryHint}
              ><Plus size={15} /><span>{t.expandBoundary}</span></button>
              <button
                onClick={() => applyGeometryAction((current) => scaleFaceBoundary(current, -0.015, imageDimensions.width / Math.max(1, imageDimensions.height)))}
                title={t.contractBoundaryHint}
              ><Minus size={15} /><span>{t.contractBoundary}</span></button>
              <button
                onClick={() => applyGeometryAction((current) => smoothFaceBoundary(current, 0.65, imageDimensions.width / Math.max(1, imageDimensions.height)))}
                title={t.smoothBoundaryHint}
              ><Sparkles size={15} /><span>{t.smoothBoundary}</span></button>
              <span className="smart-boundary-divider" aria-hidden="true" />
              <button onClick={undoGeometry} disabled={!geometryHistoryRef.current.length} title={t.boundaryUndo} aria-label={t.boundaryUndo}><Undo2 size={16} /></button>
              <button onClick={redoGeometry} disabled={!geometryFutureRef.current.length} title={t.boundaryRedo} aria-label={t.boundaryRedo}><Redo2 size={16} /></button>
            </div>
          </div>
        )}
        {(editingBoundary || view !== 'original') && (
          <div className={`canvas-corner-label ${editingBoundary ? 'boundary-hint' : ''}`}><MousePointer2 size={13} />{
            editingBoundary ? t.boundaryCanvasHint : view === 'split' ? t.compareHint : t.canvasHint
          }</div>
        )}
        <div className="canvas-legend">
          <span><i className="swatch covered" />{t.appearsCovered}</span>
          <span><i className="swatch gap" />{t.noVisibleCoverage}</span>
          <span><i className="swatch ignored" />{t.excluded}</span>
        </div>
      </div>

      <div className={`tool-dock ${boundaryAccepted ? '' : 'is-locked'}`} aria-disabled={!boundaryAccepted}>
        <div className="tool-group">
          <span className="tool-label">{t.tools}</span>
          {toolOptions.map(([value, Icon, label]) => (
            <button
              key={value}
              className={`tool-button ${tool === value ? 'active' : ''} tool-${value}`}
              onClick={() => onTool(value)}
              disabled={!boundaryAccepted}
              aria-pressed={tool === value}
              title={label}
            >
              <Icon size={18} /><span>{label}</span>
            </button>
          ))}
          <button
            className="tool-button glare-assist"
            onClick={applyGlareAssist}
            disabled={!boundaryAccepted}
            title={t.glareAssistHint}
          ><Sparkles size={18} /><span>{t.glareAssist}</span></button>
          {mode === 'sample' && <button className="clear-sample" disabled={!boundaryAccepted} onClick={() => {
            if (!sampleMaskRef.current || !overridesRef.current) return
            historyRef.current.push(snapshotPaint())
            sampleMaskRef.current.fill(-1)
            futureRef.current = []
            setHistoryVersion((value) => value + 1)
            recalculate()
          }}>{t.clearSample}</button>}

        </div>
        <div className="brush-control">
          <span>{t.brushSize}</span>
          <button onClick={() => onBrushSize(Math.max(1, brushSize - 1))} disabled={!boundaryAccepted || brushSize <= 1} title={`${t.brushSize} −1`}><Minus size={13} /></button>
          <input disabled={!boundaryAccepted} aria-label={`${t.brushSize} · ${t.brushPixels}`} type="range" min="1" max="96" step="1" value={brushSize} onChange={(event) => onBrushSize(Number(event.target.value))} title={t.brushShortcuts} />
          <button onClick={() => onBrushSize(Math.min(96, brushSize + 1))} disabled={!boundaryAccepted || brushSize >= 96} title={`${t.brushSize} +1`}><Plus size={13} /></button>
          <label className="brush-number">
            <input
              type="number"
              min="1"
              max="96"
              step="1"
              value={brushSize}
              onChange={(event) => onBrushSize(Math.max(1, Math.min(96, Number(event.target.value) || 1)))}
              disabled={!boundaryAccepted}
              aria-label={`${t.brushSize} · ${t.brushPixels}`}
            />
            <span>px</span>
          </label>
        </div>
        <div className="history-controls" data-version={historyVersion}>
          <button onClick={undo} disabled={!historyRef.current.length} title={t.undo}><Undo2 size={18} /></button>
          <button onClick={redo} disabled={!futureRef.current.length} title={t.redo}><Redo2 size={18} /></button>
          <button onClick={reset} className="reset-tool" title={t.resetEdits}><RotateCcw size={17} /><span>{t.resetEdits}</span></button>
        </div>
      </div>
    </section>
  )
}

function ZoneBars({ metrics, t, detailed = false }: { metrics: CoverageMetrics; t: Dictionary; detailed?: boolean }) {
  const zones = [
    ['forehead', t.forehead],
    ['nose', t.nose],
    ['leftCheek', t.leftCheek],
    ['rightCheek', t.rightCheek],
  ] as const
  return (
    <div className={`zone-bars ${detailed ? 'detailed' : ''}`}>
      {zones.map(([key, label]) => {
        const value = metrics.zones[key].percentage
        return (
          <div className="zone-row" key={key}>
            <div><span>{label}</span><strong>{value}%</strong></div>
            <div className="zone-track"><i style={{ width: `${value}%` }} /></div>
          </div>
        )
      })}
    </div>
  )
}

function AreaMeasurements({ metrics, t }: { metrics: CoverageMetrics; t: Dictionary }) {
  const rows = [
    [t.totalArea, metrics.faceTotal], [t.eyeArea, metrics.eyes],
    [t.lipArea, metrics.lips], [t.otherExclusions, metrics.otherExcluded],
    [t.usefulArea, metrics.total], [t.appliedArea, metrics.covered],
    [t.gapArea, metrics.gaps],
  ] as const
  return <div className="area-measurements">
    <h2>{t.areaMeasurements}</h2>
    <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value.toLocaleString(t.numberLocale)} <small>px²</small></dd></div>)}
      <div className="area-percentage"><dt>{t.appliedPercentage}</dt><dd>{metrics.percentage.toLocaleString(t.numberLocale)}%</dd></div>
    </dl>
    <p>{t.areaExplanation}</p><small>{t.areaUnits}</small>
  </div>
}

function MetricsPanel({
  metrics,
  t,
  sensitivity,
  onSensitivity,
  overlayStrength,
  onOverlay,
  threshold,
  onExport,
  ready,
  mode,
  onMode,
  sample,
  sampleTolerance,
  onSampleTolerance,
}: {
  metrics: CoverageMetrics
  t: Dictionary
  sensitivity: number
  onSensitivity: (value: number) => void
  overlayStrength: number
  onOverlay: (value: number) => void
  threshold: number
  onExport: () => void
  ready: boolean
  mode: CoverageMode
  onMode: (mode: CoverageMode) => void
  sample: CoverageSample | null
  sampleTolerance: number
  onSampleTolerance: (value: number) => void
}) {
  const interpretation = mode !== 'automatic'
    ? [t.selectedCoverage, t.selectedCoverageBody, 'mixed']
    : metrics.percentage >= 82
    ? [t.strongCoverage, t.strongCoverageBody, 'good']
    : metrics.percentage >= 58
      ? [t.mixedCoverage, t.mixedCoverageBody, 'mixed']
      : [t.lowCoverage, t.lowCoverageBody, 'low']

  const canExport = ready && (mode !== 'sample' || sample !== null)

  return (
    <aside className="metrics-panel">
      <section className="panel-section coverage-method">
        <h2>{t.coverageMethod}</h2>
        <div className="mode-options" role="group" aria-label={t.coverageMethod}>
          {([['manual', t.manualMode], ['sample', t.sampleMode], ['automatic', t.automaticMode]] as const).map(([value, label]) => (
            <button key={value} disabled={!ready} aria-pressed={mode === value} className={mode === value ? 'active' : ''} onClick={() => onMode(value)}>{label}</button>
          ))}
        </div>
        <p>{mode === 'manual' ? t.manualHelp : mode === 'sample' ? t.sampleHelp : t.automaticHelp}</p>
        {mode === 'sample' && <>
          <label className="control-title" htmlFor="sample-tolerance"><span>{t.sampleTolerance}</span><strong>±{sampleTolerance}</strong></label>
          <input id="sample-tolerance" className="range-control" type="range" min="0" max="80" value={sampleTolerance} disabled={!ready} onChange={(event) => onSampleTolerance(Number(event.target.value))} />
          <p className="sample-status" role="status">{sample ? t.sampleDetails.replace('{count}', sample.count.toLocaleString(t.numberLocale)).replace('{min}', String(sample.min)).replace('{max}', String(sample.max)) : t.sampleMissing}</p>
        </>}
      </section>
      <section className="score-card">
        {!ready ? (
          <div className="metrics-lock">
            <span><ScanFace size={22} /></span>
            <div><p className="panel-eyebrow">{t.metricsLocked}</p><strong>{t.confirmFaceFirst}</strong><small>{t.confirmFaceFirstBody}</small></div>
          </div>
        ) : (
          <>
            <div className="score-card-top">
              <div>
                <p className="panel-eyebrow">{t.estimatedCoverage}</p>
                <div className={`assessment-pill ${interpretation[2]}`}><CircleCheck size={14} />{interpretation[0]}</div>
              </div>
              <ScoreRing value={metrics.percentage} locale={t.numberLocale} />
            </div>
            <p className="assessment-copy">{interpretation[1]}</p>
            <div className="pixel-summary">
              <span><i className="swatch covered" /><strong>{metrics.percentage.toLocaleString(t.numberLocale)}%</strong>{t.appearsCovered}</span>
              <span><i className="swatch gap" /><strong>{(metrics.total ? Math.round(metrics.gaps / metrics.total * 10000) / 100 : 0).toLocaleString(t.numberLocale)}%</strong>{t.noVisibleCoverage}</span>
            </div>
          </>
        )}
      </section>

      {ready && <section className="panel-section"><AreaMeasurements metrics={metrics} t={t} /></section>}

      <section className="panel-section">
        <div className="panel-heading"><h2>{t.zones}</h2><span>4</span></div>
        <ZoneBars metrics={metrics} t={t} />
      </section>

      <section className="panel-section controls-section">
        {mode === 'automatic' && <>
          <div className="control-title"><span><SlidersHorizontal size={17} />{t.sensitivity}</span><strong>{threshold}</strong></div>
          <input
            disabled={!ready}
            className="range-control sensitivity-range"
            type="range"
            min="25"
            max="75"
            value={sensitivity}
            onChange={(event) => onSensitivity(Number(event.target.value))}
            aria-label={t.sensitivity}
          />
          <div className="range-labels"><span>{t.sensitivityLow}</span><span>{t.sensitivityHigh}</span></div>

        </>}
        <div className="overlay-control">
          <div className="control-title"><span><Eye size={17} />{t.overlay}</span><strong>{overlayStrength}%</strong></div>
          <input
            disabled={!ready}
            className="range-control"
            type="range"
            min="30"
            max="85"
            value={overlayStrength}
            onChange={(event) => onOverlay(Number(event.target.value))}
            aria-label={t.overlay}
          />
        </div>
      </section>

      <div className="review-note"><Info size={17} /><span>{t.reviewOutline}</span></div>
      <button className="export-cta" onClick={onExport} disabled={!canExport}>{!ready ? t.confirmBoundaryToExport : !canExport ? t.sampleMissing : t.exportReport}<ArrowRight size={18} /></button>
    </aside>
  )
}

function ReportDrawer({
  open,
  onClose,
  metrics,
  threshold,
  sensitivity,
  photo,
  language,
  t,
  geometryMeta,
  mode,
  sample,
  sampleTolerance,
}: {
  open: boolean
  onClose: () => void
  metrics: CoverageMetrics
  threshold: number
  sensitivity: number
  photo: PhotoSource
  language: Language
  t: Dictionary
  mode: CoverageMode
  sample: CoverageSample | null
  sampleTolerance: number
  geometryMeta: GeometryReviewMeta | null
}) {
  const [participantId, setParticipantId] = useState('')
  const [toast, setToast] = useState('')
  const recordedAt = useMemo(() => new Date(), [open])
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const header = document.querySelector('.workspace-header')
    const grid = document.querySelector('.workspace-grid')
    header?.setAttribute('inert', '')
    grid?.setAttribute('inert', '')
    window.setTimeout(() => closeButtonRef.current?.focus(), 0)
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', listener)
    return () => {
      window.removeEventListener('keydown', listener)
      header?.removeAttribute('inert')
      grid?.removeAttribute('inert')
      previouslyFocused?.focus()
    }
  }, [open, onClose])

  if (!open) return null

  const report = createCoverageReport({
    imageName: photo.name,
    participantId,
    recordedAt: recordedAt.toISOString(),
    source: photo.isDemo ? 'simulated-demo' : 'local-image',
    metrics, mode, sample, sampleTolerance, threshold, sensitivity,
    faceGeometry: geometryMeta, language,
    analysisDimensions: geometryMeta ? { width: geometryMeta.analysisWidth, height: geometryMeta.analysisHeight } : null,
  })

  const download = (format: 'json' | 'csv' | 'txt') => {
    const content = formatCoverageReport(report, format, language)
    const mime = format === 'json' ? 'application/json' : format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8'
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = reportFilename(photo.name, format)
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setToast(t.reportDownloaded)
    window.setTimeout(() => setToast(''), 2200)
  }

  return (
    <div className="drawer-layer" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <aside className="report-drawer" role="dialog" aria-modal="true" aria-labelledby="report-title">
        <div className="drawer-handle" />
        <header className="drawer-header">
          <div><p className="section-eyebrow">Lume UV</p><h2 id="report-title">{t.reportTitle}</h2><p>{t.reportSubtitle}</p></div>
          <button ref={closeButtonRef} className="icon-button" onClick={onClose} aria-label={t.close}><X size={20} /></button>
        </header>
        <div className="report-score">
          <ScoreRing value={metrics.percentage} locale={t.numberLocale} small />
          <div><span>{t.estimatedCoverage}</span><strong>{metrics.percentage.toLocaleString(t.numberLocale)}%</strong><small>{photo.isDemo ? t.sourceSample : t.sourceUpload}</small></div>
        </div>
        <div className="meta-row image-name report-image-name"><span>{t.imageName}</span><strong>{photo.name}</strong></div>
        <AreaMeasurements metrics={metrics} t={t} />
        <ZoneBars metrics={metrics} t={t} detailed />
        <div className="report-meta">
          <label>{t.participantId}<input value={participantId} onChange={(event) => setParticipantId(event.target.value)} placeholder={t.participantPlaceholder} /></label>
          <div className="meta-row"><span>{t.recordedAt}</span><strong>{new Intl.DateTimeFormat(language === 'pt' ? 'pt-BR' : 'en-CA', { dateStyle: 'short', timeStyle: 'medium' }).format(recordedAt)}</strong></div>
          <div className="meta-row"><span>{t.sourceType}</span><strong>{photo.isDemo ? t.sourceSample : t.sourceUpload}</strong></div>
        </div>
        <div className="interpretation-box"><FlaskConical size={19} /><div><strong>{t.interpretation}</strong><p>{t.interpretationBody}</p></div></div>
        <div className="download-grid">
          <button className="download-text" onClick={() => download('txt')}><FileDown size={19} /><span><strong>TXT</strong><small>{t.downloadTxt}</small></span><Download size={16} /></button>
          <button onClick={() => download('json')}><FileDown size={19} /><span><strong>JSON</strong><small>{t.downloadJson}</small></span><Download size={16} /></button>
          <button onClick={() => download('csv')}><FileDown size={19} /><span><strong>CSV</strong><small>{t.downloadCsv}</small></span><Download size={16} /></button>
        </div>
        <div className="export-privacy"><LockKeyhole size={15} />{t.exportPrivacy}</div>
        {toast && <div className="toast" role="status"><Check size={16} />{toast}</div>}
      </aside>
    </div>
  )
}

interface WorkspaceProps {
  language: Language
  onLanguage: (language: Language) => void
  t: Dictionary
  photo: PhotoSource
  onBack: () => void
  onFailure: (failure: AppFailure) => void
}

function Workspace({ language, onLanguage, t, photo, onBack, onFailure }: WorkspaceProps) {
  const [view, setView] = useState<ViewMode>('coverage')
  const [tool, setTool] = useState<BrushTool>('covered')
  const [brushSize, setBrushSize] = useState(24)
  const [mode, setMode] = useState<CoverageMode>('manual')
  const [sampleTolerance, setSampleTolerance] = useState(12)
  const [sample, setSample] = useState<CoverageSample | null>(null)
  const [sensitivity, setSensitivity] = useState(58)
  const [overlayStrength, setOverlayStrength] = useState(58)
  const [metrics, setMetrics] = useState<CoverageMetrics>(emptyMetrics)
  const [threshold, setThreshold] = useState(0)
  const [reportOpen, setReportOpen] = useState(false)
  const [reviewReady, setReviewReady] = useState(false)
  const [geometryMeta, setGeometryMeta] = useState<GeometryReviewMeta | null>(null)

  const updateMetrics = useCallback((next: CoverageMetrics, nextThreshold: number, nextSample?: CoverageSample | null) => {
    setSample(nextSample ?? null)
    setMetrics(next)
    setThreshold(nextThreshold)
  }, [])

  const updateReviewState = useCallback((ready: boolean, meta: GeometryReviewMeta | null) => {
    setReviewReady(ready)
    setGeometryMeta(meta)
    if (!ready) {
      setMetrics(emptyMetrics)
      setThreshold(0)
      setReportOpen(false)
    }
  }, [])

  return (
    <div className="workspace-page">
      <header className="workspace-header">
        <div className="workspace-brand brand"><LogoMark compact /><span className="brand-name">Lume <strong>UV</strong></span></div>
        <div className="workspace-file">
          <button onClick={onBack} aria-label={t.back}><ArrowLeft size={18} /></button>
          <span><small>{t.analysis}</small><strong>{photo.isDemo ? (language === 'pt' ? 'amostra-uv-simulada.webp' : 'simulated-uv-sample.webp') : photo.name}</strong></span>
        </div>
        <div className="workspace-actions">
          <span className="local-chip"><LockKeyhole size={14} />{t.localBadge}</span>
          <LanguageToggle language={language} onChange={onLanguage} />
          <button className="outline-button" onClick={onBack}><ImagePlus size={16} />{t.replace}</button>
        </div>
      </header>
      <main className="workspace-grid">
        <AnalysisStage
          photo={photo}
          t={t}
          view={view}
          onView={setView}
          sensitivity={sensitivity}
          mode={mode}
          sampleTolerance={sampleTolerance}
          onMetrics={updateMetrics}
          overlayStrength={overlayStrength}
          tool={tool}
          onTool={setTool}
          brushSize={brushSize}
          onBrushSize={setBrushSize}
          onReviewState={updateReviewState}
          onFailure={onFailure}
        />
        <MetricsPanel
          metrics={metrics}
          t={t}
          sensitivity={sensitivity}
          onSensitivity={setSensitivity}
          mode={mode}
          onMode={(next) => {
            setMode(next)
            setTool(next === 'sample' ? 'sample' : 'covered')
            setView('coverage')
          }}
          sample={sample}
          sampleTolerance={sampleTolerance}
          onSampleTolerance={setSampleTolerance}
          overlayStrength={overlayStrength}
          onOverlay={setOverlayStrength}
          threshold={threshold}
          onExport={() => setReportOpen(true)}
          ready={reviewReady}
        />
      </main>
      <ReportDrawer
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        metrics={metrics}
        threshold={threshold}
        sensitivity={sensitivity}
        photo={photo}
        language={language}
        t={t}
        geometryMeta={geometryMeta}
        mode={mode}
        sample={sample}
        sampleTolerance={sampleTolerance}
      />
    </div>
  )
}

function PersistentErrorModal({
  failure,
  t,
  onChooseAnother,
}: {
  failure: AppFailure
  t: Dictionary
  onChooseAnother: () => void
}) {
  const [copied, setCopied] = useState(false)
  const actionRef = useRef<HTMLButtonElement>(null)
  const diagnostics = JSON.stringify({
    product: 'Lume UV',
    recordedAt: new Date().toISOString(),
    stage: failure.stage,
    message: failure.technicalMessage,
    ...failure.details,
  }, null, 2)

  useEffect(() => {
    actionRef.current?.focus()
  }, [])

  const copyDiagnostics = async () => {
    try {
      await navigator.clipboard.writeText(diagnostics)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="error-modal-backdrop" role="presentation">
      <section className="error-modal" role="alertdialog" aria-modal="true" aria-labelledby="error-modal-title" aria-describedby="error-modal-body">
        <div className="error-modal-icon"><CircleAlert size={25} /></div>
        <div className="error-modal-copy">
          <p className="section-eyebrow">{failure.stage}</p>
          <h2 id="error-modal-title">{t.errorDialogTitle}</h2>
          <p id="error-modal-body">{t.errorDialogBody}</p>
        </div>
        <details open>
          <summary>{t.errorDetails}</summary>
          <pre>{diagnostics}</pre>
        </details>
        <div className="error-modal-actions">
          <button type="button" onClick={copyDiagnostics}><Copy size={16} />{copied ? t.diagnosticsCopied : t.copyDiagnostics}</button>
          <button ref={actionRef} type="button" className="primary" onClick={onChooseAnother}><ImagePlus size={16} />{t.chooseAnotherImage}</button>
        </div>
      </section>
    </div>
  )
}

export default function App() {
  const [language, setLanguage] = useState<Language>(preferredLanguage)
  const [screen, setScreen] = useState<Screen>('home')
  const [photo, setPhoto] = useState<PhotoSource | null>(null)
  const [progressStep, setProgressStep] = useState(0)
  const [error, setError] = useState('')
  const [failure, setFailure] = useState<AppFailure | null>(null)
  const t = dictionaries[language]
  const reportFailure = useCallback((next: AppFailure) => setFailure(next), [])

  useEffect(() => {
    document.documentElement.lang = language === 'pt' ? 'pt-BR' : 'en'
    document.documentElement.translate = false
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language)
    } catch {
      // The selected language still works for this session when storage is blocked.
    }
  }, [language])

  useEffect(() => {
    const objectUrl = photo?.objectUrl
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [photo?.objectUrl])

  useEffect(() => {
    if (screen !== 'processing') return
    setProgressStep(0)
    const timerOne = window.setTimeout(() => setProgressStep(1), 620)
    const timerTwo = window.setTimeout(() => setProgressStep(2), 1260)
    const timerDone = window.setTimeout(() => setScreen('workspace'), 2050)
    return () => [timerOne, timerTwo, timerDone].forEach(window.clearTimeout)
  }, [screen, photo])

  const startDemo = () => {
    setError('')
    setFailure(null)
    setPhoto({ url: '/demo-uv.webp', name: language === 'pt' ? 'amostra-uv-simulada.webp' : 'simulated-uv-sample.webp', isDemo: true })
    setScreen('processing')
  }

  const selectFile = async (file: File) => {
    setFailure(null)
    if (!VALID_TYPES.includes(file.type) || file.size > MAX_FILE_SIZE) {
      setError(t.invalidFile)
      return
    }
    const objectUrl = URL.createObjectURL(file)
    try {
      const dimensions = await new Promise<{ width: number; height: number }>((resolve, reject) => {
        const probe = new Image()
        const timeout = window.setTimeout(() => {
          probe.src = ''
          reject(new Error('Image decode timed out after 12 seconds'))
        }, 12_000)
        const finish = () => {
          window.clearTimeout(timeout)
          probe.onload = null
          probe.onerror = null
        }
        probe.onload = () => {
          const width = probe.naturalWidth
          const height = probe.naturalHeight
          finish()
          if (!width || !height) reject(new Error('Decoded image has zero width or height'))
          else resolve({ width, height })
        }
        probe.onerror = () => {
          finish()
          reject(new Error('Browser image decoder rejected the file'))
        }
        probe.src = objectUrl
      })
      setError('')
      setPhoto({ url: objectUrl, objectUrl, name: file.name, isDemo: false, mimeType: file.type, size: file.size })
      setScreen('processing')
      console.info('Image decoded for analysis', { fileName: file.name, ...dimensions })
    } catch (cause) {
      URL.revokeObjectURL(objectUrl)
      setError(t.appError)
      reportFailure({
        stage: 'upload-decode',
        technicalMessage: cause instanceof Error ? cause.message : String(cause),
        details: {
          fileName: file.name,
          mimeType: file.type || 'unknown',
          fileSize: file.size,
          lastModified: file.lastModified,
          userAgent: navigator.userAgent,
        },
      })
    }
  }

  const backHome = () => {
    setScreen('home')
    setProgressStep(0)
  }

  const chooseAnotherImage = () => {
    setFailure(null)
    setPhoto(null)
    setScreen('home')
    setProgressStep(0)
  }

  const content = screen === 'processing' && photo
    ? <ProcessingScreen photo={photo} t={t} onCancel={backHome} progressStep={progressStep} />
    : screen === 'workspace' && photo
      ? <Workspace language={language} onLanguage={setLanguage} t={t} photo={photo} onBack={backHome} onFailure={reportFailure} />
      : <Home language={language} onLanguage={setLanguage} t={t} onDemo={startDemo} onFile={selectFile} error={error} />

  return (
    <>
      {content}
      {failure && <PersistentErrorModal failure={failure} t={t} onChooseAnother={chooseAnotherImage} />}
    </>
  )
}
