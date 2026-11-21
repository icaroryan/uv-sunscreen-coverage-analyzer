import { describe, expect, it } from 'vitest'
import {
  SMOOTH_CONTOUR_SUBDIVISIONS,
  addCustomExclusion,
  addTracedExclusion,
  contourControlIndices,
  contourPoints,
  contourAnchorStep,
  createFaceMasks,
  createManualGeometry,
  extendForehead,
  insertContourPoint,
  moveContourHandle,
  nearestPromotableContourPoint,
  pointInPolygon,
  polygonArea,
  promoteContourHandle,
  removeContour,
  replaceTracedContour,
  sampleSmoothContour,
  scaleFaceBoundary,
  smoothFaceBoundary,
  type ContourKey,
  type FaceGeometry,
  type NormalizedPoint,
} from './faceGeometry'

const displacement = (before: NormalizedPoint[], after: NormalizedPoint[], index: number) => ({
  x: after[index].x - before[index].x,
  y: after[index].y - before[index].y,
})

describe('traced face contours', () => {
  it('clips a drawn exclusion to the face and preserves previous exclusions', () => {
    const geometry = createManualGeometry()
    const beard = [{ x: .1, y: .58 }, { x: .9, y: .58 }, { x: .9, y: .88 }, { x: .1, y: .88 }]
    const first = addTracedExclusion(geometry, beard, 400, 400)!
    const second = addTracedExclusion(first, beard, 400, 400)!
    expect(second.customExclusions.map((item) => item.id)).toEqual(['drawn-1', 'drawn-2'])
    const { structuralMask, exclusionMap } = createFaceMasks(first, 400, 400)
    expect(structuralMask[300 * 400 + 200]).toBe(3)
    expect(exclusionMap[300 * 400 + 200]).toBe(3)
    expect(structuralMask[300 * 400 + 20]).toBe(0)
    expect(first.faceOval).toEqual(geometry.faceOval)
  })

  it('replaces only the selected custom exclusion and lets smart add reach the facial edge', () => {
    const geometry = createManualGeometry()
    const beard = [{ x: .1, y: .65 }, { x: .9, y: .65 }, { x: .9, y: .93 }, { x: .1, y: .93 }]
    const withBeard = addCustomExclusion(geometry, 'beard', beard)
    const withOtherExclusion = addTracedExclusion(withBeard, [
      { x: .34, y: .55 }, { x: .4, y: .55 }, { x: .38, y: .6 },
    ], 400, 400)!
    const replaced = replaceTracedContour(withOtherExclusion, 'custom:beard', beard.map((point) => ({ ...point, y: point.y + .04 })), 400, 400)!
    const { structuralMask } = createFaceMasks(replaced, 400, 400)
    expect(replaced.customExclusions.map((exclusion) => exclusion.id)).toEqual(['beard', 'drawn-1'])
    expect(replaced.customExclusions[1]).toEqual(withOtherExclusion.customExclusions[1])
    const row = structuralMask.subarray(300 * 400, 301 * 400)
    const firstFacePixel = row.findIndex((pixel) => pixel !== 0)
    expect(firstFacePixel).toBeGreaterThan(40)
    expect(row[firstFacePixel]).toBe(3)
    expect(row[firstFacePixel - 1]).toBe(0)
  })

  it('moves the eye exclusion to the traced coordinates without changing its area category', () => {
    const geometry = createManualGeometry()
    const trace = [{ x: .36, y: .49 }, { x: .4, y: .48 }, { x: .44, y: .49 }, { x: .4, y: .51 }]
    const next = replaceTracedContour(geometry, 'leftEye', [...trace].reverse(), 400, 400)!
    const { structuralMask, exclusionMap } = createFaceMasks(next, 400, 400)
    const pixel = (x: number, y: number) => Math.floor(y * 400) * 400 + Math.floor(x * 400)
    expect(structuralMask[pixel(.4, .45)]).toBe(1)
    expect(structuralMask[pixel(.4, .495)]).toBe(3)
    expect(exclusionMap[pixel(.4, .495)]).toBe(1)
    expect(next.rightEye).toEqual(geometry.rightEye)
    expect(next.faceOval).toEqual(geometry.faceOval)
  })

  it('redraws the face even when the misplaced features fall outside the new outline', () => {
    const geometry = createManualGeometry()
    const trace = [{ x: .06, y: .43 }, { x: .28, y: .43 }, { x: .28, y: .9 }, { x: .06, y: .9 }]
    const next = replaceTracedContour(geometry, 'faceOval', [...trace, trace[0]], 400, 400)!
    const { structuralMask } = createFaceMasks(next, 400, 400)
    expect(structuralMask[260 * 400 + 68]).toBe(1)
    expect(structuralMask[260 * 400 + 200]).toBe(0)
    expect(next.leftEye).toEqual(geometry.leftEye)
  })

  it('reconnects crossing edges and rejects a stroke with no enclosed area', () => {
    const geometry = createManualGeometry()
    const a = { x: .35, y: .44 }, b = { x: .45, y: .47 }, c = { x: .35, y: .47 }, d = { x: .45, y: .44 }
    const next = replaceTracedContour(geometry, 'leftEye', [a, b, c, d], 400, 400)!
    expect(next.leftEye.map(({ x, y }) => ({ x, y }))).toEqual(expect.arrayContaining([a, b, c, d]))
    expect(pointInPolygon(.4, .455, sampleSmoothContour(next.leftEye))).toBe(true)
    expect(next.rightEye).toEqual(geometry.rightEye)
    expect(replaceTracedContour(geometry, 'leftEye', [a, d, { x: .48, y: .44 }], 400, 400)).toBeNull()
  })
})

