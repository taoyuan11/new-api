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
import { z } from 'zod'

export const drawingSchema = z.object({
  prompt: z.string().trim().min(1),
  size: z.enum(['auto', '1024x1024', '1536x1024', '1024x1536']),
  quality: z.enum(['auto', 'low', 'medium', 'high']),
})

export type DrawingForm = z.infer<typeof drawingSchema>
export const defaults: DrawingForm = {
  prompt: '',
  quality: 'auto',
  size: 'auto',
}
export type DrawingSettings = DrawingForm & { group: string; model: string }
export type DrawingRequest = DrawingSettings & { files: File[] }
export type ReferenceImage = { file: File; id: string }
export type DrawingResult = DrawingSettings & {
  edited: boolean
  image: Blob | string
  createdAt: number
  id: string
}
export const imageTypes = ['image/png', 'image/jpeg', 'image/webp']
export const maxReferences = 4
export const maxImageSize = 20 * 1024 * 1024

export function isGptImage(model: string) {
  return model.toLowerCase().includes('gpt-image-')
}

export function imageModels(names: string[]) {
  return names
    .map((value) => ({ value, label: value }))
    .sort(
      (a, b) =>
        Number(isGptImage(b.value)) - Number(isGptImage(a.value)) ||
        a.value.localeCompare(b.value, 'en', { numeric: true })
    )
}

export function imageExtension(file: Blob) {
  return file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1]
}
