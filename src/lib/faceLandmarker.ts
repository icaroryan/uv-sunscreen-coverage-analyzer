import { FaceLandmarker, FilesetResolver, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import {
  FaceGeometry,
  NormalizedPoint,
  validateGeometry,
} from './faceGeometry'

export const FACE_LANDMARKER_MODEL = 'MediaPipe Face Landmarker float16 v1'
export const FACE_LANDMARKER_SHA256 = '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'
export const FACE_LANDMARKER_RUNTIME = '@mediapipe/tasks-vision 1.0.1'

let landmarkerPromise: Promise<FaceLandmarker> | null = null

function getLandmarker() {
  if (!landmarkerPromise) {
    const base = import.meta.env.BASE_URL
    landmarkerPromise = FilesetResolver.forVisionTasks(`${base}wasm`).then((vision) => FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: `${base}models/face_landmarker.task`,
        delegate: 'CPU',
      },
      runningMode: 'IMAGE',
      numFaces: 5,
      minFaceDetectionConfidence: 0.42,
      minFacePresenceConfidence: 0.42,
      minTrackingConfidence: 0.5,
    }))
  }
  return landmarkerPromise
}

function cycleComponents(connections: Array<{ start: number; end: number }>) {
  const adjacency = new Map<number, number[]>()
  for (const { start, end } of connections) {
    adjacency.set(start, [...(adjacency.get(start) ?? []), end])
    adjacency.set(end, [...(adjacency.get(end) ?? []), start])
  }

  const remaining = new Set(adjacency.keys())
  const cycles: number[][] = []
  while (remaining.size) {
    const start = remaining.values().next().value as number
    const cycle: number[] = []
    let previous = -1
    let current = start
    do {
      cycle.push(current)
      remaining.delete(current)
      const neighbors = adjacency.get(current) ?? []
      const next = neighbors.find((value) => value !== previous) ?? start
      previous = current
      current = next
    } while (current !== start && cycle.length <= adjacency.size + 1)
    if (cycle.length >= 3) cycles.push(cycle)
  }
  return cycles
}

function signedArea(points: NormalizedPoint[]) {
  let area = 0
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index]
    const next = points[(index + 1) % points.length]
    area += current.x * next.y - next.x * current.y
  }
  return area / 2
}

function largestContour(
  landmarks: NormalizedLandmark[],
  connections: Array<{ start: number; end: number }>,
) {
  const candidates = cycleComponents(connections).map((cycle) => cycle.map((index) => ({
    x: landmarks[index].x,
    y: landmarks[index].y,
    z: landmarks[index].z,
  })))
  return candidates.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))[0] ?? []
}

function averageY(points: NormalizedLandmark[], indexes: number[]) {
  return indexes.reduce((sum, index) => sum + points[index].y, 0) / indexes.length
}

function contourFromIndexes(landmarks: NormalizedLandmark[], indexes: number[]) {
  return indexes.map((index) => ({
    x: landmarks[index].x,
    y: landmarks[index].y,
    z: landmarks[index].z,
  }))
}

function ellipseBetween(
  landmarks: NormalizedLandmark[],
  startIndex: number,
  endIndex: number,
  fallbackScale: number,
) {
  const start = landmarks[startIndex]
  const end = landmarks[endIndex]
  const dx = end.x - start.x
  const dy = end.y - start.y
  const length = Math.max(fallbackScale, Math.hypot(dx, dy))
  const unitX = dx / Math.max(Number.EPSILON, Math.hypot(dx, dy))
  const unitY = dy / Math.max(Number.EPSILON, Math.hypot(dx, dy))
  const centerX = (start.x + end.x) / 2
  const centerY = (start.y + end.y) / 2
  return Array.from({ length: 12 }, (_, index) => {
    const angle = -Math.PI / 2 + index / 12 * Math.PI * 2
    const along = Math.cos(angle) * length * 0.62
    const across = Math.sin(angle) * length * 0.3
    return {
      x: centerX + along * unitX - across * unitY,
      y: centerY + along * unitY + across * unitX,
      z: (start.z + end.z) / 2,
    }
  })
}

