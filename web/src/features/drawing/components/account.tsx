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
import { Wallet01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { getSelfSubscriptionFull } from '@/features/subscriptions/api'
import { getSelf } from '@/lib/api'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { requireServerSuccess } from '@/lib/server-error-message'

export function AccountQuota(props: { userId: number }) {
  const { t } = useTranslation()
  const { data } = useQuery({
    queryKey: ['drawing-quota', props.userId],
    queryFn: async () => {
      const [user, subscriptions] = await Promise.all([
        getSelf(),
        getSelfSubscriptionFull(),
      ])
      return {
        wallet: requireServerSuccess(user).data.quota as number,
        billing: requireServerSuccess(subscriptions).data,
      }
    },
    refetchOnWindowFocus: true,
    staleTime: 0,
  })
  const active = data?.billing?.subscriptions ?? []
  const preference = data?.billing?.billing_preference
  const showPlans = active.length > 0 && preference !== 'wallet_only'
  const unlimited = active.some((item) => item.subscription.amount_total === 0)
  const remaining = active.reduce(
    (sum, { subscription }) =>
      sum + Math.max(0, subscription.amount_total - subscription.amount_used),
    0
  )
  return (
    <Button
      role='link'
      render={<Link to='/wallet' />}
      variant='ghost'
      size='sm'
      className='text-muted-foreground max-w-full min-w-0'
    >
      <HugeiconsIcon icon={Wallet01Icon} data-icon='inline-start' />
      {preference !== 'subscription_only' && (
        <span className='truncate'>
          {t('Wallet')} {data && formatQuotaWithCurrency(data.wallet)}
        </span>
      )}
      {(showPlans || preference === 'subscription_only') && (
        <span className='truncate'>
          {t('Subscription')}{' '}
          {unlimited ? t('Unlimited') : formatQuotaWithCurrency(remaining)}
        </span>
      )}
    </Button>
  )
}