const distance = (a: NormalizedPoint, b: NormalizedPoint) => Math.hypot(a.x - b.x, a.y - b.y)

const centroid = (points: NormalizedPoint[]) => points.reduce(
  (center, point) => ({
    x: center.x + point.x / points.length,
    y: center.y + point.y / points.length,
  }),
  { x: 0, y: 0 },
)

const signedArea = (points: NormalizedPoint[]) => points.reduce((area, point, index) => {
  const next = points[(index + 1) % points.length]
  return area + point.x * next.y - next.x * point.y
}, 0) / 2

const localCurvature = (points: NormalizedPoint[], index: number) => {
  const previous = points[(index - 1 + points.length) % points.length]
  const point = points[index]
  const next = points[(index + 1) % points.length]
  return Math.hypot(previous.x - 2 * point.x + next.x, previous.y - 2 * point.y + next.y)
}

const tangentKink = (previous: NormalizedPoint, anchor: NormalizedPoint, next: NormalizedPoint) => {
  const incoming = { x: anchor.x - previous.x, y: anchor.y - previous.y }
  const outgoing = { x: next.x - anchor.x, y: next.y - anchor.y }
  const denominator = Math.max(Number.EPSILON, Math.hypot(incoming.x, incoming.y) * Math.hypot(outgoing.x, outgoing.y))
  const cosine = Math.max(-1, Math.min(1, (incoming.x * outgoing.x + incoming.y * outgoing.y) / denominator))
  return Math.acos(cosine)
}

const medianEdgeLength = (points: NormalizedPoint[]) => {
  const lengths = points.map((point, index) => distance(point, points[(index + 1) % points.length]))
    .sort((a, b) => a - b)
  return lengths[Math.floor(lengths.length / 2)]
}

const cross = (a: NormalizedPoint, b: NormalizedPoint, c: NormalizedPoint) => (
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
)

const segmentsIntersect = (
  a: NormalizedPoint,
  b: NormalizedPoint,
  c: NormalizedPoint,
  d: NormalizedPoint,
) => {
  const abC = cross(a, b, c)
  const abD = cross(a, b, d)
  const cdA = cross(c, d, a)
  const cdB = cross(c, d, b)
  return ((abC > 1e-9 && abD < -1e-9) || (abC < -1e-9 && abD > 1e-9))
    && ((cdA > 1e-9 && cdB < -1e-9) || (cdA < -1e-9 && cdB > 1e-9))
}

const hasSelfIntersection = (points: NormalizedPoint[]) => {
  for (let first = 0; first < points.length; first += 1) {
    const firstNext = (first + 1) % points.length
    for (let second = first + 1; second < points.length; second += 1) {
      const secondNext = (second + 1) % points.length
      if (first === second || firstNext === second || secondNext === first) continue
      if (first === 0 && secondNext === 0) continue
      if (segmentsIntersect(points[first], points[firstNext], points[second], points[secondNext])) return true
    }
  }
  return false
}

const expectFiniteAndBounded = (geometry: FaceGeometry) => {
  for (const point of [
    geometry.faceOval,
    geometry.leftEye,
    geometry.rightEye,
    geometry.lips,
    geometry.leftEyebrow,
    geometry.rightEyebrow,
    geometry.leftNostril,
    geometry.rightNostril,
    ...geometry.customExclusions.map((exclusion) => exclusion.points),
  ].flat()) {
    expect(Number.isFinite(point.x)).toBe(true)
    expect(Number.isFinite(point.y)).toBe(true)
    expect(point.x).toBeGreaterThanOrEqual(0)
    expect(point.x).toBeLessThanOrEqual(1)
    expect(point.y).toBeGreaterThanOrEqual(0)
    expect(point.y).toBeLessThanOrEqual(1)
  }
}

const expectFeaturesInsideFace = (geometry: FaceGeometry) => {
  for (const point of [
    geometry.leftEye,
    geometry.rightEye,
    geometry.lips,
    geometry.leftEyebrow,
    geometry.rightEyebrow,
    geometry.leftNostril,
    geometry.rightNostril,
    ...geometry.customExclusions.map((exclusion) => exclusion.points),
  ].flat()) {
    expect(pointInPolygon(point.x, point.y, geometry.faceOval)).toBe(true)
  }
}

const projectionFactor = (movement: { x: number; y: number }, drag: { x: number; y: number }) => (
  (movement.x * drag.x + movement.y * drag.y) / (drag.x ** 2 + drag.y ** 2)
)

const expectVisibleAnchorsFixed = (
  before: FaceGeometry,
  after: FaceGeometry,
  contour: ContourKey,
  selectedIndex: number,
) => {
  const step = contourAnchorStep(contour)
  for (let index = 0; index < before[contour].length; index += step) {
    if (index !== selectedIndex) expect(after[contour][index]).toEqual(before[contour][index])
  }
}

