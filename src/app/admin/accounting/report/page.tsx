import Link from 'next/link'
import { notFound } from 'next/navigation'
import PrintButton from '@/components/PrintButton'
import { getAccountingReport } from '@/app/actions/accounting'
import type { AccountingPeriodType } from '@/lib/accounting/period'
import type { AccountingReportData } from '@/lib/accounting/types'

export const metadata = {
  title: 'تقرير المحاسبة',
  robots: { index: false, follow: false },
}

function fmt(value: number): string {
  return new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
}

function value(value: number): string {
  return `${fmt(value)} ر.س`
}

function readString(raw: string | string[] | undefined): string | null {
  const first = Array.isArray(raw) ? raw[0] : raw
  return first && first.trim() ? first.trim() : null
}

const LINE_SECTIONS: Array<{ type: string; label: string; direction: 'in' | 'out' | 'neutral' }> = [
  { type: 'invoice', label: 'المبيعات', direction: 'in' },
  { type: 'refund', label: 'الاستردادات', direction: 'out' },
  { type: 'payment', label: 'التحصيل', direction: 'in' },
  { type: 'expense', label: 'المصروفات', direction: 'out' },
  { type: 'commission', label: 'العمولات', direction: 'out' },
  { type: 'receivable', label: 'المبالغ المستحقة', direction: 'neutral' },
]

function lineAmountClass(direction: 'in' | 'out' | 'neutral'): string {
  if (direction === 'in') return 'text-[#059669]'
  if (direction === 'out') return 'text-[#C4121A]'
  return 'text-[#111214]'
}

