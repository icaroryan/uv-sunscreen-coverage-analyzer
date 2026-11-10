export type PixelKind = 0 | 1 | 2 | 3
export type ZoneKey = 'forehead' | 'nose' | 'leftCheek' | 'rightCheek'
export type CoverageMode = 'manual' | 'sample' | 'automatic'

export interface CoverageSample {
  count: number
  min: number
  max: number
  ranges: Array<{ min: number; max: number }>
}

export interface CoverageSelection {
  mode: CoverageMode
  sampleMask?: Int8Array
  tolerance?: number
}

export interface ZoneMetric {
  covered: number
  total: number
  percentage: number
}

export interface CoverageMetrics {
  faceTotal: number
  eyes: number
  lips: number
  otherExcluded: number
  covered: number
  gaps: number
  ignored: number
  total: number
  percentage: number
  zones: Record<ZoneKey, ZoneMetric>
}

export interface AnalysisResult {
  sample: CoverageSample | null
  classes: Uint8Array
  automaticClasses: Uint8Array
  structuralMask: Uint8Array
  threshold: number
  metrics: CoverageMetrics
}

export interface AnalysisMasks {
  structuralMask: Uint8Array
  zoneMap: Uint8Array
  exclusionMap?: Uint8Array
}

// Separate reference patches keep their own tone. Taking a median per patch
// avoids learning a wide band from a stroke that crosses a bright/dark edge.
export function coverageSample(gray: Uint8Array, masks: AnalysisMasks, width: number, selection?: CoverageSelection, overrides?: Int8Array): CoverageSample | null {
  if (selection?.mode !== 'sample' || !selection.sampleMask) return null
  const selected = (i: number) => selection.sampleMask![i] === 1 && masks.structuralMask[i] === 1 && !(overrides && overrides[i] >= 2)
  const visited = new Uint8Array(gray.length)
  const queue = new Int32Array(gray.length)
  const centers = new Set<number>()
  let count = 0
  for (let seed = 0; seed < gray.length; seed += 1) {
    if (visited[seed] || !selected(seed)) continue
    const histogram = new Uint32Array(256)
    let head = 0
    let tail = 1
    queue[0] = seed
    visited[seed] = 1
    while (head < tail) {
      const i = queue[head++]
      histogram[gray[i]] += 1
      const x = i % width
      for (let direction = 0; direction < 4; direction += 1) {
        if ((direction === 0 && x === 0) || (direction === 1 && x === width - 1)) continue
        const neighbor = i + (direction === 0 ? -1 : direction === 1 ? 1 : direction === 2 ? -width : width)
        if (neighbor < 0 || neighbor >= gray.length || visited[neighbor] || !selected(neighbor)) continue
        visited[neighbor] = 1
        queue[tail++] = neighbor
      }
    }
    count += tail
    let cumulative = 0
    for (let tone = 0; tone < 256; tone += 1) {
      cumulative += histogram[tone]
      if (cumulative >= Math.ceil(tail / 2)) { centers.add(tone); break }
    }
  }
  if (!count) return null
  const tolerance = Math.max(0, Math.min(80, selection.tolerance ?? 12))
  const ranges = [...centers].sort((a, b) => a - b).map((tone) => ({ min: Math.max(0, tone - tolerance), max: Math.min(255, tone + tolerance) }))
  return { count, min: ranges[0].min, max: ranges[ranges.length - 1].max, ranges }
}

// Grow only out of painted reference pixels. Similar pixels elsewhere stay
// gaps until a reference is added there. Marked gaps and exclusions are walls.
function growSampleCoverage(gray: Uint8Array, masks: AnalysisMasks, width: number, selection: CoverageSelection, sample: CoverageSample, overrides?: Int8Array) {
  const covered = new Uint8Array(gray.length)
  const allowed = new Uint8Array(256)
  for (const range of sample.ranges) allowed.fill(1, range.min, range.max + 1)
  const queue = new Int32Array(gray.length)
  let head = 0
  let tail = 0
  for (let i = 0; i < gray.length; i += 1) {
    if (selection.sampleMask?.[i] !== 1 || masks.structuralMask[i] !== 1 || (overrides && overrides[i] >= 2)) continue
    covered[i] = 1
    queue[tail++] = i
  }
  const edgeLimit = Math.max(4, selection.tolerance ?? 12)
  while (head < tail) {
    const i = queue[head++]
    const x = i % width
    for (let direction = 0; direction < 4; direction += 1) {
      if ((direction === 0 && x === 0) || (direction === 1 && x === width - 1)) continue
      const neighbor = i + (direction === 0 ? -1 : direction === 1 ? 1 : direction === 2 ? -width : width)
      if (neighbor < 0 || neighbor >= gray.length || covered[neighbor] || masks.structuralMask[neighbor] !== 1) continue
      if ((overrides && overrides[neighbor] >= 2) || !allowed[gray[neighbor]] || Math.abs(gray[neighbor] - gray[i]) > edgeLimit) continue
      covered[neighbor] = 1
      queue[tail++] = neighbor
    }
  }
  return covered
}

