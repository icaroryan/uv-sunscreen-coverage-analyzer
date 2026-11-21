import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App, { LANGUAGE_STORAGE_KEY } from './App'
import { dictionaries } from './i18n'
import { createManualGeometry } from './lib/faceGeometry'
import { loadPhotoBatch, loadPhotoReview, saveActivePhoto, savePhotoReview } from './lib/photoBatch'

vi.mock('./lib/photoBatch', { spy: true })

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('keeps saved work while tracing, replacing, deleting, and undoing outlines', async () => {
  const size = 200
  const detected = createManualGeometry()
  const overrides = new Int8Array(size * size).fill(-1)
  overrides[100 * size + 100] = 2
  const photo = { id: 'sample', file: new File(['image'], 'sample.png'), path: 'sample.png' }
  vi.mocked(loadPhotoBatch).mockResolvedValue({ photos: [photo], activeId: photo.id, reports: {} })
  vi.mocked(loadPhotoReview).mockResolvedValue({
    width: size, height: size, geometry: detected, detectedGeometry: detected,
    overrides, confirmed: false, mode: 'manual', sensitivity: 58, metrics: null,
  })
  vi.mocked(savePhotoReview).mockResolvedValue(undefined)
  vi.mocked(saveActivePhoto).mockResolvedValue(undefined)
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => key === LANGUAGE_STORAGE_KEY ? 'en' : null,
    setItem() {},
  })

  class TestImage {
    naturalWidth = size
    naturalHeight = size
    onload: (() => void) | null = null
    set src(_url: string) { queueMicrotask(() => this.onload?.()) }
  }
  class TestImageData {
    data: Uint8ClampedArray
    constructor(public width: number, public height: number) {
      this.data = new Uint8ClampedArray(width * height * 4)
    }
  }
  vi.stubGlobal('Image', TestImage)
  vi.stubGlobal('ImageData', TestImageData)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL() { return 'blob:sample' }
    static revokeObjectURL() {}
  })
  vi.stubGlobal('PointerEvent', class extends MouseEvent {
    pointerId = 1
  })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, size, size))
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage() {}, clearRect() {}, putImageData() {},
    getImageData: () => new TestImageData(size, size),
  } as unknown as CanvasRenderingContext2D)
  Object.defineProperty(SVGElement.prototype, 'setPointerCapture', { configurable: true, value: () => {} })

  const t = dictionaries.en
  const { container } = render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  const trace = () => screen.getByLabelText(t.traceSurface)
  const part = () => (screen.getByLabelText(t.tracePart) as HTMLSelectElement).value
  const saved = () => vi.mocked(savePhotoReview).mock.lastCall?.[1]
  const collectPoints = (points: Array<[number, number]>) => {
    for (const [clientX, clientY] of points) {
      const position = { clientX, clientY, button: 0 }
      fireEvent.pointerDown(trace(), position)
      fireEvent.pointerUp(trace(), position)
    }
  }
  const undo = (target: Element | Window = window) => fireEvent.keyDown(target, { key: 'z', ctrlKey: true })

  fireEvent.click(await screen.findByRole('button', { name: t.drawBoundary }))
  collectPoints([[50, 30], [150, 175], [50, 175], [150, 30], [100, 12]])
  undo(trace())
  expect(saved()).toBeUndefined()
  fireEvent.click(button(t.finishTracing))
  expect(part()).toBe('leftEye')
  const firstOutline = saved()!.geometry.faceOval
  expect(firstOutline).toHaveLength(4)
  expect(saved()?.geometry.leftEye).toEqual(detected.leftEye)
  fireEvent.click(button(t.finishTracing))
  expect(screen.queryByLabelText(t.traceSurface)).toBeNull()
  expect(savePhotoReview).toHaveBeenCalledTimes(1)

  fireEvent.click(button(t.drawBoundary))
  expect(part()).toBe('faceOval')
  fireEvent.pointerDown(trace(), { clientX: 40, clientY: 20 })
  fireEvent.pointerMove(trace(), { clientX: 160, clientY: 20 })
  fireEvent.pointerMove(trace(), { clientX: 155, clientY: 180 })
  fireEvent.pointerUp(trace(), { clientX: 45, clientY: 180 })
  expect(part()).toBe('leftEye')
  expect(saved()?.geometry.faceOval).not.toEqual(firstOutline)
  undo()
  expect(saved()?.geometry.faceOval).toEqual(firstOutline)
  fireEvent.click(button(t.finishTracing))

  fireEvent.click(screen.getAllByRole('button', { name: t.drawExclusion }).find((item) => !(item as HTMLButtonElement).disabled)!)
  collectPoints([[10, 120], [190, 120], [190, 185], [10, 185]])
  fireEvent.click(button(t.finishTracing))
  expect(saved()?.geometry.customExclusions).toHaveLength(1)
  const clippedPath = container.querySelector('.custom-exclusion')!
  expect(clippedPath.getAttribute('clip-path')).toMatch(/^url\(#/)

  const exclusion = saved()!.geometry.customExclusions[0]
  fireEvent.click(button(t.drawBoundary))
  fireEvent.change(screen.getByLabelText(t.tracePart), { target: { value: `custom:${exclusion.id}` } })
  collectPoints([[10, 130], [190, 130], [190, 185], [10, 185]])
  fireEvent.click(button(t.finishTracing))
  expect(saved()?.geometry.customExclusions.map(({ id }) => id)).toEqual([exclusion.id])
  expect(saved()?.geometry.customExclusions[0].points).not.toEqual(exclusion.points)

  const handle = screen.getAllByRole('button', { name: new RegExp(`${t.adjustPoint}: ${t.contourCustomExclusion}`) })[0]
  fireEvent.pointerDown(handle, { clientX: 10, clientY: 130 })
  fireEvent.pointerUp(handle)
  expect(document.activeElement).toBe(handle)
  fireEvent.keyDown(handle, { key: 'Delete' })
  expect(saved()?.geometry.customExclusions).toHaveLength(0)
  undo()
  expect(saved()?.geometry.customExclusions).toHaveLength(1)
  expect(saved()?.geometry.leftEye).toEqual(detected.leftEye)
  expect(saved()?.overrides).toEqual(overrides)
})
