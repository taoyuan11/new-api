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
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import type { InternalAxiosRequestConfig } from 'axios'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { Drawing } from '../index'

const adapter = api.defaults.adapter
const urls = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
let client: QueryClient
const user = {
  id: 7,
  username: 'artist',
  role: 1,
  group: 'studio',
  quota: 100000,
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn())
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  useAuthStore.getState().auth.setBundle({
    user,
    access_token: 'dashboard-session',
    token_type: 'Bearer',
    access_expires_at: Math.floor(Date.now() / 1000) + 3600,
    session: {
      sid: 'test',
      current: true,
      ip: '',
      user_agent: '',
      login_method: 'password',
      created_at: 1,
      last_active_at: 1,
      expires_at: Date.now(),
    },
  })
  vi.stubGlobal('indexedDB', new IDBFactory())
  URL.createObjectURL = vi.fn(() => 'blob:preview')
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  cleanup()
  client.clear()
  api.defaults.adapter = adapter
  useAuthStore.getState().auth.reset()
  URL.createObjectURL = urls.create
  URL.revokeObjectURL = urls.revoke
  vi.unstubAllGlobals()
})

function openDrawing(
  options: {
    failFirst?: boolean
    wait?: Promise<void>
    otherModels?: string[]
  } = {}
) {
  const requests: InternalAxiosRequestConfig[] = []
  let fail = options.failFirst
  api.defaults.adapter = async (config) => {
    requests.push(config)
    let data: unknown
    switch (config.url) {
      case '/api/user/self':
        data = user
        break
      case '/api/subscription/self':
        data = { subscriptions: [], billing_preference: 'wallet_only' }
        break
      case '/api/user/self/groups':
        data = {
          default: { ratio: 1, desc: 'Basic' },
          studio: { ratio: 1.5, desc: 'Studio' },
        }
        break
      case '/pg/images/models':
        if (fail) {
          fail = false
          throw new Error('Models unavailable')
        }
        data =
          config.params.group === 'studio'
            ? ['dall-e-3', 'gpt-image-1']
            : (options.otherModels ?? [])
        break
      case '/pg/images/generations':
      case '/pg/images/edits':
        await options.wait
        data = [
          {
            b64_json:
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
          },
        ]
        break
      default:
        throw new Error(`Unexpected endpoint ${config.url}`)
    }
    return {
      status: 200,
      statusText: 'OK',
      config,
      headers: {},
      data: { success: true, data },
    }
  }
  const router = createRouter({
    routeTree: createRootRoute({ component: Drawing }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return requests
}
function button(name: string) {
  return screen.getByRole('button', { name })
}
async function pickExample() {
  await screen.findByText('gpt-image-1')
  fireEvent.click(button('Illustration'))
  return screen.getByLabelText('Image prompt')
}

it('starts in the account group and disables generation when switching to an empty group', async () => {
  const requests = openDrawing()
  await pickExample()
  expect(screen.getByText(/Ratio: 1.5/)).toBeVisible()
  expect(button('Generate image')).toBeEnabled()
  fireEvent.click(screen.getByRole('combobox'))
  expect(
    await screen.findByRole('button', { name: /studio.*×1.5/i })
  ).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: /default.*×1/i }))
  expect(await screen.findByText(/No image models/)).toBeVisible()
  expect(button('Generate image')).toBeDisabled()
  expect(
    requests
      .filter((r) => r.url === '/pg/images/models')
      .map((r) => r.params.group)
  ).toEqual(['studio', 'default'])
})

it('restores the GPT Image preference when returning from a group with a single fallback model', async () => {
  openDrawing({ otherModels: ['dall-e-3'] })
  await pickExample()
  const selector = screen.getByRole('combobox')
  fireEvent.click(selector)
  fireEvent.click(await screen.findByRole('button', { name: /default.*×1/i }))
  await waitFor(() => expect(selector).toHaveTextContent('dall-e-3'))
  fireEvent.click(screen.getByRole('button', { name: /studio.*×1.5/i }))
  await waitFor(() => expect(selector).toHaveTextContent('gpt-image-1'))
})

it('keeps the prompt and allows retry when model discovery fails', async () => {
  openDrawing({ failFirst: true })
  await screen.findByText('Models unavailable')
  fireEvent.change(screen.getByLabelText('Image prompt'), {
    target: { value: 'a lake' },
  })
  expect(button('Generate image')).toBeDisabled()
  fireEvent.click(button('Retry'))
  await screen.findByText('gpt-image-1')
  expect(screen.getByLabelText('Image prompt')).toHaveValue('a lake')
  expect(button('Generate image')).toBeEnabled()
})