const zoneKeys: ZoneKey[] = ['forehead', 'nose', 'leftCheek', 'rightCheek']

export function zoneFor(nx: number, ny: number): ZoneKey {
  if (ny < 0.405) return 'forehead'
  if (Math.abs(nx - 0.5) < 0.105 && ny < 0.69) return 'nose'
  return nx < 0.5 ? 'leftCheek' : 'rightCheek'
}

export function otsuThreshold(histogram: Uint32Array, total: number) {
  if (!total) return 112
  let sum = 0
  for (let i = 0; i < 256; i += 1) sum += i * histogram[i]

  let sumBackground = 0
  let weightBackground = 0
  let bestVariance = -1
  let threshold = 112

  for (let i = 0; i < 256; i += 1) {
    weightBackground += histogram[i]
    if (!weightBackground) continue
    const weightForeground = total - weightBackground
    if (!weightForeground) break
    sumBackground += i * histogram[i]
    const meanBackground = sumBackground / weightBackground
    const meanForeground = (sum - sumBackground) / weightForeground
    const variance = weightBackground * weightForeground * (meanBackground - meanForeground) ** 2
    if (variance > bestVariance) {
      bestVariance = variance
      threshold = i
    }
  }
  return threshold
}

export function analyzeImageData(
  imageData: ImageData,
  sensitivity = 50,
  overrides?: Int8Array,
  masks?: AnalysisMasks,
  selection: CoverageSelection = { mode: 'automatic' },
): AnalysisResult {
  const { width, height, data } = imageData
  const length = width * height
  const gray = new Uint8Array(length)
  if (!masks || masks.structuralMask.length !== length || masks.zoneMap.length !== length) {
    throw new Error('A validated face mask is required before coverage analysis.')
  }
  const structuralMask = masks.structuralMask
  const histogram = new Uint32Array(256)
  let usefulPixels = 0

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      const offset = index * 4
      const luminance = Math.round(
        data[offset] * 0.299 + data[offset + 1] * 0.587 + data[offset + 2] * 0.114,
      )
      gray[index] = luminance
      const kind = structuralMask[index]
      if (kind === 1) {
        histogram[luminance] += 1
        usefulPixels += 1
      }
    }
  }

  const autoThreshold = otsuThreshold(histogram, usefulPixels)
  const threshold = Math.max(28, Math.min(224, Math.round(autoThreshold + (sensitivity - 50) * 1.18)))
  const automaticClasses = new Uint8Array(length)
  const sample = coverageSample(gray, masks, width, selection, overrides)
  const sampleCoverage = sample ? growSampleCoverage(gray, masks, width, selection, sample, overrides) : null

  for (let i = 0; i < length; i += 1) {
    if (structuralMask[i] === 0) continue
    if (structuralMask[i] === 3) {
      automaticClasses[i] = 3
      continue
    }
    automaticClasses[i] = selection.mode === 'manual' ? 2
      : selection.mode === 'sample' ? (sampleCoverage?.[i] ? 1 : 2)
        : gray[i] <= threshold ? 1 : 2
  }

  // Remove only truly isolated threshold noise. Broad or connected findings are
  // intentionally preserved for reviewer interpretation.
  const cleanedAutomatic = automaticClasses.slice()
  for (let y = 1; selection.mode === 'automatic' && y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x
      const current = automaticClasses[index]
      if (structuralMask[index] !== 1 || (current !== 1 && current !== 2)) continue
      let opposite = 0
      let comparable = 0
      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          if (!offsetX && !offsetY) continue
          const neighbor = index + offsetY * width + offsetX
          if (structuralMask[neighbor] !== 1) continue
          comparable += 1
          if (automaticClasses[neighbor] !== current) opposite += 1
        }
      }
      if (comparable === 8 && opposite >= 7) cleanedAutomatic[index] = current === 1 ? 2 : 1
    }
  }

  const classes = cleanedAutomatic.slice()
  if (overrides) {
    for (let i = 0; i < length; i += 1) {
      if (structuralMask[i] === 1 && overrides[i] >= 1) classes[i] = overrides[i]
    }
  }

  return {
    sample,
    classes,
    automaticClasses: cleanedAutomatic,
    structuralMask,
    threshold,
    metrics: computeMetrics(classes, width, height, masks.zoneMap, masks.exclusionMap),
  }
}

