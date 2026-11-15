import { describe, expect, it, vi, afterEach } from 'vitest'
import { assistPaintRegion, createAssistGuide, fillPaintOutline } from './assistedPaint'
import { analyzeImageData, createOverlayImageData } from './analysis'

function fixture(width = 90, height = 90, tone: (x: number, y: number) => number = (x, y) => x >= 15 && x < 75 && y >= 15 && y < 75 ? 70 : 190) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const value = tone(x, y)
    data.set([value, value, value, 255], (y * width + x) * 4)
  }
  const image = { width, height, data } as ImageData
  const masks = { structuralMask: new Uint8Array(width * height).fill(1), zoneMap: new Uint8Array(width * height) }
  const overrides = new Int8Array(width * height).fill(-1)
  const stroke = new Int8Array(width * height).fill(-1)
  stroke[Math.floor(height / 2) * width + Math.floor(width / 2)] = 1
  return { image, masks, overrides, stroke }
}

describe('assisted region painting', () => {
  it('fills a noisy patch as a solid binary region and stops at its major boundary', () => {
    const f = fixture(90, 90, (x, y) => x >= 15 && x < 75 && y >= 15 && y < 75 ? 70 + ((x * 17 + y * 31) % 29) - 14 : 190)
    for (let x = 25; x < 65; x += 1) f.stroke[45 * 90 + x] = 1
    const result = assistPaintRegion(createAssistGuide(f.image, f.masks), f.masks, f.stroke, f.overrides)
    for (let y = 26; y < 64; y += 1) for (let x = 26; x < 64; x += 1) expect(result[y * 90 + x]).toBe(1)
    expect(result[5 * 90 + 5]).toBe(0)
    expect(new Set(result)).toEqual(new Set([0, 1]))
  })

  it('averages away coarse acquisition grain at the full analysis resolution', () => {
    const f = fixture(720, 720, (x, y) => x >= 180 && x < 540 && y >= 180 && y < 540 ? 80 + ((x * 37 + y * 61) % 81) - 40 : 190)
    for (let x = 200; x < 520; x += 1) f.stroke[360 * 720 + x] = 1
    const guide = createAssistGuide(f.image, f.masks)
    expect(guide.scale).toBe(3)
    const result = assistPaintRegion(guide, f.masks, f.stroke, f.overrides)
    let holes = 0
    for (let y = 210; y < 510; y += 1) for (let x = 210; x < 510; x += 1) if (!result[y * 720 + x]) holes += 1
    expect(holes).toBe(0)
  })

  it('keeps a large unpainted island while filling small texture holes', () => {
    const f = fixture(100, 100, (x, y) => {
      if (x >= 10 && x < 90 && y >= 10 && y < 90) {
        if (x >= 60 && x < 76 && y >= 30 && y < 46) return 190
        if (x === 35 && y === 35) return 190
        return 70
      }
      return 190
    })
    for (let x = 30; x < 75; x += 1) f.stroke[50 * 100 + x] = 1
    const result = assistPaintRegion(createAssistGuide(f.image, f.masks), f.masks, f.stroke, f.overrides)
    expect(result[35 * 100 + 35]).toBe(1)
    expect(result[38 * 100 + 68]).toBe(0)
  })

  it('preserves eyes and explicit gaps/artifacts, with no fill across a complete gap wall', () => {
    const f = fixture(90, 90, () => 70)
    f.stroke.fill(-1); f.stroke[45 * 90 + 20] = 1
    for (let y = 0; y < 90; y += 1) f.overrides[y * 90 + 45] = 2
    f.overrides[40 * 90 + 25] = 3
    f.masks.structuralMask[35 * 90 + 25] = 3
    const result = assistPaintRegion(createAssistGuide(f.image, f.masks), f.masks, f.stroke, f.overrides)
    expect(result[45 * 90 + 20]).toBe(1)
    expect(result[45 * 90 + 70]).toBe(0)
    expect(result[40 * 90 + 25]).toBe(0)
    expect(result[35 * 90 + 25]).toBe(0)
  })

  it('keeps similarly colored distant skin out of a local fill', () => {
    const f = fixture(180, 180, () => 80)
    f.stroke.fill(-1); f.stroke[40 * 180 + 40] = 1
    const result = assistPaintRegion(createAssistGuide(f.image, f.masks), f.masks, f.stroke, f.overrides)
    expect(result[40 * 180 + 40]).toBe(1)
    expect(result[140 * 180 + 140]).toBe(0)
  })

  it('commits a whole fill without reinterpreting it when another stroke is added', () => {
    const f = fixture(90, 90, (x) => x < 35 ? 70 : x > 55 ? 120 : 200)
    const guide = createAssistGuide(f.image, f.masks)
    f.stroke.fill(-1); f.stroke[45 * 90 + 20] = 1
    const first = assistPaintRegion(guide, f.masks, f.stroke, f.overrides)
    first.forEach((value, i) => { if (value) f.overrides[i] = 1 })
    const beforeSecond = f.overrides.slice()
    f.stroke.fill(-1); f.stroke[45 * 90 + 70] = 1
    const second = assistPaintRegion(guide, f.masks, f.stroke, f.overrides)
    second.forEach((value, i) => { if (value) f.overrides[i] = 1 })
    beforeSecond.forEach((value, i) => { if (value === 1) expect(f.overrides[i]).toBe(1) })
    expect(f.overrides[45 * 90 + 70]).toBe(1)
    const analyzed = analyzeImageData(f.image, 50, f.overrides, f.masks, { mode: 'assisted' })
    expect(analyzed.metrics.covered).toBe(f.overrides.filter((value) => value === 1).length)
  })
})

