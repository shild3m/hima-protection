'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '@/components/AuthProvider'
import PageHeader from '@/components/admin/PageHeader'
import PageToolbar from '@/components/admin/PageToolbar'
import DateDisplay from '@/components/ui/DateDisplay'
import DatePicker from '@/components/ui/DatePicker'
import SelectList from '@/components/ui/SelectList'
import {
 FaReceipt,
 FaSearch,
 FaEye,
 FaPen,
 FaTrash,
 FaTimes,
 FaExclamationTriangle,
 FaSpinner,
 FaBoxOpen,
 FaCalendarAlt,
 FaChevronRight,
 FaChevronLeft,
 FaCheckCircle,
 FaPlus,
 FaBuilding,
} from 'react-icons/fa'

interface Expense {
 id: string
 title: string
 amount: number
 expense_date: string
 notes: string | null
 created_by: string | null
 created_at: string
 branch_id: string | null
 branch_name?: string | null
 category?: string | null
 source_type?: string | null
 inventory_transaction_id?: string | null
}

interface Branch {
 id: string
 name: string
}

interface BranchSummary {
 branch_id: string | null
 branch_name: string
 count: number
 total_amount: number
}

interface Pagination {
 page: number
 pageSize: number
 total: number
 totalPages: number
}

type Notification = { type: 'success' | 'error'; message: string } | null

function expenseCategoryLabel(expense: Expense): string {
 if (expense.category === 'service_material') return 'تكلفة مواد خدمة'
 if (expense.category === 'waste') return 'مواد تالفة'
 if (expense.category === 'operating_inventory') return 'استخدام مواد داخلي'
 if (expense.source_type === 'inventory_transaction') return 'حركة مخزون'
 return 'مصروف يدوي'
}

function formatCurrency(amount: number): string {
 return new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
}