export function computeMetrics(classes: Uint8Array, width: number, height: number, zoneMap?: Uint8Array, exclusionMap?: Uint8Array): CoverageMetrics {
  const zones = Object.fromEntries(
    zoneKeys.map((key) => [key, { covered: 0, total: 0, percentage: 0 }]),
  ) as Record<ZoneKey, ZoneMetric>
  let covered = 0
  let gaps = 0
  let ignored = 0
  let eyes = 0
  let lips = 0

  for (let i = 0; i < classes.length; i += 1) {
    const kind = classes[i]
    if (kind === 0) continue
    if (kind === 3) {
      ignored += 1
      if (exclusionMap?.[i] === 1) eyes += 1
      if (exclusionMap?.[i] === 2) lips += 1
      continue
    }
    const x = i % width
    const y = Math.floor(i / width)
    const zoneIndex = zoneMap?.[i]
    const zoneKey = zoneIndex === undefined ? zoneFor(x / width, y / height) : zoneKeys[zoneIndex]
    const zone = zones[zoneKey]
    zone.total += 1
    if (kind === 1) {
      covered += 1
      zone.covered += 1
    } else {
      gaps += 1
    }
  }

  for (const key of zoneKeys) {
    const zone = zones[key]
    zone.percentage = zone.total ? Math.round((zone.covered / zone.total) * 100) : 0
  }

  const total = covered + gaps
  return {
    faceTotal: total + ignored,
    eyes,
    lips,
    otherExcluded: ignored - eyes - lips,
    covered,
    gaps,
    ignored,
    total,
    percentage: total ? Math.round((covered / total) * 10000) / 100 : 0,
    zones,
  }
}

export function paintOverride(
  overrides: Int8Array,
  structuralMask: Uint8Array,
  width: number,
  height: number,
  centerX: number,
  centerY: number,
  radius: number,
  value: -1 | 1 | 2 | 3,
) {
  if (radius <= 0.5) {
    const x = Math.max(0, Math.min(width - 1, Math.floor(centerX)))
    const y = Math.max(0, Math.min(height - 1, Math.floor(centerY)))
    const index = y * width + x
    if (structuralMask[index] === 1) overrides[index] = value
    return
  }
  const minX = Math.max(0, Math.floor(centerX - radius))
  const maxX = Math.min(width - 1, Math.ceil(centerX + radius))
  const minY = Math.max(0, Math.floor(centerY - radius))
  const maxY = Math.min(height - 1, Math.ceil(centerY + radius))
  const radiusSquared = radius * radius
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if ((x + 0.5 - centerX) ** 2 + (y + 0.5 - centerY) ** 2 > radiusSquared) continue
      const index = y * width + x
      if (structuralMask[index] === 1) overrides[index] = value
    }
  }
}

export function paintOverrideSegment(
  overrides: Int8Array,
  structuralMask: Uint8Array,
  width: number,
  height: number,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  radius: number,
  value: -1 | 1 | 2 | 3,
) {
  if (radius <= 0.5 && Math.hypot(endX - startX, endY - startY) < 0.5) {
    paintOverride(overrides, structuralMask, width, height, endX, endY, radius, value)
    return
  }
  const minX = Math.max(0, Math.floor(Math.min(startX, endX) - radius))
  const maxX = Math.min(width - 1, Math.ceil(Math.max(startX, endX) + radius))
  const minY = Math.max(0, Math.floor(Math.min(startY, endY) - radius))
  const maxY = Math.min(height - 1, Math.ceil(Math.max(startY, endY) + radius))
  const segmentX = endX - startX
  const segmentY = endY - startY
  const lengthSquared = segmentX ** 2 + segmentY ** 2
  const radiusSquared = Math.max(0.25, radius ** 2)

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const pointX = x + 0.5
      const pointY = y + 0.5
      const amount = lengthSquared
        ? Math.max(0, Math.min(1, ((pointX - startX) * segmentX + (pointY - startY) * segmentY) / lengthSquared))
        : 0
      const closestX = startX + segmentX * amount
      const closestY = startY + segmentY * amount
      if ((pointX - closestX) ** 2 + (pointY - closestY) ** 2 > radiusSquared) continue
      const index = y * width + x
      if (structuralMask[index] === 1) overrides[index] = value
    }
  }
}