function geometryFromLandmarks(landmarks: NormalizedLandmark[], pass: 'raw' | 'contrast'): FaceGeometry {
  const faceOval = largestContour(landmarks, FaceLandmarker.FACE_LANDMARKS_FACE_OVAL)
  const leftEye = largestContour(landmarks, FaceLandmarker.FACE_LANDMARKS_LEFT_EYE)
  const rightEye = largestContour(landmarks, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE)
  const lips = largestContour(landmarks, FaceLandmarker.FACE_LANDMARKS_LIPS)
  const eyeSpan = Math.abs(landmarks[263].x - landmarks[33].x)
  // MediaPipe exposes each eyebrow as two open chains. Joining the upper chain
  // to the reversed lower chain produces a closed, filled exclusion region.
  const leftEyebrow = contourFromIndexes(landmarks, [276, 283, 282, 295, 285, 336, 296, 334, 293, 300])
  const rightEyebrow = contourFromIndexes(landmarks, [46, 53, 52, 65, 55, 107, 66, 105, 63, 70])
  // The nostril openings lie between the paired lower-nose landmarks. Small
  // oriented ellipses follow the detected nose roll instead of using a line.
  const leftNostril = ellipseBetween(landmarks, 326, 327, eyeSpan * 0.018)
  const rightNostril = ellipseBetween(landmarks, 98, 97, eyeSpan * 0.018)
  const draft = {
    source: 'mediapipe' as const,
    pass,
    faceOval,
    leftEye,
    rightEye,
    lips,
    leftEyebrow,
    rightEyebrow,
    leftNostril,
    rightNostril,
    customExclusions: [],
    anchors: {
      centerX: landmarks[1].x,
      browY: averageY(landmarks, [46, 53, 52, 65, 55, 285, 295, 282, 283, 276]) + 0.01,
      mouthY: Math.max(landmarks[13].y, landmarks[14].y) + eyeSpan * 0.09,
      noseHalfWidth: Math.max(0.035, Math.abs(landmarks[327].x - landmarks[98].x) * 0.58),
    },
  }
  return { ...draft, quality: validateGeometry(draft, landmarks) }
}

function contrastCanvas(source: HTMLCanvasElement) {
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return source
  context.drawImage(source, 0, 0)
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  const histogram = new Uint32Array(256)
  for (let index = 0; index < image.data.length; index += 4) {
    const value = Math.round(image.data[index] * 0.299 + image.data[index + 1] * 0.587 + image.data[index + 2] * 0.114)
    histogram[value] += 1
  }
  const count = canvas.width * canvas.height
  const percentile = (target: number) => {
    let seen = 0
    for (let value = 0; value < 256; value += 1) {
      seen += histogram[value]
      if (seen >= count * target) return value
    }
    return target < 0.5 ? 0 : 255
  }
  const low = percentile(0.015)
  const high = Math.max(low + 1, percentile(0.985))
  for (let index = 0; index < image.data.length; index += 4) {
    const value = image.data[index] * 0.299 + image.data[index + 1] * 0.587 + image.data[index + 2] * 0.114
    const normalized = Math.max(0, Math.min(255, ((value - low) / (high - low)) * 255))
    image.data[index] = normalized
    image.data[index + 1] = normalized
    image.data[index + 2] = normalized
  }
  context.putImageData(image, 0, 0)
  return canvas
}

export async function detectFaceGeometries(source: HTMLCanvasElement) {
  const landmarker = await getLandmarker()
  const raw = landmarker.detect(source).faceLandmarks
  if (raw.length) return raw.map((landmarks) => geometryFromLandmarks(landmarks, 'raw'))
  const enhanced = landmarker.detect(contrastCanvas(source)).faceLandmarks
  return enhanced.map((landmarks) => geometryFromLandmarks(landmarks, 'contrast'))
}
