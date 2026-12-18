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
import { Cancel01Icon, ImageAdd01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldTitle } from '@/components/ui/field'
import { cn } from '@/lib/utils'

import { imageTypes, maxReferences, type ReferenceImage } from '../lib/drawing'
import { DrawingImage } from './drawing-image'

type ReferenceProps = {
  files: ReferenceImage[]
  disabled: boolean
  onFiles: (files: ReferenceImage[]) => void
  onAdd: (files: File[]) => void
}

export function ReferenceImages(props: ReferenceProps) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<File>()
  const [dragging, setDragging] = useState(false)
  const empty = !props.files.length
  return (
    <Field>
      <div className='flex justify-between gap-2'>
        <FieldTitle>{t('Reference images')}</FieldTitle>
        <span className='text-muted-foreground text-xs tabular-nums'>
          {props.files.length} / {maxReferences}
        </span>
      </div>
      <input
        hidden
        type='file'
        ref={input}
        multiple
        accept={imageTypes.join(',')}
        disabled={props.disabled}
        onChange={(e) => {
          props.onAdd([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
      <div
        className={cn(
          'grid grid-cols-4 gap-2 rounded-lg',
          dragging && 'ring-ring ring-2'
        )}
        onDragOver={(e) => {
          e.preventDefault()
          if (!props.disabled) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          if (!props.disabled) props.onAdd([...e.dataTransfer.files])
        }}
      >
        {props.files.map(({ file, id }) => (
          <div key={id} className='relative aspect-square min-w-0'>
            <Button
              type='button'
              variant='outline'
              className='size-full overflow-hidden p-0'
              onClick={() => setPreview(file)}
            >
              <DrawingImage
                image={file}
                alt={file.name}
                className='size-full object-cover'
              />
            </Button>
            <Button
              type='button'
              size='icon-xs'
              variant='secondary'
              className='absolute -top-1 -right-1 rounded-full border'
              aria-label={`${t('Remove')} ${file.name}`}
              disabled={props.disabled}
              onClick={() =>
                props.onFiles(props.files.filter((item) => item.id !== id))
              }
            >
              <HugeiconsIcon icon={Cancel01Icon} />
            </Button>
          </div>
        ))}
        {props.files.length < maxReferences && (
          <Button
            type='button'
            variant='outline'
            onClick={() => input.current?.click()}
            disabled={props.disabled}
            aria-label={t('Add reference images')}
            className={cn(
              'text-muted-foreground h-auto border-dashed text-xs',
              empty
                ? 'col-span-4 min-h-20 flex-col gap-1 [@media(max-height:840px)]:min-h-14'
                : 'aspect-square'
            )}
          >
            <HugeiconsIcon icon={ImageAdd01Icon} />
            {empty && t('Click, drop or paste images')}
          </Button>
        )}
      </div>
      <FieldDescription className='text-xs'>
        {t('PNG, JPEG or WebP · Up to 20 MB each')}
      </FieldDescription>
      <Dialog
        title={t('Image Preview')}
        open={!!preview}
        onOpenChange={(open) => {
          if (!open) setPreview(undefined)
        }}
      >
        {preview && (
          <DrawingImage
            image={preview}
            alt={preview.name}
            className='mx-auto max-h-[70dvh] object-contain'
          />
        )}
      </Dialog>
    </Field>
  )
}