export function detectGlareCandidates(
  imageData: ImageData,
  structuralMask: Uint8Array,
  automaticClasses: Uint8Array,
) {
  const { width, height, data } = imageData
  const length = width * height
  const candidates = new Uint8Array(length)
  if (structuralMask.length !== length || automaticClasses.length !== length) return candidates
  const gray = new Uint8Array(length)
  const histogram = new Uint32Array(256)
  let useful = 0
  for (let index = 0; index < length; index += 1) {
    const offset = index * 4
    const luminance = Math.round(data[offset] * 0.299 + data[offset + 1] * 0.587 + data[offset + 2] * 0.114)
    gray[index] = luminance
    if (structuralMask[index] === 1 && automaticClasses[index] === 2) {
      histogram[luminance] += 1
      useful += 1
    }
  }
  if (useful < 32) return candidates
  const percentile = (fraction: number) => {
    const target = useful * fraction
    let count = 0
    for (let value = 0; value < 256; value += 1) {
      count += histogram[value]
      if (count >= target) return value
    }
    return 255
  }
  const bright = percentile(0.9)
  const seedBright = percentile(0.97)
  const integralWidth = width + 1
  const integral = new Float64Array((width + 1) * (height + 1))
  for (let y = 0; y < height; y += 1) {
    let rowSum = 0
    for (let x = 0; x < width; x += 1) {
      rowSum += gray[y * width + x]
      integral[(y + 1) * integralWidth + x + 1] = integral[y * integralWidth + x + 1] + rowSum
    }
  }
  const radius = Math.max(4, Math.min(32, Math.round(Math.min(width, height) * 0.025)))
  const localMean = (x: number, y: number) => {
    const x0 = Math.max(0, x - radius)
    const y0 = Math.max(0, y - radius)
    const x1 = Math.min(width, x + radius + 1)
    const y1 = Math.min(height, y + radius + 1)
    const sum = integral[y1 * integralWidth + x1] - integral[y0 * integralWidth + x1]
      - integral[y1 * integralWidth + x0] + integral[y0 * integralWidth + x0]
    return sum / Math.max(1, (x1 - x0) * (y1 - y0))
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      if (structuralMask[index] !== 1 || automaticClasses[index] !== 2) continue
      const residual = gray[index] - localMean(x, y)
      if (gray[index] >= seedBright && residual >= 8) candidates[index] = 1
    }
  }
  // Grow conservative seeds through adjacent bright, locally elevated gap pixels.
  for (let pass = 0; pass < 2; pass += 1) {
    const source = candidates.slice()
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const index = y * width + x
        if (source[index] || structuralMask[index] !== 1 || automaticClasses[index] !== 2) continue
        const touchesSeed = source[index - 1] || source[index + 1] || source[index - width] || source[index + width]
        if (touchesSeed && gray[index] >= bright && gray[index] - localMean(x, y) >= 4) candidates[index] = 1
      }
    }
  }
  return candidates
}

export function createOverlayImageData(
  classes: Uint8Array,
  width: number,
  height: number,
  opacity: number,
) {
  const image = new ImageData(width, height)
  const alpha = Math.round(255 * opacity)
  for (let i = 0; i < classes.length; i += 1) {
    const offset = i * 4
    switch (classes[i]) {
      case 1:
        image.data[offset] = 31
        image.data[offset + 1] = 207
        image.data[offset + 2] = 181
        image.data[offset + 3] = alpha
        break
      case 2:
        image.data[offset] = 250
        image.data[offset + 1] = 105
        image.data[offset + 2] = 91
        image.data[offset + 3] = alpha
        break
      case 3:
        image.data[offset] = 185
        image.data[offset + 1] = 181
        image.data[offset + 2] = 193
        image.data[offset + 3] = Math.round(alpha * 0.65)
        break
      default:
        image.data[offset + 3] = 0
    }
  }
  return image
}
