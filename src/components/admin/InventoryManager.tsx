'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '@/components/AuthProvider'
import SelectList from '@/components/ui/SelectList'
import PageHeader from '@/components/admin/PageHeader'
import PageToolbar from '@/components/admin/PageToolbar'
import DateDisplay from '@/components/ui/DateDisplay'
import {
 FaSpinner, FaBoxOpen, FaChevronRight, FaChevronLeft, FaCheckCircle,
 FaExclamationTriangle, FaTimes, FaPlus, FaMinus, FaFilter, FaHistory, FaSearch,
 FaWarehouse, FaBuilding,
} from 'react-icons/fa'

interface Material { id: string; name: string; sku: string; unit: string; current_stock: number; min_stock: number; is_active: boolean }
interface BranchOption { id: string; name: string }
interface BranchStock {
 branch_id: string
 branch_name: string
 current_stock: number
 reserved_stock: number
 available_stock: number
}
interface Availability { id: string; name: string; sku: string; unit: string; current_stock: number; reserved_stock: number; available_stock: number; min_stock: number; is_active: boolean; branch_stocks?: BranchStock[] }
interface StockMovement {
 id: string; material_id: string; branch_id: string | null; branch_name: string | null; quantity: number; type: string; notes: string | null;
 created_at: string; created_by: string | null;
 material: { id: string; name: string; sku: string; unit: string; current_stock: number } | null;
}
interface LatestMovement { id: string; material_id: string; branch_id: string | null; branch_name: string | null; quantity: number; type: string; notes: string | null; created_at: string }

interface Pagination { page: number; pageSize: number; total: number; totalPages: number }
type Notification = { type: 'success' | 'error'; message: string } | null

const UNIT_LABELS: Record<string, string> = {
 meter: 'متر', piece: 'قطعة', roll: 'لفة', box: 'علبة', liter: 'لتر', ml: 'مل', bottle: 'زجاجة',
}

const HISTORY_FILTER_OPTIONS = [
 { value: 'in', label: 'إضافة' },
 { value: 'out', label: 'خصم' },
 { value: 'usage', label: 'خصم لخدمة عميل' },
 { value: 'damage', label: 'مواد تالفة' },
]

function formatUnit(unit: string) {
 return UNIT_LABELS[unit] || unit
}

// Badge label/color for both the table and the history log. Damage (waste /
// employee mistakes) is flagged by the notes prefix written by recordWaste,
// while customer-service consumption uses the `usage` transaction type.
function getMovementInfo(quantity: number, type?: string | null, notes?: string | null): { label: string; color: string } {
 if (notes && notes.includes('مواد تالفة')) {
 return { label: 'مواد تالفة', color: 'text-[#EA580C] bg-[#FFF7ED]' }
 }
 if (type === 'usage' && quantity < 0) {
 return { label: 'خدمة عميل', color: 'text-[#2563EB] bg-[#EFF6FF]' }
 }
 return quantity > 0
 ? { label: 'إضافة', color: 'text-[#059669] bg-[#ECFDF5]' }
 : { label: 'خصم', color: 'text-[#DC2626] bg-[#FEF2F2]' }
}

function getStockState(currentStock: number, availableStock: number, minStock: number) {
  if (currentStock <= 0) return { label: 'نافد', className: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]' }
  if (availableStock <= minStock) return { label: 'منخفض', className: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]' }
  return { label: 'جيد', className: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]' }
}

const BRANCH_TONES = [
  {
    card: 'bg-[#FFF8F8] border-[#F3D7D8]',
    icon: 'bg-[#FEF2F2] text-[#DC2626]',
    marker: 'bg-[#DC2626]',
    label: 'text-[#B91C1C]',
  },
  {
    card: 'bg-[#F5F8FF] border-[#DCE6F5]',
    icon: 'bg-[#EFF6FF] text-[#2563EB]',
    marker: 'bg-[#2563EB]',
    label: 'text-[#1D4ED8]',
  },
]

