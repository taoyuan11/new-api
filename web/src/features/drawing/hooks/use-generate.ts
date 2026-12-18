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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { nanoid } from 'nanoid'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { handleServerError } from '@/lib/handle-server-error'

import { generateDrawing } from '../api'
import type { DrawingRequest, DrawingResult } from '../lib/drawing'
import { saveDrawing } from '../lib/history'

export function useGenerate(userId: number) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const controller = useRef<AbortController | null>(null)
  const [result, setResult] = useState<DrawingResult>()
  useEffect(() => () => controller.current?.abort(), [])
  const mutation = useMutation({
    retry: false,
    networkMode: 'always',
    gcTime: 0,
    mutationFn: async ({
      request,
      signal,
    }: {
      request: DrawingRequest
      signal: AbortSignal
    }) => {
      const image = await generateDrawing(request, signal)
      signal.throwIfAborted()
      const { model, group, size, quality, prompt } = request
      return {
        id: nanoid(),
        createdAt: Date.now(),
        image,
        model,
        group,
        size,
        quality,
        prompt,
        edited: request.files.length > 0,
      }
    },
    onSuccess: async (drawing, { signal }) => {
      if (signal.aborted) return
      setResult(drawing)
      try {
        const items = await saveDrawing(userId, drawing)
        if (!signal.aborted) {
          client.setQueryData(['drawing-history', userId], items)
        }
      } catch {
        if (!signal.aborted) {
          toast.warning(
            t('Could not save locally. Download this image before leaving.')
          )
        }
      }
    },
    onError: (error, { signal }) => {
      if (!signal.aborted) handleServerError(error)
    },
    onSettled: () => {
      controller.current = null
      void client.invalidateQueries({ queryKey: ['drawing-quota', userId] })
    },
  })
  return {
    result,
    setResult,
    lastFiles:
      mutation.data?.id === result?.id
        ? mutation.variables?.request.files
        : undefined,
    busy: mutation.isPending,
    submit(request: DrawingRequest) {
      if (controller.current) return
      controller.current = new AbortController()
      mutation.mutate({ request, signal: controller.current.signal })
    },
    stop() {
      controller.current?.abort()
      toast.info(
        t(
          'Stopping only ends the wait. Submitted requests may still be charged.'
        )
      )
    },
  }
}
