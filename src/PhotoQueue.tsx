import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import type { Dictionary } from './i18n'
import type { BatchPhoto } from './lib/photoBatch'
import type { CoverageMetrics } from './lib/analysis'

export interface PhotoQueueProps {
  photos: BatchPhoto[]
  activeId: string | undefined
  reports: Record<string, CoverageMetrics>
  busy: boolean
  saving: boolean
  storageError: boolean
  notice?: string
  onOpen: (entry: BatchPhoto) => void
  onDownload: () => void
  onClear: () => void
  t: Dictionary
}

export function PhotoQueue({ photos, activeId, reports, busy, saving, storageError, notice, onOpen, onDownload, onClear, t, inWorkspace = false }: PhotoQueueProps & { inWorkspace?: boolean }) {
  if (!photos.length) return null
  const index = photos.findIndex(({ id }) => id === activeId)
  const reportCount = photos.filter(({ id }) => reports[id]).length
  return (
    <nav className="photo-queue" aria-label={t.photoQueue}>
      <div className="photo-queue-picker">
        {inWorkspace && <button type="button" aria-label={t.previousPhoto} disabled={busy || index <= 0} onClick={() => onOpen(photos[index - 1])}><ChevronLeft size={18} /></button>}
        <select
          aria-label={t.photoQueue}
          value={inWorkspace ? activeId ?? '' : ''}
          disabled={busy}
          onChange={(event) => {
            const entry = photos.find(({ id }) => id === event.currentTarget.value)
            if (entry) onOpen(entry)
          }}
        >
          <option value="" disabled>{t.chooseQueuedPhoto}</option>
          {photos.map(({ id, file, path }, i) => {
            const name = path.includes('/') ? path.slice(path.indexOf('/') + 1) : file.name
            return <option key={id} value={id} title={path}>{i + 1}/{photos.length} · {name}{reports[id] ? ' ✓' : ''}</option>
          })}
        </select>
        {inWorkspace
          ? <button type="button" aria-label={t.nextPhoto} disabled={busy || index < 0 || index >= photos.length - 1} onClick={() => onOpen(photos[index + 1])}><ChevronRight size={18} /></button>
          : <button type="button" disabled={busy} onClick={() => onOpen(photos[Math.max(0, index)])}>{t.resumeBatch}</button>}
      </div>
      <div className="photo-queue-summary">
        <span>{t.batchProgress.replace('{reviewed}', String(reportCount)).replace('{total}', String(photos.length))}</span>
        <span role="status" className={storageError ? 'batch-storage-error' : ''}>
          {storageError ? t.batchSaveError : saving ? t.batchSaving : t.batchSaved}
        </span>
        <button type="button" disabled={!reportCount} onClick={onDownload}><Download size={15} />{t.downloadBatch}</button>
        {!inWorkspace && <button type="button" disabled={busy || saving} onClick={onClear}>{t.clearBatch}</button>}
      </div>
      {notice && <span className="photo-queue-notice" role="status">{notice}</span>}
    </nav>
  )
}