describe('outline and fill', () => {
  it('marks an outlined gap while preserving excluded pixels', () => {
    const f = fixture(20, 20)
    f.overrides.fill(1)
    f.overrides[10 * 20 + 10] = 3
    f.masks.structuralMask[9 * 20 + 9] = 3
    fillPaintOutline(f.overrides, f.masks.structuralMask, 20, 20, [{ x: 4, y: 4 }, { x: 16, y: 4 }, { x: 16, y: 16 }, { x: 4, y: 16 }], 2)
    expect(f.overrides[8 * 20 + 8]).toBe(2)
    expect(f.overrides[10 * 20 + 10]).toBe(3)
    expect(f.overrides[9 * 20 + 9]).toBe(1)
    expect(f.overrides[2 * 20 + 2]).toBe(1)
  })
  it('fills the closed interior, clips to facial skin, and preserves excluded artifacts', () => {
    const f = fixture(20, 20)
    f.masks.structuralMask[10 * 20 + 10] = 3
    f.overrides[10 * 20 + 11] = 3
    fillPaintOutline(f.overrides, f.masks.structuralMask, 20, 20, [{ x: 4, y: 4 }, { x: 16, y: 4 }, { x: 16, y: 16 }, { x: 4, y: 16 }])
    expect(f.overrides[5 * 20 + 5]).toBe(1)
    expect(f.overrides[10 * 20 + 10]).toBe(-1)
    expect(f.overrides[10 * 20 + 11]).toBe(3)
    expect(f.overrides[2 * 20 + 2]).toBe(-1)
    expect(f.overrides.filter((value) => value === 1).length).toBe(142)
  })
})

afterEach(() => vi.unstubAllGlobals())
describe('original-photo coverage overlay', () => {
  it('leaves gaps and exclusions transparent by default; outline view leaves interiors visible', () => {
    vi.stubGlobal('ImageData', class { width: number; height: number; data: Uint8ClampedArray; constructor(width: number, height: number) { this.width = width; this.height = height; this.data = new Uint8ClampedArray(width * height * 4) } })
    const classes = new Uint8Array(15 * 15).fill(1)
    classes[0] = 2; classes[1] = 3
    const fill = createOverlayImageData(classes, 15, 15, .4)
    expect(fill.data[3]).toBe(0)
    expect(fill.data[7]).toBe(0)
    expect(fill.data[(7 * 15 + 7) * 4 + 3]).toBe(102)
    const outlines = createOverlayImageData(classes, 15, 15, .4, { outlineOnly: true })
    expect(outlines.data[(7 * 15 + 7) * 4 + 3]).toBe(0)
    expect(outlines.data[(7 * 15) * 4 + 3]).toBeGreaterThan(0)
    const gaps = createOverlayImageData(classes, 15, 15, .4, { showGaps: true })
    expect(gaps.data[3]).toBe(102)
  })
})
