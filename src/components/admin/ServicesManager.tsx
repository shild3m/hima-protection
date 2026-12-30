'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { useAuth } from '@/components/AuthProvider'
import { ServiceForm } from '@/components/admin/ServiceForm'
import {
 FaWrench,
 FaSearch,
 FaPlus,
 FaPen,
 FaTrash,
 FaEye,
 FaEyeSlash,
 FaCheck,
 FaTimes,
 FaExclamationTriangle,
 FaSpinner,
FaBoxOpen,
  FaClock,
  FaMoneyBillWave,
FaInfoCircle,
  FaBars,
  FaDatabase,
  FaArchive,
  FaUndo,
} from 'react-icons/fa'
import { getServiceIcon, getIconLabel } from '@/lib/service-icons'
import SelectList from '@/components/ui/SelectList'
import PageHeader from '@/components/admin/PageHeader'
import PageToolbar from '@/components/admin/PageToolbar'
import DateDisplay from '@/components/ui/DateDisplay'
import { isPackage } from '@/lib/package-utils'

interface Service {
 id: string
 name: string
 icon_key: string | null
 short_description: string | null
 description: string | null
 base_price: number
 duration_minutes: number | null
 is_active: boolean
 display_order: number
 image_url: string | null
 meta_title: string | null
 meta_description: string | null
 created_at: string
 updated_at: string
 archived_at?: string | null
}

type Notification = { type: 'success' | 'error'; message: string } | null

