import type { AnalysisMasks } from './analysis'

export interface AssistGuide {
  width: number
  height: number
  imageWidth: number
  imageHeight: number
  scale: number
  tones: Float32Array
  valid: Uint8Array
}

// Work on averaged neighborhoods, rather than making a separate decision for
// every grain/noise pixel. The analysis/export grid still stays full resolution.
export function createAssistGuide(image: ImageData, masks: AnalysisMasks): AssistGuide {
  const scale = Math.max(1, Math.round(Math.min(image.width, image.height) / 240))
  const width = Math.ceil(image.width / scale)
  const height = Math.ceil(image.height / scale)
  const tones = new Float32Array(width * height)
  const counts = new Uint16Array(tones.length)
  const valid = new Uint8Array(tones.length)
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const i = y * image.width + x
      if (masks.structuralMask[i] !== 1) continue
      const cell = Math.floor(y / scale) * width + Math.floor(x / scale)
      const p = i * 4
      tones[cell] += image.data[p] * .299 + image.data[p + 1] * .587 + image.data[p + 2] * .114
      counts[cell] += 1
    }
  }
  for (let i = 0; i < tones.length; i += 1) {
    if (counts[i]) { tones[i] /= counts[i]; valid[i] = 1 }
  }
  // Two small Gaussian passes suppress texture without averaging across the
  // whole face. Feature/face boundaries are never used as reference skin.
  let smooth = tones
  for (let pass = 0; pass < 2; pass += 1) {
    const next = new Float32Array(tones.length)
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = y * width + x
        if (!valid[i]) continue
        let sum = 0; let weight = 0
        for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx; const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
          const n = ny * width + nx
          if (!valid[n]) continue
          // Avoid blurring a major dark/light border into the neighboring region.
          if (Math.abs(smooth[n] - smooth[i]) > 32) continue
          const w = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1)
          sum += smooth[n] * w; weight += w
        }
        next[i] = weight ? sum / weight : smooth[i]
      }
    }
    smooth = next
  }
  return { width, height, imageWidth: image.width, imageHeight: image.height, scale, tones: smooth, valid }
}

function neighbors(i: number, width: number, length: number, visit: (n: number) => void) {
  const x = i % width
  if (x > 0) visit(i - 1)
  if (x < width - 1) visit(i + 1)
  if (i >= width) visit(i - width)
  if (i + width < length) visit(i + width)
}

function morphology(source: Uint8Array, valid: Uint8Array, width: number, height: number, dilate: boolean) {
  const result = new Uint8Array(source.length)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = y * width + x
    if (!valid[i]) continue
    let value = dilate ? 0 : 1
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
      if (dx * dx + dy * dy > 5) continue
      const nx = x + dx; const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
      const n = ny * width + nx
      if (!valid[n]) continue
      if (dilate ? source[n] : !source[n]) value = dilate ? 1 : 0
    }
    result[i] = value
  }
  return result
}

