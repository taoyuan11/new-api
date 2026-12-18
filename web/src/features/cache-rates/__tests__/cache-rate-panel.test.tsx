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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { CacheRatePanel } from '../cache-rate-panel'

const data = {
  overall: 41.25,
  groups: [
    { name: 'default', rate: 35 },
    { name: 'pro', rate: 0 },
  ],
  models: [
    { name: 'fast', rate: 60 },
    { name: 'long-context-2026-extended-model-name', rate: 100 },
  ],
}
const i18n = createInstance()
let client: QueryClient

beforeEach(async () => {
  await i18n.init({
    lng: 'en',
    resources: {
      en: { translation: {} },
      fr: { translation: { 'My requests': 'Mes requêtes' } },
    },
  })
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  useAuthStore.setState(useAuthStore.getInitialState(), true)
})
afterEach(() => {
  cleanup()
  client.clear()
  useAuthStore.setState(useAuthStore.getInitialState(), true)
})

function renderPanel(showAction = false) {
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <CacheRatePanel
          action={showAction && <a href='/usage-logs'>View logs</a>}
        />
      </QueryClientProvider>
    </I18nextProvider>
  )
}

test('guests can compare a group and model independently using search and the keyboard', async () => {
  const user = userEvent.setup()
  const get = vi
    .spyOn(api, 'get')
    .mockResolvedValue({ data: { success: true, data } })
  renderPanel()
  expect(screen.getByRole('status', { name: 'Loading...' })).toBeVisible()
  expect(await screen.findByText('41.25%')).toBeVisible()
  expect(screen.queryByText('My requests')).not.toBeInTheDocument()
  expect(get).not.toHaveBeenCalledWith('/api/log/self/cache-rate')

  const group = screen.getByRole('combobox', { name: 'Group' })
  const model = screen.getByRole('combobox', { name: 'Model' })
  expect(group).toHaveValue('default')
  expect(model).toHaveValue('fast')
  await user.tab()
  expect(group).toHaveFocus()
  await user.keyboard('{ArrowDown}')
  expect(group).toHaveAttribute('aria-expanded', 'true')
  await user.click(screen.getByRole('option', { name: /pro/ }))
  expect(group).toHaveAttribute('aria-expanded', 'false')
  expect(
    screen.getByRole('progressbar', { name: 'Group · pro' })
  ).toHaveAttribute('aria-valuenow', '0')
  await user.click(model)
  await user.keyboard('long-context')
  expect(screen.queryByRole('option', { name: /fast/ })).not.toBeInTheDocument()
  await user.keyboard('{ArrowDown}{Enter}')
  await waitFor(() => expect(model).toHaveValue(data.models[1].name))
  expect(screen.getByText('100%')).toBeVisible()
  expect(screen.getByText('0%')).toBeVisible()
  expect(screen.getByText('41.25%')).toBeVisible()
})

test('narrow panels place the calculation note on its own line below the header actions', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data } })
  renderPanel(true)
  expect(screen.getByRole('link', { name: 'View logs' })).toBeVisible()
  expect(await screen.findByText(/across retained usage logs/)).toHaveClass(
    'order-last',
    'w-full',
    '@3xl:order-none',
    '@3xl:w-auto'
  )
})

test('changing accounts replaces the personal percentage while public data stays visible', async () => {
  const auth = useAuthStore.getState().auth
  auth.setUser({ id: 11, role: 1, username: 'first' })
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data:
        url === '/api/cache-rates'
          ? data
          : {
              rate: useAuthStore.getState().auth.user?.id === 11 ? 23.5 : null,
            },
    },
  }))
  renderPanel()
  expect(await screen.findByText('23.5%')).toBeVisible()
  await act(() => i18n.changeLanguage('fr'))
  expect(screen.getByText('Mes requêtes')).toBeVisible()
  expect(screen.getByText(/23,5\s*%/)).toBeVisible()
  act(() => auth.setUser({ id: 12, role: 1, username: 'second' }))
  expect(screen.queryByText(/23,5\s*%/)).not.toBeInTheDocument()
  expect(await screen.findByText('No data')).toBeVisible()
  act(() => auth.setUser(null))
  expect(screen.queryByText('Mes requêtes')).not.toBeInTheDocument()
  expect(screen.getByText(/41,25\s*%/)).toBeVisible()
})

test('retrying a failed personal query keeps the public results available', async () => {
  const user = userEvent.setup()
  useAuthStore.getState().auth.setUser({ id: 11, role: 1, username: 'first' })
  let available = false
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/cache-rates') return { data: { success: true, data } }
    if (!available) throw new Error('offline')
    return { data: { success: true, data: { rate: 0 } } }
  })
  renderPanel()
  const retry = await screen.findByRole('button', { name: 'Retry' })
  expect(screen.getByText('41.25%')).toBeVisible()
  expect(screen.getByRole('combobox', { name: 'Model' })).toBeEnabled()
  available = true
  await user.click(retry)
  expect(
    await screen.findByRole('progressbar', { name: 'My requests' })
  ).toHaveAttribute('aria-valuenow', '0')
  expect(screen.getByText('41.25%')).toBeVisible()
})

test('an empty history disables both selectors and never reports a zero rate', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { overall: null, groups: [], models: [] } },
  })
  renderPanel()
  for (const input of await screen.findAllByRole('combobox')) {
    expect(input).toBeDisabled()
  }
  expect(screen.queryByText('0%')).not.toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
})

test('a failed public query can be retried to show the available model', async () => {
  const user = userEvent.setup()
  vi.spyOn(api, 'get')
    .mockResolvedValueOnce({
      data: { success: false, message: 'Failed to query statistics' },
    })
    .mockResolvedValueOnce({
      data: { success: true, data: { ...data, models: [data.models[0]] } },
    })
  renderPanel()
  await user.click(await screen.findByRole('button', { name: 'Retry' }))
  expect(await screen.findByRole('combobox', { name: 'Model' })).toHaveValue(
    'fast'
  )
  expect(screen.getByText('60%')).toBeVisible()
})
