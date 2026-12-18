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
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { toIntlLocale } from '@/i18n/languages'
import { formatPercent } from '@/lib/format'
import { cn } from '@/lib/utils'

export function CacheRateMeter(props: {
  label: string
  rate?: number | null
  personal?: boolean
  compact?: boolean
  loading?: boolean
  onRetry?: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  if (props.loading) return <Skeleton className='h-9 w-full rounded-md' />
  if (props.onRetry) {
    return (
      <Button variant='outline' size='sm' onClick={props.onRetry}>
        {t('Retry')}
      </Button>
    )
  }
  if (props.rate == null) {
    return <span className='text-muted-foreground text-sm'>{t('No data')}</span>
  }

  const percent = formatPercent(props.rate, locale)
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col',
        props.compact ? 'gap-1.5' : 'gap-3'
      )}
    >
      <span
        className={cn(
          'leading-none font-semibold tracking-tight tabular-nums',
          props.compact
            ? 'text-end text-base'
            : 'text-2xl @xs:text-3xl @3xl:text-4xl'
        )}
      >
        {percent}
      </span>
      <Progress
        aria-label={props.label}
        aria-valuetext={percent}
        value={props.rate}
        className={cn(
          '[&_[data-slot=progress-indicator]]:bg-current',
          props.personal ? 'text-chart-1' : 'text-chart-2'
        )}
      />
    </div>
  )
}
