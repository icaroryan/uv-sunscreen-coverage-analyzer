export interface NormalizedPoint {
  x: number
  y: number
  z?: number
  /** Reviewer-promoted dense knot. Coordinates are unchanged until it is dragged. */
  reviewControl?: true
  /** Keep a corner sharp if rounding the trace would cross its edges. */
  corner?: true
}

export type ContourKey =
  | 'faceOval'
  | 'leftEye'
  | 'rightEye'
  | 'lips'
  | 'leftEyebrow'
  | 'rightEyebrow'
  | 'leftNostril'
  | 'rightNostril'
export type EditableContourKey = ContourKey | `custom:${string}`
export type GeometrySource = 'mediapipe' | 'manual'
export type DetectionPass = 'raw' | 'contrast' | 'manual'

export interface CustomExclusion {
  id: string
  points: NormalizedPoint[]
}

export interface FaceGeometry {
  source: GeometrySource
  pass: DetectionPass
  faceOval: NormalizedPoint[]
  leftEye: NormalizedPoint[]
  rightEye: NormalizedPoint[]
  lips: NormalizedPoint[]
  leftEyebrow: NormalizedPoint[]
  rightEyebrow: NormalizedPoint[]
  leftNostril: NormalizedPoint[]
  rightNostril: NormalizedPoint[]
  customExclusions: CustomExclusion[]
  anchors: {
    centerX: number
    browY: number
    mouthY: number
    noseHalfWidth: number
  }
  quality: {
    score: number
    issues: Array<'cropped' | 'small' | 'large' | 'roll' | 'yaw' | 'invalid'>
    autoAcceptable: boolean
  }
}

export interface FaceMasks {
  structuralMask: Uint8Array
  zoneMap: Uint8Array
  exclusionMap: Uint8Array
}

export const SMOOTH_CONTOUR_SUBDIVISIONS = 6
export const SMOOTH_CONTOUR_TENSION = 0.25
export const BUILT_IN_CONTOURS: ContourKey[] = [
  'faceOval',
  'leftEye',
  'rightEye',
  'lips',
  'leftEyebrow',
  'rightEyebrow',
  'leftNostril',
  'rightNostril',
]

export function editableContourKeys(geometry: FaceGeometry): EditableContourKey[] {
  return [
    ...BUILT_IN_CONTOURS,
    ...geometry.customExclusions.map((exclusion) => `custom:${exclusion.id}` as const),
  ]
}

export function contourPoints(geometry: FaceGeometry, contour: EditableContourKey) {
  if (!contour.startsWith('custom:')) return geometry[contour as ContourKey]
  const id = contour.slice('custom:'.length)
  return geometry.customExclusions.find((exclusion) => exclusion.id === id)?.points ?? []
}

export function sampleSmoothContour(
  points: NormalizedPoint[],
  subdivisions = SMOOTH_CONTOUR_SUBDIVISIONS,
  tension = SMOOTH_CONTOUR_TENSION,
) {
  if (points.length < 3 || points.every((point) => point.corner)) {
    return points.map((point) => ({ ...point }))
  }
  const steps = Math.max(1, Math.floor(subdivisions))
  const tangentScale = (1 - Math.max(0, Math.min(1, tension))) / 2
  const sampled: NormalizedPoint[] = []

  for (let index = 0; index < points.length; index += 1) {
    const p0 = points[(index - 1 + points.length) % points.length]
    const p1 = points[index]
    const p2 = points[(index + 1) % points.length]
    const p3 = points[(index + 2) % points.length]
    const scale1 = p1.corner ? 0 : tangentScale
    const scale2 = p2.corner ? 0 : tangentScale
    const tangent1 = { x: (p2.x - p0.x) * scale1, y: (p2.y - p0.y) * scale1 }
    const tangent2 = { x: (p3.x - p1.x) * scale2, y: (p3.y - p1.y) * scale2 }

    for (let step = 0; step < steps; step += 1) {
      const t = step / steps
      const t2 = t * t
      const t3 = t2 * t
      const h00 = 2 * t3 - 3 * t2 + 1
      const h10 = t3 - 2 * t2 + t
      const h01 = -2 * t3 + 3 * t2
      const h11 = t3 - t2
      sampled.push({
        x: h00 * p1.x + h10 * tangent1.x + h01 * p2.x + h11 * tangent2.x,
        y: h00 * p1.y + h10 * tangent1.y + h01 * p2.y + h11 * tangent2.y,
        ...(p1.z === undefined && p2.z === undefined
          ? {}
          : { z: (p1.z ?? 0) + ((p2.z ?? p1.z ?? 0) - (p1.z ?? 0)) * t }),
      })
    }
  }
  return sampled
}

export function polygonArea(points: NormalizedPoint[]) {
  return Math.abs(signedPolygonArea(points))
}

function signedPolygonArea(points: NormalizedPoint[]) {
  let area = 0
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index]
    const next = points[(index + 1) % points.length]
    area += current.x * next.y - next.x * current.y
  }
  return area / 2
}

export function polygonBounds(points: NormalizedPoint[]) {
  return points.reduce(
    (bounds, point) => ({
      minX: Math.min(bounds.minX, point.x),
      maxX: Math.max(bounds.maxX, point.x),
      minY: Math.min(bounds.minY, point.y),
      maxY: Math.max(bounds.maxY, point.y),
    }),
    { minX: 1, maxX: 0, minY: 1, maxY: 0 },
  )
}