export default function ExpensesManager({
 initialExpenses,
 initialPagination,
 initialBranches,
 initialBranchSummaries,
}: {
 initialExpenses?: Expense[]
 initialPagination?: Pagination
 initialBranches?: Branch[]
 initialBranchSummaries?: BranchSummary[]
} = {}) {
 const { hasPermission, staffInfo } = useAuth()
 const isSuperAdmin = staffInfo?.role === 'super_admin'
 const skipInitialFetch = useRef(initialExpenses !== undefined)
 const [expenses, setExpenses] = useState<Expense[]>(initialExpenses ?? [])
 const [branches, setBranches] = useState<Branch[]>(initialBranches ?? [])
 const [branchSummaries, setBranchSummaries] = useState<BranchSummary[]>(initialBranchSummaries ?? [])
 const [branchFilter, setBranchFilter] = useState('all')
 const [loading, setLoading] = useState(initialExpenses === undefined)
 const [search, setSearch] = useState('')
 const [debouncedSearch, setDebouncedSearch] = useState('')
 const [page, setPage] = useState(1)
 const [pagination, setPagination] = useState<Pagination | null>(initialPagination ?? null)
 const [notification, setNotification] = useState<Notification>(null)
 const [showForm, setShowForm] = useState(false)
 const [editingExpense, setEditingExpense] = useState<Expense | null>(null)
 const [viewingExpense, setViewingExpense] = useState<Expense | null>(null)
 const [saving, setSaving] = useState(false)
 const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

 const canCreate = hasPermission('expenses', 'create')
 const canUpdate = hasPermission('expenses', 'update')
 const canDelete = hasPermission('expenses', 'delete')
 const totalPages = pagination?.totalPages || 1

 const [formTitle, setFormTitle] = useState('')
 const [formAmount, setFormAmount] = useState('')
 const [formDate, setFormDate] = useState('')
 const [formNotes, setFormNotes] = useState('')
 const [formBranchId, setFormBranchId] = useState('')

 useEffect(() => {
 if (debounceRef.current) clearTimeout(debounceRef.current)
 debounceRef.current = setTimeout(() => {
 setDebouncedSearch(search)
 setPage(1)
 }, 300)
 return () => {
 if (debounceRef.current) clearTimeout(debounceRef.current)
 }
 }, [search])

 const fetchExpenses = useCallback(async () => {
 try {
 setLoading(true)
 const { getExpenses } = await import('@/app/actions/expenses')
 const result = await getExpenses(debouncedSearch, page, undefined, isSuperAdmin ? branchFilter : undefined)
 if (result.success) {
 setExpenses(result.data as Expense[])
 setPagination(result.pagination ?? null)
 setBranches((result.branches || []) as Branch[])
 setBranchSummaries((result.branchSummaries || []) as BranchSummary[])
 } else {
 setNotification({ type: 'error', message: result.error })
 }
 } catch {
 setNotification({ type: 'error', message: 'تعذر جلب المصروفات' })
 } finally {
 setLoading(false)
 }
 }, [debouncedSearch, page, branchFilter, isSuperAdmin])

 useEffect(() => {
 if (skipInitialFetch.current) {
   skipInitialFetch.current = false
   return
 }
 fetchExpenses()
 }, [fetchExpenses])
 useEffect(() => {
 if (!notification) return
 const t = setTimeout(() => setNotification(null), 4000)
 return () => clearTimeout(t)
 }, [notification])

 const resetForm = () => {
 setFormTitle('')
 setFormAmount('')
 setFormDate('')
 setFormNotes('')
 setFormBranchId('')
 setEditingExpense(null)
 setShowForm(false)
 }

 const openCreate = () => {
 resetForm()
 const today = new Date().toISOString().split('T')[0]
 setFormDate(today)
 setShowForm(true)
 }

 const openEdit = (expense: Expense) => {
 setEditingExpense(expense)
 setFormTitle(expense.title)
 setFormAmount(String(expense.amount))
 setFormDate(expense.expense_date)
 setFormNotes(expense.notes || '')
 setFormBranchId(expense.branch_id || '')
 setShowForm(true)
 }

 const handleSave = async () => {
 if (!formTitle.trim() || !formAmount || !formDate) {
 setNotification({ type: 'error', message: 'يرجى ملء جميع الحقول المطلوبة' })
 return
 }
 if (isSuperAdmin && !formBranchId) {
 setNotification({ type: 'error', message: 'حدد الفرع أولاً' })
 return
 }

 setSaving(true)
 try {
 const amount = parseFloat(formAmount)
 if (isNaN(amount) || amount <= 0) {
 setNotification({ type: 'error', message: 'المبلغ يجب أن يكون أكبر من صفر' })
 setSaving(false)
 return
 }

 const payload = {
 title: formTitle.trim(),
 amount,
 expense_date: formDate,
 notes: formNotes.trim() || null,
 ...(isSuperAdmin ? { branch_id: formBranchId } : {}),
 }

 if (editingExpense) {
 const { updateExpense } = await import('@/app/actions/expenses')
 const result = await updateExpense(editingExpense.id, payload)
 if (result.success) {
 setNotification({ type: 'success', message: 'تم تحديث المصروف بنجاح' })
 resetForm()
 fetchExpenses()
 } else {
 setNotification({ type: 'error', message: result.error })
 }
 } else {
 const { createExpense } = await import('@/app/actions/expenses')
 const result = await createExpense(payload)
 if (result.success) {
 setNotification({ type: 'success', message: 'تم إنشاء المصروف بنجاح' })
 resetForm()
 fetchExpenses()
 } else {
 setNotification({ type: 'error', message: result.error })
 }
 }
 } catch {
 setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
 } finally {
 setSaving(false)
 }
 }

 const handleDelete = async (id: string) => {
 if (!confirm('هل أنت متأكد من حذف هذا المصروف؟')) return
 try {
 const { deleteExpense } = await import('@/app/actions/expenses')
 const result = await deleteExpense(id)
 if (result.success) {
 setNotification({ type: 'success', message: 'تم حذف المصروف بنجاح' })
 fetchExpenses()
 } else {
 setNotification({ type: 'error', message: result.error })
 }
 } catch {
 setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
 }
 }

 const renderExpense = (expense: Expense) => (
 <div key={expense.id} className="px-4 sm:px-5 py-3.5 transition-colors hover:bg-[#FCFCFB] border-b border-[#F0F0EE] last:border-b-0 group">
 <div className="flex items-start justify-between gap-3">
 <div className="flex-1 min-w-0">
 <div className="flex items-center gap-2 mb-1.5 flex-wrap">
 <FaReceipt className="text-[#D97706] text-xs" />
 <span className="text-sm font-bold text-[#111214]">{expense.title}</span>
 <span className="inline-flex items-center rounded-md bg-[#FFF7ED] border border-[#FED7AA] px-2 py-0.5 text-[10px] font-bold text-[#B45309]">
 {expenseCategoryLabel(expense)}
 </span>
 {isSuperAdmin && expense.branch_name && (
 <span className="inline-flex items-center rounded-md bg-[#F7F7F5] border border-[#E7E8EA] px-2 py-0.5 text-[10px] font-bold text-[#62666D]">
 {expense.branch_name}
 </span>
 )}
 </div>
 <div className="flex items-center gap-3 text-xs text-[#62666D] flex-wrap">
 <span className="text-[#111214] font-bold">{formatCurrency(expense.amount)} ر.س</span>
 <span className="flex items-center gap-1">
 <FaCalendarAlt className="text-[8px]" />
 <DateDisplay date={expense.expense_date} />
 </span>
 </div>
 {expense.notes && (
 <p className="text-xs text-[#62666D] mt-1.5 truncate">{expense.notes}</p>
 )}
 </div>
 <div className="flex items-center gap-1.5 shrink-0">
 {canUpdate && (
 <button
 onClick={() => openEdit(expense)}
 className="p-2 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] hover:text-[#111214] rounded-lg transition-all"
 >
 <FaPen className="text-[10px]" />
 </button>
 )}
 {canDelete && (
 <button
 onClick={() => handleDelete(expense.id)}
 className="p-2 bg-[#F7F7F5] hover:bg-[#FEF2F2] border border-[#E7E8EA] text-[#111214] hover:text-[#DC2626] rounded-lg transition-all"
 >
 <FaTrash className="text-[10px]" />
 </button>
 )}
 </div>
 </div>
 </div>
 )

 const expenseGroups = isSuperAdmin && branchFilter === 'all'
 ? [
 ...branches.map((branch) => ({
 id: branch.id,
 name: branch.name,
 items: expenses.filter((expense) => expense.branch_id === branch.id),
 summary: branchSummaries.find((summary) => summary.branch_id === branch.id),
 })),
 {
 id: 'unassigned',
 name: 'بدون فرع',
 items: expenses.filter((expense) => !expense.branch_id),
 summary: branchSummaries.find((summary) => !summary.branch_id),
 },
 ].filter((group) => group.items.length > 0 || (!search.trim() && group.id !== 'unassigned'))
 : [{
 id: 'single',
 name: isSuperAdmin ? (branchFilter === 'unassigned' ? 'بدون فرع' : branches.find((branch) => branch.id === branchFilter)?.name || '') : '',
 items: expenses,
 summary: branchSummaries.find((summary) => (summary.branch_id || 'unassigned') === branchFilter),
 }]

 return (
 <div className="space-y-4 sm:space-y-6">
 {notification && (
 <div className={`p-3 rounded-xl border text-sm font-bold ${
 notification.type === 'success'
 ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
 : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
 }`}>
 {notification.type === 'success' ? <FaCheckCircle className="inline ml-2" /> : <FaExclamationTriangle className="inline ml-2" />}
 {notification.message}
 </div>
 )}

 <PageHeader
 breadcrumb="الرئيسية › المصروفات"
 title="المصروفات"
 description={isSuperAdmin ? 'مصروفات الفروع مفصلة حسب كل فرع' : 'تسجيل ومتابعة مصروفات فرعك'}
 icon={<FaReceipt className="text-white text-lg" />}
 action={
 canCreate && (
 <button
 onClick={openCreate}
 className="h-11 px-5 rounded-xl bg-gradient-to-l from-[#DC2626] to-[#9B1B30] hover:shadow-lg hover:shadow-red-500/25 text-white text-sm font-bold transition-all inline-flex items-center gap-2"
 >
 <FaPlus className="text-xs" />
 مصروف جديد
 </button>
 )
 } />

 {isSuperAdmin && branchSummaries.length > 0 && (
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 {branchSummaries.map((summary) => (
 <button
 key={summary.branch_id || 'unassigned'}
 type="button"
 onClick={() => { setBranchFilter(summary.branch_id || 'unassigned'); setPage(1) }}
 className={`text-right rounded-2xl border p-4 transition-all ${
 branchFilter === (summary.branch_id || 'unassigned')
 ? 'border-[#DC2626] bg-[#FFF7F7] shadow-sm shadow-red-500/5'
 : 'border-[#E7E8EA] bg-white hover:border-[#DC2626]/40'
 }`}
 >
 <div className="flex items-center justify-between gap-3">
 <span className="flex items-center gap-2 text-sm font-black text-[#111214]">
 <span className="w-8 h-8 rounded-lg bg-[#F7F7F5] text-[#DC2626] flex items-center justify-center">
 <FaBuilding className="text-xs" />
 </span>
 {summary.branch_name}
 </span>
 <span className="text-[11px] font-bold text-[#62666D]">{summary.count} مصروف</span>
 </div>
 <p className="text-xl font-black text-[#111214] mt-3">{formatCurrency(summary.total_amount)} <span className="text-xs text-[#62666D]">ر.س</span></p>
 </button>
 ))}
 </div>
 )}

 {showForm && (
 <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-xl p-4 sm:p-5">
 <div className="flex items-center justify-between px-5 py-4 border-t border-[#E7E8EA] bg-[#FCFCFB]">
 <h3 className="text-sm font-bold text-[#111214]">
 {editingExpense ? 'تعديل المصروف' : 'مصروف جديد'}
 </h3>
 <button onClick={resetForm} className="text-[#62666D] hover:text-[#111214] transition">
 <FaTimes className="text-sm" />
 </button>
 </div>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div>
 <label className="block text-xs font-bold text-[#62666D] mb-1.5">العنوان *</label>
 <input
 type="text"
 value={formTitle}
 onChange={e => setFormTitle(e.target.value)}
 className="w-full bg-white border border-[#E7E8EA] shadow-sm rounded-lg px-3 py-2 text-sm text-[#111214] placeholder-slate-500 focus:outline-none focus:border-[#DC2626] transition"
 placeholder="عنوان المصروف"
  autoComplete="off"/>
 </div>
 <div>
 <label className="block text-xs font-bold text-[#62666D] mb-1.5">المبلغ (ر.س) *</label>
 <input
 type="number"
 step="0.01"
 min="0"
 value={formAmount}
 onChange={e => setFormAmount(e.target.value)}
 className="w-full bg-white border border-[#E7E8EA] shadow-sm rounded-lg px-3 py-2 text-sm text-[#111214] placeholder-slate-500 focus:outline-none focus:border-[#DC2626] transition"
 placeholder="0.00"
  autoComplete="off"/>
 </div>
 {isSuperAdmin && (
 <div>
 <label className="block text-xs font-bold text-[#62666D] mb-1.5">الفرع *</label>
 <SelectList
 value={formBranchId}
 onChange={setFormBranchId}
 options={branches.map(branch => ({ value: branch.id, label: branch.name }))}
 placeholder="اختر الفرع"
 icon={<FaBuilding className="text-xs" />}
 ariaLabel="الفرع"
 portal
 />
 </div>
 )}
 <DatePicker
 label="التاريخ"
 required
 value={formDate}
 onChange={setFormDate}
 placeholder="اختر التاريخ"
 />
 <div>
 <label className="block text-xs font-bold text-[#62666D] mb-1.5">ملاحظات</label>
 <input
 type="text"
 value={formNotes}
 onChange={e => setFormNotes(e.target.value)}
 className="w-full bg-white border border-[#E7E8EA] shadow-sm rounded-lg px-3 py-2 text-sm text-[#111214] placeholder-slate-500 focus:outline-none focus:border-[#DC2626] transition"
 placeholder="ملاحظات (اختياري)"
  autoComplete="off"/>
 </div>
 </div>
 <div className="flex justify-end gap-2 mt-4">
 <button
 onClick={resetForm}
 className="px-4 py-2 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-lg text-xs font-bold transition-all"
 >
 إلغاء
 </button>
 <button
 onClick={handleSave}
 disabled={saving}
 className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg text-xs font-bold transition-all disabled:opacity-30 flex items-center gap-2"
 >
 {saving && <FaSpinner className="animate-spin text-[10px]" />}
 {editingExpense ? 'تحديث' : 'حفظ'}
 </button>
 </div>
 </div>
 )}

 <div className="bg-white border border-[#E7E8EA] rounded-2xl overflow-hidden shadow-sm">
 <PageToolbar
 flush
 count={expenses.length}
 countLabel="مصروف"
 onClear={() => { setSearch(''); setPage(1) }}
>
<div className="flex flex-col sm:flex-row gap-3">
 {isSuperAdmin && (
 <div className="w-full sm:w-48">
 <SelectList
 value={branchFilter}
 onChange={(value) => { setBranchFilter(value); setPage(1) }}
 options={[
 { value: 'all', label: 'كل الفروع' },
 ...branches.map(branch => ({ value: branch.id, label: branch.name })),
 ...(branchSummaries.some(summary => !summary.branch_id) ? [{ value: 'unassigned', label: 'بدون فرع' }] : []),
 ]}
 placeholder="كل الفروع"
 ariaLabel="فلتر حسب الفرع"
 />
 </div>
 )}
 <div className="relative flex-1">
 <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#62666D] text-sm" />
 <input
 type="text"
 placeholder="بحث بالعنوان أو الملاحظات..."
 value={search}
 onChange={e => setSearch(e.target.value)}
 className="w-full bg-white border border-[#E7E8EA] shadow-sm rounded-xl pr-10 pl-4 py-2.5 text-sm text-[#111214] placeholder-slate-500 focus:outline-none focus:border-[#DC2626] transition"
  autoComplete="off"/>
 </div>
 </div>
</PageToolbar>

 

 {loading ? (
 <div className="flex items-center justify-center py-16">
 <div className="w-10 h-10 border-2 border-[#FECACA] border-t-red-500 rounded-full animate-spin"></div>
 </div>
 ) : isSuperAdmin ? (
 <>
 <div className="divide-y divide-[#E7E8EA]">
 {expenseGroups.map((group) => (
 <div key={group.id}>
 {group.name && (
 <div className="px-4 sm:px-5 py-3 bg-[#FBFBFA] flex items-center justify-between gap-3">
 <span className="flex items-center gap-2 text-sm font-black text-[#111214]">
 <FaBuilding className="text-[#DC2626] text-xs" />
 {group.name}
 </span>
 <span className="text-[11px] font-bold text-[#62666D]">
 {group.summary ? `${group.summary.count} مصروف · ${formatCurrency(group.summary.total_amount)} ر.س` : `${group.items.length} مصروف`}
 </span>
 </div>
 )}
 {group.items.length === 0 ? (
 <div className="px-4 py-6 text-center">
 <FaBoxOpen className="text-[#9A9DA3] text-2xl mx-auto mb-2" />
 <p className="text-[#62666D] text-xs font-bold">لا توجد مصروفات في هذا الفرع</p>
 </div>
 ) : (
 <div>{group.items.map(renderExpense)}</div>
 )}
 </div>
 ))}
 </div>
 {pagination && pagination.total > 0 && (
 <div className="flex items-center justify-between mt-6 px-1 pb-4">
 <span className="text-xs text-[#62666D]">
 {pagination.total} نتيجة · صفحة {pagination.page} من {pagination.totalPages}
 </span>
 <div className="flex items-center gap-2">
 <button
 onClick={() => setPage(p => Math.max(1, p - 1))}
 disabled={page <= 1}
 className="px-3 py-1.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-lg text-xs font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1"
 >
 <FaChevronRight className="text-[10px]" />
 السابق
 </button>
 <button
 onClick={() => setPage(p => Math.min(totalPages, p + 1))}
 disabled={page >= totalPages}
 className="px-3 py-1.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-lg text-xs font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1"
 >
 التالي
 <FaChevronLeft className="text-[10px]" />
 </button>
 </div>
 </div>
 )}
 </>
 ) : expenses.length === 0 ? (
 <div className="text-center py-16">
 <FaBoxOpen className="text-5xl text-[#62666D] mx-auto mb-4" />
 <p className="text-[#62666D] font-bold">لا توجد مصروفات</p>
 </div>
 ) : (
 <>
 <div>{expenses.map(renderExpense)}</div>
 {pagination && pagination.total > 0 && (
 <div className="flex items-center justify-between mt-6 px-1 pb-4">
 <span className="text-xs text-[#62666D]">
 {pagination.total} نتيجة · صفحة {pagination.page} من {pagination.totalPages}
 </span>
 <div className="flex items-center gap-2">
 <button
 onClick={() => setPage(p => Math.max(1, p - 1))}
 disabled={page <= 1}
 className="px-3 py-1.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-lg text-xs font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1"
 >
 <FaChevronRight className="text-[10px]" />
 السابق
 </button>
 <button
 onClick={() => setPage(p => Math.min(totalPages, p + 1))}
 disabled={page >= totalPages}
 className="px-3 py-1.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-lg text-xs font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1"
 >
 التالي
 <FaChevronLeft className="text-[10px]" />
 </button>
 </div>
 </div>
 )}
 </>
 )}
 </div>
 </div>
 )
}
