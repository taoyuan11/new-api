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
import { Delete02Icon, HistoryIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { formatTimestamp } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { DrawingResult } from '../lib/drawing'
import { removeDrawings } from '../lib/history'
import { DrawingImage } from './drawing-image'

export type HistoryProps = {
  items: DrawingResult[]
  selected?: string
  disabled: boolean
  onSelect: (record: DrawingResult) => void
  onOpen: (open: boolean) => void
}

export function RecentDrawings(props: HistoryProps) {
  const { t } = useTranslation()
  if (!props.items.length) return null
  return (
    <div className='flex shrink-0 flex-col gap-2 px-1 pt-3'>
      <div className='flex items-center justify-between'>
        <h3 className='text-sm font-medium'>{t('Recent creations')}</h3>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          onClick={() => props.onOpen(true)}
          disabled={props.disabled}
        >
          <HugeiconsIcon icon={HistoryIcon} data-icon='inline-start' />
          {t('View all')}
        </Button>
      </div>
      <div className='flex gap-2 overflow-x-auto p-1'>
        {props.items.map((record) => (
          <Button
            type='button'
            key={record.id}
            variant='outline'
            className={cn(
              'size-16 overflow-hidden p-0',
              props.selected === record.id &&
                'ring-primary ring-offset-background ring-2 ring-offset-2'
            )}
            aria-pressed={props.selected === record.id}
            onClick={() => props.onSelect(record)}
            disabled={props.disabled}
            title={record.prompt}
          >
            <DrawingImage
              image={record.image}
              alt={record.prompt}
              className='size-full object-cover'
            />
          </Button>
        ))}
      </div>
    </div>
  )
}

export function HistoryDialog(
  props: HistoryProps & {
    userId: number
    open: boolean
    onRemoved: () => void
    unavailable: boolean
  }
) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [confirmation, setConfirmation] = useState<{ id?: string }>()
  const deletion = useMutation({
    mutationFn: (id?: string) => removeDrawings(props.userId, id),
    onSuccess: (results, id) => {
      client.setQueryData(['drawing-history', props.userId], results)
      if (!id || id === props.selected) props.onRemoved()
      setConfirmation(undefined)
    },
  })
  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpen}
      title={t('Drawing history')}
      description={t(
        'Your last 20 creations are saved in this browser for this account.'
      )}
      contentClassName='sm:max-w-4xl'
      footer={
        props.items.length ? (
          <Button variant='outline' onClick={() => setConfirmation({})}>
            <HugeiconsIcon icon={Delete02Icon} data-icon='inline-start' />
            {t('Clear all')}
          </Button>
        ) : undefined
      }
    >
      {!props.items.length && (
        <EmptyState
          title={
            props.unavailable
              ? t('Local history is unavailable')
              : t('No creations yet')
          }
        />
      )}
      <div className='grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4'>
        {props.items.map((record) => (
          <div key={record.id} className='min-w-0'>
            <Button
              className='h-auto w-full flex-col items-stretch gap-2 overflow-hidden p-0 text-left'
              variant='ghost'
              onClick={() => {
                props.onSelect(record)
                props.onOpen(false)
              }}
              disabled={props.disabled}
            >
              <DrawingImage
                image={record.image}
                alt=''
                className='aspect-square w-full rounded-lg object-cover'
              />
              <span className='truncate'>{record.prompt}</span>
            </Button>
            <div className='text-muted-foreground flex items-center justify-between gap-1 text-xs'>
              <span className='min-w-0 truncate'>
                {record.model}
                <br />
                {formatTimestamp(Math.floor(record.createdAt / 1000))}
              </span>
              <Button
                size='icon'
                variant='ghost'
                aria-label={`${t('Delete')} ${record.prompt}`}
                onClick={() => setConfirmation({ id: record.id })}
              >
                <HugeiconsIcon icon={Delete02Icon} />
              </Button>
            </div>
          </div>
        ))}
      </div>
      <ConfirmDialog
        open={!!confirmation}
        onOpenChange={(open) => {
          if (!open) setConfirmation(undefined)
        }}
        destructive
        title={
          confirmation?.id
            ? t('Delete this creation?')
            : t('Clear drawing history?')
        }
        desc={t(
          'This permanently removes the selected images and prompts from this browser.'
        )}
        confirmText={t('Delete')}
        isLoading={deletion.isPending}
        handleConfirm={() => deletion.mutate(confirmation?.id)}
      />
    </Dialog>
  )
}