export function pointInPolygon(x: number, y: number, points: NormalizedPoint[]) {
  let inside = false
  for (let current = 0, previous = points.length - 1; current < points.length; previous = current, current += 1) {
    const a = points[current]
    const b = points[previous]
    const crosses = (a.y > y) !== (b.y > y)
      && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y || Number.EPSILON) + a.x
    if (crosses) inside = !inside
  }
  return inside
}

export function validateGeometry(
  geometry: Omit<FaceGeometry, 'quality'>,
  landmarks?: NormalizedPoint[],
): FaceGeometry['quality'] {
  const bounds = polygonBounds(geometry.faceOval)
  const width = bounds.maxX - bounds.minX
  const height = bounds.maxY - bounds.minY
  const area = polygonArea(geometry.faceOval)
  const issues: FaceGeometry['quality']['issues'] = []

  const everyPoint = [
    geometry.faceOval,
    geometry.leftEye,
    geometry.rightEye,
    geometry.lips,
    geometry.leftEyebrow,
    geometry.rightEyebrow,
    geometry.leftNostril,
    geometry.rightNostril,
    ...geometry.customExclusions.map((exclusion) => exclusion.points),
  ].flat()
  if (everyPoint.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) issues.push('invalid')
  if (bounds.minX < 0.008 || bounds.maxX > 0.992 || bounds.minY < 0.008 || bounds.maxY > 0.992) issues.push('cropped')
  if (width < 0.16 || height < 0.2 || area < 0.025) issues.push('small')
  if (width > 0.94 || height > 0.98 || area > 0.74) issues.push('large')

  if (landmarks?.[33] && landmarks[263]) {
    const eyeA = landmarks[33]
    const eyeB = landmarks[263]
    const roll = Math.abs(Math.atan2(eyeB.y - eyeA.y, eyeB.x - eyeA.x) * 180 / Math.PI)
    if (roll > 22) issues.push('roll')
    const eyeSpan = Math.max(0.001, Math.abs(eyeB.x - eyeA.x))
    const eyeMidX = (eyeA.x + eyeB.x) / 2
    const yawOffset = Math.abs((landmarks[1]?.x ?? eyeMidX) - eyeMidX) / eyeSpan
    if (yawOffset > 0.32) issues.push('yaw')
  }

  return qualityFromIssues(issues)
}

export function createFaceMasks(geometry: FaceGeometry, width: number, height: number): FaceMasks {
  const structuralMask = new Uint8Array(width * height)
  const exclusionMap = new Uint8Array(width * height)
  const zoneMap = new Uint8Array(width * height)
  const faceOval = sampleSmoothContour(geometry.faceOval)
  const leftEye = sampleSmoothContour(geometry.leftEye)
  const rightEye = sampleSmoothContour(geometry.rightEye)
  const lips = sampleSmoothContour(geometry.lips)
  const exclusions = [
    leftEye,
    rightEye,
    lips,
    sampleSmoothContour(geometry.leftEyebrow),
    sampleSmoothContour(geometry.rightEyebrow),
    sampleSmoothContour(geometry.leftNostril),
    sampleSmoothContour(geometry.rightNostril),
    ...geometry.customExclusions.map((exclusion) => sampleSmoothContour(exclusion.points)),
  ]
  const bounds = polygonBounds(faceOval)
  const minX = Math.max(0, Math.floor(bounds.minX * width))
  const maxX = Math.min(width - 1, Math.ceil(bounds.maxX * width))
  const minY = Math.max(0, Math.floor(bounds.minY * height))
  const maxY = Math.min(height - 1, Math.ceil(bounds.maxY * height))

  for (let y = minY; y <= maxY; y += 1) {
    const ny = (y + 0.5) / height
    for (const [startX, endX] of scanlineSpans(faceOval, ny, width, minX, maxX)) {
      for (let x = startX; x <= endX; x += 1) {
        const nx = (x + 0.5) / width
        const index = y * width + x
        structuralMask[index] = 1
        if (ny < geometry.anchors.browY) {
          zoneMap[index] = 0
        } else if (
          Math.abs(nx - geometry.anchors.centerX) < geometry.anchors.noseHalfWidth
          && ny < geometry.anchors.mouthY
        ) {
          zoneMap[index] = 1
        } else {
          zoneMap[index] = nx < geometry.anchors.centerX ? 2 : 3
        }
      }
    }
    for (const [featureIndex, feature] of exclusions.entries()) {
      for (const [startX, endX] of scanlineSpans(feature, ny, width, minX, maxX)) {
        for (let x = startX; x <= endX; x += 1) {
          const index = y * width + x
          if (structuralMask[index] === 1) {
            structuralMask[index] = 3
            exclusionMap[index] = featureIndex < 2 ? 1 : featureIndex === 2 ? 2 : 3
            zoneMap[index] = 0
          }
        }
      }
    }
  }
  return { structuralMask, zoneMap, exclusionMap }
}