it('fills a draft without charging, then submits once on Ctrl+Enter with the chosen ratio', async () => {
  let finish!: () => void
  const wait = new Promise<void>((resolve) => {
    finish = resolve
  })
  const requests = openDrawing({ wait })
  const prompt = await pickExample()
  await waitFor(() => expect(prompt).toHaveFocus())
  expect(requests.some((r) => r.method === 'post')).toBe(false)
  fireEvent.click(button('3:2'))
  expect(button('3:2')).toHaveAttribute('aria-pressed', 'true')
  fireEvent.keyDown(prompt, { key: 'Enter', ctrlKey: true })
  expect(await screen.findByRole('button', { name: 'Stop' })).toBeEnabled()
  expect(prompt).toBeDisabled()
  expect(button('New drawing')).toBeDisabled()
  finish()
  expect(await screen.findByAltText('Generated image')).toBeVisible()
  const posts = requests.filter((r) => r.method === 'post')
  expect(posts).toHaveLength(1)
  expect(posts[0]).toMatchObject({
    url: '/pg/images/generations',
    params: { group: 'studio' },
    skipAuthRefresh: true,
  })
  expect(posts[0].headers.get('Authorization')).toBe('Bearer dashboard-session')
  expect(JSON.parse(posts[0].data)).toEqual({
    prompt: expect.stringContaining('black cat'),
    model: 'gpt-image-1',
    quality: 'auto',
    size: '1536x1024',
  })
  expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute(
    'href',
    'blob:preview'
  )
  fireEvent.click(button('New drawing'))
  expect(prompt).toHaveValue('')
  expect(button('Generate image')).toBeDisabled()
})

it('discards a late response after Stop without losing the draft or repeating the charge', async () => {
  let finish!: () => void
  const wait = new Promise<void>((resolve) => {
    finish = resolve
  })
  const requests = openDrawing({ wait })
  const prompt = await pickExample()
  const draft = (prompt as HTMLTextAreaElement).value
  fireEvent.click(button('Generate image'))
  const stop = await screen.findByRole('button', { name: 'Stop' })
  await waitFor(() =>
    expect(requests.find((r) => r.method === 'post')).toBeDefined()
  )
  fireEvent.click(stop)
  finish()
  await screen.findByRole('button', { name: 'Generate image' })
  expect(requests.filter((r) => r.method === 'post')).toHaveLength(1)
  expect(requests.find((r) => r.method === 'post')?.signal?.aborted).toBe(true)
  expect(prompt).toHaveValue(draft)
  expect(screen.queryByAltText('Generated image')).not.toBeInTheDocument()
})

it('uses a generated image as a single reference and clears it when a new draft starts', async () => {
  const requests = openDrawing()
  await pickExample()
  fireEvent.click(button('Generate image'))
  fireEvent.click(
    await screen.findByRole('button', { name: 'Use as reference' })
  )
  expect(screen.getByText('1 / 4')).toBeVisible()
  expect(
    screen.queryByRole('button', { name: 'Regenerate' })
  ).not.toBeInTheDocument()
  fireEvent.click(button('Generate image'))
  await waitFor(() =>
    expect(requests.some((r) => r.url === '/pg/images/edits')).toBe(true)
  )
  const edit = requests.find((r) => r.url === '/pg/images/edits')
  expect(edit?.data.get('image')).toMatchObject({ type: 'image/png' })
  expect(edit?.data.has('image[]')).toBe(false)
  await screen.findByRole('button', { name: 'Regenerate' })
  fireEvent.click(button('New drawing'))
  expect(screen.getByText('0 / 4')).toBeVisible()
  expect(screen.queryByAltText('Generated image')).not.toBeInTheDocument()
})

it('rejects invalid or excess references, allows removal and sends four attachments without JSON conversion', async () => {
  const requests = openDrawing()
  const prompt = await pickExample()
  const upload = (count: number, type = 'image/png') =>
    fireEvent.paste(prompt, {
      clipboardData: {
        files: Array.from(
          { length: count },
          (_, i) => new File(['image'], `ref-${i}.png`, { type })
        ),
      },
    })
  upload(1, 'text/plain')
  upload(5)
  expect(screen.getByText('0 / 4')).toBeVisible()
  upload(4)
  fireEvent.click(button('Remove ref-0.png'))
  expect(screen.getByText('3 / 4')).toBeVisible()
  upload(1)
  fireEvent.click(button('Generate image'))
  await screen.findByAltText('Generated image')
  const post = requests.find((r) => r.method === 'post')
  expect(post).toMatchObject({
    url: '/pg/images/edits',
    params: { group: 'studio' },
    skipAuthRefresh: true,
  })
  expect(post?.data).toBeInstanceOf(FormData)
  expect(post?.data.getAll('image[]')).toHaveLength(4)
  expect(post?.data.get('model')).toBe('gpt-image-1')
})

it('keeps controls collapsed on narrow screens and reveals the quality toggle on demand', async () => {
  vi.stubGlobal('innerWidth', 390)
  openDrawing()
  await screen.findByText('gpt-image-1')
  const settings = await screen.findByRole('button', { name: 'Image settings' })
  expect(settings).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(settings)
  await waitFor(() => expect(settings).toHaveAttribute('aria-expanded', 'true'))
  fireEvent.click(button('High'))
  expect(button('High')).toHaveAttribute('aria-pressed', 'true')
})
