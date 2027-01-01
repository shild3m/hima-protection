// Shared Arabic labels for accounting screens, snapshots and reports.

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'نقدي',
  card: 'بطاقة',
  bank_transfer: 'تحويل بنكي',
  online: 'دفع إلكتروني',
  tabby: 'تابي',
  tamara: 'تمارا',
}

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  general: 'مصروف يدوي',
  service_material: 'تكلفة مواد خدمة',
  waste: 'مواد تالفة',
  operating_inventory: 'استخدام مواد داخلي',
}

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  draft: 'مسودة',
  issued: 'صادرة',
  partially_paid: 'مدفوعة جزئياً',
  paid: 'مدفوعة',
  refunded: 'مستردة',
  cancelled: 'ملغاة',
}

export const COMMISSION_STATUS_LABELS: Record<string, string> = {
  pending: 'معلقة',
  approved: 'معتمدة',
  paid: 'مدفوعة',
  rejected: 'مرفوضة',
}

export const PERIOD_TYPE_LABELS: Record<string, string> = {
  month: 'شهري',
  quarter: 'ربع سنوي',
  year: 'سنوي',
}

export const PERIOD_STATUS_LABELS: Record<string, string> = {
  open: 'مفتوحة',
  review: 'قيد المراجعة',
  soft_closed: 'مبدئياً مغلقة',
  closed: 'مغلقة',
  reopened: 'أُعيد فتحها',
}

export const SNAPSHOT_TYPE_LABELS: Record<string, string> = {
  preview: 'معاينة',
  soft_close: 'إقفال مبدئي',
  final_close: 'إقفال نهائي',
  reopen: 'إعادة فتح',
}

export const LINE_TYPE_LABELS: Record<string, string> = {
  invoice: 'فاتورة',
  payment: 'دفعة',
  expense: 'مصروف',
  commission: 'عمولة',
  receivable: 'مبلغ مستحق',
  refund: 'استرداد',
  inventory_cost_reversal: 'عكس تكلفة مخزون',
}

export function paymentMethodLabel(method: string | null | undefined): string {
  return PAYMENT_METHOD_LABELS[method || ''] || 'طريقة دفع أخرى'
}

export function expenseCategoryLabel(category: string | null | undefined): string {
  return EXPENSE_CATEGORY_LABELS[category || 'general'] || 'مصروفات أخرى'
}

export function invoiceStatusLabel(status: string | null | undefined): string {
  return INVOICE_STATUS_LABELS[status || ''] || 'حالة غير معروفة'
}

export function commissionStatusLabel(status: string | null | undefined): string {
  return COMMISSION_STATUS_LABELS[status || ''] || 'حالة غير معروفة'
}
