import type { ReactNode } from 'react'

interface PageToolbarProps {
  /** Search field, filters and any other controls */
  children: ReactNode
  /** Result count shown on the far side, e.g. { filtered.length } سجل */
  count?: number
  countLabel?: string
  /** Optional "clear filters" button rendered next to the count */
  onClear?: () => void
  clearLabel?: string
  /**
   * When true the toolbar renders as a plain section (no card chrome) so it
   * can sit flush inside the list card — header + search + list = one box.
   */
  flush?: boolean
}

/**
 * Page toolbar: holds the search box and filters on one side, the result
 * count and optional reset on the other. Rendered as its own card by default,
 * or as a flush section inside the list card when `flush` is set.
 */
export default function PageToolbar({
  children,
  count,
  countLabel = 'سجل',
  onClear,
  clearLabel = 'مسح الفلاتر',
  flush = false,
}: PageToolbarProps) {
  const inner = (
    <div className="flex flex-col lg:flex-row lg:items-end gap-3">
      <div className="flex-1 min-w-0">{children}</div>
      <div className="flex items-center gap-2 shrink-0 lg:pb-0.5">
        {onClear && (
          <button
            onClick={onClear}
            className="h-10 px-4 rounded-xl text-xs font-bold text-[#62666D] border border-[#E7E8EA] bg-white hover:bg-[#F7F7F5] hover:text-[#111214] transition-all"
          >
            {clearLabel}
          </button>
        )}
        {count !== undefined && (
          <span className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#FAFAF9] border border-[#ECEDEC] text-xs font-bold text-[#62666D] whitespace-nowrap">
            <span className="font-black text-[#111214]">{count}</span> {countLabel}
          </span>
        )}
      </div>
    </div>
  )

  if (flush) {
    return (
      <div className="px-4 sm:px-5 py-4 border-b border-[#E7E8EA] bg-white rounded-t-2xl">{inner}</div>
    )
  }

  return (
    <div className="bg-white border border-[#E7E8EA] rounded-2xl shadow-sm px-4 sm:px-5 py-4">
      {inner}
    </div>
  )
}
