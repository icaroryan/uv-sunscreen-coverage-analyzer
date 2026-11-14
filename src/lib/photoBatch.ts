import type { CoverageMetrics, CoverageMode } from './analysis'
import type { FaceGeometry } from './faceGeometry'
import type { Language } from '../i18n'
import { createCoverageReport, formatCoverageReport, reportFilename } from './report'

export interface BatchPhoto {
  id: string
  file: File
  path: string
}

export interface SavedReview {
  width: number
  height: number
  geometry: FaceGeometry
  detectedGeometry: FaceGeometry
  confirmed: boolean
  overrides: Int8Array
  mode: CoverageMode
  sensitivity: number
  metrics: CoverageMetrics | null
}

interface BatchReport {
  id: string
  metrics: CoverageMetrics
}

export const MAX_FILE_SIZE = 15 * 1024 * 1024
const VALID_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export function isBatchImage(file: File) {
  return file.size > 0 && file.size <= MAX_FILE_SIZE && (
    VALID_TYPES.includes(file.type) || (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name))
  )
}

let database: Promise<IDBDatabase> | undefined

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('lume-uv-photo-batch', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('batch')
      request.result.createObjectStore('reviews')
      request.result.createObjectStore('reports', { keyPath: 'id' })
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); database = undefined }
      db.onclose = () => { database = undefined }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch((error) => {
    database = undefined
    throw error
  })
  return database
}

function read<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function write(stores: string[], update: (transaction: IDBTransaction) => void) {
  const db = await openDatabase()
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(stores, 'readwrite')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('Browser storage transaction was aborted'))
    update(transaction)
  })
}

export async function loadPhotoBatch() {
  const db = await openDatabase()
  const transaction = db.transaction(['batch', 'reports'])
  const batch = transaction.objectStore('batch')
  const [photos, activeId, reports] = await Promise.all([
    read(batch.get('photos') as IDBRequest<BatchPhoto[] | undefined>),
    read(batch.get('activeId') as IDBRequest<string | undefined>),
    read(transaction.objectStore('reports').getAll() as IDBRequest<BatchReport[]>),
  ])
  return { photos: photos ?? [], activeId, reports: Object.fromEntries(reports.map(({ id, metrics }) => [id, metrics])) }
}

export function savePhotoBatch(photos: BatchPhoto[], activeId: string) {
  return write(['batch'], (transaction) => {
    const batch = transaction.objectStore('batch')
    batch.put(photos, 'photos')
    batch.put(activeId, 'activeId')
  })
}

export function saveActivePhoto(id: string) {
  return write(['batch'], (transaction) => { transaction.objectStore('batch').put(id, 'activeId') })
}

export function clearPhotoBatch() {
  const stores = ['batch', 'reviews', 'reports']
  return write(stores, (transaction) => {
    for (const store of stores) transaction.objectStore(store).clear()
  })
}

export async function loadPhotoReview(id: string) {
  const db = await openDatabase()
  return read(db.transaction('reviews').objectStore('reviews').get(id) as IDBRequest<SavedReview | undefined>)
}

export function savePhotoReview(id: string, review: SavedReview) {
  return write(['reviews', 'reports'], (transaction) => {
    transaction.objectStore('reviews').put(review, id)
    const reports = transaction.objectStore('reports')
    if (review.metrics) reports.put({ id, metrics: review.metrics })
    else reports.delete(id)
  })
}

export async function createBatchZip(photos: BatchPhoto[], reports: Record<string, CoverageMetrics>, language: Language) {
  const { strToU8, zipSync } = await import('fflate')
  const files: Record<string, Uint8Array> = Object.create(null)
  const names = new Set<string>()
  for (const { id, file } of photos) {
    const metrics = reports[id]
    if (!metrics) continue
    const filename = reportFilename(file.name, 'txt')
    let name = filename
    for (let index = 2; names.has(name.toLowerCase()); index += 1) {
      name = `${filename.slice(0, -4)} (${index}).txt`
    }
    names.add(name.toLowerCase())
    files[name] = strToU8(formatCoverageReport(createCoverageReport({ imageName: file.name, metrics }), 'txt', language))
  }
  return new Blob([Uint8Array.from(zipSync(files))], { type: 'application/zip' })
}
