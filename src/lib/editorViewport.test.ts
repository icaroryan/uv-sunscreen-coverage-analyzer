import { describe, expect, it } from 'vitest'
import {
  MAX_EDITOR_ZOOM,
  clampViewTransform,
  fitContentWithinViewport,
  panViewTransform,
  zoomAtViewportPoint,
  type ViewTransform,
} from './editorViewport'

const contentCoordinateAt = (
  transform: ViewTransform,
  screenPosition: number,
  viewportSize: number,
  axisPan: number,
) => (screenPosition - viewportSize / 2 - axisPan) / transform.zoom

describe('precision editor viewport', () => {
  it('keeps the image position below the cursor invariant while zooming', () => {
    const before = { zoom: 1.5, panX: 18, panY: -12 }
    const cursor = { x: 421, y: 137 }
    const viewport = { width: 640, height: 480 }
    const imageX = contentCoordinateAt(before, cursor.x, viewport.width, before.panX)
    const imageY = contentCoordinateAt(before, cursor.y, viewport.height, before.panY)
    const after = zoomAtViewportPoint(before, 4, cursor.x, cursor.y, viewport.width, viewport.height)

    expect(contentCoordinateAt(after, cursor.x, viewport.width, after.panX)).toBeCloseTo(imageX, 12)
    expect(contentCoordinateAt(after, cursor.y, viewport.height, after.panY)).toBeCloseTo(imageY, 12)
  })

  it('clamps pan to the scaled image and resets it at fit', () => {
    expect(clampViewTransform({ zoom: 3, panX: 9999, panY: -9999 }, 600, 400))
      .toEqual({ zoom: 3, panX: 600, panY: -400 })
    expect(clampViewTransform({ zoom: 1, panX: 20, panY: 20 }, 600, 400))
      .toEqual({ zoom: 1, panX: 0, panY: 0 })
  })

  it('clamps pan to fitted portrait content instead of the outer viewport', () => {
    expect(clampViewTransform({ zoom: 2, panX: 9999, panY: -9999 }, 800, 600, 480, 600))
      .toEqual({ zoom: 2, panX: 80, panY: -300 })
  })

  it('fits portrait and landscape content inside the full viewport', () => {
    expect(fitContentWithinViewport(800, 600, 0.8)).toEqual({ width: 480, height: 600 })
    expect(fitContentWithinViewport(800, 600, 2)).toEqual({ width: 800, height: 400 })
  })

  it('shares zoom limits across wheel and button-sized requests', () => {
    const base = { zoom: 1, panX: 0, panY: 0 }
    expect(zoomAtViewportPoint(base, 99, 300, 200, 600, 400).zoom).toBe(MAX_EDITOR_ZOOM)
    expect(zoomAtViewportPoint(base, 0.1, 300, 200, 600, 400))
      .toEqual({ zoom: 1, panX: 0, panY: 0 })
  })

  it('pans only within valid bounds', () => {
    const moved = panViewTransform({ zoom: 2, panX: 0, panY: 0 }, 70, -50, 500, 300)
    expect(moved).toEqual({ zoom: 2, panX: 70, panY: -50 })
  })
})
