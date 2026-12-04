export type RecentFileId = string

export type RecentFile = {
  id: RecentFileId
  path: string
  filename: string
  width: number
  height: number
  dpi: number
  lastEditedIso: string
  thumbnailDataUrl: string | null
}

/** Inserts or updates a recent file entry by path and moves it to the top. */
export function upsertRecentFile(
  list: RecentFile[],
  entry: RecentFile,
  maxItems = 12,
): RecentFile[] {
  const normalizedPath = entry.path.replace(/\\/g, '/').toLowerCase()
  const filtered = list.filter(
    (item) =>
      item.id !== entry.id &&
      item.path.replace(/\\/g, '/').toLowerCase() !== normalizedPath,
  )
  return [entry, ...filtered].slice(0, maxItems)
}

/** Removes a recent file entry matching the given id. */
export function removeRecentFile(list: RecentFile[], id: string): RecentFile[] {
  return list.filter((item) => item.id !== id)
}

const MONTHS_TR = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
]

/** Formats an ISO timestamp into compact Turkish date-time without DOM APIs. */
export function formatRecentDateTr(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const day = String(d.getDate()).padStart(2, '0')
  const month = MONTHS_TR[d.getMonth()] ?? ''
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${day} ${month} ${hh}:${mm}`
}
