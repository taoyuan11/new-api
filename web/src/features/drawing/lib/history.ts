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
import type { DrawingResult } from './drawing'

const storeName = 'drawings'
const historyLimit = 20

// One transaction per operation keeps pruning and insertion atomic across tabs.
// IndexedDB stores the original bytes directly without encoding them in JSON.
async function historyTransaction(
  userId: number,
  change?: { add: DrawingResult } | { remove: string } | 'clear'
): Promise<DrawingResult[]> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('new-api-drawing', 1)
    open.onupgradeneeded = () => {
      const records = open.result.createObjectStore(storeName, {
        keyPath: ['userId', 'id'],
      })
      records.createIndex('byUser', 'userId')
    }
    open.addEventListener('error', () => reject(open.error))
    open.addEventListener('success', () => resolve(open.result))
  })
  try {
    return await new Promise<DrawingResult[]>((resolve, reject) => {
      const tx = db.transaction(storeName, change ? 'readwrite' : 'readonly')
      const records = tx.objectStore(storeName)
      let results: DrawingResult[] = []
      tx.addEventListener('complete', () => resolve(results))
      tx.addEventListener('abort', () => reject(tx.error))
      if (change && change !== 'clear') {
        if ('add' in change) records.put({ ...change.add, userId })
        else records.delete([userId, change.remove])
      }
      const request = records.index('byUser').getAll(userId)
      request.onsuccess = () => {
        results = request.result.sort(
          (a: DrawingResult, b: DrawingResult) => b.createdAt - a.createdAt
        )
        if (change) {
          for (const record of results.splice(
            change === 'clear' ? 0 : historyLimit
          )) {
            records.delete([userId, record.id])
          }
        }
      }
    })
  } finally {
    db.close()
  }
}

export function loadHistory(userId: number) {
  return historyTransaction(userId)
}

export function saveDrawing(userId: number, result: DrawingResult) {
  // Signed links can expire and may carry credentials.
  if (typeof result.image === 'string') {
    throw new Error('Only local images can be saved')
  }
  return historyTransaction(userId, { add: result })
}

export function removeDrawings(userId: number, id?: string) {
  return historyTransaction(userId, id ? { remove: id } : 'clear')
}
