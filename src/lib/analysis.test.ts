import { describe, expect, it } from 'vitest'
import {
  analyzeImageData,
  computeMetrics,
  detectGlareCandidates,
  otsuThreshold,
  paintOverride,
  paintOverrideSegment,
  zoneFor,
} from './analysis'
import { createFaceMasks, createManualGeometry, pointInPolygon, polygonArea } from './faceGeometry'

const makeImageData = (width: number, height: number) => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4),
  colorSpace: 'srgb',
} as ImageData)

describe('coverage analysis primitives', () => {
  it('finds a split in a bimodal histogram', () => {
    const histogram = new Uint32Array(256)
    histogram[40] = 100
    histogram[180] = 100
    const threshold = otsuThreshold(histogram, 200)
    expect(threshold).toBeGreaterThanOrEqual(40)
    expect(threshold).toBeLessThan(180)
  })

  it('rasterizes a reviewed facial polygon and excludes only feature interiors', () => {
    const geometry = createManualGeometry()
    const masks = createFaceMasks(geometry, 100, 100)
    expect(masks.structuralMask[30 * 100 + 50]).toBe(1)
    expect(masks.structuralMask[45 * 100 + 40]).toBe(3)
    expect(masks.structuralMask[68 * 100 + 50]).toBe(3)
    expect(masks.structuralMask[5 * 100 + 5]).toBe(0)
  })

  it('uses deterministic polygon geometry', () => {
    const square = [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }, { x: 0.8, y: 0.8 }, { x: 0.2, y: 0.8 }]
    expect(polygonArea(square)).toBeCloseTo(0.36)
    expect(pointInPolygon(0.5, 0.5, square)).toBe(true)
    expect(pointInPolygon(0.1, 0.5, square)).toBe(false)
  })

  it('assigns every analysis coordinate to one zone', () => {
    expect(zoneFor(0.5, 0.3)).toBe('forehead')
    expect(zoneFor(0.5, 0.52)).toBe('nose')
    expect(zoneFor(0.3, 0.6)).toBe('leftCheek')
    expect(zoneFor(0.7, 0.7)).toBe('rightCheek')
  })

  it('computes exact coverage and ignores excluded pixels', () => {
    const classes = new Uint8Array([1, 2, 3, 0])
    const metrics = computeMetrics(classes, 2, 2)
    expect(metrics.covered).toBe(1)
    expect(metrics.gaps).toBe(1)
    expect(metrics.ignored).toBe(1)
    expect(metrics.percentage).toBe(50)
  })

  it('paints only within the structural area', () => {
    const overrides = new Int8Array(25).fill(-1)
    const mask = new Uint8Array(25)
    mask[12] = 1
    paintOverride(overrides, mask, 5, 5, 2, 2, 2, 1)
    expect(overrides[12]).toBe(1)
    expect([...overrides].filter((value) => value === 1)).toHaveLength(1)
  })

  it('makes a one-pixel brush click change exactly one analysis pixel', () => {
    const overrides = new Int8Array(25).fill(-1)
    const mask = new Uint8Array(25).fill(1)
    paintOverride(overrides, mask, 5, 5, 2.8, 3.2, 0.5, 2)
    expect([...overrides].filter((value) => value === 2)).toHaveLength(1)
    expect(overrides[3 * 5 + 2]).toBe(2)
  })

  it('paints a continuous diagonal capsule without pointer-event gaps', () => {
    const overrides = new Int8Array(20 * 20).fill(-1)
    const mask = new Uint8Array(20 * 20).fill(1)
    paintOverrideSegment(overrides, mask, 20, 20, 2.5, 2.5, 17.5, 17.5, 1.2, 1)
    for (let coordinate = 2; coordinate <= 17; coordinate += 1) {
      expect(overrides[coordinate * 20 + coordinate]).toBe(1)
    }
  })

  it('restores automatic classification locally with the restore value', () => {
    const width = 4
    const height = 4
    const image = makeImageData(width, height)
    image.data.fill(255)
    const masks = { structuralMask: new Uint8Array(16).fill(1), zoneMap: new Uint8Array(16) }
    const overrides = new Int8Array(16).fill(-1)
    overrides[5] = 1
    expect(analyzeImageData(image, 50, overrides, masks).classes[5]).toBe(1)
    paintOverride(overrides, masks.structuralMask, width, height, 1.2, 1.2, 0.5, -1)
    const restored = analyzeImageData(image, 50, overrides, masks)
    expect(overrides[5]).toBe(-1)
    expect(restored.classes[5]).toBe(restored.automaticClasses[5])
  })

  it('flags a local bright reflection but not uniformly bright skin', () => {
    const width = 31
    const height = 31
    const masks = new Uint8Array(width * height).fill(1)
    const gaps = new Uint8Array(width * height).fill(2)
    const reflected = makeImageData(width, height)
    const uniform = makeImageData(width, height)
    for (let index = 0; index < width * height; index += 1) {
      const x = index % width
      const y = Math.floor(index / width)
      const peak = 120 * Math.exp(-((x - 15) ** 2 + (y - 15) ** 2) / 12)
      const reflectedValue = Math.min(255, Math.round(110 + peak))
      for (const [image, value] of [[reflected, reflectedValue], [uniform, 210]] as const) {
        const offset = index * 4
        image.data[offset] = image.data[offset + 1] = image.data[offset + 2] = value
        image.data[offset + 3] = 255
      }
    }
    const reflectionCandidates = detectGlareCandidates(reflected, masks, gaps)
    const uniformCandidates = detectGlareCandidates(uniform, masks, gaps)
    expect([...reflectionCandidates].reduce((sum, value) => sum + value, 0)).toBeGreaterThan(0)
    expect([...uniformCandidates].reduce((sum, value) => sum + value, 0)).toBe(0)
  })
})