function scanlineSpans(
  polygon: NormalizedPoint[],
  y: number,
  width: number,
  minimumX: number,
  maximumX: number,
) {
  const intersections: number[] = []
  for (let current = 0, previous = polygon.length - 1; current < polygon.length; previous = current, current += 1) {
    const a = polygon[current]
    const b = polygon[previous]
    if ((a.y > y) === (b.y > y)) continue
    intersections.push(((b.x - a.x) * (y - a.y)) / (b.y - a.y || Number.EPSILON) + a.x)
  }
  intersections.sort((a, b) => a - b)
  const spans: Array<[number, number]> = []
  for (let index = 0; index + 1 < intersections.length; index += 2) {
    const start = Math.max(minimumX, Math.ceil(intersections[index] * width - 0.5))
    const end = Math.min(maximumX, Math.ceil(intersections[index + 1] * width - 0.5) - 1)
    if (end >= start) spans.push([start, end])
  }
  return spans
}

export function createManualGeometry(): FaceGeometry {
  const ellipse = (cx: number, cy: number, rx: number, ry: number, count: number) => Array.from(
    { length: count },
    (_, index) => {
      const angle = -Math.PI / 2 + (index / count) * Math.PI * 2
      return { x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry }
    },
  )
  const draft = {
    source: 'manual' as const,
    pass: 'manual' as const,
    faceOval: ellipse(0.5, 0.5, 0.31, 0.39, 36),
    leftEye: ellipse(0.4, 0.45, 0.075, 0.026, 16),
    rightEye: ellipse(0.6, 0.45, 0.075, 0.026, 16),
    lips: ellipse(0.5, 0.68, 0.09, 0.026, 20),
    leftEyebrow: ellipse(0.4, 0.39, 0.082, 0.018, 12),
    rightEyebrow: ellipse(0.6, 0.39, 0.082, 0.018, 12),
    leftNostril: ellipse(0.466, 0.575, 0.018, 0.009, 10),
    rightNostril: ellipse(0.534, 0.575, 0.018, 0.009, 10),
    customExclusions: [],
    anchors: { centerX: 0.5, browY: 0.4, mouthY: 0.66, noseHalfWidth: 0.075 },
  }
  return { ...draft, quality: validateGeometry(draft) }
}

export function contourAnchorStep(contour: EditableContourKey) {
  if (contour.startsWith('custom:')) return 1
  return contour === 'faceOval' ? 3 : 4
}

export function contourControlIndices(points: NormalizedPoint[], contour: EditableContourKey) {
  const anchorStep = contourAnchorStep(contour)
  return points.flatMap((point, index) => (
    index % anchorStep === 0 || point.reviewControl ? [index] : []
  ))
}

export function isContourControlPoint(points: NormalizedPoint[], contour: EditableContourKey, pointIndex: number) {
  return pointIndex >= 0
    && pointIndex < points.length
    && (pointIndex % contourAnchorStep(contour) === 0 || Boolean(points[pointIndex].reviewControl))
}

export function promoteContourHandle(
  geometry: FaceGeometry,
  contour: EditableContourKey,
  pointIndex: number,
) {
  const next = cloneFaceGeometry(geometry)
  const points = contourPoints(next, contour)
  if (!points.length || pointIndex < 0 || pointIndex >= points.length) return next
  if (isContourControlPoint(points, contour, pointIndex)) return next
  points[pointIndex] = { ...points[pointIndex], reviewControl: true }
  return next
}

export function demoteContourHandle(
  geometry: FaceGeometry,
  contour: EditableContourKey,
  pointIndex: number,
) {
  const next = cloneFaceGeometry(geometry)
  const points = contourPoints(next, contour)
  if (!points.length || pointIndex < 0 || pointIndex >= points.length) return next
  if (!points[pointIndex].reviewControl) return next
  const { reviewControl: _reviewControl, ...point } = points[pointIndex]
  points[pointIndex] = point
  return next
}

export function addCustomExclusion(
  geometry: FaceGeometry,
  id: string,
  sourcePoints: NormalizedPoint[],
) {
  const trace = simplifyDraftContour(sourcePoints).map((point) => ({
    ...point,
    x: Math.max(0.002, Math.min(0.998, point.x)),
    y: Math.max(0.002, Math.min(0.998, point.y)),
    reviewControl: true as const,
  }))
  const points = resolveClosedTrace(trace, 0.000002)
  if (!points || geometry.customExclusions.some((exclusion) => exclusion.id === id)
    || !overlapsFace(geometry, points)) return geometry
  return { ...geometry, customExclusions: [...geometry.customExclusions, { id, points }] }
}

export function replaceTracedContour(
  geometry: FaceGeometry,
  contour: EditableContourKey,
  trace: NormalizedPoint[],
  width: number,
  height: number,
): FaceGeometry | null {
  const points = prepareTrace(trace, width, height, contour === 'faceOval' ? 2 : 0.75, contour === 'faceOval' ? 36 : 4)
  if (!points) return null
  if (contour.startsWith('custom:') && (!contourPoints(geometry, contour).length || !overlapsFace(geometry, points))) return null

  // The old detection may be far from the image features. A redraw can be made in any order.
  const next = geometryWithContour(geometry, contour, points)
  if (contour === 'leftEyebrow' || contour === 'rightEyebrow') {
    const brows = [next.leftEyebrow, next.rightEyebrow].filter((brow) => brow.length).map(averagePoint)
    next.anchors.browY = averagePoint(brows).y + 0.01
  } else if ((contour === 'leftNostril' || contour === 'rightNostril') && next.leftNostril.length && next.rightNostril.length) {
    const left = averagePoint(next.leftNostril)
    const right = averagePoint(next.rightNostril)
    next.anchors.centerX = (left.x + right.x) / 2
    next.anchors.noseHalfWidth = Math.max(0.035, Math.abs(left.x - right.x) * 0.58)
  } else if (contour === 'lips') {
    const eyeSpan = next.leftEye.length && next.rightEye.length
      ? Math.abs(averagePoint(next.leftEye).x - averagePoint(next.rightEye).x)
      : 0
    next.anchors.mouthY = polygonBounds(points).maxY + eyeSpan * 0.09
  }
  return next
}

