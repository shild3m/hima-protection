'use client'

import { useState, useEffect, useCallback } from 'react'
import PageHeader from '@/components/admin/PageHeader'
import {
  FaUserShield,
  FaSpinner,
  FaBoxOpen,
  FaCheck,
  FaTimes,
  FaPlus,
  FaSave,
  FaTrash,
  FaSearch,
  FaEdit,
  FaChevronDown,
} from 'react-icons/fa'
import { roleLabel, isBuiltInRole } from '@/lib/role-labels'

interface Role {
  id: string
  name: string
  display_name?: string | null
  description: string | null
  created_at: string
}

interface Permission {
  id: string
  resource: string
  action: string
}

const RESOURCE_LABELS: Record<string, string> = {
  services: 'الخدمات',
  bookings: 'الحجوزات',
  customers: 'العملاء',
  vehicles: 'السيارات',
  invoices: 'الفواتير',
  payments: 'المدفوعات',
  dealers: 'الوكلاء',
  referrals: 'الإحالات',
  offers: 'العروض',
  commissions: 'العمولات',
  commission_rules: 'قواعد العمولات',
  materials: 'المواد',
  inventory: 'المخزون',
  expenses: 'المصاريف',
  reports: 'التقارير',
  staff: 'الموظفون',
  roles: 'الأدوار',
  settings: 'الإعدادات',
  audit_logs: 'سجل التغييرات',
  notifications: 'الإشعارات',
}

const RESOURCE_ORDER = [
  'bookings',
  'customers',
  'vehicles',
  'invoices',
  'payments',
  'services',
  'inventory',
  'materials',
  'expenses',
  'offers',
  'dealers',
  'referrals',
  'commissions',
  'commission_rules',
  'reports',
  'staff',
  'roles',
  'settings',
  'audit_logs',
  'notifications',
]

const ACTION_LABELS: Record<string, string> = {
  create: 'إضافة',
  read: 'عرض',
  update: 'تعديل',
  delete: 'حذف',
  manage: 'إدارة',
  approve: 'اعتماد',
  pay: 'صرف',
  adjust: 'ضبط',
  waste: 'مواد تالفة',
  purchase: 'شراء',
  usage: 'استهلاك',
  financial: 'مالي',
}

