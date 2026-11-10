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

describe('reviewer coverage selection', () => {
  const image = () => {
    const data = makeImageData(8, 1)
    ;[40, 45, 50, 80, 160, 200, 40, 40].forEach((value, i) => {
      data.data.set([value, value, value, 255], i * 4)
    })
    return data
  }
  const masks = {
    structuralMask: new Uint8Array([1, 1, 1, 1, 1, 3, 3, 0]),
    zoneMap: new Uint8Array(8),
    exclusionMap: new Uint8Array([0, 0, 0, 0, 0, 1, 2, 0]),
  }

  it('starts manual coverage empty and counts every other usable pixel as a gap', () => {
    const overrides = new Int8Array(8).fill(-1)
    const initial = analyzeImageData(image(), 75, overrides, masks, { mode: 'manual' })
    expect(initial.metrics.covered).toBe(0)
    expect(initial.metrics.gaps).toBe(5)
    overrides[0] = 1
    overrides[2] = 1
    overrides[4] = 3
    overrides[5] = 1 // excluded eye cannot be painted back into coverage
    overrides[7] = 1 // outside the face cannot be selected
    const result = analyzeImageData(image(), 25, overrides, masks, { mode: 'manual' })
    expect([...result.classes]).toEqual([1, 2, 1, 2, 3, 3, 3, 0])
    expect(result.metrics).toMatchObject({ faceTotal: 7, eyes: 1, lips: 1, otherExcluded: 1, total: 4, covered: 2, gaps: 2, percentage: 50 })
    expect(result.metrics.faceTotal).toBe(result.metrics.total + result.metrics.eyes + result.metrics.lips + result.metrics.otherExcluded)
  })

  it('learns covered brightness from selected skin, respecting sample tolerance and exclusions', () => {
    const sampleMask = new Int8Array([1, 1, -1, -1, -1, 1, 1, 1])
    const selection = { mode: 'sample' as const, sampleMask, tolerance: 5 }
    const result = analyzeImageData(image(), 50, undefined, masks, selection)
    expect(result.sample).toMatchObject({ count: 2, min: 35, max: 45 })
    expect([...result.classes]).toEqual([1, 1, 2, 2, 2, 3, 3, 0])
    const wider = analyzeImageData(image(), 50, undefined, masks, { ...selection, tolerance: 40 })
    expect(wider.classes[3]).toBe(1)
    expect(wider.classes[4]).toBe(2)
  })

  it('uses no automatic coverage before a valid sample, and supports a brighter coverage sample', () => {
    const empty = analyzeImageData(image(), 75, undefined, masks, { mode: 'sample', sampleMask: new Int8Array(8).fill(-1) })
    expect(empty.sample).toBeNull()
    expect(empty.metrics.covered).toBe(0)
    const sampleMask = new Int8Array(8).fill(-1)
    sampleMask[4] = 1
    const result = analyzeImageData(image(), 50, undefined, masks, { mode: 'sample', sampleMask, tolerance: 0 })
    expect(result.classes[0]).toBe(2)
    expect(result.classes[4]).toBe(1)
  })

  it('does not learn from manually excluded artifacts, and handles an empty usable area', () => {
    const overrides = new Int8Array(8).fill(3)
    const result = analyzeImageData(image(), 50, overrides, masks, { mode: 'sample', sampleMask: new Int8Array(8).fill(1) })
    expect(result.sample).toBeNull()
    expect(result.metrics.total).toBe(0)
    expect(result.metrics.percentage).toBe(0)
    expect(result.metrics.faceTotal).toBe(7)
  })
})


describe('connected sample matching', () => {
  const analyze = (tones: number[], width: number, seeds: number[], overrides?: Int8Array, mask?: Uint8Array, tolerance = 12) => {
    const image = makeImageData(width, tones.length / width)
    tones.forEach((tone, i) => image.data.set([tone, tone, tone, 255], i * 4))
    const sampleMask = new Int8Array(tones.length).fill(-1)
    seeds.forEach((i) => { sampleMask[i] = 1 })
    return analyzeImageData(image, 50, overrides, {
      structuralMask: mask ?? new Uint8Array(tones.length).fill(1), zoneMap: new Uint8Array(tones.length),
    }, { mode: 'sample', sampleMask, tolerance })
  }

  it('does not select unrelated same-tone skin across an unmatched region', () => {
    expect([...analyze([40, 40, 180, 40, 40, 40], 6, [0]).classes]).toEqual([1, 1, 2, 2, 2, 2])
    expect([...analyze([40, 40, 180, 40, 40, 40], 6, [0, 4]).classes]).toEqual([1, 1, 2, 1, 1, 1])
  })

  it('learns separate reference tones without matching everything between them', () => {
    const result = analyze([40, 40, 90, 130, 130], 5, [0, 4])
    expect(result.sample?.ranges).toEqual([{ min: 28, max: 52 }, { min: 118, max: 142 }])
    expect([...result.classes]).toEqual([1, 1, 2, 1, 1])
  })

  it('treats reviewer gaps and anatomical/artifact exclusions as boundaries', () => {
    for (const value of [2, 3]) {
      const overrides = new Int8Array(7).fill(-1)
      overrides[3] = value
      expect([...analyze(new Array(7).fill(40), 7, [0], overrides).classes]).toEqual([1, 1, 1, value, 2, 2, 2])
    }
    const mask = new Uint8Array([1, 1, 3, 1, 1])
    expect([...analyze(new Array(5).fill(40), 5, [0], undefined, mask).classes]).toEqual([1, 1, 3, 2, 2])
  })

  it('does not wrap between rows or jump across diagonal pixels', () => {
    expect([...analyze([180, 40, 40, 180], 2, [1]).classes]).toEqual([2, 1, 2, 2])
  })

  it('does not let a stray bright seed broaden a reference patch across the face', () => {
    const tones = [...new Array(8).fill(40), 190, 190, 190]
    const result = analyze(tones, 11, [0, 1, 2, 3, 4, 5, 6, 7, 8], undefined, undefined, 5)
    expect(result.sample).toMatchObject({ min: 35, max: 45 })
    expect([...result.classes]).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2])
  })
})