export default function ServicesManager({ initialServices }: { initialServices?: Service[] }) {
 const { hasPermission } = useAuth()
 const [services, setServices] = useState<Service[]>(initialServices ?? [])
 const [loading, setLoading] = useState(!initialServices)
 const [search, setSearch] = useState('')
 const [view, setView] = useState<'services' | 'packages'>('services')
 const [showArchived, setShowArchived] = useState(false)
 const [notification, setNotification] = useState<Notification>(null)
 const [showForm, setShowForm] = useState(false)
 const [editingService, setEditingService] = useState<Service | null>(null)
 const [viewingService, setViewingService] = useState<Service | null>(null)
const [deletingService, setDeletingService] = useState<Service | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [restoringId, setRestoringId] = useState<string | null>(null)
  const [togglingId, setTogglingId] = useState<string | null>(null)

  const [materialsService, setMaterialsService] = useState<Service | null>(null)
  const [materialsLoading, setMaterialsLoading] = useState(false)
  const [materialsList, setMaterialsList] = useState<{ id: string; name: string; sku: string; unit: string }[]>([])
  const [matRows, setMatRows] = useState<{ material_id: string; qty_small: number; qty_medium: number; qty_large: number }[]>([])
  const [matSaving, setMatSaving] = useState(false)

 const canCreate = hasPermission('services', 'create')
 const canUpdate = hasPermission('services', 'update')
 const canDelete = hasPermission('services', 'delete')
  const canManageMaterials = hasPermission('services', 'update') || hasPermission('inventory', 'adjust')

  const openMaterialsModal = async (service: Service) => {
    setMaterialsService(service)
    setMaterialsLoading(true)
    try {
      const [{ getMaterialOptions }, { getServiceMaterials }] = await Promise.all([
        import('@/app/actions/materials'),
        import('@/app/actions/service-materials'),
      ])
      const [matsRes, smRes] = await Promise.all([
        getMaterialOptions(),
        getServiceMaterials(service.id),
      ])
      if (matsRes.success) {
        setMaterialsList((matsRes.data || []).map(m => ({ id: m.id, name: m.name, sku: m.sku, unit: m.unit })))
      }
      if (smRes.success && smRes.data.length > 0) {
        setMatRows(smRes.data.map(row => ({
          material_id: row.material_id,
          qty_small: Number(row.qty_small ?? 0),
          qty_medium: Number(row.qty_medium ?? 0),
          qty_large: Number(row.qty_large ?? 0),
        })))
      } else {
        setMatRows([])
      }
    } catch {
      setMatRows([])
      setNotification({ type: 'error', message: 'تعذر تحميل المواد' })
    } finally {
      setMaterialsLoading(false)
    }
  }

  const saveMaterials = async () => {
    if (!materialsService) return
    setMatSaving(true)
    try {
      const hasEmptyMaterial = matRows.some(r => !r.material_id)
      if (hasEmptyMaterial) {
        setNotification({ type: 'error', message: 'اختر مادة لجميع الصفوف أو احذف الصف الفارغ' })
        setMatSaving(false)
        return
      }

      const rowsToSave = matRows.filter(r => r.material_id)
      const materialIds = rowsToSave.map(r => r.material_id)
      if (new Set(materialIds).size !== materialIds.length) {
        setNotification({ type: 'error', message: 'لا يمكن اختيار نفس المادة أكثر من مرة' })
        setMatSaving(false)
        return
      }

      const invalid = rowsToSave.some(r => !(Number(r.qty_small) > 0 || Number(r.qty_medium) > 0 || Number(r.qty_large) > 0))
      if (invalid) {
        setNotification({ type: 'error', message: 'أدخل كمية أكبر من 0 لأحد الأحجام لكل مادة محددة' })
        setMatSaving(false)
        return
      }

      const { saveServiceMaterials } = await import('@/app/actions/service-materials')
      const result = await saveServiceMaterials({
        service_id: materialsService.id,
        rows: rowsToSave,
      })
      if (result.success) {
        setNotification({ type: 'success', message: 'تم حفظ المواد المطلوبة' })
        setMaterialsService(null)
      } else {
setNotification({ type: 'error', message: result.error || 'حدث خطأ' })
      }
    } catch {
      setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
    } finally {
      setMatSaving(false)
    }
  }

 const fetchServices = useCallback(async () => {
 try {
 const { getServices } = await import('@/app/actions/services')
 const result = await getServices(search, showArchived)
 if (result.success) {
 setServices(result.data)
 } else {
 setNotification({ type: 'error', message: result.error })
 }
 } catch {
 setNotification({ type: 'error', message: 'تعذر جلب الخدمات' })
 } finally {
 setLoading(false)
 }
 }, [search, showArchived])

const hasInitial = !!initialServices
 const didInitialFetch = useRef(false)

 useEffect(() => {
  if (hasInitial && !didInitialFetch.current) {
   didInitialFetch.current = true
   return
  }
  fetchServices()
 }, [fetchServices, hasInitial])

 useEffect(() => {
 if (!notification) return
 const t = setTimeout(() => setNotification(null), 4000)
 return () => clearTimeout(t)
 }, [notification])

 const handleToggle = async (id: string) => {
 setTogglingId(id)
 try {
 const { toggleServiceStatus } = await import('@/app/actions/services')
 const result = await toggleServiceStatus(id)
 if (result.success) {
 setNotification({ type: 'success', message: 'تم تغيير الحالة بنجاح' })
 fetchServices()
 } else {
 setNotification({ type: 'error', message: result.error })
 }
 } catch {
 setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
 } finally {
 setTogglingId(null)
 }
 }

 const handleDelete = async (id: string) => {
 setDeleteError(null)
 setDeleteLoading(true)
 try {
 const { deleteService } = await import('@/app/actions/services')
 const result = await deleteService(id)
 if (result.success) {
 setNotification({ type: 'success', message: isPackagesView ? 'تمت أرشفة الباقة' : 'تمت أرشفة الخدمة' })
 setDeletingService(null)
 if (editingService?.id === id) setEditingService(null)
 if (viewingService?.id === id) setViewingService(null)
 fetchServices()
 } else {
 setDeleteError(result.error || 'تعذّر أرشفة الخدمة')
 }
 } catch {
 setDeleteError('حدث خطأ غير متوقع')
 } finally {
 setDeleteLoading(false)
 }
 }

 const closeDeleteModal = () => {
 if (deleteLoading) return
 setDeletingService(null)
 setDeleteError(null)
 }

 const handleRestore = async (id: string) => {
 setRestoringId(id)
 try {
 const { restoreService } = await import('@/app/actions/services')
 const result = await restoreService(id)
 if (result.success) {
 setNotification({ type: 'success', message: isPackagesView ? 'تم استرجاع الباقة' : 'تم استرجاع الخدمة' })
 fetchServices()
 } else {
 setNotification({ type: 'error', message: result.error })
 }
 } catch {
 setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
 } finally {
 setRestoringId(null)
 }
 }

 const isPackagesView = view === 'packages'
 const noun = isPackagesView ? 'الباقة' : 'الخدمة'
 const filteredServices = services.filter((s) => isPackage(s) === isPackagesView)

 return (
 <div className="space-y-4 sm:space-y-6">
 {/* Notification Toast */}
 {notification && (
 <div className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-xl shadow-2xl border font-bold text-sm flex items-center gap-3 animate-bounceIn ${
 notification.type === 'success'
 ? 'bg-[#ECFDF5] border-[#A7F3D0] text-green-300'
 : 'bg-[#FEF2F2] border-[#FECACA] text-red-300'
 }`}>
 <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${
 notification.type === 'success' ? 'bg-[#ECFDF5] text-[#059669]' : 'bg-[#FEF2F2] text-[#DC2626]'
 }`}>
 {notification.type === 'success' ? <FaCheck /> : <FaExclamationTriangle />}
 </div>
 {notification.message}
 <button onClick={() => setNotification(null)} className="mr-4 opacity-60 hover:opacity-100 transition">
 <FaTimes className="text-xs" />
 </button>
 </div>
 )}

 {/* Header */}
 
 <PageHeader
 breadcrumb="الرئيسية › الخدمات"
 title={isPackagesView ? 'إدارة الباقات' : 'إدارة الخدمات'}
 description={isPackagesView ? 'الباقات تعمل كخدمات كاملة: ربط المواد، الحجز، المخزون، والفواتير' : 'إضافة وتعديل وإدارة الخدمات'}
 icon={<FaWrench className="text-white text-lg" />}
 action={
 <div className="flex flex-wrap items-center gap-2">
 <div className="flex flex-wrap items-center gap-1.5 bg-[#F7F7F5] border border-[#E7E8EA] rounded-xl p-1">
 {[
 { key: 'services' as const, label: 'الخدمات', icon: <FaWrench className="text-[11px]" /> },
 { key: 'packages' as const, label: 'الباقات', icon: <FaBoxOpen className="text-[11px]" /> },
 ].map(tab => (
 <button
 key={tab.key}
 onClick={() => { setView(tab.key); setShowForm(false); setEditingService(null); setViewingService(null) }}
 className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 ${view === tab.key ? 'bg-[#991B1B] text-white shadow-sm' : 'text-[#62666D] hover:bg-white hover:text-[#111214]'}`}
 >
 {tab.icon}
 {tab.label}
 </button>
 ))}
 </div>
 {canCreate && (
 <button
 onClick={() => { setShowForm(!showForm); setEditingService(null) }}
 className={`h-11 px-5 font-bold text-sm transition-all rounded-xl inline-flex items-center gap-2 ${
 showForm
 ? 'bg-white text-[#111214] hover:bg-[#F1F2F3] border border-[#E7E8EA]'
 : 'bg-gradient-to-l from-[#DC2626] to-[#9B1B30] text-white hover:shadow-lg hover:shadow-red-500/25 border-0'
 }`}
 >
 {showForm ? <FaTimes className="text-xs" /> : <FaPlus className="text-xs" />}
 {showForm ? 'إلغاء' : (isPackagesView ? 'إضافة باقة جديدة' : 'إضافة خدمة جديدة')}
 </button>
 )}
 </div>
 } />
 

{/* Create Form */}
  {showForm && (
  <div className="mb-6 animate-fadeIn">
  <ServiceForm
  key={`new-${view}`}
  isPackage={isPackagesView}
  onCancel={() => setShowForm(false)}
  onSaved={() => { setShowForm(false); fetchServices(); setNotification({ type: 'success', message: isPackagesView ? 'تم إنشاء الباقة بنجاح' : 'تم إنشاء الخدمة بنجاح' }) }}
  />
  </div>
  )}

 {/* Search + archived filter */}
 <div className="bg-white border border-[#E7E8EA] rounded-2xl overflow-hidden shadow-sm">
 <PageToolbar
 flush
 count={filteredServices.length}
 countLabel={isPackagesView ? 'باقة' : 'خدمة'}
 onClear={() => setSearch('')}
>
<div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-2">
 <div className="relative max-w-md w-full">
 <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#62666D] text-sm" />
 <input
 type="text"
 placeholder={showArchived ? (isPackagesView ? 'بحث في الباقات المؤرشفة...' : 'بحث في الخدمات المؤرشفة...') : (isPackagesView ? 'بحث بالاسم أو المزايا...' : 'بحث بالاسم أو الوصف...')}
 value={search}
 onChange={(e) => setSearch(e.target.value)}
 className="w-full bg-white border border-[#E7E8EA] shadow-sm rounded-xl pr-10 pl-4 py-3 text-[#111214] text-[16px] focus:outline-none focus:border-[#FECACA] placeholder:text-[16px] placeholder:text-[#62666D]"
  autoComplete="off"/>
 {search && (
 <button onClick={() => setSearch('')} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#62666D] hover:text-[#111214] transition">
 <FaTimes className="text-xs" />
 </button>
 )}
 </div>
 <button
 type="button"
 onClick={() => { setShowArchived(v => !v); setEditingService(null); setViewingService(null); setShowForm(false) }}
 className={`self-start sm:self-auto shrink-0 px-4 py-3 rounded-xl border text-sm font-bold transition-colors flex items-center gap-2 ${
 showArchived
 ? 'bg-[#111214] border-[#111214] text-white hover:bg-[#24272C]'
 : 'bg-white border-[#E7E8EA] text-[#62666D] hover:text-[#111214] hover:border-[#D1D5DB]'
 }`}
 >
 <FaArchive className="text-xs" />
 {showArchived ? 'عرض الخدمات النشطة' : 'عرض المؤرشفة'}
 </button>
 </div></PageToolbar>

 {/* Service List */}
 <div className="p-4 sm:p-5">
 {loading ? (
 <div className="flex items-center justify-center py-16">
 <div className="flex flex-col items-center gap-4">
 <div className="w-10 h-10 border-2 border-[#FECACA] border-t-red-500 rounded-full animate-spin"></div>
 <span className="text-sm text-[#62666D]">جاري التحميل...</span>
 </div>
 </div>
 ) : filteredServices.length === 0 ? (
 <div className="flex flex-col items-center justify-center py-16 text-[#62666D]">
 <div className="w-16 h-16 rounded-2xl bg-[#F7F7F5] border border-[#E7E8EA] flex items-center justify-center mb-4">
 <FaBoxOpen className="text-2xl text-[#62666D]" />
 </div>
 <p className="font-bold">{showArchived ? `لا توجد ${isPackagesView ? 'باقات' : 'خدمات'} مؤرشفة` : `لا توجد ${isPackagesView ? 'باقات' : 'خدمات'} مضافة بعد`}</p>
 <p className="text-xs text-[#62666D] mt-1">
 {showArchived ? `ال${noun} التي تؤرشفها ستظهر هنا ويمكنك استرجاعها` : `أضف ${noun} جديدة من الزر أعلاه`}
 </p>
 </div>
 ) : (
<div className="grid gap-3">
  {filteredServices.map((service) => (
  <div key={service.id}>
  <div key={`row-${service.id}`} className={`group bg-white border rounded-xl p-3 sm:p-4 flex items-center justify-between transition-all duration-200 ${
  editingService?.id === service.id
  ? 'border-[#BFDBFE] ring-1 ring-[#BFDBFE]'
  : 'border-[#E7E8EA] hover:border-[#E7E8EA]'
  }`}>
 <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
 <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl overflow-hidden flex items-center justify-center shrink-0 border ${
 service.is_active
 ? 'bg-[#FEF2F2] border-[#FECACA]'
 : 'bg-[#F7F7F5] border-[#E7E8EA]'
 }`}>
 {service.image_url ? (
 // eslint-disable-next-line @next/next/no-img-element
 <img src={service.image_url} alt={service.name} className="w-full h-full object-cover" />
 ) : (
 <FaWrench className={`text-[11px] sm:text-sm ${service.is_active ? 'text-[#DC2626]' : 'text-[#62666D]'}`} />
 )}
 </div>
 <div className="min-w-0">
 <div className="flex items-center gap-2 mb-1">
 <h4 className="text-[#111214] font-bold text-xs sm:text-sm truncate">{service.name}</h4>
 <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
 service.archived_at
 ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
 : service.is_active
 ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
 : 'bg-[#F1F2F3] text-[#62666D] border-[#E7E8EA]'
 }`}>
 {service.archived_at ? 'مؤرشفة' : service.is_active ? 'نشط' : 'معطّل'}
 </span>
 {isPackage(service) && (
 <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]">
 باقة
 </span>
 )}
 </div>
 <div className="flex items-center gap-2 sm:gap-3 text-[10px] sm:text-xs text-[#62666D]">
 {service.short_description && (
 <span className="truncate max-w-[200px]">{service.short_description}</span>
 )}
 {service.short_description && <span className="w-1 h-1 rounded-full bg-[#E7E8EA]"></span>}
 <span className="flex items-center gap-1">
 <FaMoneyBillWave className="text-[#059669]/60 text-[10px]" />
 <span className="font-bold text-[#111214]">{Number(service.base_price).toLocaleString('en-US')}</span>
 <span className="text-[10px] text-[#62666D] font-normal">ر.س</span>
 </span>
 {service.duration_minutes && (
 <>
 <span className="w-1 h-1 rounded-full bg-[#E7E8EA]"></span>
 <span className="flex items-center gap-1">
 <FaClock className="text-[#2563EB]/60 text-[10px]" />
 {service.duration_minutes} دقيقة
 </span>
 </>
 )}
 </div>
 </div>
 </div>

 <div className="flex gap-1.5 sm:gap-2 shrink-0 mr-2 sm:mr-4">
 <button
 onClick={() => setViewingService(viewingService?.id === service.id ? null : service)}
 className="px-2 sm:px-3 py-1 sm:py-1.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-lg text-[10px] sm:text-xs font-bold transition-all hover:scale-105 flex items-center gap-1"
 >
 <FaEye className="text-[9px] sm:text-[10px]" />
 <span className="hidden sm:inline">عرض</span>
 </button>
 {showArchived && canUpdate && (
 <button
 onClick={() => handleRestore(service.id)}
 disabled={restoringId === service.id}
 className="px-2 sm:px-3 py-1 sm:py-1.5 bg-[#ECFDF5] hover:bg-[#ECFDF5] border border-[#A7F3D0] text-green-300 rounded-lg text-[10px] sm:text-xs font-bold transition-all hover:scale-105 flex items-center gap-1 disabled:opacity-50"
 >
 {restoringId === service.id ? (
 <FaSpinner className="text-[9px] sm:text-[10px] animate-spin" />
 ) : (
 <FaUndo className="text-[9px] sm:text-[10px]" />
 )}
 <span className="hidden sm:inline">استرجاع</span>
 </button>
 )}
 {!showArchived && (<>
 {canUpdate && (
 <button
 onClick={() => { setEditingService(service); setShowForm(false) }}
 className="px-2 sm:px-3 py-1 sm:py-1.5 bg-[#EFF6FF] hover:bg-blue-500/20 border border-[#BFDBFE] text-blue-300 rounded-lg text-[10px] sm:text-xs font-bold transition-all hover:scale-105 flex items-center gap-1"
 >
 <FaPen className="text-[9px] sm:text-[10px]" />
 <span className="hidden sm:inline">تعديل</span>
 </button>
 )}
 {canUpdate && (
 <button
 onClick={() => handleToggle(service.id)}
 disabled={togglingId === service.id}
 className={`px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[10px] sm:text-xs font-bold transition-all hover:scale-105 flex items-center gap-1 disabled:opacity-50 ${
 service.is_active
 ? 'bg-[#FFFBEB] hover:bg-[#FFFBEB] border border-[#FDE68A] text-amber-300'
 : 'bg-[#ECFDF5] hover:bg-[#ECFDF5] border border-[#A7F3D0] text-green-300'
 }`}
 >
 {togglingId === service.id ? (
 <FaSpinner className="text-[9px] sm:text-[10px] animate-spin" />
 ) : service.is_active ? (
 <FaEyeSlash className="text-[9px] sm:text-[10px]" />
 ) : (
 <FaEye className="text-[9px] sm:text-[10px]" />
 )}
<span className="hidden sm:inline">{service.is_active ? 'تعطيل' : 'تفعيل'}</span>
  </button>
  )}
  {canManageMaterials && (
  <button
  onClick={() => openMaterialsModal(service)}
  className="px-2 sm:px-3 py-1 sm:py-1.5 bg-[#FFFBEB] hover:bg-[#FFFBEB] border border-[#FDE68A] text-amber-300 rounded-lg text-[10px] sm:text-xs font-bold transition-all hover:scale-105 flex items-center gap-1"
  >
  <FaDatabase className="text-[9px] sm:text-[10px]" />
  <span className="hidden sm:inline">المواد</span>
  </button>
  )}
  {canDelete && (
  <button
  onClick={() => { setDeletingService(service); setDeleteError(null) }}
  className="px-2 sm:px-3 py-1 sm:py-1.5 bg-[#FEF2F2] hover:bg-[#FEF2F2] border border-[#FECACA] text-red-300 rounded-lg text-[10px] sm:text-xs font-bold transition-all hover:scale-105 flex items-center gap-1"
  >
  <FaArchive className="text-[9px] sm:text-[10px]" />
  <span className="hidden sm:inline">أرشفة</span>
  </button>
  )}
  </>
  )}
  </div>
  </div>
  {editingService?.id === service.id && (
  <div className="mt-3 mb-1 animate-fadeIn overflow-hidden rounded-xl border border-[#BFDBFE] shadow-[0_8px_30px_rgba(37,99,235,0.08)]">
  <ServiceForm
  key={`edit-${service.id}`}
  initialData={editingService}
  isPackage={isPackagesView}
  onCancel={() => setEditingService(null)}
  onSaved={() => { setEditingService(null); fetchServices(); setNotification({ type: 'success', message: isPackagesView ? 'تم تحديث الباقة بنجاح' : 'تم تحديث الخدمة بنجاح' }) }}
  />
  </div>
  )}
  </div>
  ))}
  </div>
  )}

</div>
</div>

  {/* Service Materials Modal */}
  {materialsService && (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn" onClick={() => setMaterialsService(null)}>
  <div className="relative bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-2xl shadow-2xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
  {notification && (
  <div className={`absolute top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg shadow-lg border font-bold text-xs flex items-center gap-2 ${
    notification.type === 'success'
      ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
      : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
  }`}>
  {notification.type === 'success' ? <FaCheck className="text-[10px]" /> : <FaExclamationTriangle className="text-[10px]" />}
  {notification.message}
  <button onClick={() => setNotification(null)} className="mr-2 opacity-60 hover:opacity-100 transition">
  <FaTimes className="text-[9px]" />
  </button>
  </div>
  )}
  <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E8EA]">
  <h3 className="text-lg font-bold text-[#111214] flex items-center gap-2">
  <div className="w-7 h-7 rounded-lg bg-[#FFFBEB] flex items-center justify-center">
  <FaDatabase className="text-[#D97706] text-xs" />
  </div>
  المواد المطلوبة، {materialsService.name}
  </h3>
  <button onClick={() => setMaterialsService(null)} className="text-[#62666D] hover:text-[#111214] transition">
  <FaTimes />
  </button>
  </div>

  <div className="flex-1 overflow-y-auto p-6">
  {materialsLoading ? (
  <div className="flex items-center justify-center py-12">
  <FaSpinner className="w-6 h-6 border-2 border-[#FECACA] border-t-red-500 rounded-full animate-spin" />
  </div>
  ) : materialsList.length === 0 ? (
  <div className="text-center py-10 text-[#62666D]">
  <p className="font-bold">لا توجد مواد مسجلة</p>
  <p className="text-xs mt-1">أضف مواد من صفحة المواد أولاً ثم عد لتحديد الكميات</p>
  <Link href="/admin/materials" className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] rounded-xl text-xs font-bold hover:bg-[#FEE2E2] transition">
  <FaBoxOpen className="text-[11px]" />
  الذهاب إلى المواد
  </Link>
  </div>
  ) : matRows.length === 0 ? (
  <div className="text-center py-10 text-[#62666D]">
  <p className="font-bold">لم تُحدد مواد لهذه الخدمة بعد</p>
  <p className="text-xs mt-1">اضغط "إضافة مادة" لتحديد الاستهلاك المتوقع حسب حجم السيارة</p>
  </div>
  ) : (
  <div className="space-y-2 mb-4">
  <div className="grid grid-cols-12 gap-2 text-[10px] font-bold text-[#9CA3AF] px-1">
  <span className="col-span-5">المادة</span>
  <span className="col-span-2 text-center">صغير</span>
  <span className="col-span-2 text-center">متوسط</span>
  <span className="col-span-2 text-center">كبير</span>
  <span className="col-span-1"></span>
  </div>
  {matRows.map((row, idx) => (
  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
  <div className="col-span-5">
  <SelectList
  value={row.material_id}
  onChange={v => { const rows = [...matRows]; rows[idx].material_id = v; setMatRows(rows) }}
  options={materialsList.map(m => ({ value: m.id, label: `${m.name} (${m.unit})` }))}
  placeholder="اختر المادة..."
  searchable
  searchPlaceholder="ابحث عن مادة..."
  emptyText="لا توجد مواد مطابقة"
  ariaLabel="اختيار المادة"
  portal
  />
  </div>
  <div className="col-span-2">
  <input type="number" min="0" step="0.1" value={row.qty_small} onChange={e => { const rows = [...matRows]; rows[idx].qty_small = Number(e.target.value) || 0; setMatRows(rows) }} className="w-full bg-white border border-[#E7E8EA] rounded-lg px-2 py-2 text-center text-xs text-[#111214] focus:outline-none focus:border-[#DC2626]"  autoComplete="off"/>
  </div>
  <div className="col-span-2">
  <input type="number" min="0" step="0.1" value={row.qty_medium} onChange={e => { const rows = [...matRows]; rows[idx].qty_medium = Number(e.target.value) || 0; setMatRows(rows) }} className="w-full bg-white border border-[#E7E8EA] rounded-lg px-2 py-2 text-center text-xs text-[#111214] focus:outline-none focus:border-[#DC2626]"  autoComplete="off"/>
  </div>
  <div className="col-span-2">
  <input type="number" min="0" step="0.1" value={row.qty_large} onChange={e => { const rows = [...matRows]; rows[idx].qty_large = Number(e.target.value) || 0; setMatRows(rows) }} className="w-full bg-white border border-[#E7E8EA] rounded-lg px-2 py-2 text-center text-xs text-[#111214] focus:outline-none focus:border-[#DC2626]"  autoComplete="off"/>
  </div>
  <div className="col-span-1">
  <button type="button" onClick={() => setMatRows(rows => rows.filter((_, i) => i !== idx))} className="p-1.5 text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg transition">
  <FaTimes className="text-[10px]" />
  </button>
  </div>
  </div>
  ))}
  <div className="text-[10px] text-[#9CA3AF] mt-1">الكميات حسب: صغير/متوسط/كبير (بالوحدة المذكورة لكل مادة)</div>
  </div>
  )}
  </div>

  <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-[#E7E8EA] bg-[#F9FAFB]">
  {materialsList.length > 0 ? (
  <button type="button" onClick={() => setMatRows(rows => [...rows, { material_id: '', qty_small: 0, qty_medium: 0, qty_large: 0 }])} className="px-3 py-2 bg-white border border-[#E7E8EA] text-[#111214] rounded-xl text-xs font-bold hover:bg-[#F1F2F3] transition flex items-center gap-1.5">
  <FaPlus className="text-[10px]" />
  إضافة مادة
  </button>
  ) : (
  <Link href="/admin/materials" className="px-3 py-2 bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] rounded-xl text-xs font-bold hover:bg-[#FEE2E2] transition flex items-center gap-1.5">
  <FaBoxOpen className="text-[10px]" />
  الذهاب إلى المواد
  </Link>
  )}
  <div className="flex-1"></div>
  <button onClick={() => setMaterialsService(null)} className="px-4 py-2.5 bg-white border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold hover:bg-[#F1F2F3] transition">
  إلغاء
  </button>
  <button onClick={saveMaterials} disabled={matSaving} className="px-5 py-2.5 bg-[#C4121A] text-white rounded-xl text-sm font-bold hover:bg-red-700 transition disabled:opacity-40 flex items-center gap-2">
  {matSaving ? <FaSpinner className="animate-spin text-xs" /> : <FaCheck className="text-xs" />}
  حفظ المواد
  </button>
  </div>
  </div>
  </div>
  )}

  {/* View Service Modal */}
  {viewingService && (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn" onClick={() => setViewingService(null)}>
  <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
  {/* Header */}
  <div className="flex items-center gap-3 px-6 py-4 border-b border-[#E7E8EA] bg-gradient-to-l from-[#FEF2F2] to-white">
  <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#C4121A] to-red-700 flex items-center justify-center text-white shadow-lg shadow-red-900/20 shrink-0">
  {(() => { const VIcon = getServiceIcon(viewingService.icon_key); return <VIcon className="text-lg" /> })()}
  </div>
  <div className="flex-1 min-w-0">
  <h3 className="text-lg font-bold text-[#111214] truncate">{viewingService.name}</h3>
  <p className="text-xs text-[#62666D]">{getIconLabel(viewingService.icon_key)}</p>
  </div>
  <button onClick={() => setViewingService(null)} className="p-2 rounded-lg text-[#62666D] hover:text-[#111214] hover:bg-[#F3F4F6] transition">
  <FaTimes />
  </button>
  </div>

  <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
  {(viewingService.short_description || viewingService.description) && (
  <div>
  <div className="flex items-center gap-2 mb-2.5">
  <FaInfoCircle className="text-[#DC2626] text-xs" />
  <span className="text-[#62666D] text-xs font-semibold tracking-wide">الوصف</span>
  </div>
  {viewingService.short_description && (
  <div className="mb-2 rounded-xl bg-[#F9FAFB] border border-[#E7E8EA] px-3.5 py-3">
  <p className="text-[10px] text-[#9CA3AF] font-medium mb-1">مختصر</p>
  <p className="text-sm text-[#111214]">{viewingService.short_description}</p>
  </div>
  )}
  {viewingService.description && (
  <div className="rounded-xl bg-[#F9FAFB] border border-[#E7E8EA] px-3.5 py-3 whitespace-pre-line">
  <p className="text-[10px] text-[#9CA3AF] font-medium mb-1">التفصيلي</p>
  <p className="text-sm text-[#374151] leading-6">{viewingService.description}</p>
  </div>
  )}
  </div>
  )}

  <div>
  <div className="flex items-center gap-2 mb-2.5">
  <FaBars className="text-[#DC2626] text-xs" />
  <span className="text-[#62666D] text-xs font-semibold tracking-wide">معلومات الخدمة</span>
  </div>
  <div className="grid grid-cols-3 gap-2.5">
  <div className="rounded-xl bg-[#F9FAFB] border border-[#E7E8EA] p-3 text-center">
  <div className="w-8 h-8 mx-auto rounded-lg bg-[#FEF3F2] flex items-center justify-center mb-1.5">
  <FaMoneyBillWave className="text-[#DC2626] text-sm" />
  </div>
  <p className="text-[10px] text-[#9CA3AF]">السعر</p>
  <p className="text-sm font-bold text-[#111214] mt-0.5">{Number(viewingService.base_price).toLocaleString('en-US')} ر.س</p>
  </div>
  <div className="rounded-xl bg-[#F9FAFB] border border-[#E7E8EA] p-3 text-center">
  <div className="w-8 h-8 mx-auto rounded-lg bg-[#FEF3F2] flex items-center justify-center mb-1.5">
  <FaClock className="text-[#DC2626] text-sm" />
  </div>
  <p className="text-[10px] text-[#9CA3AF]">المدة</p>
  <p className="text-sm font-bold text-[#111214] mt-0.5">{viewingService.duration_minutes || '—'} دقيقة</p>
  </div>
  <div className="rounded-xl bg-[#F9FAFB] border border-[#E7E8EA] p-3 text-center">
  <div className="w-8 h-8 mx-auto rounded-lg bg-[#FEF3F2] flex items-center justify-center mb-1.5">
  <FaBoxOpen className="text-[#DC2626] text-sm" />
  </div>
  <p className="text-[10px] text-[#9CA3AF]">الترتيب</p>
  <p className="text-sm font-bold text-[#111214] mt-0.5">{viewingService.display_order}</p>
  </div>
  </div>
  </div>

  <div>
  <div className="flex items-center gap-2 mb-2.5">
  <FaInfoCircle className="text-[#DC2626] text-xs" />
  <span className="text-[#62666D] text-xs font-semibold tracking-wide">حالة الخدمة</span>
  </div>
  <div className="rounded-xl bg-[#F9FAFB] border border-[#E7E8EA] px-4 py-3.5 flex items-center justify-between">
  <span className="text-sm text-[#62666D]">الحالة</span>
  <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${viewingService.is_active ? 'bg-[#ECFDF5] text-[#059669]' : 'bg-[#F3F4F6] text-[#62666D]'}`}>
  <span className={`w-1.5 h-1.5 rounded-full ${viewingService.is_active ? 'bg-[#059669]' : 'bg-[#9CA3AF]'}`} />
  {viewingService.is_active ? 'نشط' : 'معطّل'}
  </span>
  </div>
  <div className="flex justify-between text-xs text-[#62666D] mt-3">
  <span>تاريخ الإنشاء:<span className="font-bold text-[#111214]"> <DateDisplay date={viewingService.created_at} /></span></span>
  <span>آخر تحديث:<span className="font-bold text-[#111214]"> <DateDisplay date={viewingService.updated_at} /></span></span>
  </div>
  </div>
  </div>

  {/* Footer Actions */}
  {!viewingService.archived_at && (
  <div className="flex gap-2.5 px-6 py-4 border-t border-[#E7E8EA] bg-[#F9FAFB]">
  <button onClick={() => { setEditingService(viewingService); setViewingService(null) }} className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#111214] text-white text-sm font-bold rounded-xl hover:bg-[#2A2B2F] transition">
  <FaPen className="text-xs" />
  تعديل الخدمة
  </button>
  <button onClick={() => setDeletingService(viewingService)} className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-[#E7E8EA] text-[#DC2626] text-sm font-bold rounded-xl hover:bg-[#FEF2F2] transition">
  <FaTrash className="text-xs" />
  حذف الخدمة
  </button>
  </div>
  )}
  </div>
  </div>
  )}

 {/* Delete Confirmation Modal */}
 {deletingService && (
 <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn" onClick={closeDeleteModal}>
 <div className="bg-white border border-[#E7E8EA] rounded-2xl p-6 w-full max-w-md shadow-2xl" onClick={e => e.stopPropagation()}>
 <div className="flex items-center gap-3 mb-4">
 <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] flex items-center justify-center">
 <FaExclamationTriangle className="text-[#DC2626]" />
 </div>
 <div>
 <h3 className="text-lg font-bold text-[#111214]">أرشفة الخدمة</h3>
 <p className="text-sm text-[#62666D]">هل تريد أرشفة هذه الخدمة؟</p>
 </div>
 </div>
 <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-xl p-4 mb-4">
 <p className="text-[#111214] font-bold text-sm">{deletingService.name}</p>
 <p className="text-[#62666D] text-xs mt-1">{getIconLabel(deletingService.icon_key)}</p>
 </div>
 <div className="mb-4 p-3 rounded-xl bg-[#F7F7F5] border border-[#E7E8EA] text-[#62666D] text-xs leading-relaxed flex items-start gap-2">
 <FaInfoCircle className="text-sm mt-0.5 shrink-0 text-[#9A9DA3]" />
 <span>ستختفي الخدمة من قائمة الخدمات والموقع العام، لكن جميع الحجوزات والفواتير والتقارير المرتبطة بها تبقى كما هي. يمكنك استرجاعها في أي وقت من زر «عرض المؤرشفة».</span>
 </div>
 {deleteError && (
 <div className="flex items-start gap-2 mb-4 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs font-bold animate-fadeIn">
 <FaExclamationTriangle className="text-sm mt-0.5 shrink-0" />
 <span className="leading-relaxed">{deleteError}</span>
 </div>
 )}
 <div className="flex gap-2">
 <button
 onClick={closeDeleteModal}
 disabled={deleteLoading}
 className="flex-1 py-2.5 bg-[#F7F7F5] border border-[#E7E8EA] text-[#111214] font-bold rounded-xl hover:bg-[#F1F2F3] transition disabled:opacity-40 disabled:cursor-not-allowed"
 >
 إلغاء
 </button>
 <button
 onClick={() => handleDelete(deletingService.id)}
 disabled={deleteLoading}
 className="flex-1 py-2.5 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
 >
 {deleteLoading ? <><FaSpinner className="animate-spin text-xs" /> جاري الأرشفة...</> : 'أرشفة'}
 </button>
 </div>
 </div>
 </div>
 )}
 </div>
 )
}