export function addTracedExclusion(geometry: FaceGeometry, trace: NormalizedPoint[], width: number, height: number): FaceGeometry | null {
  const points = prepareTrace(trace, width, height, 2, 36)
  if (!points || !overlapsFace(geometry, points)) return null
  let index = 1
  while (geometry.customExclusions.some((exclusion) => exclusion.id === `drawn-${index}`)) index += 1
  return { ...geometry, customExclusions: [...geometry.customExclusions, { id: `drawn-${index}`, points }] }
}

function prepareTrace(trace: NormalizedPoint[], width: number, height: number, tolerance: number, minArea: number) {
  if (trace.length < 3) return null
  const pixels = trace.map(({ x, y }) => ({ x: x * width, y: y * height }))
  const first = pixels[0]
  while (pixels.length > 3) {
    const last = pixels[pixels.length - 1]
    if (Math.hypot(last.x - first.x, last.y - first.y) > tolerance * 2) break
    pixels.pop()
  }
  const points = simplifyTrace(pixels, tolerance).map(({ x, y }) => ({
    x: x / width,
    y: y / height,
  }))
  const resolved = resolveClosedTrace(points, minArea / (width * height))
  return resolved?.map((point, index, knots) => ({
    ...point,
    // Leave enough handles for local adjustment without covering the whole photo with them.
    ...(knots.length < 12 || index % 2 === 0 ? { reviewControl: true as const } : {}),
  })) ?? null
}

function resolveClosedTrace(trace: NormalizedPoint[], minArea: number): NormalizedPoint[] | null {
  const seen = new Set<string>()
  const points = trace.filter(({ x, y }) => {
    const key = `${x},${y}`
    if (seen.has(key)) return false
    seen.add(key)
    return Number.isFinite(x) && Number.isFinite(y)
  })
  if (points.length < 3) return null
  let crossing = findCrossing(points)
  // Reconnect each crossing by reversing the intervening arc. This preserves
  // the traced points and shortens the perimeter on each pass.
  for (let pass = 0; crossing && pass < points.length * 2; pass += 1) {
    const [first, second] = crossing
    const arc = points.slice(first + 1, second + 1).reverse()
    points.splice(first + 1, arc.length, ...arc)
    crossing = findCrossing(points)
  }
  if (crossing || polygonArea(points) === 0) return null
  const curve = sampleSmoothContour(points)
  if (polygonArea(curve) >= minArea && !hasSelfIntersection(curve)) return points
  return polygonArea(points) >= minArea ? points.map((point) => ({ ...point, corner: true })) : null
}

function overlapsFace(geometry: FaceGeometry, points: NormalizedPoint[]) {
  const face = sampleSmoothContour(geometry.faceOval)
  const exclusion = sampleSmoothContour(points)
  return exclusion.some(({ x, y }) => pointInPolygon(x, y, face))
    || face.some(({ x, y }) => pointInPolygon(x, y, exclusion))
    || exclusion.some((a, index) => face.some((c, edge) => (
      segmentsIntersect(a, exclusion[(index + 1) % exclusion.length], c, face[(edge + 1) % face.length])
    )))
}

function simplifyTrace(points: NormalizedPoint[], tolerance: number) {
  const retained = new Set([0, points.length - 1])
  const segments = [[0, points.length - 1]]
  while (segments.length) {
    const [start, end] = segments.pop()!
    const a = points[start]
    const b = points[end]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const lengthSquared = dx * dx + dy * dy
    let furthest = start
    let maxDistance = tolerance * tolerance
    for (let index = start + 1; index < end; index += 1) {
      const { x, y } = points[index]
      const projection = lengthSquared ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared)) : 0
      const distance = (x - a.x - projection * dx) ** 2 + (y - a.y - projection * dy) ** 2
      if (distance > maxDistance) {
        maxDistance = distance
        furthest = index
      }
    }
    if (furthest !== start) {
      retained.add(furthest)
      segments.push([start, furthest], [furthest, end])
    }
  }
  return points.filter((_, index) => retained.has(index))
}

