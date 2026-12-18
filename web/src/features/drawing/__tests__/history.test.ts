/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { Blob as NativeBlob } from 'node:buffer'

import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { defaults, type DrawingResult } from '../lib/drawing'
import { loadHistory, removeDrawings, saveDrawing } from '../lib/history'

beforeEach(() => {
  // structuredClone preserves native Blobs but not jsdom's wrapper.
  vi.stubGlobal('Blob', NativeBlob)
  vi.stubGlobal('indexedDB', new IDBFactory())
})
afterEach(() => {
  vi.unstubAllGlobals()
})

function drawing(index: number): DrawingResult {
  return {
    ...defaults,
    id: String(index),
    prompt: `prompt ${index}`,
    createdAt: index,
    model: 'gpt-image-1',
    group: 'pro',
    edited: false,
    image: new Blob([`image ${index}`], { type: 'image/png' }),
  }
}

it('stores actual bytes and keeps the newest 20 by creation time for each account', async () => {
  await saveDrawing(2, drawing(1))
  await Promise.all([
    ...Array.from({ length: 20 }, (_, i) => saveDrawing(1, drawing(i + 2))),
    saveDrawing(1, drawing(1)),
  ])
  const first = await loadHistory(1)
  expect(first).toHaveLength(20)
  expect(first.at(-1)?.id).toBe('2')
  expect(first[0].prompt).toBe('prompt 21')
  expect(await (first[0].image as Blob).text()).toBe('image 21')
  expect((await loadHistory(2)).map((row) => row.id)).toEqual(['1'])
})

it('deletes only the chosen image and limits clearing to the current account', async () => {
  await saveDrawing(1, drawing(1))
  await saveDrawing(1, drawing(2))
  await saveDrawing(2, drawing(1))
  expect((await removeDrawings(1, '1')).map((item) => item.id)).toEqual(['2'])
  await removeDrawings(1)
  expect(await loadHistory(1)).toEqual([])
  expect((await loadHistory(2)).map((item) => item.id)).toEqual(['1'])
})

it('keeps temporary provider URLs out of persistent storage', async () => {
  expect(() =>
    saveDrawing(1, { ...drawing(1), image: 'https://cdn.example/image.png' })
  ).toThrow()
  expect(await loadHistory(1)).toEqual([])
})
