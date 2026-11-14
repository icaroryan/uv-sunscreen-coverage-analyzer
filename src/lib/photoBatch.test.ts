// @vitest-environment node
import { strFromU8, unzipSync } from 'fflate'
import { expect, it } from 'vitest'
import { computeMetrics } from './analysis'
import { createBatchZip } from './photoBatch'

it('exports both reviewed photos with colliding names and omits unreviewed photos', async () => {
  const photos = ['a', 'b', 'c'].map((id) => ({
    id,
    file: new File(['sample'], 'same.photo.jpg', { type: 'image/jpeg' }),
    path: `folder-${id}/same.photo.jpg`,
  }))
  const first = computeMetrics(new Uint8Array([1, 2]), 2, 1)
  const second = computeMetrics(new Uint8Array([2, 2]), 2, 1)
  const zip = await createBatchZip(photos, { a: first, b: second }, 'pt')
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()))
  expect(Object.keys(files)).toEqual(['same.photo.txt', 'same.photo (2).txt'])
  expect(strFromU8(files['same.photo.txt'])).toContain('Percentual Aplicado: 50%')
  expect(strFromU8(files['same.photo (2).txt'])).toContain('Percentual Aplicado: 0%')
})