export function insertContourPoint(
  geometry: FaceGeometry,
  contour: EditableContourKey,
  target: Pick<NormalizedPoint, 'x' | 'y'>,
  imageAspect = 1,
) {
  const points = contourPoints(geometry, contour)
  if (points.length < 3) return cloneFaceGeometry(geometry)
  const aspect = Math.max(0.1, imageAspect)
  let closestIndex = 0
  let closestPoint = { x: target.x, y: target.y }
  let closestDistance = Number.POSITIVE_INFINITY
  for (let index = 0; index < points.length; index += 1) {
    const start = points[index]
    const end = points[(index + 1) % points.length]
    const segmentX = (end.x - start.x) * aspect
    const segmentY = end.y - start.y
    const targetX = (target.x - start.x) * aspect
    const targetY = target.y - start.y
    const lengthSquared = segmentX ** 2 + segmentY ** 2
    const amount = lengthSquared
      ? Math.max(0, Math.min(1, (targetX * segmentX + targetY * segmentY) / lengthSquared))
      : 0
    const projected = { x: start.x + (end.x - start.x) * amount, y: start.y + (end.y - start.y) * amount }
    const distance = ((projected.x - target.x) * aspect) ** 2 + (projected.y - target.y) ** 2
    if (distance < closestDistance) {
      closestDistance = distance
      closestIndex = index
      closestPoint = projected
    }
  }
  const candidate = points.map((point) => ({ ...point }))
  candidate.splice(closestIndex + 1, 0, { ...closestPoint, reviewControl: true })
  if (!isTopologicallySafeContour(geometry, contour, candidate, points)) return cloneFaceGeometry(geometry)
  return geometryWithContour(geometry, contour, candidate)
}

export function removeContour(geometry: FaceGeometry, contour: EditableContourKey) {
  if (contour.startsWith('custom:')) {
    const id = contour.slice('custom:'.length)
    return { ...geometry, customExclusions: geometry.customExclusions.filter((exclusion) => exclusion.id !== id) }
  }
  return geometryWithContour(geometry, contour, [])
}

function simplifyDraftContour(points: NormalizedPoint[]) {
  if (points.length <= 18) return points.map((point) => ({ ...point }))
  const step = Math.ceil(points.length / 18)
  return points.filter((_, index) => index % step === 0).map((point) => ({ ...point }))
}

/**
 * Finds the dense contour knot that belongs to the visible-control arc nearest
 * the requested position. Promoting it never changes the sampled curve.
 */
