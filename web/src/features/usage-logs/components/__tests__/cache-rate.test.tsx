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
import { flexRender } from '@tanstack/react-table'
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'

import { useDataTable } from '@/components/data-table'

import { LOG_TYPE_ENUM } from '../../constants'
import { usageLogSchema } from '../../data/schema'
import { useCommonLogsColumns } from '../columns/common-logs-columns'

function CacheRateCell(props: { type: number; rate?: number }) {
  const columns = useCommonLogsColumns(false, false)
  const { table } = useDataTable({
    columns,
    data: [
      usageLogSchema.parse({
        id: 1,
        user_id: 2,
        created_at: 1,
        type: props.type,
        content: '',
        prompt_tokens: props.rate != null ? 10000 : 0,
        cache_rate: props.rate,
      }),
    ],
  })
  const cell = table
    .getRowModel()
    .rows[0].getVisibleCells()
    .find((item) => item.column.id === 'cache_rate')
  if (!cell) {
    throw new Error('The log table must show the cache rate by default')
  }
  return flexRender(cell.column.columnDef.cell, cell.getContext())
}

test.each([0, 27.36, 100])(
  'a consumption row shows the recorded %s percent in a compact meter',
  (rate) => {
    render(<CacheRateCell type={LOG_TYPE_ENUM.CONSUME} rate={rate} />)
    const meter = screen.getByRole('progressbar', { name: 'Cache rate' })
    expect(meter).toHaveAttribute('aria-valuenow', String(rate))
    expect(screen.getByText(`${rate}%`)).toBeVisible()
  }
)

test('a consumption row without measured input shows a dash instead of a zero rate', () => {
  render(<CacheRateCell type={LOG_TYPE_ENUM.CONSUME} />)
  expect(screen.getByText('—')).toBeVisible()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
})

test('error rows have no cache percentage', () => {
  const view = render(<CacheRateCell type={LOG_TYPE_ENUM.ERROR} rate={25} />)
  expect(view.container).toBeEmptyDOMElement()
})