function ReportRow({ label, amount, strong = false }: { label: string; amount: string; strong?: boolean }) {
  return (
    <div className={`flex items-center justify-between py-1.5 ${strong ? 'border-t-2 border-[#111214] pt-2' : 'border-b border-[#F1F2F3]'}`}>
      <span className={strong ? 'font-black' : 'text-[#62666D]'}>{label}</span>
      <span className={strong ? 'font-black text-[#C4121A]' : 'font-bold'}>{amount}</span>
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-sm font-black text-[#C4121A] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2 mb-2">
      {children}
    </h2>
  )
}

export default async function AccountingReportPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const periodType = (readString(params.periodType) || 'month') as AccountingPeriodType
  const periodKey = readString(params.periodKey)
  const branchId = readString(params.branchId)
  const snapshotId = readString(params.snapshotId)

  if (!periodKey || !['month', 'quarter', 'year'].includes(periodType)) {
    notFound()
  }

  const result = await getAccountingReport({ periodType, periodKey, branchId, snapshotId })
  if (!result.success) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 text-center px-4">
        <p className="text-sm font-bold text-[#62666D]">{result.error}</p>
        <Link
          href="/admin/accounting"
          className="px-5 py-2.5 rounded-xl bg-[#C4121A] text-white text-sm font-bold hover:bg-red-700 transition"
        >
          العودة للمحاسبة
        </Link>
      </div>
    )
  }

  const report: AccountingReportData = result.data
  const summary = report.summary
  const reportQuery = `periodType=${encodeURIComponent(periodType)}&periodKey=${encodeURIComponent(periodKey)}${branchId ? `&branchId=${encodeURIComponent(branchId)}` : ''}`

  const lineSections = LINE_SECTIONS.map((section) => ({
    ...section,
    rows: report.lines.filter((line) => line.lineType === section.type),
  })).filter((section) => section.rows.length > 0)

  return (
    <>
      <style>{`
        @media print {
          aside, .print-action-bar, .admin-print-hide { display: none !important; }
          body { background: #fff !important; }
          .admin-main { margin: 0 !important; padding: 0 !important; }
          .admin-main > .sticky { display: none !important; }
          .report-paper { box-shadow: none !important; border: none !important; margin: 0 !important; width: 100% !important; max-width: 100% !important; }
          .report-page { padding: 0 !important; background: #fff !important; }
        }
        @page { size: A4; margin: 12mm; }
      `}</style>

      <div className="report-page min-h-[70vh] bg-[#F7F7F5] py-4 print:bg-white print:py-0" dir="rtl">
        <PrintButton />

        <div className="report-paper max-w-[900px] mx-auto bg-white text-[#111214] shadow-xl border border-[#E7E8EA] rounded-2xl overflow-hidden print:rounded-none">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 px-6 sm:px-8 py-6 border-b-[3px] border-[#C4121A]">
            <div>
              <h1 className="text-2xl font-black text-[#C4121A]">{report.companyName}</h1>
              <p className="text-xs text-[#62666D] mt-1">حماية السيارات والتظليل والنانو سيراميك</p>
              {report.companyPhone && (
                <p className="text-xs text-[#62666D] mt-1 font-bold" dir="ltr">{report.companyPhone}</p>
              )}
            </div>
            <div className="text-left shrink-0">
              <div className="text-lg font-black">{report.reportTitle}</div>
              <div className="text-xs font-bold text-[#62666D] mt-1">رقم: <span dir="ltr">{report.reportNumber}</span></div>
              <div className="text-[11px] font-bold mt-1 inline-block px-2 py-0.5 rounded-full bg-[#FEF2F2] text-[#C4121A] border border-[#FECACA]">
                {report.statusLabel}
              </div>
            </div>
          </div>

          {/* Meta */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 px-6 sm:px-8 py-5 border-b border-[#E7E8EA] text-sm">
            <div>
              <div className="text-[10px] font-bold text-[#9CA3AF] mb-1">الفرع</div>
              <div className="font-bold">{report.branchName}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-[#9CA3AF] mb-1">الفترة</div>
              <div className="font-bold">{report.periodLabel}</div>
              <div className="text-xs text-[#62666D] mt-0.5" dir="rtl">{report.startDate} إلى {report.endDate}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-[#9CA3AF] mb-1">نوع التقرير</div>
              <div className="font-bold">{report.periodTypeLabel}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-[#9CA3AF] mb-1">تاريخ الإصدار</div>
              <div className="font-bold">{new Date(report.generatedAt).toLocaleString('ar-SA-u-ca-gregory', { hour12: false })}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-[#9CA3AF] mb-1">أعدّه</div>
              <div className="font-bold">{report.generatedByName}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-[#9CA3AF] mb-1">العملة</div>
              <div className="font-bold">{report.currencyLabel}</div>
            </div>
          </div>

          {/* Summary */}
          <div className="px-6 sm:px-8 py-5">
            <SectionTitle>ملخص الفترة</SectionTitle>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
              <div>
                <ReportRow label="إجمالي المبيعات" amount={value(summary.sales.grossTotal)} />
                <ReportRow label="الخصومات" amount={`-${value(summary.sales.discountTotal)}`} />
                <ReportRow label="الضريبة" amount={value(summary.sales.taxTotal)} />
                <ReportRow label="الاستردادات" amount={`-${value(summary.sales.refundTotal)}`} />
                <ReportRow label="صافي المبيعات" amount={value(summary.sales.netSales)} strong />
                <ReportRow label="عدد الفواتير" amount={String(summary.sales.invoiceCount)} />
                <ReportRow label="المبالغ المستحقة" amount={value(summary.receivables.total)} />
              </div>
              <div>
                <ReportRow label="إجمالي التحصيل" amount={value(summary.collections.total)} />
                <ReportRow label="المصروفات" amount={value(summary.expenses.grossTotal)} />
                <ReportRow label="عكس تكلفة المخزون" amount={`-${value(summary.expenses.inventoryCostReversalTotal)}`} />
                <ReportRow label="صافي المصروفات" amount={value(summary.expenses.netTotal)} />
                <ReportRow label="العمولات المعتمدة" amount={value(summary.commissions.approvedTotal)} />
                <ReportRow label="صافي الربح" amount={value(summary.profit.netProfit)} strong />
                <ReportRow label="صافي التدفق النقدي" amount={value(summary.profit.netCashFlow)} />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[#F9FAFB] border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-center">
                <div className="text-[10px] font-bold text-[#9CA3AF]">هامش الربح</div>
                <div className="text-base font-black mt-0.5">{fmt(summary.profit.marginPercent)}%</div>
              </div>
              <div className="bg-[#F9FAFB] border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-center">
                <div className="text-[10px] font-bold text-[#9CA3AF]">المدفوعات</div>
                <div className="text-base font-black mt-0.5">{summary.collections.paymentCount}</div>
              </div>
              <div className="bg-[#F9FAFB] border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-center">
                <div className="text-[10px] font-bold text-[#9CA3AF]">المصروفات</div>
                <div className="text-base font-black mt-0.5">{summary.expenses.count}</div>
              </div>
              <div className="bg-[#F9FAFB] border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-center">
                <div className="text-[10px] font-bold text-[#9CA3AF]">العمولات</div>
                <div className="text-base font-black mt-0.5">{summary.commissions.approvedCount}</div>
              </div>
            </div>
          </div>

          {/* Breakdowns */}
          <div className="px-6 sm:px-8 pb-5 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <SectionTitle>التحصيل حسب طريقة الدفع</SectionTitle>
              {summary.collections.byMethod.length > 0 ? (
                summary.collections.byMethod.map((method) => (
                  <ReportRow key={method.key} label={`${method.label} (${method.count})`} amount={value(method.total)} />
                ))
              ) : (
                <p className="text-xs text-[#9CA3AF]">لا يوجد تحصيل خلال الفترة</p>
              )}
            </div>
            <div>
              <SectionTitle>المصروفات حسب التصنيف</SectionTitle>
              {summary.expenses.byCategory.length > 0 ? (
                summary.expenses.byCategory.map((category) => (
                  <ReportRow key={category.key} label={`${category.label} (${category.count})`} amount={value(category.total)} />
                ))
              ) : (
                <p className="text-xs text-[#9CA3AF]">لا توجد مصروفات خلال الفترة</p>
              )}
            </div>
          </div>

          {/* Aging */}
          <div className="px-6 sm:px-8 pb-5">
            <SectionTitle>أعمار المبالغ المستحقة</SectionTitle>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#FA0F20] text-white text-xs">
                  <th className="text-right px-4 py-2.5 font-bold">الفئة</th>
                  <th className="px-4 py-2.5 font-bold w-24">عدد الفواتير</th>
                  <th className="px-4 py-2.5 font-bold w-32">المبلغ</th>
                </tr>
              </thead>
              <tbody>
                {summary.receivables.aging.map((bucket) => (
                  <tr key={bucket.key} className="border-b border-[#F1F2F3]">
                    <td className="px-4 py-2.5 font-bold">{bucket.label}</td>
                    <td className="px-4 py-2.5 text-center">{bucket.count}</td>
                    <td className="px-4 py-2.5 font-bold text-left">{value(bucket.total)}</td>
                  </tr>
                ))}
                <tr className="bg-[#FAFAF9]">
                  <td className="px-4 py-2.5 font-black">الإجمالي</td>
                  <td className="px-4 py-2.5 text-center font-black">{summary.receivables.invoiceCount}</td>
                  <td className="px-4 py-2.5 font-black text-left text-[#C4121A]">{value(summary.receivables.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Lines */}
          {lineSections.map((section) => (
            <div key={section.type} className="px-6 sm:px-8 pb-5">
              <SectionTitle>{section.label} ({section.rows.length})</SectionTitle>
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#FA0F20] text-white text-xs">
                    <th className="text-right px-4 py-2.5 font-bold">التاريخ</th>
                    <th className="text-right px-4 py-2.5 font-bold">البيان</th>
                    <th className="text-right px-4 py-2.5 font-bold hidden sm:table-cell">الطرف / التصنيف</th>
                    <th className="px-4 py-2.5 font-bold w-32">المبلغ</th>
                  </tr>
                </thead>
                <tbody>
                  {section.rows.map((line) => (
                    <tr key={line.id} className="border-b border-[#F1F2F3]">
                      <td className="px-4 py-2.5 whitespace-nowrap text-xs font-bold text-[#62666D]">{line.transactionDate || '—'}</td>
                      <td className="px-4 py-2.5 font-bold">
                        {line.description || line.documentNumber || '—'}
                        {line.documentNumber && line.description && (
                          <span className="text-[11px] text-[#9CA3AF] block font-normal" dir="ltr">{line.documentNumber}</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-[#62666D] hidden sm:table-cell">
                        {[line.partyName, line.category].filter(Boolean).join(' · ')}
                      </td>
                      <td className={`px-4 py-2.5 font-bold text-left whitespace-nowrap ${lineAmountClass(line.direction)}`}>
                        {section.direction === 'out' ? '-' : ''}{value(line.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

          {/* Warnings */}
          {summary.warnings.length > 0 && (
            <div className="px-6 sm:px-8 pb-5">
              <SectionTitle>ملاحظات المراجعة</SectionTitle>
              <ul className="space-y-1.5 text-xs">
                {summary.warnings.map((warning) => (
                  <li key={warning.code} className="flex items-center gap-2 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
                    <span className="font-black text-[#B45309] shrink-0">{warning.count}</span>
                    <span className="font-bold text-[#92400E]">{warning.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Closing notes */}
          {(report.closingNotes || report.closedByName) && (
            <div className="mx-6 sm:mx-8 mb-5 bg-[#F9FAFB] border border-[#E7E8EA] rounded-xl px-4 py-3 text-xs">
              <div className="font-black text-[#111214] mb-1">إقرار الإقفال</div>
              {report.closingNotes && <div className="text-[#62666D]">{report.closingNotes}</div>}
              {report.closedByName && (
                <div className="text-[#62666D] mt-1">
                  أُقرّت الفترة بواسطة {report.closedByName}
                  {report.closedAt && ` في ${new Date(report.closedAt).toLocaleString('ar-SA-u-ca-gregory', { hour12: false })}`}
                </div>
              )}
            </div>
          )}

          <div className="bg-[#F9FAFB] border-t border-[#E7E8EA] px-6 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9CA3AF]">
            <span>عنوان الحماية · تقرير {report.reportTitle} · {report.periodLabel}</span>
            <span>أعدّه {report.generatedByName}</span>
          </div>
        </div>

        <div className="max-w-[900px] mx-auto mt-4 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/admin/accounting?${reportQuery}`}
            className="px-4 py-2.5 rounded-xl border border-[#E7E8EA] bg-white text-xs font-bold text-[#62666D] hover:text-[#111214] transition"
          >
            العودة للمحاسبة
          </Link>
          <span className="text-[11px] text-[#9CA3AF] font-bold">
            اختر «طباعة / حفظ PDF» ثم اختر «حفظ كـ PDF» من نافذة الطباعة
          </span>
        </div>
      </div>
    </>
  )
}
