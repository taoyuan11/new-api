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
import { t } from 'i18next'

import { api } from '@/lib/api'
import {
  createServerError,
  requireServerSuccess,
} from '@/lib/server-error-message'

import {
  imageExtension,
  imageModels,
  isGptImage,
  type DrawingRequest,
} from './lib/drawing'

export async function getDrawingModels(group: string) {
  const { data } = await api.get<{ success: boolean; data: string[] }>(
    '/pg/images/models',
    { params: { group } }
  )
  return imageModels(requireServerSuccess(data).data)
}

type ImageItem = { url?: string; b64_json?: string }
type ImageResponse = { data?: ImageItem | ImageItem[]; error?: unknown }

function imageBlob(bytes: Uint8Array<ArrayBuffer>): Blob {
  // Derive the attachment type from the bytes, including on CDN downloads
  // where Content-Type may be missing or application/octet-stream.
  const startsWith = (signature: number[], offset = 0) =>
    signature.every((byte, i) => bytes[offset + i] === byte)
  let type: string
  if (startsWith([137, 80, 78, 71, 13, 10, 26, 10])) type = 'image/png'
  else if (startsWith([0xff, 0xd8, 0xff])) type = 'image/jpeg'
  else if (startsWith([82, 73, 70, 70]) && startsWith([87, 69, 66, 80], 8)) {
    type = 'image/webp'
  } else throw createServerError({}, t('No image was returned'))
  return new Blob([bytes], { type })
}

export async function readDrawing(
  response: ImageResponse,
  signal?: AbortSignal
): Promise<Blob | string> {
  const items = Array.isArray(response.data) ? response.data : [response.data]
  const base64 = items.find((item) => item?.b64_json)?.b64_json
  const url = items.find((item) => item?.url)?.url
  const inline =
    base64 ||
    (typeof url === 'string' && url.startsWith('data:image/') ? url : '')
  if (typeof inline === 'string' && inline) {
    const content = inline.replace(
      /^data:image\/(?:png|jpeg|webp);base64,/i,
      ''
    )
    try {
      const binary = atob(content)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
      return imageBlob(bytes)
    } catch {
      throw createServerError({}, t('No image was returned'))
    }
  }
  if (
    typeof url === 'string' &&
    /^https?:\/\//i.test(url) &&
    URL.canParse(url)
  ) {
    // A signed CDN URL must never receive dashboard credentials. If CORS
    // disallows reading the bytes, it can still be previewed in an img.
    let download: Response
    try {
      download = await fetch(url, {
        signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
    } catch {
      signal?.throwIfAborted()
      return url
    }
    if (download.ok) {
      return imageBlob(new Uint8Array(await download.arrayBuffer()))
    }
  }
  throw createServerError(response, t('No image was returned'))
}

export async function generateDrawing(
  request: DrawingRequest,
  signal: AbortSignal
) {
  const fields: Record<string, string> = {
    model: request.model,
    prompt: request.prompt,
  }
  if (isGptImage(request.model)) {
    fields.size = request.size
    fields.quality = request.quality
  }
  let body: FormData | typeof fields = fields
  let path = '/pg/images/generations'
  if (request.files.length) {
    path = '/pg/images/edits'
    const form = new FormData()
    for (const [key, value] of Object.entries(fields)) form.set(key, value)
    request.files.forEach((file, index) => {
      form.append(
        request.files.length === 1 ? 'image' : 'image[]',
        file,
        `reference-${index + 1}.${imageExtension(file)}`
      )
    })
    body = form
  }
  const { data } = await api.post<ImageResponse>(path, body, {
    params: { group: request.group },
    signal,
    // Refresh a stale session before submission, never replay a billed POST.
    singleUseAuthorization: true,
  })
  return readDrawing(requireServerSuccess(data), signal)
}