export function nearestPromotableContourPoint(
  points: NormalizedPoint[],
  contour: EditableContourKey,
  target: Pick<NormalizedPoint, 'x' | 'y'>,
  imageAspect = 1,
) {
  if (points.length < 3 || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return null
  const aspect = Math.max(0.1, imageAspect)
  const sampled = sampleSmoothContour(points)
  let closestSampleSegment = 0
  let closestDistance = Number.POSITIVE_INFINITY

  for (let index = 0; index < sampled.length; index += 1) {
    const start = sampled[index]
    const end = sampled[(index + 1) % sampled.length]
    const segmentX = (end.x - start.x) * aspect
    const segmentY = end.y - start.y
    const targetX = (target.x - start.x) * aspect
    const targetY = target.y - start.y
    const lengthSquared = segmentX ** 2 + segmentY ** 2
    const amount = lengthSquared
      ? Math.max(0, Math.min(1, (targetX * segmentX + targetY * segmentY) / lengthSquared))
      : 0
    const deltaX = targetX - segmentX * amount
    const deltaY = targetY - segmentY * amount
    const distance = deltaX ** 2 + deltaY ** 2
    if (distance < closestDistance) {
      closestDistance = distance
      closestSampleSegment = index
    }
  }

  const rawSegmentStart = Math.floor(closestSampleSegment / SMOOTH_CONTOUR_SUBDIVISIONS) % points.length
  const controls = contourControlIndices(points, contour)
  if (controls.length < 2) return null
  const previousControl = [...controls].reverse().find((index) => index <= rawSegmentStart) ?? controls[controls.length - 1]
  const nextControl = controls.find((index) => index > rawSegmentStart) ?? controls[0]
  const candidates = cyclicSpanIndexes(previousControl, nextControl, points.length)
    .slice(1, -1)
    .filter((index) => !isContourControlPoint(points, contour, index))
  if (!candidates.length) return null

  return candidates.reduce((best, index) => {
    const point = points[index]
    const bestPoint = points[best]
    const distance = ((point.x - target.x) * aspect) ** 2 + (point.y - target.y) ** 2
    const bestDistance = ((bestPoint.x - target.x) * aspect) ** 2 + (bestPoint.y - target.y) ** 2
    return distance < bestDistance ? index : best
  }, candidates[0])
}

export function moveContourHandle(
  geometry: FaceGeometry,
  contour: EditableContourKey,
  pointIndex: number,
  deltaX: number,
  deltaY: number,
  options: { imageAspect?: number } = {},
) {
  const sourcePoints = contourPoints(geometry, contour)
  if (!sourcePoints.length || pointIndex < 0 || pointIndex >= sourcePoints.length) return cloneFaceGeometry(geometry)
  const controlIndices = contourControlIndices(sourcePoints, contour)
  const selectedControl = controlIndices.indexOf(pointIndex)
  if (selectedControl < 0 || controlIndices.length < 3) return cloneFaceGeometry(geometry)
  const aspect = Math.max(0.1, options.imageAspect ?? 1)
  const isotropic = toIsotropic(sourcePoints, aspect)
  const drag = { x: deltaX, y: deltaY }
  const target = sourcePoints.map((point) => ({ ...point }))
  const previousAnchor = controlIndices[(selectedControl - 1 + controlIndices.length) % controlIndices.length]
  const nextAnchor = controlIndices[(selectedControl + 1) % controlIndices.length]

  const warpSpan = (startIndex: number, endIndex: number, reverse: boolean) => {
    const indexes = cyclicSpanIndexes(startIndex, endIndex, sourcePoints.length)
    const positions = new Array<number>(indexes.length).fill(0)
    for (let index = 1; index < indexes.length; index += 1) {
      const previous = isotropic[indexes[index - 1]]
      const current = isotropic[indexes[index]]
      positions[index] = positions[index - 1] + Math.hypot(current.x - previous.x, current.y - previous.y)
    }
    const total = Math.max(Number.EPSILON, positions[positions.length - 1])
    indexes.forEach((sourceIndex, index) => {
      const progress = positions[index] / total
      const weight = reverse ? 1 - quinticSmoothStep(progress) : quinticSmoothStep(progress)
      target[sourceIndex] = {
        ...sourcePoints[sourceIndex],
        x: sourcePoints[sourceIndex].x + drag.x * weight,
        y: sourcePoints[sourceIndex].y + drag.y * weight,
      }
    })
  }

  warpSpan(previousAnchor, pointIndex, false)
  warpSpan(pointIndex, nextAnchor, true)

  return safeContourEdit(geometry, contour, target, aspect)
}

export function smoothFaceBoundary(geometry: FaceGeometry, strength = 0.9, imageAspect = 1) {
  if (strength <= 0) return cloneFaceGeometry(geometry)
  const points = geometry.faceOval
  const aspect = Math.max(0.1, imageAspect)
  const isotropic = toIsotropic(points, aspect)
  const originalArea = polygonArea(isotropic)
  const originalCenter = averagePoint(isotropic)
  const laplacianPass = (source: NormalizedPoint[], factor: number) => source.map((point, index) => {
    const previous = source[(index - 1 + source.length) % source.length]
    const next = source[(index + 1) % source.length]
    return {
      ...point,
      x: point.x + (((previous.x + next.x) / 2) - point.x) * factor,
      y: point.y + (((previous.y + next.y) / 2) - point.y) * factor,
    }
  })
  const forward = laplacianPass(isotropic, 0.5 * Math.min(1, strength))
  const smoothed = laplacianPass(forward, -0.53 * Math.min(1, strength))
  const smoothedCenter = averagePoint(smoothed)
  const smoothedArea = Math.max(Number.EPSILON, polygonArea(smoothed))
  const areaScale = Math.sqrt(originalArea / smoothedArea)
  const preserved = smoothed.map((point) => ({
    ...point,
    x: originalCenter.x + (point.x - smoothedCenter.x) * areaScale,
    y: originalCenter.y + (point.y - smoothedCenter.y) * areaScale,
  }))
  return safeContourEdit(geometry, 'faceOval', fromIsotropic(preserved, aspect), aspect)
}

export function scaleFaceBoundary(geometry: FaceGeometry, scaleDelta = 0.025, imageAspect = 1) {
  if (!scaleDelta) return cloneFaceGeometry(geometry)
  const points = geometry.faceOval
  const aspect = Math.max(0.1, imageAspect)
  const isotropic = toIsotropic(points, aspect)
  const center = polygonCentroid(isotropic)
  const factor = 1 + scaleDelta
  const scaled = isotropic.map((point) => ({
    ...point,
    x: center.x + (point.x - center.x) * factor,
    y: center.y + (point.y - center.y) * factor,
  }))
  return safeContourEdit(geometry, 'faceOval', fromIsotropic(scaled, aspect), aspect)
}

export function extendForehead(geometry: FaceGeometry, strength = 0.05, imageAspect = 1) {
  if (strength <= 0 || geometry.faceOval.length < 3) return cloneFaceGeometry(geometry)
  const points = geometry.faceOval
  const aspect = Math.max(0.1, imageAspect)
  const isotropic = toIsotropic(points, aspect)
  const bounds = polygonBounds(points)
  const faceHeight = bounds.maxY - bounds.minY
  const topIndex = points.reduce((best, point, index) => {
    const score = point.y + Math.abs(point.x - geometry.anchors.centerX) * 0.12
    const bestScore = points[best].y + Math.abs(points[best].x - geometry.anchors.centerX) * 0.12
    return score < bestScore ? index : best
  }, 0)
  const arc = circularArcGeometry(isotropic, topIndex)
  const support = arc.perimeter * 0.28
  const frames = isotropic.map((_, index) => localFrame(isotropic, index))
  const extended = isotropic.map((point, index) => {
    const weight = compactSmoothKernel(arc.distance[index] / Math.max(support, Number.EPSILON))
    return {
      ...point,
      x: point.x + frames[index].normal.x * faceHeight * strength * weight,
      y: point.y + frames[index].normal.y * faceHeight * strength * weight,
    }
  })
  return safeContourEdit(geometry, 'faceOval', fromIsotropic(extended, aspect), aspect)
}

function toIsotropic(points: NormalizedPoint[], imageAspect: number) {
  return points.map((point) => ({ ...point, x: point.x * imageAspect }))
}

function fromIsotropic(points: NormalizedPoint[], imageAspect: number) {
  return points.map((point) => ({ ...point, x: point.x / imageAspect }))
}

function quinticSmoothStep(value: number) {
  const unit = Math.max(0, Math.min(1, value))
  return 6 * unit ** 5 - 15 * unit ** 4 + 10 * unit ** 3
}

function cyclicSpanIndexes(startIndex: number, endIndex: number, pointCount: number) {
  const indexes = [startIndex]
  let current = startIndex
  while (current !== endIndex && indexes.length <= pointCount) {
    current = (current + 1) % pointCount
    indexes.push(current)
  }
  return indexes
}

function compactSmoothKernel(value: number) {
  if (value >= 1) return 0
  const unit = Math.max(0, value)
  return 1 - 10 * unit ** 3 + 15 * unit ** 4 - 6 * unit ** 5
}

function circularArcGeometry(points: NormalizedPoint[], centerIndex: number) {
  const prefix = new Array<number>(points.length).fill(0)
  for (let index = 1; index < points.length; index += 1) {
    prefix[index] = prefix[index - 1] + Math.hypot(
      points[index].x - points[index - 1].x,
      points[index].y - points[index - 1].y,
    )
  }
  const perimeter = prefix[points.length - 1] + Math.hypot(
    points[0].x - points[points.length - 1].x,
    points[0].y - points[points.length - 1].y,
  )
  return {
    perimeter,
    distance: prefix.map((position) => {
      const direct = Math.abs(position - prefix[centerIndex])
      return Math.min(direct, perimeter - direct)
    }),
  }
}

function localFrame(points: NormalizedPoint[], index: number) {
  const previous = points[(index - 1 + points.length) % points.length]
  const next = points[(index + 1) % points.length]
  const length = Math.max(Number.EPSILON, Math.hypot(next.x - previous.x, next.y - previous.y))
  const tangent = { x: (next.x - previous.x) / length, y: (next.y - previous.y) / length }
  const winding = Math.sign(signedPolygonArea(points)) || 1
  const normal = winding > 0
    ? { x: tangent.y, y: -tangent.x }
    : { x: -tangent.y, y: tangent.x }
  return { tangent, normal }
}

function polygonCentroid(points: NormalizedPoint[]) {
  const signedArea = signedPolygonArea(points)
  if (Math.abs(signedArea) < Number.EPSILON) return averagePoint(points)
  let x = 0
  let y = 0
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index]
    const next = points[(index + 1) % points.length]
    const cross = current.x * next.y - next.x * current.y
    x += (current.x + next.x) * cross
    y += (current.y + next.y) * cross
  }
  const divisor = 6 * signedArea
  return { x: x / divisor, y: y / divisor }
}

