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
  ArrowDown01Icon,
  Settings02Icon,
  RectangleHorizontalIcon,
  RectangleVerticalIcon,
  SquareIcon,
  ImageCompositionIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useState } from 'react'
import { type UseFormReturn, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { ModelGroupSelector } from '@/components/model-group-selector'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useIsMobile } from '@/hooks/use-mobile'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { getServerErrorMessage } from '@/lib/server-error-message'

import type { DrawingOptions } from '../hooks/use-drawing-options'
import {
  type DrawingForm,
  type ReferenceImage,
  isGptImage,
} from '../lib/drawing'
import { ReferenceImages } from './reference-images'

type ControlProps = {
  form: UseFormReturn<DrawingForm>
  options: DrawingOptions
  files: ReferenceImage[]
  onFiles: (files: ReferenceImage[]) => void
  onAdd: (files: File[]) => void
  busy: boolean
}

export function DrawingControls(props: ControlProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const options = props.options
  const group = options.group
  function displayRatio(value?: number | string) {
    if (typeof value !== 'number') return t('Auto')
    // Preserve the configured precision for small billing multipliers.
    const formatted = formatNumber(value, locale)
    return Math.round(value * 100) / 100 === value ? formatted : String(value)
  }
  const ratio = displayRatio(group?.ratio)
  const selection = { group: group?.value ?? '', model: options.model }
  return (
    <FieldGroup
      className='gap-5 [@media(max-height:840px)]:gap-3 [@media(max-height:840px)]:**:data-[slot=field]:gap-1.5'
      onPaste={(e) => {
        if (!props.busy && e.clipboardData.files.length) {
          e.preventDefault()
          props.onAdd([...e.clipboardData.files])
        }
      }}
    >
      <Field>
        <div className='flex items-center justify-between gap-2'>
          <FieldTitle>{t('Select Model')}</FieldTitle>
          {group && (
            <span className='text-muted-foreground min-w-0 truncate text-xs'>
              {group.label} · {t('Ratio: {{value}}', { value: ratio })}
            </span>
          )}
        </div>
        <ModelGroupSelector
          className='h-10 w-full max-w-none'
          selectedModel={options.model}
          models={options.models}
          groups={options.groups}
          selectedGroup={selection.group}
          groupSuffix={(item) =>
            typeof item.ratio === 'number'
              ? `×${displayRatio(item.ratio)}`
              : t('Auto')
          }
          onModelChange={(model) =>
            options.setSelection({ ...selection, model })
          }
          onGroupChange={(group) =>
            options.setSelection((previous) => ({ ...previous, group }))
          }
          disabled={props.busy || !group}
        />
        {options.loading && <LoadingState inline size='sm' />}
        {options.error && (
          <ErrorState
            className='min-h-0 p-2'
            title={getServerErrorMessage(options.error)}
            onRetry={() => void options.retry()}
          />
        )}
        {!options.loading && !options.error && !options.model && (
          <div
            className='text-muted-foreground flex items-center gap-2 text-xs'
            role='status'
          >
            {t('No image models in this group. Try another group.')}
            <Button
              type='button'
              size='sm'
              variant='outline'
              onClick={() => void options.retry()}
            >
              {t('Refresh')}
            </Button>
          </div>
        )}
      </Field>
      <Field>
        <FieldLabel htmlFor='drawing-prompt'>{t('Image prompt')}</FieldLabel>
        <Textarea
          {...props.form.register('prompt')}
          id='drawing-prompt'
          aria-invalid={!!props.form.formState.errors.prompt}
          className='min-h-32 resize-y p-3 leading-relaxed [@media(max-height:840px)]:min-h-20'
          disabled={props.busy}
          placeholder={t(
            'Describe the subject, composition, lighting and mood…'
          )}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              (e.metaKey || e.ctrlKey) &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
        />
      </Field>
      <ReferenceImages
        files={props.files}
        onFiles={props.onFiles}
        onAdd={props.onAdd}
        disabled={props.busy}
      />
      {isGptImage(options.model) && (
        <ImageParameters form={props.form} disabled={props.busy} />
      )}
    </FieldGroup>
  )
}

function ImageParameters(props: {
  form: UseFormReturn<DrawingForm>
  disabled: boolean
}) {
  const { t } = useTranslation()
  const mobile = useIsMobile()
  const [expanded, setExpanded] = useState(false)
  const [size, quality] = useWatch({
    control: props.form.control,
    name: ['size', 'quality'],
  })
  const sizes = [
    ['auto', t('Auto'), ImageCompositionIcon],
    ['1024x1024', '1:1', SquareIcon],
    ['1536x1024', '3:2', RectangleHorizontalIcon],
    ['1024x1536', '2:3', RectangleVerticalIcon],
  ] as const
  const qualities = [
    ['auto', t('Auto')],
    ['low', t('Low')],
    ['medium', t('Medium')],
    ['high', t('High')],
  ] as const
  return (
    <Collapsible open={!mobile || expanded} onOpenChange={setExpanded}>
      {mobile && (
        <CollapsibleTrigger
          render={<Button type='button' variant='outline' className='w-full' />}
        >
          <HugeiconsIcon icon={Settings02Icon} data-icon='inline-start' />
          {t('Image settings')}
          <HugeiconsIcon icon={ArrowDown01Icon} data-icon='inline-end' />
        </CollapsibleTrigger>
      )}
      <CollapsibleContent className='flex flex-col gap-5 max-md:pt-4 [@media(max-height:840px)]:gap-3'>
        <Field>
          <div className='flex justify-between gap-2'>
            <FieldTitle id='drawing-size'>{t('Aspect ratio')}</FieldTitle>
            {size !== 'auto' && (
              <span className='text-muted-foreground text-xs tabular-nums'>
                {size.replace('x', ' × ')}
              </span>
            )}
          </div>
          <ToggleGroup
            spacing={1}
            variant='outline'
            className='w-full'
            aria-labelledby='drawing-size'
            value={[size]}
            disabled={props.disabled}
            onValueChange={(values) => {
              const match = sizes.find(([value]) => value === values[0])
              if (match) props.form.setValue('size', match[0])
            }}
          >
            {sizes.map(([value, label, icon]) => (
              <ToggleGroupItem
                key={value}
                value={value}
                className='aria-pressed:border-primary h-14 flex-1 flex-col gap-1 px-1 text-xs [@media(max-height:840px)]:h-12'
              >
                <HugeiconsIcon icon={icon} aria-hidden />
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
        <Field>
          <FieldTitle id='drawing-quality'>{t('Image quality')}</FieldTitle>
          <ToggleGroup
            variant='outline'
            className='w-full'
            aria-labelledby='drawing-quality'
            value={[quality]}
            disabled={props.disabled}
            onValueChange={(values) => {
              const match = qualities.find(([value]) => value === values[0])
              if (match) props.form.setValue('quality', match[0])
            }}
          >
            {qualities.map(([value, label]) => (
              <ToggleGroupItem
                key={value}
                value={value}
                className='h-auto min-h-9 min-w-0 flex-1 px-1 py-1 text-xs break-words whitespace-normal aria-pressed:font-bold'
              >
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
      </CollapsibleContent>
    </Collapsible>
  )
}