function BranchStockCard({
  branch,
  item,
  index,
  latestMovement,
  onHistory,
}: {
  branch: BranchStock
  item: Availability
  index: number
  latestMovement?: LatestMovement
  onHistory: () => void
}) {
  const tone = BRANCH_TONES[index % BRANCH_TONES.length]
  const state = getStockState(branch.current_stock, branch.available_stock, item.min_stock)
  const latestInfo = latestMovement ? getMovementInfo(latestMovement.quantity, latestMovement.type, latestMovement.notes) : null

  return (
    <div className={`rounded-xl border p-4 min-w-0 ${tone.card}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${tone.icon}`}>
            <FaBuilding className="text-sm" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full shrink-0 ${tone.marker}`} />
              <h4 className="text-sm font-black text-[#111214] break-words">{branch.branch_name}</h4>
            </div>
            <p className={`text-[11px] font-bold mt-0.5 ${tone.label}`}>رصيد هذا الفرع</p>
          </div>
        </div>
        <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-bold shrink-0 ${state.className}`}>
          {state.label}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 mt-4">
        <div className="rounded-lg bg-white/90 border border-white px-2 py-2.5 text-center min-w-0">
          <p className="text-[11px] font-bold text-[#62666D]">الفعلي</p>
          <p className="text-xl font-black text-[#111214] mt-0.5">{branch.current_stock}</p>
        </div>
        <div className="rounded-lg bg-white/90 border border-white px-2 py-2.5 text-center min-w-0">
          <p className="text-[11px] font-bold text-[#62666D]">المحجوز</p>
          <p className={`text-xl font-black mt-0.5 ${branch.reserved_stock > 0 ? 'text-[#B45309]' : 'text-[#111214]'}`}>{branch.reserved_stock}</p>
        </div>
        <div className="rounded-lg bg-white/90 border border-white px-2 py-2.5 text-center min-w-0">
          <p className="text-[11px] font-bold text-[#62666D]">المتاح</p>
          <p className={`text-xl font-black mt-0.5 ${branch.available_stock <= item.min_stock ? 'text-[#DC2626]' : 'text-[#047857]'}`}>{branch.available_stock}</p>
        </div>
      </div>

      <div className="mt-3 pt-3 border-t border-black/5">
        <p className="text-[11px] font-bold text-[#62666D] mb-1.5">آخر حركة في هذا الفرع</p>
        {latestMovement && latestInfo ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ${latestInfo.color}`}>{latestInfo.label}</span>
            <span className={`font-black ${latestMovement.quantity > 0 ? 'text-[#059669]' : 'text-[#DC2626]'}`}>
              {latestMovement.quantity > 0 ? '+' : ''}{latestMovement.quantity}
            </span>
            <span className="text-[#62666D]"><DateDisplay date={latestMovement.created_at} /></span>
          </div>
        ) : (
          <p className="text-xs font-semibold text-[#9A9DA3]">لا توجد حركات</p>
        )}
      </div>

      <button
        type="button"
        onClick={onHistory}
        aria-label={`عرض سجل حركة ${item.name} في ${branch.branch_name}`}
        className="mt-3 w-full min-h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-white border border-black/5 px-3 py-2 text-xs font-black text-[#111214] shadow-sm transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
      >
        <FaHistory className="text-xs" />
        سجل حركات {branch.branch_name}
      </button>
    </div>
  )
}

type ActionType = 'in' | 'out' | 'damage'

const ACTION_LABELS: Record<ActionType, { title: string; icon: React.ReactNode }> = {
 in: { title: 'إضافة للمخزون', icon: <FaPlus className="text-[#059669]" /> },
 out: { title: 'خصم من المخزون', icon: <FaMinus className="text-[#DC2626]" /> },
 damage: { title: 'إضافة مواد تالفة', icon: <FaExclamationTriangle className="text-[#EA580C]" /> },
}

export default function InventoryManager({ initialMaterials, initialAvailability, initialLatestMovements, initialBranches }: {
 initialMaterials?: Material[]
 initialAvailability?: Availability[]
 initialLatestMovements?: Record<string, LatestMovement>
  initialBranches?: BranchOption[]
} = {}) {
 const { hasPermission, staffInfo } = useAuth()
 const isSuperAdmin = staffInfo?.role === 'super_admin'
 const [materials, setMaterials] = useState<Material[]>(initialMaterials ?? [])
 const [availability, setAvailability] = useState<Availability[]>(initialAvailability ?? [])
  const [branches, setBranches] = useState<BranchOption[]>(initialBranches ?? [])
 const [latestMovements, setLatestMovements] = useState<Record<string, LatestMovement>>(initialLatestMovements ?? {})
 const [loading, setLoading] = useState(initialAvailability === undefined)
 const [search, setSearch] = useState('')
 const [filterMaterial, setFilterMaterial] = useState('')
 const [notification, setNotification] = useState<Notification>(null)
 const [showAction, setShowAction] = useState<ActionType | null>(null)
 const [actionForm, setActionForm] = useState({ material_id: '', branch_id: '', quantity: 1, direction: 'in' as 'in' | 'out', deductReason: 'inventory_correction' as 'internal_expense' | 'inventory_correction', notes: '' })
 const [saving, setSaving] = useState(false)
 const [actionError, setActionError] = useState('')
 const [historyMaterial, setHistoryMaterial] = useState<Availability | null>(null)
  const [historyBranch, setHistoryBranch] = useState<BranchOption | null>(null)
 const [historyMovements, setHistoryMovements] = useState<StockMovement[]>([])
 const [historyPagination, setHistoryPagination] = useState<Pagination | null>(null)
 const [historyType, setHistoryType] = useState('all')
 const [historyPage, setHistoryPage] = useState(1)
 const [historyLoading, setHistoryLoading] = useState(false)
 const historyRequest = useRef(0)

 const canAdjust = hasPermission('inventory', 'adjust')
 // Standalone waste permission: only the "مواد تالفة" action, nothing else.
 const canWaste = canAdjust || hasPermission('inventory', 'waste')

 const loadMaterials = useCallback(async () => {
 try {
 const { getMaterialOptions } = await import('@/app/actions/materials')
 const res = await getMaterialOptions()
 if (res.success) setMaterials(res.data)
 } catch { /* ignore */ }
 }, [])

 const loadAvailability = useCallback(async () => {
 try {
 const { getInventoryAvailability } = await import('@/app/actions/inventory')
 const res = await getInventoryAvailability()
 if (res.success) {
  setAvailability(res.data as Availability[])
  if ('branches' in res && res.branches) setBranches(res.branches as BranchOption[])
 }
 } catch { /* ignore */ }
 }, [])

 const loadLatestMovements = useCallback(async () => {
 try {
 const { getLatestStockMovements } = await import('@/app/actions/inventory')
 const res = await getLatestStockMovements()
 if (res.success) setLatestMovements(res.data)
 } catch { /* ignore */ }
 }, [])

 useEffect(() => {
 if (initialMaterials === undefined) loadMaterials()
 }, [initialMaterials, loadMaterials])

 useEffect(() => {
 if (initialAvailability !== undefined && initialLatestMovements !== undefined) return
 let cancelled = false
 setLoading(true)
 Promise.all([
 initialAvailability === undefined ? loadAvailability() : Promise.resolve(),
 initialLatestMovements === undefined ? loadLatestMovements() : Promise.resolve(),
 ]).finally(() => {
 if (!cancelled) setLoading(false)
 })
 return () => { cancelled = true }
 }, [initialAvailability, initialLatestMovements, loadAvailability, loadLatestMovements])

 useEffect(() => {
 if (!historyMaterial) return
 let cancelled = false
 const requestId = ++historyRequest.current
 setHistoryLoading(true)
 ;(async () => {
 try {
 const { getStockMovements } = await import('@/app/actions/inventory')
  const res = await getStockMovements(historyMaterial.id, historyType === 'all' ? undefined : historyType, historyPage, 10, historyBranch?.id)
 if (cancelled || requestId !== historyRequest.current) return
 if (res.success) {
 setHistoryMovements(res.data as unknown as StockMovement[])
 setHistoryPagination(res.pagination)
 } else {
 setHistoryMovements([])
 setHistoryPagination(null)
 }
 } finally {
 if (!cancelled && requestId === historyRequest.current) setHistoryLoading(false)
 }
 })()
 return () => { cancelled = true }
 }, [historyMaterial, historyType, historyPage, historyBranch])

 const openAction = (direction: ActionType) => {
 setActionForm({
 material_id: '',
  branch_id: '',
 quantity: 1,
 direction: direction === 'damage' ? 'out' : direction,
 deductReason: 'inventory_correction',
 notes: '',
 })
 setShowAction(direction)
 setActionError('')
 }

 const changeQuantity = (delta: number) => {
 const current = Number.isFinite(actionForm.quantity) ? actionForm.quantity : 0
 setActionForm(f => ({ ...f, quantity: Math.max(1, current + delta) }))
 setActionError('')
 }

 const handleAction = async () => {
 setSaving(true); setNotification(null); setActionError('')
 try {
 if (isSuperAdmin && !actionForm.branch_id) { setActionError('اختر الفرع أولاً'); return }
  if (!actionForm.material_id) { setActionError('اختر المادة'); return }
 if (actionForm.quantity <= 0) { setActionError('الكمية يجب أن تكون أكبر من صفر'); return }
 if (showAction === 'damage' && !actionForm.notes.trim()) { setActionError('الملاحظات مطلوبة عند تسجيل مواد تالفة'); return }

 const { adjustStock, recordWaste } = await import('@/app/actions/inventory')
 const res = showAction === 'damage'
 ? await recordWaste({ material_id: actionForm.material_id, branch_id: isSuperAdmin ? actionForm.branch_id : null, quantity: actionForm.quantity, notes: actionForm.notes.trim() })
 : await adjustStock({ material_id: actionForm.material_id, branch_id: isSuperAdmin ? actionForm.branch_id : null, quantity: actionForm.quantity, direction: actionForm.direction, deduct_reason: actionForm.deductReason, notes: actionForm.notes || null })
 if (!res.success) {
 setActionError(res.error || 'حدث خطأ'); return
 }
 setNotification({ type: 'success', message: showAction === 'damage'
  ? `تم تسجيل ${actionForm.quantity} كمواد تالفة في ${actionBranch?.name || 'المخزون'}`
  : `تم ${actionForm.direction === 'in' ? 'إضافة' : 'خصم'} ${actionForm.quantity} في ${actionBranch?.name || 'المخزون'}` })

 setShowAction(null)
 setActionForm({ material_id: '', branch_id: '', quantity: 1, direction: 'in', deductReason: 'inventory_correction', notes: '' })
 await Promise.all([loadAvailability(), loadLatestMovements(), loadMaterials()])
 } finally { setSaving(false) }
 }

 const openHistory = (item: Availability, branch?: BranchStock) => {
 setHistoryMaterial(item)
  setHistoryBranch(branch ? { id: branch.branch_id, name: branch.branch_name } : null)
 setHistoryType('all')
 setHistoryPage(1)
 }

 const closeHistory = () => {
 setHistoryMaterial(null)
  setHistoryBranch(null)
 setHistoryMovements([])
 setHistoryPagination(null)
 }

 const term = search.trim().toLowerCase()
 const visibleMaterials = availability.filter(item =>
 (!filterMaterial || item.id === filterMaterial)
 && (!term
  || item.name.toLowerCase().includes(term)
  || (item.sku || '').toLowerCase().includes(term))
 )
 const actionBranch = branches.find(branch => branch.id === actionForm.branch_id) || (!isSuperAdmin ? branches[0] : undefined)
 const actionMaterialOptions = materials.map(material => {
 const materialAvailability = availability.find(item => item.id === material.id)
 const branchStock = isSuperAdmin
 ? materialAvailability?.branch_stocks?.find(stock => stock.branch_id === actionForm.branch_id)
 : null
 const availableStock = isSuperAdmin
 ? branchStock?.available_stock ?? 0
 : materialAvailability?.available_stock ?? material.current_stock
 const branchLabel = actionBranch?.name || (isSuperAdmin ? 'الفرع المحدد' : 'فرعك')
 return { value: material.id, label: `${material.name} (المتاح في ${branchLabel}: ${availableStock} ${formatUnit(material.unit)})` }
 })

 return (
 <div className="space-y-4 sm:space-y-6">
 
 <PageHeader
 breadcrumb="الرئيسية › المخزون"
 title="المخزون"
 description="مواد المخزون والحركات"
 icon={<FaWarehouse className="text-white text-lg" />}
 action={
 (canAdjust || canWaste) && (
 <div className="flex gap-2 flex-wrap justify-end">
 {canAdjust && (
 <>
 <button onClick={() => openAction('in')} className="h-11 px-4 rounded-xl bg-gradient-to-l from-emerald-600 to-emerald-700 hover:shadow-lg hover:shadow-emerald-500/25 text-white text-xs font-bold transition-all inline-flex items-center gap-2">
 <FaPlus className="text-xs" /> إضافة مواد
 </button>
 <button onClick={() => openAction('out')} className="h-11 px-4 rounded-xl bg-gradient-to-l from-[#DC2626] to-[#9B1B30] hover:shadow-lg hover:shadow-red-500/25 text-white text-xs font-bold transition-all inline-flex items-center gap-2">
 <FaMinus className="text-xs" /> خصم مواد
 </button>
 </>
 )}
 {canWaste && (
 <button onClick={() => openAction('damage')} className="h-11 px-4 rounded-xl bg-gradient-to-l from-orange-500 to-orange-600 hover:shadow-lg hover:shadow-orange-500/25 text-white text-xs font-bold transition-all inline-flex items-center gap-2">
 <FaExclamationTriangle className="text-xs" /> إضافة مواد تالفة
 </button>
 )}
 </div>
 )
 } />
 
 {notification && (
 <div className={`mb-4 p-3 rounded-xl text-sm font-bold ${notification.type === 'success' ? 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]' : 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]'}`}>
 {notification.type === 'success' ? <FaCheckCircle className="inline ml-2" /> : <FaExclamationTriangle className="inline ml-2" />}
 {notification.message}
 <button onClick={() => setNotification(null)} className="float-left"><FaTimes /></button>
 </div>
 )}

 <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-2xl overflow-hidden">
 <div className="px-4 sm:px-5 py-4 border-b border-[#E7E8EA]">
 <div className="flex flex-wrap items-start justify-between gap-3">
 <div className="min-w-0">
 <h2 className="text-base font-black text-[#111214]">المواد</h2>
 <p className="text-xs text-[#62666D] mt-1">{isSuperAdmin ? 'رصيد كل فرع وحركاته في مكان واحد' : 'الرصيد والحركات الخاصة بفرعك'}</p>
 </div>
 <span className="inline-flex items-center rounded-full bg-[#F7F7F5] border border-[#E7E8EA] px-3 py-1.5 text-xs font-bold text-[#62666D]">
 {visibleMaterials.length} مادة
 </span>
 </div>
 <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
 <SelectList
 value={filterMaterial}
 onChange={v => setFilterMaterial(v)}
 options={[{ value: '', label: 'كل المواد' }, ...availability.map(m => ({ value: m.id, label: m.name }))]}
 placeholder="كل المواد"
 icon={<FaFilter />}
 searchable
 searchPlaceholder="ابحث عن مادة..."
 emptyText="لا توجد مواد"
 ariaLabel="فلتر حسب المادة"
 />
 <div className="relative min-w-0">
 <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9CA0A6] text-sm pointer-events-none" />
 <input
 value={search}
 onChange={e => setSearch(e.target.value)}
 placeholder="ابحث عن اسم المادة أو رمزها..."
 aria-label="بحث في المواد"
 className="w-full h-11 pr-10 pl-3 bg-white border border-[#E7E8EA] rounded-xl text-[#111214] text-sm font-bold shadow-sm transition-all hover:border-[#DC2626]/40 focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10"
 autoComplete="off"/>
 </div>
 </div>
 </div>

 {loading ? (
 <div className="p-8 text-center"><FaSpinner className="animate-spin text-[#DC2626] text-2xl mx-auto" /></div>
 ) : visibleMaterials.length === 0 ? (
 <div className="p-8 text-center">
 <FaBoxOpen className="text-[#62666D] text-3xl mx-auto mb-2" />
 <p className="text-[#62666D] text-sm">{availability.length === 0 ? 'لا توجد مواد' : 'لا توجد مواد مطابقة للبحث'}</p>
 </div>
 ) : (
 <div className="bg-[#FAFAF9] p-3 sm:p-4 space-y-4">
 {visibleMaterials.map(item => {
 const hasSpecificBranches = isSuperAdmin && !!item.branch_stocks?.length
 const branchStocks: BranchStock[] = hasSpecificBranches
 ? item.branch_stocks!
 : [{
 branch_id: branches[0]?.id || '',
 branch_name: branches[0]?.name || (isSuperAdmin ? 'كل الفروع' : 'مخزون فرعك'),
 current_stock: item.current_stock,
 reserved_stock: item.reserved_stock,
 available_stock: item.available_stock,
 }]
 const totalStock = hasSpecificBranches
 ? branchStocks.reduce((sum, branch) => sum + Number(branch.current_stock || 0), 0)
 : item.current_stock
 return (
 <article key={item.id} className="bg-white border border-[#E7E8EA] rounded-2xl overflow-hidden shadow-sm">
 <header className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F0F0EE]">
 <div className="flex items-center gap-3 min-w-0">
 <span className="w-11 h-11 rounded-xl bg-[#F7F7F5] border border-[#ECEDEC] text-[#DC2626] flex items-center justify-center shrink-0">
 <FaBoxOpen className="text-base" />
 </span>
 <div className="min-w-0">
 <h3 className="text-base font-black text-[#111214] break-words">{item.name}</h3>
 <p className="text-xs text-[#62666D] mt-1 break-words">{[item.sku, formatUnit(item.unit)].filter(Boolean).join(' · ')}</p>
 </div>
 </div>
 <div className="flex items-center justify-between sm:justify-end gap-3 rounded-xl bg-[#F7F7F5] border border-[#ECEDEC] px-3.5 py-2.5 sm:min-w-[170px]">
 <span className="text-xs font-bold text-[#62666D]">{hasSpecificBranches ? 'إجمالي كل الفروع' : 'إجمالي الرصيد'}</span>
 <span className="text-lg font-black text-[#111214] whitespace-nowrap">{totalStock} <span className="text-xs font-bold text-[#62666D]">{formatUnit(item.unit)}</span></span>
 </div>
 </header>

 <div className="p-4 sm:p-5">
 <div className={`grid gap-3 ${hasSpecificBranches ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
 {branchStocks.map((branch, index) => {
 const latest = hasSpecificBranches && branch.branch_id
 ? latestMovements[`${item.id}|${branch.branch_id}`]
 : latestMovements[item.id]
 return (
 <BranchStockCard
 key={branch.branch_id || 'own'}
 branch={branch}
 item={item}
 index={index}
 latestMovement={latest}
 onHistory={() => openHistory(item, branch.branch_id ? branch : undefined)}
 />
 )
 })}
 </div>

 <div className="flex justify-end mt-4 pt-3 border-t border-[#F0F0EE]">
 <button
 type="button"
 onClick={() => openHistory(item)}
 className="min-h-11 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#F7F7F5] border border-[#E7E8EA] text-xs font-black text-[#111214] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
 >
 <FaHistory className="text-xs" />
 كل حركات المادة
 </button>
 </div>
 </div>
 </article>
 )
 })}
 </div>
 )}
 </div>

 {historyMaterial && (
 <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
 <div className="absolute inset-0 bg-black/60" onClick={closeHistory} />
 <div className="relative bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
 <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#E7E8EA]">
 <div>
 <h2 className="text-base font-black text-[#111214] flex items-center gap-2 break-words"><FaHistory className="text-[#DC2626] text-sm shrink-0" /> سجل حركة، {historyMaterial.name}</h2>
 <p className="text-xs text-[#62666D] mt-1">{historyBranch ? `حركات ${historyBranch.name} فقط` : 'الحركات المسجلة في كل الفروع'}</p>
 </div>
 <button onClick={closeHistory} className="p-2 rounded-lg hover:bg-[#F1F2F3] text-[#62666D]" aria-label="إغلاق السجل"><FaTimes /></button>
 </div>

 <div className="flex flex-col sm:flex-row sm:items-end gap-3 px-5 py-3 border-b border-[#E7E8EA]">
 <div className="w-full sm:w-48">
 <label className="block text-[#62666D] text-[11px] font-bold mb-1.5">الحركة</label>
 <SelectList
 value={historyType}
 onChange={v => { setHistoryType(v); setHistoryPage(1) }}
 options={[{ value: 'all', label: 'كل الحركات' }, ...HISTORY_FILTER_OPTIONS]}
 placeholder="كل الحركات"
 icon={<FaFilter />}
 ariaLabel="تصفية حسب الحركة"
  portal
 />
 </div>
 {historyPagination && (
 <p className="text-[11px] text-[#62666D] sm:pb-2">{historyPagination.total} حركة</p>
 )}
 </div>

 <div className="flex-1 overflow-auto">
 {historyLoading ? (
 <div className="p-8 text-center"><FaSpinner className="animate-spin text-[#DC2626] text-2xl mx-auto" /></div>
 ) : historyMovements.length === 0 ? (
 <div className="p-8 text-center">
 <FaBoxOpen className="text-[#62666D] text-3xl mx-auto mb-2" />
 <p className="text-[#62666D] text-sm">لا توجد حركات لهذه المادة</p>
 </div>
 ) : (
 <div className="divide-y divide-[#F0F0EE]">
 {historyMovements.map(m => {
 const info = getMovementInfo(m.quantity, m.type, m.notes)
 return (
 <div key={m.id} className="p-4 hover:bg-[#FBFBFA]">
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
 <div className="flex flex-wrap items-center gap-2 min-w-0">
 <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold ${info.color}`}>{info.label}</span>
 <span className={`text-base font-black ${m.quantity > 0 ? 'text-[#059669]' : 'text-[#DC2626]'}`}>
 {m.quantity > 0 ? '+' : ''}{m.quantity}
 </span>
 <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#F7F7F5] border border-[#E7E8EA] px-2.5 py-1 text-xs font-bold text-[#111214]">
 <FaBuilding className="text-[#DC2626] text-xs" />
 {m.branch_name || 'بدون فرع'}
 </span>
 </div>
 <span className="text-xs font-semibold text-[#62666D] shrink-0"><DateDisplay date={m.created_at} /></span>
 </div>
 {m.notes && <p className="text-xs text-[#62666D] mt-2 leading-relaxed break-words">{m.notes}</p>}
 </div>
 )
 })}
 </div>
 )}
 </div>

 {historyPagination && historyPagination.totalPages > 1 && (
 <div className="flex items-center justify-between px-4 py-3 border-t border-[#E7E8EA]">
 <p className="text-[#62666D] text-xs">الصفحة {historyPagination.page} من {historyPagination.totalPages}</p>
 <div className="flex gap-2">
 <button onClick={() => setHistoryPage(p => Math.max(1, p - 1))} disabled={historyPage <= 1}
 className="p-2 rounded-lg bg-[#F7F7F5] border border-[#E7E8EA] text-[#62666D] hover:text-[#111214] disabled:opacity-30"><FaChevronRight className="text-xs" /></button>
 <button onClick={() => setHistoryPage(p => Math.min(historyPagination.totalPages, p + 1))} disabled={historyPage >= historyPagination.totalPages}
 className="p-2 rounded-lg bg-[#F7F7F5] border border-[#E7E8EA] text-[#62666D] hover:text-[#111214] disabled:opacity-30"><FaChevronLeft className="text-xs" /></button>
 </div>
 </div>
 )}
 </div>
 </div>
 )}

 {showAction && (
 <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
 <div className="absolute inset-0 bg-black/60" onClick={() => { setShowAction(null); setActionError('') }} />
 <div className="relative bg-white border border-[#E7E8EA] rounded-2xl p-6 w-full max-w-md">
 <div className="flex items-center justify-between mb-4">
 <h2 className="text-lg font-black text-[#111214] flex items-center gap-2">{ACTION_LABELS[showAction].icon} {ACTION_LABELS[showAction].title}</h2>
 <button onClick={() => { setShowAction(null); setActionError('') }} className="p-2 rounded-lg hover:bg-[#F1F2F3] text-[#62666D]"><FaTimes /></button>
 </div>

 {actionError && (
 <div className="mb-4 px-3 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs font-bold">
 {actionError}
 </div>
 )}
 <div className="space-y-4">
 <div>
 <label className="block text-[#62666D] text-xs font-bold mb-1.5">الفرع <span className="text-[#DC2626]">*</span></label>
  {isSuperAdmin ? (
  <SelectList
  value={actionForm.branch_id}
  onChange={v => { setActionForm({ ...actionForm, branch_id: v, material_id: '' }); setActionError('') }}
  options={branches.map(branch => ({ value: branch.id, label: branch.name }))}
  placeholder="اختر الفرع"
  icon={<FaBuilding />}
  emptyText="لا توجد فروع"
  ariaLabel="اختر الفرع"
  portal
  />
  ) : (
  <div className="h-11 flex items-center gap-2 px-3 rounded-xl bg-[#F7F7F5] border border-[#E7E8EA] text-sm font-bold text-[#111214]">
  <FaBuilding className="text-[#DC2626] text-xs" />
  {branches[0]?.name || 'فرعك'}
  </div>
  )}
  </div>
  <div>
  <label className="block text-[#62666D] text-xs font-bold mb-1.5">المادة <span className="text-[#DC2626]">*</span></label>
 <SelectList
 value={actionForm.material_id}
 onChange={v => { setActionForm({ ...actionForm, material_id: v }); setActionError('') }}
 options={actionMaterialOptions}
 placeholder={isSuperAdmin && !actionForm.branch_id ? 'اختر الفرع أولاً' : 'اختر المادة'}
 icon={<FaBoxOpen />}
 searchable
 searchPlaceholder="ابحث عن مادة..."
 emptyText="لا توجد مواد مطابقة"
 ariaLabel="اختر المادة"
  disabled={isSuperAdmin && !actionForm.branch_id}
  portal
 />
 </div>
 {showAction === 'out' && (
 <div>
 <label className="block text-[#62666D] text-xs font-bold mb-1.5">سبب الخصم <span className="text-[#DC2626]">*</span></label>
 <SelectList
 value={actionForm.deductReason}
 onChange={(value) => setActionForm({ ...actionForm, deductReason: value as 'internal_expense' | 'inventory_correction' })}
 options={[
 { value: 'inventory_correction', label: 'تصحيح مخزون' },
 { value: 'internal_expense', label: 'مصروف داخلي' },
 ]}
 ariaLabel="سبب الخصم"
 />
 </div>
 )}
 <div>
 <label htmlFor="action-quantity" className="block text-[#62666D] text-xs font-bold mb-1.5">الكمية <span className="text-[#DC2626]">*</span></label>
 <div className="flex items-stretch gap-2">
 <button type="button" onClick={() => changeQuantity(-1)} aria-label="تقليل الكمية"
 className="w-11 h-11 shrink-0 flex items-center justify-center bg-white border border-[#E7E8EA] rounded-xl text-[#62666D] shadow-sm transition-all hover:border-[#DC2626]/40 hover:text-[#DC2626]">
 <FaMinus className="text-xs" />
 </button>
 <input id="action-quantity" type="number" inputMode="decimal" value={actionForm.quantity}
 onChange={e => { setActionForm({ ...actionForm, quantity: Number(e.target.value) }); setActionError('') }} min={1} step={1}
 className="flex-1 min-w-0 h-11 text-center bg-white border border-[#E7E8EA] rounded-xl text-[#111214] text-sm font-bold shadow-sm transition-all hover:border-[#DC2626]/40 focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10"  autoComplete="off"/>
 <button type="button" onClick={() => changeQuantity(1)} aria-label="زيادة الكمية"
 className="w-11 h-11 shrink-0 flex items-center justify-center bg-white border border-[#E7E8EA] rounded-xl text-[#62666D] shadow-sm transition-all hover:border-[#059669]/50 hover:text-[#059669]">
 <FaPlus className="text-xs" />
 </button>
 </div>
 </div>
 <div>
 <label htmlFor="action-notes" className="block text-[#62666D] text-xs font-bold mb-1.5">ملاحظات {showAction === 'damage' && <span className="text-[#DC2626]">*</span>}</label>
 <textarea id="action-notes" value={actionForm.notes} onChange={e => { setActionForm({ ...actionForm, notes: e.target.value }); setActionError('') }} rows={2}
 className="w-full px-3 py-2.5 bg-white border border-[#E7E8EA] rounded-xl text-[#111214] text-sm shadow-sm transition-all hover:border-[#DC2626]/40 focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10 resize-none" />
 </div>
 <div className="flex gap-3 pt-2">
 <button onClick={handleAction} disabled={saving || (isSuperAdmin && !actionForm.branch_id) || !actionForm.material_id || actionForm.quantity <= 0 || (showAction === 'damage' && !actionForm.notes.trim())}
 className={`flex-1 h-11 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-sm font-bold shadow-sm transition-colors ${showAction === 'in' ? 'bg-green-600 hover:bg-green-700' : showAction === 'damage' ? 'bg-orange-600 hover:bg-orange-700' : 'bg-red-600 hover:bg-red-700'}`}>
 {saving ? <FaSpinner className="animate-spin inline" /> : 'تطبيق'}
 </button>
 <button onClick={() => { setShowAction(null); setActionError('') }} className="px-6 h-11 bg-[#F7F7F5] border border-[#E7E8EA] text-[#62666D] hover:text-[#111214] rounded-xl text-sm font-bold transition-colors">إلغاء</button>
 </div>
 </div>
 </div>
 </div>
 )}
 </div>
 )
}
