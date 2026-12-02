import { useLibraries } from '@/features/library/queries'

/** 选择阅读库的下拉（索引 / RAG 页共用）。 */
export function LibraryPicker({
  value,
  onChange,
}: {
  value: string
  onChange: (id: string) => void
}) {
  const { data: libraries = [] } = useLibraries()
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 max-w-56 rounded-md border border-input bg-background px-2 text-sm"
      aria-label="选择阅读库"
    >
      {libraries.length === 0 && <option value="">暂无阅读库</option>}
      {libraries.map((l) => (
        <option key={l.id} value={l.id}>{l.name}</option>
      ))}
    </select>
  )
}