const expectOnlyIndexesMayChange = (
  before: NormalizedPoint[],
  after: NormalizedPoint[],
  allowedIndexes: number[],
) => {
  const allowed = new Set(allowedIndexes)
  before.forEach((point, index) => {
    if (!allowed.has(index)) expect(after[index]).toEqual(point)
  })
}

const localWarpIndexes = (pointCount: number, anchorStep: number, selectedIndex = 0) => {
  const indexes = new Set([selectedIndex])
  for (let offset = 1; offset < anchorStep; offset += 1) {
    indexes.add((selectedIndex - offset + pointCount) % pointCount)
    indexes.add((selectedIndex + offset) % pointCount)
  }
  return [...indexes]
}

describe('smart face contour deformation', () => {
  it('rasterizes eyebrows and nostrils as filled structural exclusions', () => {
    const geometry = createManualGeometry()
    const width = 400
    const height = 500
    const masks = createFaceMasks(geometry, width, height)
    for (const contour of ['leftEyebrow', 'rightEyebrow', 'leftNostril', 'rightNostril'] as ContourKey[]) {
      const center = centroid(geometry[contour])
      const x = Math.floor(center.x * width)
      const y = Math.floor(center.y * height)
      expect(masks.structuralMask[y * width + x], contour).toBe(3)
    }
  })

  it('creates a filled custom exclusion and includes it in the structural mask', () => {
    const geometry = createManualGeometry()
    const created = addCustomExclusion(geometry, 'cheek-note', [
      { x: 0.34, y: 0.53 },
      { x: 0.4, y: 0.51 },
      { x: 0.43, y: 0.57 },
      { x: 0.36, y: 0.59 },
    ])
    const points = contourPoints(created, 'custom:cheek-note')
    const masks = createFaceMasks(created, 400, 500)
    const center = centroid(points)
    const index = Math.floor(center.y * 500) * 400 + Math.floor(center.x * 400)

    expect(created.customExclusions).toHaveLength(1)
    expect(points).toHaveLength(4)
    expect(points.every((point) => point.reviewControl)).toBe(true)
    expect(masks.structuralMask[index]).toBe(3)
    expect(geometry.customExclusions).toHaveLength(0)
  })

  it('inserts on a custom edge and deletes only the selected contour', () => {
    const geometry = addCustomExclusion(createManualGeometry(), 'review', [
      { x: 0.57, y: 0.53 },
      { x: 0.64, y: 0.53 },
      { x: 0.64, y: 0.59 },
      { x: 0.57, y: 0.59 },
    ])
    const inserted = insertContourPoint(geometry, 'custom:review', { x: 0.605, y: 0.53 })
    const removedEye = removeContour(inserted, 'leftEye')
    const removedCustom = removeContour(removedEye, 'custom:review')

    expect(contourPoints(inserted, 'custom:review')).toHaveLength(5)
    expect(removedEye.leftEye).toHaveLength(0)
    expect(removedEye.customExclusions).toEqual(inserted.customExclusions)
    expect(removedCustom.customExclusions).toHaveLength(0)
    expect(removedCustom.faceOval).toEqual(geometry.faceOval)
    expect(removedCustom.rightEye).toEqual(geometry.rightEye)
    expectFeaturesInsideFace(removedCustom)
  })

  it('allows removing the face boundary while retaining facial features for the next outline', () => {
    const geometry = createManualGeometry()
    const removed = removeContour(geometry, 'faceOval')
    expect(removed.faceOval).toHaveLength(0)
    expect(removed.leftEye).toEqual(geometry.leftEye)
    expect(createFaceMasks(removed, 40, 40).structuralMask.every((pixel) => pixel === 0)).toBe(true)
  })

  it('moves only the selected outer anchor and reconnects hidden seam points smoothly', () => {
    const geometry = createManualGeometry()
    geometry.faceOval = geometry.faceOval.map((point, index) => ({ ...point, z: index / 100 }))
    const original = structuredClone(geometry)
    const drag = { x: 0, y: -0.08 }
    const moved = moveContourHandle(geometry, 'faceOval', 0, drag.x, drag.y, { imageAspect: 0.75 })
    const selectedMovement = displacement(geometry.faceOval, moved.faceOval, 0)

    expect(selectedMovement.x).toBeCloseTo(drag.x, 12)
    expect(selectedMovement.y).toBeCloseTo(drag.y, 12)
    expect(moved.faceOval[0].z).toBe(geometry.faceOval[0].z)
    expectVisibleAnchorsFixed(geometry, moved, 'faceOval', 0)
    expectOnlyIndexesMayChange(geometry.faceOval, moved.faceOval, [34, 35, 0, 1, 2])
    expect(moved.faceOval[18]).toEqual(geometry.faceOval[18])

    const nearFactors = [35, 1].map((index) => projectionFactor(
      displacement(geometry.faceOval, moved.faceOval, index),
      drag,
    ))
    const farFactors = [34, 2].map((index) => projectionFactor(
      displacement(geometry.faceOval, moved.faceOval, index),
      drag,
    ))
    for (const factor of nearFactors) {
      expect(factor).toBeGreaterThan(0.35)
      expect(factor).toBeLessThan(0.95)
    }
    for (const factor of farFactors) {
      expect(factor).toBeGreaterThan(0.05)
      expect(factor).toBeLessThan(0.75)
    }
    expect(nearFactors[0]).toBeGreaterThan(farFactors[0])
    expect(nearFactors[1]).toBeGreaterThan(farFactors[1])
    expect(nearFactors[0]).toBeCloseTo(nearFactors[1], 8)
    expect(farFactors[0]).toBeCloseTo(farFactors[1], 8)
    expect(moved.faceOval[1].x + moved.faceOval[35].x).toBeCloseTo(1, 8)
    expect(moved.faceOval[1].y).toBeCloseTo(moved.faceOval[35].y, 8)
    expect(moved.faceOval[2].x + moved.faceOval[34].x).toBeCloseTo(1, 8)
    expect(moved.faceOval[2].y).toBeCloseTo(moved.faceOval[34].y, 8)

    const naive = geometry.faceOval.map((point) => ({ ...point }))
    naive[0].y += drag.y
    expect(localCurvature(moved.faceOval, 0)).toBeLessThan(localCurvature(naive, 0) * 0.6)

    const seamMedian = medianEdgeLength(moved.faceOval)
    for (const [from, to] of [[33, 34], [34, 35], [35, 0], [0, 1], [1, 2], [2, 3]]) {
      expect(distance(moved.faceOval[from], moved.faceOval[to])).toBeLessThan(seamMedian * 1.6)
    }
    expect(Math.sign(signedArea(moved.faceOval))).toBe(Math.sign(signedArea(geometry.faceOval)))
    expect(hasSelfIntersection(moved.faceOval)).toBe(false)
    expectFeaturesInsideFace(moved)
    expect(geometry).toEqual(original)
  })

  it.each(['faceOval', 'leftEye', 'rightEye', 'lips'] as ContourKey[])(
    'includes every %s control anchor exactly in the sampled closed curve',
    (contour) => {
      const geometry = createManualGeometry()
      const points = geometry[contour].map((point, index) => ({ ...point, z: index / 100 }))
      const subdivisions = 7
      const sampled = sampleSmoothContour(points, subdivisions)

      expect(sampled).toHaveLength(points.length * subdivisions)
      points.forEach((point, index) => {
        expect(sampled[index * subdivisions]).toEqual(point)
      })
      expect(points).toEqual(geometry[contour].map((point, index) => ({ ...point, z: index / 100 })))
    },
  )

  it('joins the sampled seam continuously after moving the top anchor', () => {
    const geometry = createManualGeometry()
    const moved = moveContourHandle(geometry, 'faceOval', 0, 0, -0.08)
    const sampled = sampleSmoothContour(moved.faceOval, 24)
    const first = sampled[0]
    const last = sampled[sampled.length - 1]
    const seamKink = tangentKink(last, first, sampled[1])
    const incomingLength = distance(last, first)
    const outgoingLength = distance(first, sampled[1])

    expect(first).toEqual(moved.faceOval[0])
    expect(seamKink).toBeLessThan(0.07)
    expect(incomingLength / outgoingLength).toBeGreaterThan(0.85)
    expect(incomingLength / outgoingLength).toBeLessThan(1.15)
    expect(hasSelfIntersection(sampled)).toBe(false)
    expect(Math.sign(signedArea(sampled))).toBe(Math.sign(signedArea(moved.faceOval)))
  })

  it('rounds the selected-anchor tangent far below the corresponding raw polyline kink', () => {
    const geometry = createManualGeometry()
    const moved = moveContourHandle(geometry, 'faceOval', 0, 0, -0.08)
    const sampled = sampleSmoothContour(moved.faceOval, 8)
    const rawKink = tangentKink(moved.faceOval[35], moved.faceOval[0], moved.faceOval[1])
    const sampledKink = tangentKink(sampled[sampled.length - 1], sampled[0], sampled[1])

    expect(rawKink).toBeGreaterThan(0.05)
    expect(sampledKink).toBeLessThan(rawKink * 0.25)
  })

  it('rasterizes the sampled boundary rather than the raw control polygon', () => {
    const geometry = createManualGeometry()
    geometry.faceOval = [
      { x: 0.2, y: 0.2 },
      { x: 0.8, y: 0.2 },
      { x: 0.8, y: 0.8 },
      { x: 0.2, y: 0.8 },
    ]
    const width = 180
    const height = 180
    const sampledFace = sampleSmoothContour(geometry.faceOval)
    const masks = createFaceMasks(geometry, width, height)
    let rawVsSmoothDisagreements = 0

    for (let y = 0; y < height; y += 1) {
      const ny = (y + 0.5) / height
      for (let x = 0; x < width; x += 1) {
        const nx = (x + 0.5) / width
        const index = y * width + x
        const rawInside = pointInPolygon(nx, ny, geometry.faceOval)
        const smoothInside = pointInPolygon(nx, ny, sampledFace)
        expect(masks.structuralMask[index] !== 0).toBe(smoothInside)
        if (rawInside !== smoothInside) rawVsSmoothDisagreements += 1
      }
    }

    expect(rawVsSmoothDisagreements).toBeGreaterThan(20)
  })

  it('exposes 12 outer, 4 eye, and 5 lip anchors at the mobile-safe cadence', () => {
    const geometry = createManualGeometry()
    const anchorCount = (contour: ContourKey) => Math.ceil(geometry[contour].length / contourAnchorStep(contour))

    expect(contourAnchorStep('faceOval')).toBe(3)
    expect(contourAnchorStep('leftEye')).toBe(4)
    expect(contourAnchorStep('rightEye')).toBe(4)
    expect(contourAnchorStep('lips')).toBe(4)
    expect(anchorCount('faceOval')).toBe(12)
    expect(anchorCount('leftEye')).toBe(4)
    expect(anchorCount('rightEye')).toBe(4)
    expect(anchorCount('lips')).toBe(5)
  })

  it('promotes a hidden knot without changing a coordinate, curve sample, or mask pixel', () => {
    const geometry = createManualGeometry()
    const beforeCurve = sampleSmoothContour(geometry.faceOval)
    const beforeMask = createFaceMasks(geometry, 220, 280)
    const promoted = promoteContourHandle(geometry, 'faceOval', 1)
    const afterMask = createFaceMasks(promoted, 220, 280)

    expect(contourControlIndices(geometry.faceOval, 'faceOval')).toHaveLength(12)
    expect(contourControlIndices(promoted.faceOval, 'faceOval')).toHaveLength(13)
    expect(promoted.faceOval.map(({ x, y, z }) => ({ x, y, z })))
      .toEqual(geometry.faceOval.map(({ x, y, z }) => ({ x, y, z })))
    expect(sampleSmoothContour(promoted.faceOval)).toEqual(beforeCurve)
    expect(afterMask.structuralMask).toEqual(beforeMask.structuralMask)
    expect(afterMask.zoneMap).toEqual(beforeMask.zoneMap)
    expect(geometry.faceOval[1].reviewControl).toBeUndefined()
    expect(promoted.faceOval[1].reviewControl).toBe(true)
  })

  it('chooses a hidden knot on the nearest visible-control arc, including the cyclic seam', () => {
    const geometry = createManualGeometry()
    const topRight = nearestPromotableContourPoint(
      geometry.faceOval,
      'faceOval',
      { x: geometry.faceOval[1].x, y: geometry.faceOval[1].y },
      0.8,
    )
    const topLeft = nearestPromotableContourPoint(
      geometry.faceOval,
      'faceOval',
      { x: geometry.faceOval[35].x, y: geometry.faceOval[35].y },
      0.8,
    )

    expect([1, 2]).toContain(topRight)
    expect([34, 35]).toContain(topLeft)

    let fullyPromoted = geometry
    for (const index of [1, 2]) fullyPromoted = promoteContourHandle(fullyPromoted, 'faceOval', index)
    expect(nearestPromotableContourPoint(
      fullyPromoted.faceOval,
      'faceOval',
      { x: geometry.faceOval[1].x, y: geometry.faceOval[1].y },
      0.8,
    )).toBeNull()
  })

  it('moves a promoted control exactly while preserving every other visible control', () => {
    const geometry = promoteContourHandle(createManualGeometry(), 'faceOval', 1)
    const beforeControls = contourControlIndices(geometry.faceOval, 'faceOval')
    const moved = moveContourHandle(geometry, 'faceOval', 1, 0.018, -0.027, { imageAspect: 0.8 })

    expect(displacement(geometry.faceOval, moved.faceOval, 1).x).toBeCloseTo(0.018, 12)
    expect(displacement(geometry.faceOval, moved.faceOval, 1).y).toBeCloseTo(-0.027, 12)
    for (const index of beforeControls) {
      if (index !== 1) expect(moved.faceOval[index]).toEqual(geometry.faceOval[index])
    }
    expect(moved.faceOval[1].reviewControl).toBe(true)
    expect(hasSelfIntersection(sampleSmoothContour(moved.faceOval))).toBe(false)
    expectFeaturesInsideFace(moved)
  })

  it.each(['leftEye', 'rightEye', 'lips'] as ContourKey[])(
    'moves one %s anchor while only its adjacent hidden points reconnect',
    (contour) => {
      const geometry = createManualGeometry()
      const original = structuredClone(geometry)
      const drag = { x: 0, y: -0.015 }
      const moved = moveContourHandle(geometry, contour, 0, drag.x, drag.y)

      expect(displacement(geometry[contour], moved[contour], 0).x).toBeCloseTo(drag.x, 12)
      expect(displacement(geometry[contour], moved[contour], 0).y).toBeCloseTo(drag.y, 12)
      expectVisibleAnchorsFixed(geometry, moved, contour, 0)
      const pointCount = geometry[contour].length
      const anchorStep = contourAnchorStep(contour)
      expect(anchorStep).toBe(4)
      expectOnlyIndexesMayChange(
        geometry[contour],
        moved[contour],
        localWarpIndexes(pointCount, anchorStep),
      )
      const factorAt = (index: number) => projectionFactor(
        displacement(geometry[contour], moved[contour], index),
        drag,
      )
      const near = [factorAt(pointCount - 1), factorAt(1)]
      const middle = [factorAt(pointCount - 2), factorAt(2)]
      const far = [factorAt(pointCount - 3), factorAt(3)]
      for (const factor of [...near, ...middle, ...far]) {
        expect(factor).toBeGreaterThan(0)
        expect(factor).toBeLessThan(1)
      }
      expect(near[0]).toBeGreaterThan(middle[0])
      expect(middle[0]).toBeGreaterThan(far[0])
      expect(near[1]).toBeGreaterThan(middle[1])
      expect(middle[1]).toBeGreaterThan(far[1])
      expect(near[0]).toBeCloseTo(near[1], 8)
      expect(middle[0]).toBeCloseTo(middle[1], 8)
      expect(far[0]).toBeCloseTo(far[1], 8)
      for (const other of ['faceOval', 'leftEye', 'rightEye', 'lips'] as ContourKey[]) {
        if (other !== contour) expect(moved[other]).toEqual(geometry[other])
      }
      expect(moved.anchors).toEqual(geometry.anchors)
      expectFeaturesInsideFace(moved)
      expect(geometry).toEqual(original)
    },
  )

  it('preserves previous visible anchors during sequential edits', () => {
    const geometry = createManualGeometry()
    const first = moveContourHandle(geometry, 'faceOval', 0, 0.02, -0.05)
    const secondDrag = { x: 0.015, y: -0.02 }
    const second = moveContourHandle(first, 'faceOval', 3, secondDrag.x, secondDrag.y)

    expect(displacement(first.faceOval, second.faceOval, 3).x).toBeCloseTo(secondDrag.x, 12)
    expect(displacement(first.faceOval, second.faceOval, 3).y).toBeCloseTo(secondDrag.y, 12)
    expectVisibleAnchorsFixed(first, second, 'faceOval', 3)
    expect(second.faceOval[0]).toEqual(first.faceOval[0])
    expectOnlyIndexesMayChange(first.faceOval, second.faceOval, [1, 2, 3, 4, 5])
    expect(second.faceOval[34]).toEqual(first.faceOval[34])
    expect(second.faceOval[35]).toEqual(first.faceOval[35])
    expectFeaturesInsideFace(second)
    expect(hasSelfIntersection(second.faceOval)).toBe(false)
  })

  it('is event-rate independent when pointer updates use cumulative displacement from one origin', () => {
    const geometry = createManualGeometry()
    const drag = { x: 0.032, y: -0.057 }
    const oneShot = moveContourHandle(geometry, 'faceOval', 0, drag.x, drag.y, { imageAspect: 0.8 })

    expect(displacement(geometry.faceOval, oneShot.faceOval, 0).x).toBeCloseTo(drag.x, 12)
    expect(displacement(geometry.faceOval, oneShot.faceOval, 0).y).toBeCloseTo(drag.y, 12)
    expectVisibleAnchorsFixed(geometry, oneShot, 'faceOval', 0)
    for (const index of [34, 35, 1, 2]) {
      const movement = displacement(geometry.faceOval, oneShot.faceOval, index)
      const factor = projectionFactor(movement, drag)
      expect(factor).toBeGreaterThan(0)
      expect(factor).toBeLessThan(1)
      expect(movement.x * drag.y - movement.y * drag.x).toBeCloseTo(0, 12)
    }

    for (const eventCount of [2, 7, 31]) {
      let latest = geometry
      for (let event = 1; event <= eventCount; event += 1) {
        latest = moveContourHandle(
          geometry,
          'faceOval',
          0,
          drag.x * event / eventCount,
          drag.y * event / eventCount,
          { imageAspect: 0.8 },
        )
      }
      expect(latest).toEqual(oneShot)
    }
  })

  it('preserves anatomical zone anchors and detector pose issues through manual geometry edits', () => {
    const geometry = createManualGeometry()
    geometry.anchors = { centerX: 0.487, browY: 0.397, mouthY: 0.671, noseHalfWidth: 0.069 }
    geometry.quality = { score: 72, issues: ['roll', 'yaw'], autoAcceptable: true }
    const results = [
      moveContourHandle(geometry, 'faceOval', 0, 0, -0.04),
      moveContourHandle(geometry, 'leftEye', 0, 0, -0.01),
      smoothFaceBoundary(geometry),
      scaleFaceBoundary(geometry),
      extendForehead(geometry),
    ]

    for (const result of results) {
      expect(result.anchors).toEqual(geometry.anchors)
      expect(result.quality.issues).toEqual(expect.arrayContaining(['roll', 'yaw']))
    }
  })

  it('smooths an injected one-point spike while preserving area, centroid, and features', () => {
    const geometry = createManualGeometry()
    geometry.faceOval[0].y -= 0.08
    const original = structuredClone(geometry)
    const beforeCurvature = localCurvature(geometry.faceOval, 0)
    const beforeArea = polygonArea(geometry.faceOval)
    const beforeCenter = centroid(geometry.faceOval)
    const smoothed = smoothFaceBoundary(geometry)

    expect(localCurvature(smoothed.faceOval, 0)).toBeLessThan(beforeCurvature * 0.6)
    expect(polygonArea(smoothed.faceOval)).toBeCloseTo(beforeArea, 8)
    expect(centroid(smoothed.faceOval).x).toBeCloseTo(beforeCenter.x, 8)
    expect(centroid(smoothed.faceOval).y).toBeCloseTo(beforeCenter.y, 8)
    expect(smoothed.leftEye).toEqual(geometry.leftEye)
    expect(smoothed.rightEye).toEqual(geometry.rightEye)
    expect(smoothed.lips).toEqual(geometry.lips)
    expect(hasSelfIntersection(smoothed.faceOval)).toBe(false)
    expect(geometry).toEqual(original)
  })

  it('scales face area in the requested direction around a stable centroid', () => {
    const geometry = createManualGeometry()
    const original = structuredClone(geometry)
    const originalArea = polygonArea(geometry.faceOval)
    const originalCenter = centroid(geometry.faceOval)
    const expanded = scaleFaceBoundary(geometry, 0.05)
    const contracted = scaleFaceBoundary(geometry, -0.05)

    expect(polygonArea(expanded.faceOval)).toBeCloseTo(originalArea * 1.05 ** 2, 8)
    expect(polygonArea(contracted.faceOval)).toBeCloseTo(originalArea * 0.95 ** 2, 8)
    expect(centroid(expanded.faceOval).x).toBeCloseTo(originalCenter.x, 10)
    expect(centroid(expanded.faceOval).y).toBeCloseTo(originalCenter.y, 10)
    expect(centroid(contracted.faceOval).x).toBeCloseTo(originalCenter.x, 10)
    expect(centroid(contracted.faceOval).y).toBeCloseTo(originalCenter.y, 10)
    for (const result of [expanded, contracted]) {
      expect(result.leftEye).toEqual(geometry.leftEye)
      expect(result.rightEye).toEqual(geometry.rightEye)
      expect(result.lips).toEqual(geometry.lips)
      expectFeaturesInsideFace(result)
      expect(hasSelfIntersection(result.faceOval)).toBe(false)
    }
    expect(scaleFaceBoundary(geometry, 0)).toEqual(geometry)
    expect(geometry).toEqual(original)
  })

  it('extends the forehead smoothly while anchoring the temples and jaw', () => {
    const geometry = createManualGeometry()
    const original = structuredClone(geometry)
    const height = 0.78
    const extended = extendForehead(geometry, 0.08)

    expect(displacement(geometry.faceOval, extended.faceOval, 0).y).toBeLessThanOrEqual(-height * 0.08 * 0.75)
    expect(displacement(geometry.faceOval, extended.faceOval, 3).y).toBeLessThan(-height * 0.08 * 0.45)
    expect(displacement(geometry.faceOval, extended.faceOval, 33).y).toBeLessThan(-height * 0.08 * 0.45)
    const requestedExtension = height * 0.08
    expect(distance(extended.faceOval[9], geometry.faceOval[9])).toBeLessThan(requestedExtension * 0.15)
    expect(distance(extended.faceOval[27], geometry.faceOval[27])).toBeLessThan(requestedExtension * 0.15)
    expect(extended.faceOval[18]).toEqual(geometry.faceOval[18])
    expect(extended.leftEye).toEqual(geometry.leftEye)
    expect(extended.rightEye).toEqual(geometry.rightEye)
    expect(extended.lips).toEqual(geometry.lips)
    expect(distance(extended.faceOval[35], extended.faceOval[0])).toBeLessThan(medianEdgeLength(extended.faceOval) * 1.75)
    expect(distance(extended.faceOval[0], extended.faceOval[1])).toBeLessThan(medianEdgeLength(extended.faceOval) * 1.75)
    expectFeaturesInsideFace(extended)
    expect(hasSelfIntersection(extended.faceOval)).toBe(false)
    expect(extendForehead(geometry, 0)).toEqual(geometry)
    expect(geometry).toEqual(original)
  })

  it('backs off unsafe extreme anchor drags without moving fixed anchors or corrupting topology', () => {
    const geometry = createManualGeometry()
    const original = structuredClone(geometry)
    const originalWinding = Math.sign(signedArea(geometry.faceOval))
    const cases: Array<{ contour: ContourKey; drag: { x: number; y: number } }> = [
      { contour: 'faceOval', drag: { x: -2, y: -2 } },
      { contour: 'faceOval', drag: { x: 0.2, y: 0.9 } },
      { contour: 'leftEye', drag: { x: -1, y: -1 } },
    ]

    for (const { contour, drag } of cases) {
      const result = moveContourHandle(geometry, contour, 0, drag.x, drag.y, { imageAspect: 0.73 })
      const actual = displacement(geometry[contour], result[contour], 0)
      const xBackoff = actual.x / drag.x
      const yBackoff = actual.y / drag.y
      expect(xBackoff).toBeGreaterThanOrEqual(0)
      expect(xBackoff).toBeLessThan(1)
      expect(yBackoff).toBeGreaterThanOrEqual(0)
      expect(yBackoff).toBeLessThan(1)
      expect(xBackoff).toBeCloseTo(yBackoff, 8)
      expectVisibleAnchorsFixed(geometry, result, contour, 0)
      expectOnlyIndexesMayChange(
        geometry[contour],
        result[contour],
        localWarpIndexes(geometry[contour].length, contourAnchorStep(contour)),
      )
      expectFiniteAndBounded(result)
      expect(polygonArea(result.faceOval)).toBeGreaterThanOrEqual(0.018)
      expect(Math.sign(signedArea(result.faceOval))).toBe(originalWinding)
      expect(hasSelfIntersection(result.faceOval)).toBe(false)
      expect(hasSelfIntersection(result.leftEye)).toBe(false)
      expectFeaturesInsideFace(result)
    }

    for (const result of [scaleFaceBoundary(geometry, -0.99), extendForehead(geometry, 2)]) {
      expectFiniteAndBounded(result)
      expect(polygonArea(result.faceOval)).toBeGreaterThanOrEqual(0.018)
      expect(Math.sign(signedArea(result.faceOval))).toBe(originalWinding)
      expect(hasSelfIntersection(result.faceOval)).toBe(false)
      expectFeaturesInsideFace(result)
    }
    expect(geometry).toEqual(original)
  })

  it('keeps every production-sampled contour safe after extreme edits', () => {
    const geometry = createManualGeometry()
    const results = [
      moveContourHandle(geometry, 'faceOval', 0, -2, -2, { imageAspect: 0.73 }),
      moveContourHandle(geometry, 'faceOval', 0, 0.2, 0.9, { imageAspect: 0.73 }),
      moveContourHandle(geometry, 'leftEye', 0, -1, -1, { imageAspect: 0.73 }),
      scaleFaceBoundary(geometry, -0.99),
      extendForehead(geometry, 2),
    ]

    for (const result of results) {
      const faceCurve = sampleSmoothContour(result.faceOval)
      expect(faceCurve).toHaveLength(result.faceOval.length * SMOOTH_CONTOUR_SUBDIVISIONS)
      for (const contour of ['faceOval', 'leftEye', 'rightEye', 'lips'] as ContourKey[]) {
        const curve = sampleSmoothContour(result[contour])
        for (const point of curve) {
          expect(Number.isFinite(point.x)).toBe(true)
          expect(Number.isFinite(point.y)).toBe(true)
          expect(point.x).toBeGreaterThanOrEqual(0.002 - 1e-12)
          expect(point.x).toBeLessThanOrEqual(0.998 + 1e-12)
          expect(point.y).toBeGreaterThanOrEqual(0.002 - 1e-12)
          expect(point.y).toBeLessThanOrEqual(0.998 + 1e-12)
        }
        expect(hasSelfIntersection(curve)).toBe(false)
        expect(Math.sign(signedArea(curve))).toBe(Math.sign(signedArea(result[contour])))
      }
      for (const feature of [result.leftEye, result.rightEye, result.lips]) {
        for (const point of sampleSmoothContour(feature)) {
          expect(pointInPolygon(point.x, point.y, faceCurve)).toBe(true)
        }
      }
    }
  })

  it('rejects a known hidden left-eye edit that previously self-intersected after sampling', () => {
    const geometry = createManualGeometry()
    const moved = moveContourHandle(
      geometry,
      'leftEye',
      6,
      0.19877071119844913,
      -0.7098064557649195,
      { imageAspect: 1.1610153822693974 },
    )
    const sampledEye = sampleSmoothContour(moved.leftEye)
    const sampledFace = sampleSmoothContour(moved.faceOval)

    expect(moved).toEqual(geometry)
    expect(hasSelfIntersection(sampledEye)).toBe(false)
    for (const point of sampledEye) {
      expect(point.x).toBeGreaterThanOrEqual(0.002 - 1e-12)
      expect(point.x).toBeLessThanOrEqual(0.998 + 1e-12)
      expect(point.y).toBeGreaterThanOrEqual(0.002 - 1e-12)
      expect(point.y).toBeLessThanOrEqual(0.998 + 1e-12)
      expect(pointInPolygon(point.x, point.y, sampledFace)).toBe(true)
    }
  })

  it('returns safe equivalents for invalid edits and preserves point counts and metadata', () => {
    const geometry = createManualGeometry()
    const original = structuredClone(geometry)
    const invalidResults = [
      moveContourHandle(geometry, 'faceOval', -1, 0.1, 0.1),
      moveContourHandle(geometry, 'faceOval', geometry.faceOval.length, 0.1, 0.1),
      moveContourHandle(geometry, 'faceOval', 1, 0.1, 0.1),
      moveContourHandle(geometry, 'leftEye', 1, 0.1, 0.1),
      moveContourHandle(geometry, 'rightEye', 3, 0.1, 0.1),
      moveContourHandle(geometry, 'lips', 19, 0.1, 0.1),
      moveContourHandle(geometry, 'faceOval', 0, Number.NaN, 0.1),
      moveContourHandle(geometry, 'faceOval', 0, Number.POSITIVE_INFINITY, 0.1),
    ]

    for (const result of invalidResults) {
      expect(result).toEqual(geometry)
      expect(result).not.toBe(geometry)
    }

    const validResults = [
      moveContourHandle(geometry, 'faceOval', 0, 0, -0.05),
      smoothFaceBoundary(geometry),
      scaleFaceBoundary(geometry),
      extendForehead(geometry),
    ]
    for (const result of validResults) {
      expect(result.source).toBe(geometry.source)
      expect(result.pass).toBe(geometry.pass)
      expect(result.faceOval).toHaveLength(geometry.faceOval.length)
      expect(result.leftEye).toHaveLength(geometry.leftEye.length)
      expect(result.rightEye).toHaveLength(geometry.rightEye.length)
      expect(result.lips).toHaveLength(geometry.lips.length)
    }
    expect(geometry).toEqual(original)
  })
})
