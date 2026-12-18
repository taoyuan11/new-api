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
import { DatabaseLightningIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Combobox } from '@/components/ui/combobox'
import { IconBadge } from '@/components/ui/icon-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { toIntlLocale } from '@/i18n/languages'
import { formatPercent } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { useMyCacheRate, usePublicCacheRates, type CacheRateEntry } from './api'
import { CacheRateMeter } from './cache-rate-meter'

function RateSelector(props: {
  label: string
  placeholder: string
  entries: CacheRateEntry[]
}) {
  const { i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [name, setName] = useState<string | null>(null)
  const id = useId()
  const current =
    props.entries.find((entry) => entry.name === name) ?? props.entries[0]
  const options = useMemo(
    () =>
      props.entries.map((entry) => ({
        label: entry.name,
        value: entry.name,
        description: formatPercent(entry.rate, locale),
      })),
    [props.entries, locale]
  )

  return (
    <>
      <label htmlFor={id} className='text-muted-foreground text-xs font-medium'>
        {props.label}
      </label>
      <Combobox
        id={id}
        aria-label={props.label}
        options={options}
        value={current?.name ?? null}
        onValueChange={setName}
        disabled={!current}
        placeholder={current ? props.placeholder : '—'}
        className='w-full'
      />
      <CacheRateMeter
        compact
        label={current ? `${props.label} · ${current.name}` : props.label}
        rate={current?.rate}
      />
    </>
  )
}

export function CacheRatePanel(props: { action?: ReactNode }) {
  const { t } = useTranslation()
  const hasUser = useAuthStore((state) => !!state.auth.user?.id)
  const rates = usePublicCacheRates()
  const mine = useMyCacheRate()
  const titleId = useId()

  return (
    <Card
      role='region'
      aria-labelledby={titleId}
      className='@container rounded-2xl shadow-xs'
    >
      <CardHeader className='flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:px-5'>
        <CardTitle className='flex items-center gap-2'>
          <IconBadge tone='chart-2' size='sm'>
            <HugeiconsIcon icon={DatabaseLightningIcon} />
          </IconBadge>
          <h3 id={titleId} className='text-sm font-semibold'>
            {t('Cache rate')}
          </h3>
        </CardTitle>
        <span className='text-muted-foreground order-last w-full text-xs leading-relaxed @3xl:order-none @3xl:w-auto @3xl:flex-1'>
          {t(
            'Cached input tokens divided by total input tokens across retained usage logs.'
          )}
        </span>
        {props.action && <div className='ms-auto'>{props.action}</div>}
      </CardHeader>
      <CardContent className='sm:px-5'>
        {rates.isLoading && (
          <Skeleton
            role='status'
            aria-label={t('Loading...')}
            className='h-28 w-full rounded-xl'
          />
        )}
        {rates.isError && !rates.data && (
          <ErrorState
            title={t('Cache statistics are unavailable. Refresh to try again.')}
            onRetry={() => void rates.refetch()}
            className='min-h-0 py-3'
          />
        )}
        {rates.data && (
          <div
            className={cn(
              'grid items-center gap-4 @3xl:gap-6',
              hasUser
                ? '@3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]'
                : '@3xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]'
            )}
          >
            <div
              className={cn(
                'from-chart-2/10 grid gap-5 rounded-xl bg-linear-to-r p-4',
                hasUser ? 'to-chart-1/10 grid-cols-2' : 'to-chart-2/5'
              )}
            >
              <div className='flex min-w-0 flex-col gap-2'>
                <span className='text-xs font-medium'>{t('All requests')}</span>
                <CacheRateMeter
                  label={t('All requests')}
                  rate={rates.data.overall}
                />
              </div>
              {hasUser && (
                <div className='flex min-w-0 flex-col gap-2'>
                  <span className='text-xs font-medium'>
                    {t('My requests')}
                  </span>
                  <CacheRateMeter
                    personal
                    label={t('My requests')}
                    rate={mine.data?.rate}
                    loading={mine.isLoading}
                    onRetry={
                      mine.isError && !mine.data
                        ? () => void mine.refetch()
                        : undefined
                    }
                  />
                </div>
              )}
            </div>
            <div className='grid min-w-0 grid-cols-[auto_minmax(0,1fr)_4.25rem] items-center gap-x-3 gap-y-3 @md:grid-cols-[auto_minmax(0,1fr)_6rem]'>
              <RateSelector
                label={t('Group')}
                placeholder={t('Search groups...')}
                entries={rates.data.groups}
              />
              <RateSelector
                label={t('Model')}
                placeholder={t('Search models...')}
                entries={rates.data.models}
              />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