function safeContourEdit(
  geometry: FaceGeometry,
  contour: EditableContourKey,
  target: NormalizedPoint[],
  imageAspect: number,
) {
  const source = contourPoints(geometry, contour)
  if (source.length !== target.length) return cloneFaceGeometry(geometry)
  const originalWinding = Math.sign(signedPolygonArea(source))
  const candidateAt = (amount: number) => source.map((point, index) => ({
    ...point,
    x: point.x + (target[index].x - point.x) * amount,
    y: point.y + (target[index].y - point.y) * amount,
  }))
  const isSafe = (candidate: NormalizedPoint[]) => isSafeContourReplacement(
    geometry,
    contour,
    candidate,
    originalWinding,
    imageAspect,
  )

  if (isSafe(target)) return geometryWithContour(geometry, contour, target)

  let safeAmount = 0
  let unsafeAmount = 1
  for (let step = 0; step < 12; step += 1) {
    const amount = (safeAmount + unsafeAmount) / 2
    if (isSafe(candidateAt(amount))) safeAmount = amount
    else unsafeAmount = amount
  }
  if (safeAmount < 0.004) return cloneFaceGeometry(geometry)
  return geometryWithContour(geometry, contour, candidateAt(safeAmount))
}

export function cloneFaceGeometry(geometry: FaceGeometry): FaceGeometry {
  return {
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
  }
}

function averagePoint(points: NormalizedPoint[]) {
  return points.reduce(
    (sum, point) => ({ x: sum.x + point.x / points.length, y: sum.y + point.y / points.length }),
    { x: 0, y: 0 },
  )
}

function geometryWithContour(geometry: FaceGeometry, contour: EditableContourKey, points: NormalizedPoint[]) {
  const next = cloneFaceGeometry(geometry)
  if (contour.startsWith('custom:')) {
    const id = contour.slice('custom:'.length)
    const exclusion = next.customExclusions.find((candidate) => candidate.id === id)
    if (!exclusion) return next
    exclusion.points = points.map((point) => ({ ...point }))
  } else {
    next[contour as ContourKey] = points.map((point) => ({ ...point }))
  }
  next.anchors = { ...geometry.anchors }
  const draft = { ...next }
  delete (draft as Partial<FaceGeometry>).quality
  const shapeQuality = validateGeometry(draft as Omit<FaceGeometry, 'quality'>)
  const retainedOrientationIssues = geometry.quality.issues.filter((issue) => issue === 'roll' || issue === 'yaw')
  next.quality = qualityFromIssues([...new Set([...shapeQuality.issues, ...retainedOrientationIssues])])
  return next
}

