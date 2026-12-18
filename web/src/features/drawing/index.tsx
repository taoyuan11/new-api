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
import { zodResolver } from '@hookform/resolvers/zod'
import {
  Add01Icon,
  AiMagicIcon,
  HistoryIcon,
  StopCircleIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useQuery } from '@tanstack/react-query'
import { nanoid } from 'nanoid'
import { type FormEvent, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/auth-store'

import { AccountQuota } from './components/account'
import { Generating, Inspiration, ResultCanvas } from './components/canvas'
import { DrawingControls } from './components/controls'
import { HistoryDialog, RecentDrawings } from './components/history'
import { useDrawingOptions } from './hooks/use-drawing-options'
import { useGenerate } from './hooks/use-generate'
import {
  defaults,
  drawingSchema,
  imageExtension,
  imageTypes,
  isGptImage,
  maxImageSize,
  maxReferences,
  type DrawingForm,
  type DrawingResult,
  type ReferenceImage,
} from './lib/drawing'
import { loadHistory } from './lib/history'

export function Drawing() {
  const userId = useAuthStore((s) => s.auth.user?.id)
  const userGroup = useAuthStore((s) => s.auth.user?.group)
  if (!userId) return null
  return (
    <Workspace
      key={userId}
      userId={userId}
      userGroup={userGroup ?? 'default'}
    />
  )
}

function Workspace(props: { userId: number; userGroup: string }) {
  const { t } = useTranslation()
  const form = useForm<DrawingForm>({
    resolver: zodResolver(drawingSchema),
    defaultValues: defaults,
  })
  const [prompt, quality, size] = useWatch({
    control: form.control,
    name: ['prompt', 'quality', 'size'],
  })
  const [files, setFiles] = useState<ReferenceImage[]>([])
  const [historyOpen, setHistoryOpen] = useState(false)
  const options = useDrawingOptions(props.userId, props.userGroup)
  const generation = useGenerate(props.userId)
  const canvas = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const history = useQuery({
    queryKey: ['drawing-history', props.userId],
    queryFn: () => loadHistory(props.userId),
    retry: false,
    gcTime: 0,
    meta: { errorToast: false },
    refetchOnWindowFocus: true,
  })
  const ready = Boolean(
    prompt.trim() &&
    options.group &&
    options.model &&
    !options.loading &&
    !options.error
  )
  function addReferences(input: File[]) {
    if (input.length + files.length > maxReferences) {
      toast.error(t('Add up to 4 reference images'))
      return
    }
    if (
      input.some(
        (file) =>
          !imageTypes.includes(file.type) ||
          file.size > maxImageSize ||
          !file.size
      )
    ) {
      toast.error(t('PNG, JPEG or WebP · Up to 20 MB each'))
      return
    }
    setFiles([...files, ...input.map((file) => ({ file, id: nanoid() }))])
  }
  function focusPrompt() {
    scroll.current?.scrollTo?.({ top: 0 })
    form.setFocus('prompt')
  }
  function reset() {
    form.reset(defaults)
    generation.setResult(undefined)
    setFiles([])
    focusPrompt()
  }
  function restore(item: DrawingResult) {
    generation.setResult(item)
    form.reset({ prompt: item.prompt, quality: item.quality, size: item.size })
    options.setSelection({ model: item.model, group: item.group })
    setFiles([])
    canvas.current?.scrollIntoView({ block: 'nearest' })
  }
  const historyProps = {
    items: history.data ?? [],
    selected: generation.result?.id,
    disabled: generation.busy,
    onSelect: restore,
    onOpen: setHistoryOpen,
  }
  function submit(event?: FormEvent<HTMLFormElement>) {
    return form.handleSubmit((values) => {
      if (!options.group || !ready || generation.busy) return
      const settings = isGptImage(options.model)
        ? values
        : { ...defaults, prompt: values.prompt }
      generation.submit({
        ...settings,
        files: files.map((item) => item.file),
        group: options.group.value,
        model: options.model,
      })
      canvas.current?.scrollIntoView({ block: 'nearest' })
    })(event)
  }
  const result = generation.result
  const sameReferences = result?.edited
    ? files.length === generation.lastFiles?.length &&
      files.every((item, i) => item.file === generation.lastFiles?.[i])
    : files.length === 0
  const canRegenerate =
    ready &&
    sameReferences &&
    result?.model === options.model &&
    result.group === options.group?.value &&
    result.prompt === prompt.trim() &&
    (!isGptImage(result.model) ||
      (result.size === size && result.quality === quality))
  function renderCanvas() {
    if (generation.busy) return <Generating />
    if (!result) {
      return (
        <Inspiration
          onSelect={(value) => {
            form.setValue('prompt', value)
            focusPrompt()
          }}
        />
      )
    }
    return (
      <ResultCanvas
        key={result.id}
        result={result}
        canRegenerate={canRegenerate}
        onRegenerate={() => void submit()}
        onReference={(image) => {
          addReferences([
            new File([image], `drawing.${imageExtension(image)}`, {
              type: image.type,
            }),
          ])
          focusPrompt()
        }}
      />
    )
  }
  return (
    <>
      <SectionPageLayout fixedContent>
        <SectionPageLayout.Title>{t('Drawing')}</SectionPageLayout.Title>
        <SectionPageLayout.Actions>
          <AccountQuota userId={props.userId} />
          <Button
            size='sm'
            variant='outline'
            aria-label={t('Drawing history')}
            disabled={generation.busy}
            onClick={() => setHistoryOpen(true)}
          >
            <HugeiconsIcon icon={HistoryIcon} data-icon='inline-start' />
            <span className='hidden sm:inline'>{t('Drawing history')}</span>
          </Button>
          <Button
            size='sm'
            variant='outline'
            aria-label={t('New drawing')}
            onClick={reset}
            disabled={generation.busy}
          >
            <HugeiconsIcon icon={Add01Icon} data-icon='inline-start' />
            <span className='hidden sm:inline'>{t('New drawing')}</span>
          </Button>
        </SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          <div className='grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto] @4xl/content:grid-cols-[21.25rem_minmax(0,1fr)] @4xl/content:gap-x-4'>
            <div
              ref={scroll}
              className='min-h-0 overflow-y-auto @4xl/content:contents'
            >
              <form
                id='drawing-form'
                onSubmit={submit}
                className='min-h-0 rounded-t-xl pb-4 @4xl/content:overflow-y-auto @4xl/content:border @4xl/content:border-b-0 @4xl/content:p-5 @4xl/content:[@media(max-height:840px)]:py-3'
              >
                <DrawingControls
                  options={options}
                  form={form}
                  busy={generation.busy}
                  files={files}
                  onFiles={setFiles}
                  onAdd={addReferences}
                />
              </form>
              <div className='flex min-h-0 min-w-0 flex-col pb-3 @4xl/content:row-span-2 @4xl/content:pb-0'>
                <div
                  ref={canvas}
                  className='bg-muted/30 flex min-h-[clamp(22rem,55svh,32rem)] flex-1 flex-col overflow-auto rounded-xl border bg-[radial-gradient(var(--border)_0.8px,transparent_0.8px)] bg-size-[18px_18px] @4xl/content:min-h-0'
                >
                  {renderCanvas()}
                </div>
                <RecentDrawings {...historyProps} />
              </div>
            </div>
            <div className='bg-background border-t py-3 @4xl/content:rounded-b-xl @4xl/content:border @4xl/content:p-4'>
              {generation.busy ? (
                <Button
                  className='h-11 w-full'
                  variant='secondary'
                  onClick={generation.stop}
                >
                  <HugeiconsIcon
                    icon={StopCircleIcon}
                    data-icon='inline-start'
                  />
                  {t('Stop')}
                </Button>
              ) : (
                <Button
                  className='h-11 w-full'
                  type='submit'
                  form='drawing-form'
                  disabled={!ready}
                >
                  <HugeiconsIcon icon={AiMagicIcon} data-icon='inline-start' />
                  {t('Generate image')}
                </Button>
              )}
            </div>
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>
      <HistoryDialog
        {...historyProps}
        userId={props.userId}
        open={historyOpen}
        unavailable={history.isError}
        onRemoved={reset}
      />
    </>
  )
}