export default function RolesManager({ initialRoles, initialPermissions }: {
  initialRoles?: Role[]
  initialPermissions?: Permission[]
} = {}) {
  const [roles, setRoles] = useState<Role[]>(initialRoles ?? [])
  const [permissions, setPermissions] = useState<Permission[]>(initialPermissions ?? [])
  const [rolePermissions, setRolePermissions] = useState<Record<string, string[]>>({})
  const [staffCounts, setStaffCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(initialRoles === undefined || initialPermissions === undefined)
  const [selectedRole, setSelectedRole] = useState<Role | null>(null)
  const [draftIds, setDraftIds] = useState<string[]>([])
  const [editMeta, setEditMeta] = useState({ name: '', display_name: '', description: '' })
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [newRole, setNewRole] = useState({ name: '', display_name: '', description: '' })

  const loadRolePermissionsFor = useCallback(async (roleList: Role[]) => {
    const { getRolePermissions } = await import('@/app/actions/roles')
    const results = await Promise.all(roleList.map((role) => getRolePermissions(role.id)))
    const next: Record<string, string[]> = {}
    results.forEach((res, i) => {
      if (res.success) {
        next[roleList[i].id] = (res.data || []).map(
          (rp: any) => `${rp.permissions?.resource}:${rp.permissions?.action}`
        )
      }
    })
    setRolePermissions(next)
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError('')
      try {
        const { getStaffCountByRole } = await import('@/app/actions/roles')
        let roleList = initialRoles
        let permList = initialPermissions

        if (!roleList || !permList) {
          const { getRoles, getAllPermissions } = await import('@/app/actions/roles')
          const [rolesRes, permsRes] = await Promise.all([getRoles(), getAllPermissions()])
          if (rolesRes.success) roleList = rolesRes.data
          if (permsRes.success) permList = permsRes.data
        }

        const countsRes = await getStaffCountByRole()
        if (cancelled) return

        if (countsRes.success) setStaffCounts(countsRes.data)
        setRoles(roleList || [])
        setPermissions(permList || [])
        if (roleList && roleList.length > 0) await loadRolePermissionsFor(roleList)
      } catch {
        if (!cancelled) setError('تعذر تحميل بيانات الأدوار')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [initialRoles, initialPermissions, loadRolePermissionsFor])

  const idByKey = new Map(permissions.map((p) => [`${p.resource}:${p.action}`, p.id]))
  const keyById = new Map(permissions.map((p) => [p.id, `${p.resource}:${p.action}`]))

  const handleViewRole = (role: Role) => {
    setSelectedRole(role)
    setEditMeta({ name: role.name, display_name: role.display_name || '', description: role.description || '' })
    const keys = rolePermissions[role.id] || []
    setDraftIds(
      keys.map((key) => idByKey.get(key)).filter((id): id is string => Boolean(id))
    )
    setMessage('')
    setError('')
  }

  const closeModal = () => {
    setSelectedRole(null)
    setDraftIds([])
    setSearch('')
    setError('')
  }

  const handleToggle = (permissionId: string, checked: boolean) => {
    setDraftIds((prev) =>
      checked ? Array.from(new Set([...prev, permissionId])) : prev.filter((id) => id !== permissionId)
    )
  }

  const handleSavePermissions = async () => {
    if (!selectedRole) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const { setRolePermissions: saveRolePermissions } = await import('@/app/actions/roles')
      const res = await saveRolePermissions(selectedRole.id, draftIds)
      if (!res.success) {
        setError(res.error || 'تعذر حفظ الصلاحيات')
        return
      }
      const keys = draftIds
        .map((id) => keyById.get(id))
        .filter((key): key is string => Boolean(key))
      setRolePermissions((prev) => ({ ...prev, [selectedRole.id]: keys }))
      setMessage('تم حفظ الصلاحيات بنجاح')
      closeModal()
    } catch {
      setError('حدث خطأ غير متوقع')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveMeta = async () => {
    if (!selectedRole) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const { updateRole } = await import('@/app/actions/roles')
      const res = await updateRole(selectedRole.id, {
        name: editMeta.name,
        display_name: editMeta.display_name,
        description: editMeta.description,
      })
      if (!res.success) {
        setError(res.error || 'تعذر تحديث الدور')
        return
      }
      setRoles((prev) =>
        prev.map((r) => (r.id === selectedRole.id ? { ...r, ...res.data } : r))
      )
      setSelectedRole({ ...selectedRole, ...res.data })
      setMessage('تم تحديث بيانات الدور')
    } catch {
      setError('حدث خطأ غير متوقع')
    } finally {
      setSaving(false)
    }
  }

  const handleCreateRole = async () => {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const { createRole } = await import('@/app/actions/roles')
      const res = await createRole(newRole)
      if (!res.success) {
        setError(res.error || 'تعذر إنشاء الدور')
        return
      }
      setRoles((prev) => [...prev, res.data].sort((a, b) => a.name.localeCompare(b.name)))
      setRolePermissions((prev) => ({ ...prev, [res.data.id]: [] }))
      setShowCreate(false)
      setNewRole({ name: '', display_name: '', description: '' })
      setMessage('تم إنشاء الدور، أضف له الصلاحيات الآن')
    } catch {
      setError('حدث خطأ غير متوقع')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteRole = async () => {
    if (!selectedRole) return
    if (!window.confirm(`حذف دور «${roleLabel(selectedRole.name, selectedRole.display_name)}»؟ لا يمكن التراجع.`)) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const { deleteRole } = await import('@/app/actions/roles')
      const res = await deleteRole(selectedRole.id)
      if (!res.success) {
        setError(res.error || 'تعذر حذف الدور')
        return
      }
      setRoles((prev) => prev.filter((r) => r.id !== selectedRole.id))
      setMessage('تم حذف الدور')
      closeModal()
    } catch {
      setError('حدث خطأ غير متوقع')
    } finally {
      setSaving(false)
    }
  }

  const visiblePermissions = permissions.filter((p) => {
    if (p.resource === 'roles' && p.action === 'manage' && selectedRole?.name !== 'super_admin') {
      return false
    }
    const key = `${p.resource}:${p.action}`.toLowerCase()
    const label = `${RESOURCE_LABELS[p.resource] || p.resource} ${ACTION_LABELS[p.action] || p.action}`.toLowerCase()
    const q = search.trim().toLowerCase()
    return !q || key.includes(q) || label.includes(q)
  })

  const grouped = visiblePermissions.reduce((acc, p) => {
    if (!acc[p.resource]) acc[p.resource] = []
    acc[p.resource].push(p)
    return acc
  }, {} as Record<string, Permission[]>)

  const orderedResources = [
    ...RESOURCE_ORDER.filter((r) => grouped[r]),
    ...Object.keys(grouped).filter((r) => !RESOURCE_ORDER.includes(r)),
  ]

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
 breadcrumb="الرئيسية › الأدوار"
 title="الأدوار والصلاحيات"
 description="أنشئ الأدوار وعدّل صلاحياتها بشكل منظّم وحسب الأقسام"
 icon={<FaUserShield className="text-white text-lg" />}
 action={
 <button
          type="button"
          onClick={() => { setShowCreate(true); setError(''); setMessage('') }}
          className="h-11 px-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-l from-[#DC2626] to-[#9B1B30] hover:shadow-lg hover:shadow-red-500/25 text-white text-sm font-bold transition-all"
        >
          <FaPlus className="text-xs" />
          دور جديد
        </button>
 } />

      {message && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <FaCheck />
          {message}
        </div>
      )}
      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <FaTimes />
          {error}
        </div>
      )}

      <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-12 text-center">
            <FaSpinner className="animate-spin text-[#DC2626] text-2xl mx-auto mb-2" />
            <p className="text-[#62666D] text-sm">جاري التحميل...</p>
          </div>
        ) : roles.length === 0 ? (
          <div className="p-12 text-center">
            <FaBoxOpen className="text-[#62666D] text-3xl mx-auto mb-2" />
            <p className="text-[#62666D] text-sm">لا توجد أدوار</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
            {roles.map((role) => (
              <div
                key={role.id}
                onClick={() => handleViewRole(role)}
                className="border border-[#E7E8EA] shadow-sm rounded-xl p-4 hover:bg-[#F9FAFB] hover:border-[#DC2626]/30 transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] flex items-center justify-center text-[#DC2626]">
                    <FaUserShield className="text-sm" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[#111214] font-black text-sm truncate" dir="auto">
                      {roleLabel(role.name, role.display_name)}
                    </h3>
                    {role.description && (
                      <p className="text-[#62666D] text-xs truncate">{role.description}</p>
                    )}
                  </div>
                  <FaChevronDown className="text-[#9CA3AF] text-xs -rotate-90" />
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#62666D]">
                    الصلاحيات: <b>{rolePermissions[role.id]?.length ?? 0}</b>
                  </span>
                  <span className="text-[#62666D]">
                    الموظفون: <b>{staffCounts[role.id] || 0}</b>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create role modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E8EA]">
              <h3 className="text-[#111214] font-black">دور جديد</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1.5 rounded-lg hover:bg-[#F1F2F3] text-[#62666D]"
              >
                <FaTimes className="text-sm" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#62666D] mb-1.5">
                  الاسم الظاهر في النظام <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  value={newRole.display_name}
                  onChange={(e) => setNewRole((prev) => ({ ...prev, display_name: e.target.value }))}
                  placeholder="مثال: محاسب"
                  dir="rtl"
                  className="w-full rounded-xl border border-[#E7E8EA] px-3 py-2.5 text-sm text-[#111214] outline-none focus:border-[#DC2626]"
                 autoComplete="off"/>
                <p className="text-[11px] text-[#9CA3AF] mt-1">هذا الاسم الذي سيظهر في الأدوار والمستخدمين وكل مكان</p>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#62666D] mb-1.5">
                  الاسم التقني (إنجليزي صغير) <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  value={newRole.name}
                  onChange={(e) => setNewRole((prev) => ({ ...prev, name: e.target.value.toLowerCase().replace(/\s+/g, '') }))}
                  placeholder="example_role"
                  dir="ltr"
                  className="w-full rounded-xl border border-[#E7E8EA] px-3 py-2.5 text-sm text-[#111214] outline-none focus:border-[#DC2626]"
                 autoComplete="off"/>
                <p className="text-[11px] text-[#9CA3AF] mt-1">حروف إنجليزية صغيرة أو أرقام، ويمكن استخدام الشرطة السفلية _، بدون مسافات</p>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#62666D] mb-1.5">الوصف</label>
                <input
                  value={newRole.description}
                  onChange={(e) => setNewRole((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="وصف مختصر للدور"
                  className="w-full rounded-xl border border-[#E7E8EA] px-3 py-2.5 text-sm text-[#111214] outline-none focus:border-[#DC2626]"
                 autoComplete="off"/>
              </div>
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleCreateRole}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white text-sm font-bold px-5 py-2.5 disabled:opacity-50"
                >
                  {saving ? <FaSpinner className="animate-spin" /> : <FaPlus />}
                  إنشاء
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-xl border border-[#E7E8EA] px-5 py-2.5 text-sm font-bold text-[#62666D]"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit role modal */}
      {selectedRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-4xl max-h-[88vh] overflow-hidden flex flex-col">
            <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E7E8EA]">
              <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#62666D] mb-1">
                    الاسم الظاهر في النظام <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    value={editMeta.display_name}
                    onChange={(e) => setEditMeta((prev) => ({ ...prev, display_name: e.target.value }))}
                    dir="rtl"
                    className="w-full rounded-lg border border-[#E7E8EA] px-3 py-2 text-sm font-bold text-[#111214] outline-none focus:border-[#DC2626]"
                   autoComplete="off"/>
                </div>
                {isBuiltInRole(selectedRole.name) ? (
                  <div>
                    <label className="block text-[11px] font-bold text-[#62666D] mb-1">الاسم التقني</label>
                    <div className="w-full rounded-lg border border-[#E7E8EA] px-3 py-2 text-sm font-bold text-[#62666D] bg-[#F3F4F6]">
                      ثابت (دور نظامي)
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-bold text-[#62666D] mb-1">الاسم التقني (إنجليزي صغير)</label>
                    <input
                      value={editMeta.name}
                      onChange={(e) => setEditMeta((prev) => ({ ...prev, name: e.target.value.toLowerCase().replace(/\s+/g, '') }))}
                      dir="ltr"
                      className="w-full rounded-lg border border-[#E7E8EA] px-3 py-2 text-sm font-bold text-[#111214] outline-none focus:border-[#DC2626]"
                     autoComplete="off"/>
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-bold text-[#62666D] mb-1">الوصف</label>
                  <input
                    value={editMeta.description}
                    onChange={(e) => setEditMeta((prev) => ({ ...prev, description: e.target.value }))}
                    className="w-full rounded-lg border border-[#E7E8EA] px-3 py-2 text-sm text-[#111214] outline-none focus:border-[#DC2626]"
                   autoComplete="off"/>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-1.5 rounded-lg hover:bg-[#F1F2F3] text-[#62666D]"
              >
                <FaTimes className="text-sm" />
              </button>
            </div>

            <div className="px-6 py-3 border-b border-[#E7E8EA] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm text-[#62666D]">
                <FaUserShield className="text-[#DC2626]" />
                <span>
                  <b className="text-[#111214]">{draftIds.length}</b> صلاحية مختارة
                </span>
              </div>
              <div className="relative">
                <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] text-xs" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث عن صلاحية..."
                  className="rounded-lg border border-[#E7E8EA] py-2 pr-8 pl-3 text-xs outline-none focus:border-[#DC2626] w-56"
                 autoComplete="off"/>
              </div>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {orderedResources.length === 0 ? (
                <p className="text-center text-sm text-[#62666D] py-8">لا توجد صلاحيات مطابقة</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5">
                  {orderedResources.map((resource) => (
                    <div key={resource} className="border border-[#E7E8EA] rounded-xl p-4">
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="font-black text-sm text-[#111214]">
                          {RESOURCE_LABELS[resource] || resource}
                        </h4>
                        <span className="text-[10px] text-[#9CA3AF]" dir="ltr">{resource}</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {grouped[resource].map((p) => {
                          const checked = draftIds.includes(p.id)
                          const locked =
                            selectedRole.name === 'super_admin' &&
                            p.resource === 'roles' &&
                            p.action === 'manage'
                          return (
                            <label
                              key={p.id}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                                  : 'bg-[#F9FAFB] text-[#62666D] border-[#E7E8EA] hover:bg-[#F1F2F3]'
                              } ${locked ? 'opacity-70 cursor-not-allowed' : ''}`}
                            >
                              <input
                                type="checkbox"
                                className="accent-[#DC2626]"
                                checked={checked}
                                disabled={locked}
                                onChange={(e) => handleToggle(p.id, e.target.checked)}
                               autoComplete="off"/>
                              {checked && <FaCheck className="text-[9px]" />}
                              {ACTION_LABELS[p.action] || p.action}
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[#E7E8EA] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSavePermissions}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white text-sm font-bold px-5 py-2.5 disabled:opacity-50"
                >
                  {saving ? <FaSpinner className="animate-spin" /> : <FaSave />}
                  حفظ الصلاحيات
                </button>
                <button
                  type="button"
                  onClick={handleSaveMeta}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#E7E8EA] text-[#374151] hover:bg-[#F9FAFB] text-sm font-bold px-4 py-2.5 disabled:opacity-50"
                >
                  <FaEdit />
                  حفظ بيانات الدور
                </button>
              </div>
              {selectedRole.name !== 'super_admin' && (
                <button
                  type="button"
                  onClick={handleDeleteRole}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-sm font-bold px-4 py-2.5 disabled:opacity-50"
                >
                  <FaTrash />
                  حذف الدور
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