export function assistPaintRegion(guide: AssistGuide, masks: AnalysisMasks, stroke: Int8Array, overrides: Int8Array, reach = 24) {
  const { width, height, tones, imageWidth, imageHeight, scale } = guide
  const valid = guide.valid.slice()
  const seeds = new Uint8Array(valid.length)
  for (let y = 0; y < imageHeight; y += 1) for (let x = 0; x < imageWidth; x += 1) {
    const i = y * imageWidth + x
    const cell = Math.floor(y / scale) * width + Math.floor(x / scale)
    if (masks.structuralMask[i] === 3 || overrides[i] === 2 || overrides[i] === 3) valid[cell] = 0
    if (stroke[i] === 1 && masks.structuralMask[i] === 1 && overrides[i] < 2) seeds[cell] = 1
  }
  // A robust tone model plus a spatial limit keeps a long shaded stroke
  // from turning into permission to select similarly colored skin everywhere.
  const histogram = new Uint32Array(256)
  let seedCount = 0
  const distance = new Float32Array(valid.length).fill(1e6)
  let faceMinX = width; let faceMaxX = 0
  for (let i = 0; i < seeds.length; i += 1) {
    if (guide.valid[i]) { faceMinX = Math.min(faceMinX, i % width); faceMaxX = Math.max(faceMaxX, i % width) }
    if (seeds[i] && valid[i]) { histogram[Math.round(tones[i])] += 1; seedCount += 1; distance[i] = 0 }
  }
  let median = 0; let cumulative = 0
  for (let tone = 0; tone < 256; tone += 1) {
    cumulative += histogram[tone]
    if (cumulative >= Math.max(1, Math.ceil(seedCount / 2))) { median = tone; break }
  }
  const tolerance = Math.max(4, Math.min(64, reach))
  const allowed = new Uint8Array(256)
  allowed.fill(1, Math.max(0, median - tolerance), Math.min(256, median + tolerance + 1))
  // A two-pass chamfer distance gives each stroke a local, rounded neighborhood.
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = y * width + x
    if (x > 0) distance[i] = Math.min(distance[i], distance[i - 1] + 1)
    if (y > 0) {
      distance[i] = Math.min(distance[i], distance[i - width] + 1)
      if (x > 0) distance[i] = Math.min(distance[i], distance[i - width - 1] + Math.SQRT2)
      if (x < width - 1) distance[i] = Math.min(distance[i], distance[i - width + 1] + Math.SQRT2)
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) for (let x = width - 1; x >= 0; x -= 1) {
    const i = y * width + x
    if (x < width - 1) distance[i] = Math.min(distance[i], distance[i + 1] + 1)
    if (y < height - 1) {
      distance[i] = Math.min(distance[i], distance[i + width] + 1)
      if (x > 0) distance[i] = Math.min(distance[i], distance[i + width - 1] + Math.SQRT2)
      if (x < width - 1) distance[i] = Math.min(distance[i], distance[i + width + 1] + Math.SQRT2)
    }
  }
  const radius = Math.max(6, (faceMaxX - faceMinX + 1) * (.15 + tolerance / 240))
  for (let i = 0; i < valid.length; i += 1) if (distance[i] > radius) valid[i] = 0
  const covered = new Uint8Array(valid.length)
  const queue = new Int32Array(valid.length)
  let head = 0; let tail = 0
  for (let i = 0; i < seeds.length; i += 1) if (seeds[i] && valid[i]) { covered[i] = 1; queue[tail++] = i }
  while (head < tail) {
    const i = queue[head++]
    neighbors(i, width, covered.length, (n) => {
      if (covered[n] || !valid[n] || !allowed[Math.round(tones[n])] || Math.abs(tones[n] - tones[i]) > Math.max(8, tolerance * .65)) return
      covered[n] = 1; queue[tail++] = n
    })
  }
  // Close grain-sized perforations and round the boundary. Larger uncovered
  // islands and explicit negative/excluded marks remain visible.
  let solid = morphology(morphology(covered, valid, width, height, true), valid, width, height, false)
  const seen = new Uint8Array(valid.length)
  for (let seed = 0; seed < solid.length; seed += 1) {
    if (solid[seed] || seen[seed] || !valid[seed]) continue
    head = 0; tail = 1; queue[0] = seed; seen[seed] = 1
    let exterior = false
    while (head < tail) {
      const i = queue[head++]
      if (i < width || i >= solid.length - width || i % width === 0 || i % width === width - 1) exterior = true
      neighbors(i, width, solid.length, (n) => {
        if (!valid[n]) exterior = true
        else if (!solid[n] && !seen[n]) { seen[n] = 1; queue[tail++] = n }
      })
    }
    if (!exterior && tail <= 64) for (let j = 0; j < tail; j += 1) solid[queue[j]] = 1
  }
  // Cleanup may not create an unrelated component on the far side of a wall.
  const connected = new Uint8Array(valid.length)
  head = 0; tail = 0
  for (let i = 0; i < seeds.length; i += 1) if (seeds[i] && valid[i]) { solid[i] = 1; connected[i] = 1; queue[tail++] = i }
  while (head < tail) {
    const i = queue[head++]
    neighbors(i, width, solid.length, (n) => {
      if (!connected[n] && valid[n] && solid[n]) { connected[n] = 1; queue[tail++] = n }
    })
  }
  const result = new Uint8Array(imageWidth * imageHeight)
  for (let y = 0; y < imageHeight; y += 1) for (let x = 0; x < imageWidth; x += 1) {
    const i = y * imageWidth + x
    if (masks.structuralMask[i] !== 1 || overrides[i] >= 2) continue
    const gx = Math.max(0, Math.min(width - 1, (x + .5) / scale - .5))
    const gy = Math.max(0, Math.min(height - 1, (y + .5) / scale - .5))
    const x0 = Math.floor(gx); const y0 = Math.floor(gy)
    const x1 = Math.min(width - 1, x0 + 1); const y1 = Math.min(height - 1, y0 + 1)
    const fx = gx - x0; const fy = gy - y0
    const value = (connected[y0 * width + x0] * (1 - fx) + connected[y0 * width + x1] * fx) * (1 - fy)
      + (connected[y1 * width + x0] * (1 - fx) + connected[y1 * width + x1] * fx) * fy
    if (value >= .5 || stroke[i] === 1) result[i] = 1
  }
  return result
}

// A closed freehand outline is a deterministic way to specify a region when
// appearance alone is ambiguous. Fill uses the same intrinsic pixel grid.
export function fillPaintOutline(overrides: Int8Array, mask: Uint8Array, width: number, height: number, points: Array<{ x: number; y: number }>, value: 1 | 2 = 1) {
  if (points.length < 3) return
  const minY = Math.max(0, Math.floor(points.reduce((value, p) => Math.min(value, p.y), height)))
  const maxY = Math.min(height - 1, Math.ceil(points.reduce((value, p) => Math.max(value, p.y), 0)))
  for (let y = minY; y <= maxY; y += 1) {
    const hits: number[] = []
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i]; const b = points[(i + 1) % points.length]
      if ((a.y > y + .5) !== (b.y > y + .5)) hits.push(a.x + (y + .5 - a.y) * (b.x - a.x) / (b.y - a.y))
    }
    hits.sort((a, b) => a - b)
    for (let j = 0; j + 1 < hits.length; j += 2) {
      for (let x = Math.max(0, Math.ceil(hits[j] - .5)); x <= Math.min(width - 1, Math.floor(hits[j + 1] - .5)); x += 1) {
        const i = y * width + x
        if (mask[i] === 1 && overrides[i] !== 3) overrides[i] = value
      }
    }
  }
}
