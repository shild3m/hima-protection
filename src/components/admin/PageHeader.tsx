import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: string
  description?: string
  icon: ReactNode
  /** Small breadcrumb line above the title, e.g. "الرئيسية › الحجوزات" */
  breadcrumb?: string
  /** Primary action button(s) rendered on the left (RTL) */
  action?: ReactNode
  /** Compact spacing for dense logs and tables. */
  compact?: boolean
}

/**
 * Unified admin page header: red accent line, breadcrumb, icon tile,
 * title + description and the primary action. Used by every manager page
 * so the top of each screen always looks the same.
 */
export default function PageHeader({ title, description, icon, breadcrumb, action, compact = false }: PageHeaderProps) {
  return (
    <div className="bg-white border border-[#E7E8EA] rounded-2xl overflow-hidden shadow-sm">
      <div className="h-1 w-full bg-gradient-to-l from-[#C4121A] via-[#DC2626] to-[#F3D7D8]" />
      <div className={`${compact ? 'px-4 sm:px-5 py-3' : 'px-5 sm:px-6 py-5'} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
        <div className="flex items-start gap-4 min-w-0">
          <div className={`${compact ? 'w-9 h-9 rounded-lg' : 'w-12 h-12 rounded-2xl'} bg-gradient-to-br from-[#DC2626] to-[#9B1B30] flex items-center justify-center shadow-lg shadow-red-500/20 shrink-0`}>
            {icon}
          </div>
          <div className="min-w-0">
            {breadcrumb && (
              <p className="text-[11px] font-bold text-[#9A9DA3] mb-1">{breadcrumb}</p>
            )}
            <h1 className={`${compact ? 'text-base' : 'text-xl sm:text-2xl'} font-black text-[#111214] tracking-tight truncate`}>{title}</h1>
            {description && (
              <p className={`${compact ? 'text-xs' : 'text-sm'} text-[#62666D] mt-1`}>{description}</p>
            )}
          </div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  )
}
