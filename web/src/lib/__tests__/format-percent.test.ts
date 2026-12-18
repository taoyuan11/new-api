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
import { expect, test } from 'vitest'

import { toIntlLocale } from '@/i18n/languages'

import { formatPercent } from '../format'

test.each([
  ['en', '41.25%'],
  ['zhCN', '41.25%'],
  ['zhTW', '41.25%'],
  ['fr', '41,25 %'],
  ['ja', '41.25%'],
  ['ru', '41,25 %'],
  ['vi', '41,25%'],
  ['not a language', '41.25%'],
])(
  'formatPercent in %s keeps the rate in percentage units as %s',
  (language, expected) => {
    expect(
      formatPercent(41.25, toIntlLocale(language)).replaceAll('\u00a0', ' ')
    ).toBe(expected)
  }
)