function qualityFromIssues(issues: FaceGeometry['quality']['issues']): FaceGeometry['quality'] {
  const score = Math.max(0, 100 - issues.reduce((sum, issue) => sum + (
    issue === 'cropped' || issue === 'invalid' ? 38 : issue === 'small' || issue === 'large' ? 26 : 14
  ), 0))
  return {
    score,
    issues,
    autoAcceptable: !issues.some((issue) => ['cropped', 'small', 'large', 'invalid'].includes(issue)),
  }
}

function isTopologicallySafeContour(
  geometry: FaceGeometry,
  contour: EditableContourKey,
  candidate: NormalizedPoint[],
  original: NormalizedPoint[],
) {
  if (candidate.length < 3) return false
  const curve = sampleSmoothContour(candidate)
  if (curve.some((point) => (
    !Number.isFinite(point.x)
    || !Number.isFinite(point.y)
    || point.x < 0.002
    || point.x > 0.998
    || point.y < 0.002
    || point.y > 0.998
  ))) return false
  if (polygonArea(curve) < (contour === 'faceOval' ? 0.018 : 0.000002)) return false
  const originalWinding = Math.sign(signedPolygonArea(original))
  if (originalWinding && Math.sign(signedPolygonArea(curve)) !== originalWinding) return false
  if (hasSelfIntersection(curve)) return false

  if (contour === 'faceOval') {
    const features = [
      geometry.leftEye,
      geometry.rightEye,
      geometry.lips,
      geometry.leftEyebrow,
      geometry.rightEyebrow,
      geometry.leftNostril,
      geometry.rightNostril,
    ]
    return features.flatMap((points) => sampleSmoothContour(points)).every((point) => (
      pointInPolygon(point.x, point.y, curve)
      && pointInPolygon(point.x, point.y, candidate)
    ))
  }

  if (contour.startsWith('custom:')) return true
  const faceCurve = sampleSmoothContour(geometry.faceOval)
  return curve.every((point) => (
    pointInPolygon(point.x, point.y, faceCurve)
    && pointInPolygon(point.x, point.y, geometry.faceOval)
  ))
}

function isSafeContourReplacement(
  geometry: FaceGeometry,
  contour: EditableContourKey,
  candidate: NormalizedPoint[],
  originalWinding: number,
  imageAspect = 1,
) {
  const candidateCurve = sampleSmoothContour(candidate)
  if (candidateCurve.some((point) => (
    !Number.isFinite(point.x)
    || !Number.isFinite(point.y)
    || point.x < 0.002
    || point.x > 0.998
    || point.y < 0.002
    || point.y > 0.998
  ))) return false
  const area = polygonArea(candidateCurve)
  if (area < (contour === 'faceOval' ? 0.018 : 0.00001)) return false
  if (originalWinding && Math.sign(signedPolygonArea(candidateCurve)) !== originalWinding) return false
  if (hasSelfIntersection(candidateCurve)) return false
  const source = contourPoints(geometry, contour)
  for (let index = 0; index < candidate.length; index += 1) {
    const next = (index + 1) % candidate.length
    const originalLength = Math.hypot(
      (source[next].x - source[index].x) * imageAspect,
      source[next].y - source[index].y,
    )
    const candidateLength = Math.hypot(
      (candidate[next].x - candidate[index].x) * imageAspect,
      candidate[next].y - candidate[index].y,
    )
    if (candidateLength < originalLength * 0.18) return false
    if (candidateLength > originalLength * 2.5) return false
  }
  if (contour === 'faceOval') {
    const featureCurves = [
      geometry.leftEye,
      geometry.rightEye,
      geometry.lips,
      geometry.leftEyebrow,
      geometry.rightEyebrow,
      geometry.leftNostril,
      geometry.rightNostril,
    ]
      .flatMap((points) => sampleSmoothContour(points))
    return featureCurves.every((point) => (
      pointInPolygon(point.x, point.y, candidateCurve)
      && pointInPolygon(point.x, point.y, candidate)
    ))
  }
  if (contour.startsWith('custom:')) return true
  const faceCurve = sampleSmoothContour(geometry.faceOval)
  return candidateCurve.every((point) => (
    pointInPolygon(point.x, point.y, faceCurve)
    && pointInPolygon(point.x, point.y, geometry.faceOval)
  ))
}

function hasSelfIntersection(points: NormalizedPoint[]) {
  return findCrossing(points) !== null
}

function findCrossing(points: NormalizedPoint[]): [number, number] | null {
  for (let first = 0; first < points.length; first += 1) {
    const firstNext = (first + 1) % points.length
    for (let second = first + 1; second < points.length; second += 1) {
      const secondNext = (second + 1) % points.length
      if (firstNext === second || secondNext === first) continue
      if (segmentsIntersect(points[first], points[firstNext], points[second], points[secondNext])) return [first, second]
    }
  }
  return null
}

function segmentsIntersect(a: NormalizedPoint, b: NormalizedPoint, c: NormalizedPoint, d: NormalizedPoint) {
  const cross = (p: NormalizedPoint, q: NormalizedPoint, r: NormalizedPoint) => (
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
  )
  const abC = cross(a, b, c)
  const abD = cross(a, b, d)
  const cdA = cross(c, d, a)
  const cdB = cross(c, d, b)
  return ((abC > 1e-9 && abD < -1e-9) || (abC < -1e-9 && abD > 1e-9))
    && ((cdA > 1e-9 && cdB < -1e-9) || (cdA < -1e-9 && cdB > 1e-9))
}
