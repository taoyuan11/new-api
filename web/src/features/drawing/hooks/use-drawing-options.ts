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
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { getUserGroups } from '@/features/playground/api'

import { getDrawingModels } from '../api'

export function useDrawingOptions(userId: number, userGroup: string) {
  const [selection, setSelection] = useState({ group: userGroup, model: '' })
  const groupQuery = useQuery({
    queryKey: ['drawing-groups', userId],
    queryFn: getUserGroups,
    meta: { errorToast: false },
  })
  const groups = groupQuery.data ?? []
  const group =
    groups.find((item) => item.value === selection.group) ??
    groups.find((item) => item.value === userGroup) ??
    groups[0]
  const groupName = group?.value ?? ''
  const modelQuery = useQuery({
    queryKey: ['drawing-models', userId, groupName],
    queryFn: () => getDrawingModels(groupName),
    enabled: Boolean(groupName),
    meta: { errorToast: false },
  })
  const models = modelQuery.data ?? []
  const model =
    models.find((item) => item.value === selection.model)?.value ??
    models[0]?.value ??
    ''
  return {
    groups,
    group,
    models,
    model,
    setSelection,
    loading: groupQuery.isLoading || modelQuery.isLoading,
    error: groupQuery.error ?? modelQuery.error,
    retry: () =>
      groupQuery.error || !group ? groupQuery.refetch() : modelQuery.refetch(),
  }
}

export type DrawingOptions = ReturnType<typeof useDrawingOptions>
