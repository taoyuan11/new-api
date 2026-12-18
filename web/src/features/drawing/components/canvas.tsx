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
import {
  ArrowUp01Icon,
  Download04Icon,
  ImageAdd01Icon,
  Maximize01Icon,
  RefreshIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { imageExtension, type DrawingResult } from '../lib/drawing'
import { DrawingImage } from './drawing-image'

export function Inspiration(props: { onSelect: (value: string) => void }) {
  const { t } = useTranslation()
  const examples = [
    {
      name: 'alpine',
      title: t('Photography'),
      prompt: t(
        'Alpine ridges at sunrise, layers of pink mist, a pine forest in silhouette, warm film grain.'
      ),
    },
    {
      name: 'garden',
      title: t('Illustration'),
      prompt: t(
        'A curious black cat peeking through orange daisies and blue leaves, textured screen print on golden paper.'
      ),
    },
    {
      name: 'verdant',
      title: t('Product design'),
      prompt: t(
        'A ribbed green glass perfume bottle on a sage backdrop, soft leaf shadows, warm studio lighting.'
      ),
    },
  ]
  return (
    <div className='m-auto w-full max-w-2xl px-4 py-8 text-center sm:px-8'>
      <h3 className='text-xl font-semibold tracking-tight text-balance sm:text-2xl'>
        {t('What would you like to draw?')}
      </h3>
      <p className='text-muted-foreground mt-2 mb-6 text-sm'>
        {t('Write a prompt or choose an example to start.')}
      </p>
      <div className='grid grid-cols-3 gap-2 sm:gap-4'>
        {examples.map((item) => (
          <Button
            key={item.name}
            type='button'
            onClick={() => props.onSelect(item.prompt)}
            variant='outline'
            className='group/example h-auto min-w-0 flex-col gap-0 overflow-hidden rounded-xl p-0 shadow-xs motion-safe:hover:-translate-y-1'
          >
            <img
              src={`/drawing/${item.name}.webp`}
              alt=''
              width={480}
              height={608}
              className='aspect-[15/19] w-full object-cover'
            />
            <span className='flex w-full items-center justify-between gap-1 p-2 text-xs font-medium wrap-anywhere whitespace-normal sm:p-3 sm:text-sm'>
              {item.title}
              <HugeiconsIcon
                icon={ArrowUp01Icon}
                aria-hidden
                className='text-muted-foreground hidden rotate-45 sm:block'
              />
            </span>
          </Button>
        ))}
      </div>
    </div>
  )
}

export function Generating() {
  const { t, i18n } = useTranslation()
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - start) / 1000)),
      1000
    )
    return () => window.clearInterval(timer)
  }, [])
  return (
    <div className='m-auto flex max-w-sm flex-col items-center gap-3 p-6 text-center'>
      <div role='status'>
        <LoadingState inline message={t('Generating...')} />
      </div>
      <span className='text-muted-foreground font-mono text-sm tabular-nums'>
        {t('{{seconds}} s', {
          seconds: formatNumber(
            seconds,
            toIntlLocale(i18n.resolvedLanguage || i18n.language)
          ),
        })}
      </span>
      <p className='text-muted-foreground text-xs'>
        {t(
          'Stopping only ends the wait. Submitted requests may still be charged.'
        )}
      </p>
    </div>
  )
}

type PreviewProps = {
  result: DrawingResult
  onReference: (image: Blob) => void
  onRegenerate: () => void
  canRegenerate: boolean
}
export function ResultCanvas(props: PreviewProps) {
  const { t } = useTranslation()
  const [zoom, setZoom] = useState(false)
  const [failed, setFailed] = useState(false)
  const result = props.result
  const image = result.image
  const setDownload = useCallback(
    (link: HTMLAnchorElement | null) => {
      if (!link || typeof image === 'string') return
      const href = URL.createObjectURL(image)
      link.href = href
      return () => URL.revokeObjectURL(href)
    },
    [image]
  )
  const filename =
    typeof image === 'string'
      ? undefined
      : `drawing-${result.createdAt}.${imageExtension(image)}`
  const actions = (
    <>
      <CopyButton value={result.prompt} tooltip={t('Copy prompt')} />
      {props.canRegenerate && (
        <Button type='button' variant='outline' onClick={props.onRegenerate}>
          <HugeiconsIcon icon={RefreshIcon} data-icon='inline-start' />
          {t('Regenerate')}
        </Button>
      )}
      {typeof image !== 'string' && (
        <Button
          type='button'
          variant='outline'
          onClick={() => {
            setZoom(false)
            props.onReference(image)
          }}
        >
          <HugeiconsIcon icon={ImageAdd01Icon} data-icon='inline-start' />
          {t('Use as reference')}
        </Button>
      )}
      <Button
        role='link'
        render={
          <a
            ref={setDownload}
            href={typeof image === 'string' ? image : undefined}
            download={filename}
            target='_blank'
            rel='noopener noreferrer'
          />
        }
      >
        <HugeiconsIcon icon={Download04Icon} data-icon='inline-start' />
        {t('Download')}
      </Button>
    </>
  )
  return (
    <div className='flex min-h-72 w-full flex-1 flex-col items-center gap-3 p-3 sm:p-5'>
      <div className='relative flex min-h-44 w-full flex-1 items-center justify-center'>
        {failed && <span role='alert'>{t('Failed to load image')}</span>}
        {!failed && (
          <>
            <DrawingImage
              image={image}
              alt={t('Generated image')}
              onError={() => setFailed(true)}
              className='absolute max-h-full max-w-full rounded-lg object-contain shadow-sm'
            />
            <Button
              type='button'
              size='icon-lg'
              variant='outline'
              className='absolute top-0 right-0'
              onClick={() => setZoom(true)}
              aria-label={t('Image Preview')}
            >
              <HugeiconsIcon icon={Maximize01Icon} />
            </Button>
          </>
        )}
      </div>
      <div className='text-muted-foreground max-w-full truncate text-xs'>
        {result.model} · {result.group} ·{' '}
        {result.size === 'auto' ? t('Auto') : result.size.replace('x', ' × ')}
      </div>
      <div className='flex flex-wrap items-center justify-center gap-2'>
        {actions}
      </div>
      <Dialog
        open={zoom}
        onOpenChange={setZoom}
        title={t('Image Preview')}
        contentClassName='sm:max-w-[94vw]'
        footer={
          <div className='flex flex-wrap items-center gap-2'>{actions}</div>
        }
      >
        <DrawingImage
          image={image}
          alt={t('Generated image')}
          className='mx-auto max-h-[70dvh] object-contain'
        />
        <p className='mt-3 text-sm wrap-anywhere whitespace-pre-wrap'>
          {result.prompt}
        </p>
      </Dialog>
    </div>
  )
}
