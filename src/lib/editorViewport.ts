export interface ViewTransform {
  zoom: number
  panX: number
  panY: number
}

export const MIN_EDITOR_ZOOM = 1
export const MAX_EDITOR_ZOOM = 8

export interface ViewportSize {
  width: number
  height: number
}

const clamp = (value: number, minimum: number, maximum: number) => (
  Math.max(minimum, Math.min(maximum, value))
)

export function clampViewTransform(
  transform: ViewTransform,
  viewportWidth: number,
  viewportHeight: number,
  contentWidth = viewportWidth,
  contentHeight = viewportHeight,
): ViewTransform {
  const zoom = clamp(transform.zoom, MIN_EDITOR_ZOOM, MAX_EDITOR_ZOOM)
  if (zoom <= MIN_EDITOR_ZOOM) return { zoom: MIN_EDITOR_ZOOM, panX: 0, panY: 0 }
  const maxPanX = Math.max(0, (contentWidth * zoom - viewportWidth) / 2)
  const maxPanY = Math.max(0, (contentHeight * zoom - viewportHeight) / 2)
  return {
    zoom,
    panX: clamp(transform.panX, -maxPanX, maxPanX),
    panY: clamp(transform.panY, -maxPanY, maxPanY),
  }
}

export function zoomAtViewportPoint(
  transform: ViewTransform,
  requestedZoom: number,
  cursorX: number,
  cursorY: number,
  viewportWidth: number,
  viewportHeight: number,
  contentWidth = viewportWidth,
  contentHeight = viewportHeight,
): ViewTransform {
  const nextZoom = clamp(requestedZoom, MIN_EDITOR_ZOOM, MAX_EDITOR_ZOOM)
  if (nextZoom <= MIN_EDITOR_ZOOM) return { zoom: MIN_EDITOR_ZOOM, panX: 0, panY: 0 }
  const ratio = nextZoom / transform.zoom
  const relativeX = cursorX - viewportWidth / 2
  const relativeY = cursorY - viewportHeight / 2
  return clampViewTransform({
    zoom: nextZoom,
    panX: relativeX - ratio * (relativeX - transform.panX),
    panY: relativeY - ratio * (relativeY - transform.panY),
  }, viewportWidth, viewportHeight, contentWidth, contentHeight)
}

export function panViewTransform(
  transform: ViewTransform,
  deltaX: number,
  deltaY: number,
  viewportWidth: number,
  viewportHeight: number,
  contentWidth = viewportWidth,
  contentHeight = viewportHeight,
) {
  return clampViewTransform({
    ...transform,
    panX: transform.panX + deltaX,
    panY: transform.panY + deltaY,
  }, viewportWidth, viewportHeight, contentWidth, contentHeight)
}

export function fitContentWithinViewport(
  viewportWidth: number,
  viewportHeight: number,
  contentAspect: number,
): ViewportSize {
  if (viewportWidth <= 0 || viewportHeight <= 0 || !Number.isFinite(contentAspect) || contentAspect <= 0) {
    return { width: 0, height: 0 }
  }
  const viewportAspect = viewportWidth / viewportHeight
  if (contentAspect >= viewportAspect) {
    return { width: viewportWidth, height: viewportWidth / contentAspect }
  }
  return { width: viewportHeight * contentAspect, height: viewportHeight }
}
