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
import { afterEach, expect, it, vi } from 'vitest'

import { readDrawing } from '../api'

const image =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const url = 'https://images.example/output'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('prefers embedded image bytes and supports an inline image URL', async () => {
  const fetchImage = vi.fn()
  vi.stubGlobal('fetch', fetchImage)
  expect(
    await readDrawing({ data: [{ url }, { b64_json: image }] })
  ).toMatchObject({ type: 'image/png' })
  expect(
    await readDrawing({ data: { url: `data:image/png;base64,${image}` } })
  ).toMatchObject({ type: 'image/png' })
  expect(fetchImage).not.toHaveBeenCalled()
})

it('fetches remote image bytes without dashboard credentials or referrer', async () => {
  const fetchImage = vi.fn(
    async () =>
      new Response(Uint8Array.from(atob(image), (c) => c.charCodeAt(0)))
  )
  vi.stubGlobal('fetch', fetchImage)
  expect(await readDrawing({ data: [{ url }] })).toMatchObject({
    type: 'image/png',
  })
  expect(fetchImage).toHaveBeenCalledWith(
    url,
    expect.objectContaining({
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  )
})

it('allows preview when the provider blocks reading but respects cancellation', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('CORS')))
  await expect(readDrawing({ data: [{ url }] })).resolves.toBe(url)
  const controller = new AbortController()
  controller.abort()
  await expect(
    readDrawing({ data: [{ url }] }, controller.signal)
  ).rejects.toMatchObject({ name: 'AbortError' })
})

it.each([
  {},
  { b64_json: 'not valid' },
  { b64_json: 'YWJj' },
  { url: 'file:///not-an-image' },
])('rejects a missing or unusable result %o', async (item) => {
  await expect(readDrawing({ data: [item] })).rejects.toThrow(
    'No image was returned'
  )
})
