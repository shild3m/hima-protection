'use client'

import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import PageHeader from '@/components/admin/PageHeader'
import SelectList from '@/components/ui/SelectList'
import { ROLE_LABELS } from '@/lib/role-labels'
import { getIconLabel } from '@/lib/service-icons'
import {
  FaSearch,
  FaSpinner,
  FaBoxOpen,
  FaClipboardCheck,
  FaTimes,
  FaEye,
  FaUser,
  FaGlobe,
  FaClock,
  FaHashtag,
  FaListAlt,
  FaBuilding,
} from 'react-icons/fa'

type AuditKind = 'create' | 'update' | 'delete' | 'status' | 'financial' | 'auth' | 'other'

const AUDIT_PAGE_SIZE = 8

interface AuditLog {
  id: string
  user_id: string
  user_name: string | null
  branch_id: string | null
  branch_name: string | null
  branch_names: Record<string, string>
  action: string
  resource_type: string
  resource_id: string | null
  ip_address: string | null
  old_values: Record<string, unknown> | null
  new_values: Record<string, unknown> | null
  created_at: string
  material_names?: Record<string, string>
}

const ACTION_LABELS: Record<string, string> = {
  accounting_period_closed: 'إقفال نهائي لفترة محاسبية',
  accounting_period_reopened: 'إعادة فتح فترة محاسبية',
  accounting_period_soft_closed: 'إقفال مبدئي لفترة محاسبية',
  admin_booking_created: 'إضافة حجز (من لوحة التحكم)',
  admin_booking_deleted: 'حذف حجز',
  admin_delete_token_changed: 'تغيير رمز تأكيد الحذف',
  admin_invoice_deleted: 'حذف فاتورة',
  booking_appointment_set: 'تحديد موعد الحضور',
  booking_appointment_override: 'تأكيد موعد غير متاح بموافقة المدير',
  booking_created_from_referral: 'إنشاء حجز من إحالة',
  booking_expected_finish_updated: 'تعديل وقت الانتهاء المتوقع',
  booking_status_changed: 'تغيير حالة الحجز',
  booking_warranty_updated: 'تحديث ضمان الحجز',
  workshop_settings_updated: 'تحديث إعدادات المركز',
  commission_approved: 'اعتماد عمولة',
  commission_cancelled: 'إلغاء عمولة',
  commission_paid: 'صرف عمولة',
  commission_rule_created: 'إضافة قاعدة عمولة',
  commission_rule_updated: 'تعديل قاعدة عمولة',
  commission_rules_deleted: 'حذف قاعدة عمولة',
  contact_numbers_updated: 'تحديث أرقام التواصل',
  create: 'إضافة',
  customer_created: 'إضافة عميل',
  customer_deactivated: 'تعطيل عميل',
  customer_hard_deleted: 'حذف عميل نهائياً',
  customer_note_created: 'إضافة ملاحظة عميل',
  customer_note_deleted: 'حذف ملاحظة عميل',
  customer_updated: 'تعديل بيانات عميل',
  dealer_activated: 'تفعيل شريك',
  dealer_created: 'إضافة شريك',
  dealer_deactivated: 'تعطيل شريك',
  dealer_updated: 'تعديل بيانات شريك',
  delete: 'حذف',
  expense_created: 'إضافة مصروف',
  expense_deleted: 'حذف مصروف',
  expense_updated: 'تعديل مصروف',
  invoice_created: 'إنشاء فاتورة',
  invoice_created_auto: 'إنشاء فاتورة تلقائياً',
  invoice_issued: 'إصدار فاتورة',
  manage: 'إدارة',
  material_created: 'إضافة مادة',
  material_deleted: 'حذف مادة',
  material_updated: 'تعديل مادة',
  offer_created: 'إضافة عرض',
  offer_deleted: 'حذف عرض',
  offer_updated: 'تعديل عرض',
  payment_recorded: 'تسجيل دفعة',
  payment_recorded_auto: 'تسجيل دفعة تلقائياً',
  payment_recorded_remaining: 'تسجيل الدفعة المتبقية',
  change_password: 'تغيير كلمة المرور',
  read: 'عرض',
  referral_created: 'إضافة إحالة',
  reset_password: 'إعادة تعيين كلمة المرور',
  restore: 'استرجاع',
  service_materials_saved: 'حفظ مواد الخدمة',
  site_info_updated: 'تحديث بيانات الموقع',
  stock_adjustment: 'تعديل رصيد المخزون',
  toggle_status: 'تغيير الحالة',
  update: 'تعديل',
  update_permissions: 'تعديل الصلاحيات',
  vehicle_created: 'إضافة مركبة',
  vehicle_deactivated: 'تعطيل مركبة',
  vehicle_updated: 'تعديل بيانات مركبة',
}

const RESOURCE_LABELS: Record<string, string> = {
  accounting_periods: 'الفترات المحاسبية',
  audit_logs: 'سجل التدقيق',
  bookings: 'الحجوزات',
  commissions: 'العمولات',
  customers: 'العملاء',
  dealers: 'الوكلاء',
  expenses: 'المصروفات',
  inventory: 'المخزون',
  invoices: 'الفواتير',
  materials: 'المواد والمخزون',
  notifications: 'الإشعارات',
  offers: 'العروض',
  payments: 'المدفوعات',
  referrals: 'الإحالات',
  roles: 'الأدوار والصلاحيات',
  service: 'خدمة',
  services: 'الخدمات',
  settings: 'الإعدادات',
  staff: 'المستخدمون',
  system_settings: 'إعدادات النظام',
  vehicles: 'المركبات',
}

const FIELD_LABELS: Record<string, string> = {
  name: 'الاسم',
  full_name: 'الاسم الكامل',
  email: 'البريد الإلكتروني',
  phone: 'رقم الجوال',
  status: 'الحالة',
  notes: 'ملاحظات',
  amount: 'المبلغ',
  total: 'الإجمالي',
  price: 'السعر',
  quantity: 'الكمية',
  direction: 'الاتجاه',
  in: 'إضافة',
  out: 'خصم',
  remaining_stock: 'الرصيد بعد العملية',
  reserved_stock: 'الرصيد المحجوز',
  role: 'الدور',
  role_id: 'الدور',
  branch_id: 'الفرع',
  is_active: 'مفعّل',
  reason: 'السبب',
  method: 'طريقة الدفع',
  booking_id: 'رقم الحجز',
  invoice_id: 'رقم الفاتورة',
  customer_id: 'العميل',
  service_id: 'الخدمة',
  warranty_days: 'أيام الضمان',
  warranty_expires_at: 'انتهاء الضمان',
  start_date: 'تاريخ البداية',
  end_date: 'تاريخ النهاية',
  discount_value: 'قيمة الخصم',
  plate_number: 'رقم اللوحة',
  token: 'الرمز',
  description: 'الوصف',
  category: 'التصنيف',
  unit: 'الوحدة',
  min_stock: 'الحد الأدنى',
  current_stock: 'الرصيد الحالي',
  cost_price: 'سعر التكلفة',
  selling_price: 'سعر البيع',
  title: 'العنوان',
  action: 'الإجراء',
  base_price: 'السعر الأساسي',
  bookings: 'الحجوزات',
  bulk: 'حذف جماعي',
  bulk_count: 'عدد الحجوزات المحذوفة',
  cost_per_unit: 'تكلفة الوحدة',
  created_at: 'تاريخ الإنشاء',
  customer_name: 'اسم العميل',
  date: 'التاريخ',
  display_name: 'الاسم المعروض',
  display_names: 'أسماء الأدوار المعروضة',
  display_order: 'ترتيب العرض',
  duration_minutes: 'المدة بالدقائق',
  forced: 'تم بموافقة المدير',
  icon_key: 'الأيقونة',
  id: 'المعرّف',
  image_url: 'رابط الصورة',
  invoice_number: 'رقم الفاتورة',
  invoices: 'الفواتير',
  item_count: 'عدد العناصر',
  keptVehicles: 'المركبات المحتفظ بها',
  large: 'كمية الحجم الكبير',
  material_id: 'المادة',
  materials_count: 'عدد المواد',
  medium: 'كمية الحجم المتوسط',
  small: 'كمية الحجم الصغير',
  max_stock: 'الحد الأقصى للمخزون',
  meta_description: 'وصف التعريف',
  meta_title: 'عنوان التعريف',
  new_paid: 'المبلغ المدفوع بعد التعديل',
  new_status: 'الحالة الجديدة',
  old_values: 'قبل التعديل',
  new_values: 'بعد التعديل',
  payment_method: 'طريقة الدفع',
  payment_type: 'نوع الدفعة',
  payments: 'المدفوعات',
  peak: 'أعلى عدد سيارات',
  permissions: 'الصلاحيات',
  resource: 'العنصر',
  resource_id: 'معرّف العنصر',
  resource_type: 'نوع العنصر',
  role_name: 'اسم الدور',
  role_display_names: 'أسماء الأدوار المعروضة',
  settings_key: 'مفتاح الإعداد',
  rows: 'تفاصيل المواد',
  vehicle_id: 'المركبة',
  dealer_id: 'الوكيل',
  referral_id: 'الإحالة',
  staff_id: 'الموظف',
  paid_amount: 'المبلغ المدفوع',
  is_fully_paid: 'مدفوعة بالكامل',
  previous_status: 'الحالة السابقة',
  previous_paid: 'المدفوع السابق',
  payment_id: 'معرّف الدفعة',
  permission: 'الصلاحية',
  key: 'المفتاح',
  value: 'القيمة',
  service_name: 'اسم الخدمة',
  short_description: 'الوصف المختصر',
  sku: 'رمز المادة',
  source: 'المصدر',
  time: 'الوقت',
  type: 'النوع',
  updated_at: 'آخر تحديث',
  user_id: 'المستخدم',
  vehicles: 'المركبات',
}

const STATUS_VALUE_LABELS: Record<string, string> = {
  new: 'جديد',
  contacted: 'تم التواصل',
  in_progress: 'قيد التنفيذ',
  completed: 'مكتمل',
  cancelled: 'ملغي',
  draft: 'مسودة',
  issued: 'صادرة',
  partially_paid: 'مدفوعة جزئياً',
  paid: 'مدفوعة',
  refunded: 'مسترجعة',
}

const PAYMENT_METHOD_VALUE_LABELS: Record<string, string> = {
  cash: 'نقدي',
  card: 'بطاقة ائتمانية',
  bank_transfer: 'تحويل بنكي',
  online: 'دفع إلكتروني',
  tabby: 'تابي',
  tamara: 'تمارا',
}

const PAYMENT_TYPE_VALUE_LABELS: Record<string, string> = {
  full: 'دفعة كاملة',
  deposit: 'دفعة جزئية',
  remaining: 'دفعة متبقية',
}

const SOURCE_VALUE_LABELS: Record<string, string> = {
  booking_in_progress: 'إنشاء تلقائي عند بدء التنفيذ',
  online: 'عبر الموقع',
  walk_in: 'زيارة مباشرة',
  referral: 'إحالة',
  admin: 'لوحة التحكم',
}

const META_VALUE_LABELS: Record<string, string> = {
  package: 'باقة',
  popular: 'شائع',
}

const UNIT_VALUE_LABELS: Record<string, string> = {
  meter: 'متر',
  piece: 'قطعة',
  roll: 'لفة',
  box: 'صندوق',
  liter: 'لتر',
  kg: 'كيلوجرام',
}

const DIRECTION_VALUE_LABELS: Record<string, string> = {
  in: 'إضافة',
  out: 'خصم',
}

const SPECIAL_TEXT_VALUES: Record<string, string> = {
  'Super Administrator — full access to everything': 'مدير النظام، صلاحية كاملة على جميع أجزاء النظام',
}

function actionLabel(action: string): string {
  return ACTION_LABELS[action] || 'عملية مسجلة'
}

function resourceLabel(type: string): string {
  return RESOURCE_LABELS[type] || 'عنصر مسجّل'
}

function branchIdValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function branchLabel(log: AuditLog): string {
  if (typeof log.branch_name === 'string' && log.branch_name.trim()) return log.branch_name
  const branchId = branchIdValue(log.branch_id)
    ?? branchIdValue(log.new_values?.branch_id)
    ?? branchIdValue(log.old_values?.branch_id)
  if (branchId) return log.branch_names?.[branchId] || 'الفرع غير متاح'
  return log.branch_id === null ? 'بدون فرع' : 'الفرع غير محدد'
}

const RESOURCE_EVENT_NAMES: Record<string, string> = {
  accounting_periods: 'الفترة المحاسبية',
  audit_logs: 'سجل التدقيق',
  bookings: 'الحجز',
  commissions: 'العمولة',
  customers: 'العميل',
  dealers: 'الشريك',
  expenses: 'المصروف',
  inventory: 'المخزون',
  invoices: 'الفاتورة',
  materials: 'المادة',
  notifications: 'الإشعار',
  offers: 'العرض',
  payments: 'الدفعة',
  referrals: 'الإحالة',
  roles: 'الدور',
  service: 'الخدمة',
  services: 'الخدمة',
  settings: 'الإعدادات',
  staff: 'المستخدم',
  system_settings: 'إعدادات النظام',
  vehicles: 'المركبة',
}

function eventLabel(log: AuditLog): string {
  const isService = log.resource_type === 'service' || log.resource_type === 'services'
  const resourceName = RESOURCE_EVENT_NAMES[log.resource_type] || 'العنصر'
  const newName = typeof log.new_values?.full_name === 'string' ? log.new_values.full_name
    : typeof log.new_values?.customer_name === 'string' ? log.new_values.customer_name
    : typeof log.new_values?.service_name === 'string' ? log.new_values.service_name
    : typeof log.new_values?.name === 'string' ? log.new_values.name
    : typeof log.new_values?.title === 'string' ? log.new_values.title
    : typeof log.new_values?.plate_number === 'string' ? log.new_values.plate_number
    : ''
  const roleDisplay = typeof log.new_values?.display_name === 'string' ? log.new_values.display_name
    : typeof log.old_values?.display_name === 'string' ? log.old_values.display_name
    : ''
  const roleKey = typeof log.new_values?.name === 'string' ? log.new_values.name
    : typeof log.old_values?.name === 'string' ? log.old_values.name
    : ''
  const roleName = roleDisplay || (roleKey ? (ROLE_LABELS[roleKey] || roleKey) : '')

  if (log.action === 'booking_status_changed') {
    const oldStatus = typeof log.old_values?.status === 'string' ? log.old_values.status : ''
    const newStatus = typeof log.new_values?.status === 'string' ? log.new_values.status : ''
    if (oldStatus && newStatus) {
      return `تغيير حالة الحجز من ${STATUS_VALUE_LABELS[oldStatus] || 'غير معروف'} إلى ${STATUS_VALUE_LABELS[newStatus] || 'غير معروف'}`
    }
    return 'تغيير حالة الحجز'
  }

  if (log.action === 'update_permissions') {
    return roleName ? `تعديل صلاحيات ${roleName}` : 'تعديل صلاحيات الدور'
  }

  if (isService && log.action === 'update') {
    const oldIcon = log.old_values?.icon_key
    const newIcon = log.new_values?.icon_key
    if (oldIcon !== undefined && newIcon !== undefined && oldIcon !== newIcon) return 'تغيير أيقونة الخدمة'
    const oldName = log.old_values?.name
    const newName = log.new_values?.name
    if (oldName !== undefined && newName !== undefined && oldName !== newName) return 'تغيير اسم الخدمة'
    const oldPrice = log.old_values?.base_price
    const newPrice = log.new_values?.base_price
    if (oldPrice !== undefined && newPrice !== undefined && oldPrice !== newPrice) return 'تغيير سعر الخدمة'
    const oldDuration = log.old_values?.duration_minutes
    const newDuration = log.new_values?.duration_minutes
    if (oldDuration !== undefined && newDuration !== undefined && oldDuration !== newDuration) return 'تغيير مدة الخدمة'
    return 'تحديث بيانات الخدمة'
  }

  if (isService && log.action === 'create') return newName ? `إضافة خدمة ${newName}` : 'إضافة خدمة'
  if (isService && log.action === 'delete') return newName ? `حذف خدمة ${newName}` : 'حذف الخدمة'
  if (isService && log.action === 'toggle_status') {
    return log.new_values?.is_active === true ? 'تفعيل الخدمة' : 'تعطيل الخدمة'
  }
  if (isService && log.action === 'service_materials_saved') {
    return newName ? `حفظ مواد خدمة ${newName}` : 'حفظ مواد الخدمة'
  }

  if (log.resource_type === 'staff') {
    if (log.action === 'create') return newName ? `إضافة مستخدم ${newName}` : 'إضافة مستخدم'
    if (log.action === 'update') return newName ? `تعديل بيانات المستخدم ${newName}` : 'تعديل بيانات المستخدم'
    if (log.action === 'delete') return newName ? `حذف المستخدم ${newName}` : 'حذف المستخدم'
    if (log.action === 'toggle_status') {
      const statusText = log.new_values?.is_active === true ? 'تفعيل المستخدم' : 'تعطيل المستخدم'
      return newName ? `${statusText} ${newName}` : statusText
    }
  }

  if (log.resource_type === 'roles') {
    if (log.action === 'create') return roleName ? `إضافة دور ${roleName}` : 'إضافة دور'
    if (log.action === 'update') return roleName ? `تعديل بيانات الدور ${roleName}` : 'تعديل بيانات الدور'
    if (log.action === 'delete') return roleName ? `حذف الدور ${roleName}` : 'حذف الدور'
  }

  if (log.action === 'create') return newName ? `إضافة ${resourceName} ${newName}` : `إضافة ${resourceName}`
  if (log.action === 'update') return newName ? `تعديل ${resourceName} ${newName}` : `تعديل ${resourceName}`
  if (log.action === 'delete') return newName ? `حذف ${resourceName} ${newName}` : `حذف ${resourceName}`
  if (log.action === 'toggle_status') {
    const statusText = log.new_values?.is_active === true ? `تفعيل ${resourceName}` : `تعطيل ${resourceName}`
    return newName ? `${statusText} ${newName}` : statusText
  }
  if (log.action === 'read') return `عرض ${resourceName}`
  if (log.action === 'manage') return `إدارة ${resourceName}`
  if (log.action === 'restore') return `استرجاع ${resourceName}`
  if (ACTION_LABELS[log.action]) return ACTION_LABELS[log.action]
  return `عملية على ${resourceName}`
}

const KIND_LABELS: Record<AuditKind, string> = {
  create: 'إضافة',
  update: 'تعديل',
  delete: 'حذف',
  status: 'تغيير حالة',
  financial: 'مالي',
  auth: 'دخول وصلاحيات',
  other: 'عملية',
}

function kindOf(action: string): AuditKind {
  const a = action.toLowerCase()
  if (a.includes('delete')) return 'delete'
  if (a.includes('create')) return 'create'
  if (a.includes('update') || a.includes('edit')) return 'update'
  if (a.includes('status') || a.includes('toggle') || a.includes('activated') || a.includes('deactivated') || a.includes('restore')) return 'status'
  if (a.includes('payment') || a.includes('invoice') || a.includes('commission') || a.includes('refund') || a.includes('export')) return 'financial'
  if (a.includes('password') || a.includes('permission') || a.includes('login')) return 'auth'
  return 'other'
}

function badgeClass(kind: AuditKind): string {
  switch (kind) {
    case 'create': return 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
    case 'update': return 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
    case 'delete': return 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
    case 'status': return 'bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]'
    case 'financial': return 'bg-[#F5F3FF] text-[#7C3AED] border-[#DDD6FE]'
    case 'auth': return 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]'
    default: return 'bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]'
  }
}

function formatDateTime(value: string): string {
  try {
    return new Date(value).toLocaleString('ar-SA', { calendar: 'gregory' })
  } catch {
    return value
  }
}

function formatValue(
  v: unknown,
  key?: string,
  materialNames?: Record<string, string>,
  branchNames?: Record<string, string>,
): string {
  if (key === 'branch_id') {
    if (v === null) return 'بدون فرع'
    const branchId = branchIdValue(v)
    return branchId ? branchNames?.[branchId] || 'الفرع غير متاح' : 'الفرع غير محدد'
  }
  if (v === null || v === undefined || v === '') return 'فارغ'
  if (typeof v === 'boolean') return v ? 'نعم' : 'لا'
  if (typeof v === 'string') {
    if (SPECIAL_TEXT_VALUES[v]) return SPECIAL_TEXT_VALUES[v]
    if (ROLE_LABELS[v]) return ROLE_LABELS[v]

    if (key === 'status' || key === 'new_status') return STATUS_VALUE_LABELS[v] || 'غير معروف'
    if (key === 'payment_method' || key === 'method') return PAYMENT_METHOD_VALUE_LABELS[v] || 'غير معروف'
    if (key === 'payment_type' || key === 'type') return PAYMENT_TYPE_VALUE_LABELS[v] || 'غير معروف'
    if (key === 'source') return SOURCE_VALUE_LABELS[v] || 'غير معروف'
    if (key === 'material_id') return materialNames?.[v] || 'مادة غير موجودة'
    if (key === 'icon_key') return getIconLabel(v)
    if (key === 'meta_title' || key === 'meta_description') return META_VALUE_LABELS[v] || 'وصف آخر'
    if (key === 'unit') return UNIT_VALUE_LABELS[v] || 'وحدة أخرى'
    if (key === 'direction') return DIRECTION_VALUE_LABELS[v] || 'اتجاه آخر'
    if (key === 'action') return actionLabel(v)
    if (key === 'resource_type') return resourceLabel(v)
    if (key === 'permissions' && v.includes(':')) {
      const [resource, action] = v.split(':')
      return `${resourceLabel(resource)}: ${actionLabel(action)}`
    }
    if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return formatDateTime(v)
    if (/^\d{4}-\d{2}-\d{2}$/.test(v) && (key === 'date' || key === 'start_date' || key === 'end_date')) {
      try { return new Date(`${v}T00:00:00`).toLocaleDateString('ar-SA', { calendar: 'gregory' }) } catch { return v }
    }
    return v
  }
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v)) return v.length === 0 ? 'فارغ' : v.map((item) => formatValue(item, key, materialNames, branchNames)).join('، ')
  if (typeof v === 'object') {
    return Object.entries(v as Record<string, unknown>)
      .map(([nestedKey, nestedValue]) => `${detailFieldLabel(nestedKey, nestedValue)}: ${formatValue(nestedValue, nestedKey, materialNames, branchNames)}`)
      .join('، ')
  }
  return String(v)
}

function detailFieldLabel(key: string, value: unknown): string {
  const sizeLabels: Record<string, string> = {
    small: 'للسيارة الصغيرة',
    medium: 'للسيارة المتوسطة',
    large: 'للسيارة الكبيرة',
  }
  if (sizeLabels[key]) {
    return Number(value) > 0
      ? `إضافة مادة للخدمة ${sizeLabels[key]}`
      : `بدون مادة للخدمة ${sizeLabels[key]}`
  }
  return FIELD_LABELS[key] || 'معلومات إضافية'
}

function diffEntries(
  oldV: Record<string, unknown> | null,
  newV: Record<string, unknown> | null,
  materialNames?: Record<string, string>,
  branchNames?: Record<string, string>,
) {
  const keys = Array.from(new Set([...(oldV ? Object.keys(oldV) : []), ...(newV ? Object.keys(newV) : [])]))
  const rows: { key: string; label: string; before: string; after: string; changed: boolean }[] = []
  for (const key of keys) {
    if (key === 'id' || key === 'created_at' || key === 'updated_at' || key === 'icon_key') continue
    const before = oldV && key in oldV ? formatValue(oldV[key], key, materialNames, branchNames) : ''
    const after = newV && key in newV ? formatValue(newV[key], key, materialNames, branchNames) : ''
    const changed = JSON.stringify(oldV?.[key]) !== JSON.stringify(newV?.[key])
    rows.push({ key, label: detailFieldLabel(key, newV?.[key] ?? oldV?.[key]), before, after, changed })
  }
  rows.sort((a, b) => (a.changed === b.changed ? 0 : a.changed ? -1 : 1))
  return rows
}

export default function AuditLogsManager({ initialLogs, initialTotal }: {
  initialLogs?: AuditLog[]
  initialTotal?: number
} = {}) {
  const skipInitialFetch = useRef(initialLogs !== undefined)
  const [logs, setLogs] = useState<AuditLog[]>(initialLogs ? initialLogs.slice(0, AUDIT_PAGE_SIZE) : [])
  const [loading, setLoading] = useState(initialLogs === undefined)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [kind, setKind] = useState<AuditKind | ''>('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(initialTotal ?? 0)
  const [pageSize] = useState(AUDIT_PAGE_SIZE)
  const [detail, setDetail] = useState<AuditLog | null>(null)

  const loadLogs = useCallback(async (p: number) => {
    setLoading(true)
    try {
      const { getAuditLogs } = await import('@/app/actions/audit-logs')
      // When searching, fetch a larger window so Arabic labels and branch names can be filtered.
      const useClientSearch = debouncedSearch.trim().length > 0
      const result = await getAuditLogs(undefined, useClientSearch ? 1 : p, useClientSearch ? 200 : pageSize, kind)
      if (result.success) {
        setLogs((result.data || []) as AuditLog[])
        setTotal(result.pagination?.total || 0)
      }
    } finally {
      setLoading(false)
    }
  }, [debouncedSearch, pageSize, kind])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => { setPage(1) }, [debouncedSearch, kind])

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false
      // still allow future loads
      return
    }
    loadLogs(page)
  }, [page, loadLogs])

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase()
    if (!q) return logs
    return logs.filter((log) => {
      const hay = [
        eventLabel(log),
        log.action,
        resourceLabel(log.resource_type),
        log.resource_type,
        log.user_name || '',
        log.branch_name || '',
        branchLabel(log),
        ...Object.values(log.branch_names || {}),
        log.resource_id || '',
        log.ip_address || '',
      ].join(' ').toLowerCase()
      return hay.includes(q)
    })
  }, [logs, debouncedSearch])

  const useClientPaging = debouncedSearch.trim().length > 0
  const clientTotalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const visible = useClientPaging ? filtered.slice((page - 1) * pageSize, page * pageSize) : filtered
  const totalPages = useClientPaging ? clientTotalPages : Math.ceil(total / pageSize)
  const shownCount = useClientPaging ? filtered.length : total

  const detailRows = useMemo(() => {
    if (!detail) return []
    if (detail.action === 'service_materials_saved' && detail.new_values) {
      const values = detail.new_values
      const materialRows = Array.isArray(values.rows) ? values.rows as Record<string, unknown>[] : []
      if (materialRows.length > 0) {
        const result: { key: string; label: string; before: string; after: string; changed: boolean }[] = []
        result.push({
          key: 'service_name',
          label: 'الخدمة',
          before: '',
          after: typeof values.service_name === 'string' ? values.service_name : 'غير محددة',
          changed: false,
        })
        result.push({
          key: 'materials_count',
          label: 'عدد المواد',
          before: '',
          after: String(Number(values.materials_count) || materialRows.length),
          changed: false,
        })
        const sizeLabels: Record<string, string> = {
          small: 'للسيارة الصغيرة',
          medium: 'للسيارة المتوسطة',
          large: 'للسيارة الكبيرة',
        }
        materialRows.forEach((row, index) => {
          const materialId = typeof row.material_id === 'string' ? row.material_id : ''
          result.push({
            key: `material_${index}`,
            label: 'المادة',
            before: '',
            after: detail.material_names?.[materialId] || 'مادة غير موجودة',
            changed: false,
          })
          for (const size of ['small', 'medium', 'large']) {
            const quantity = Number(row[size]) || 0
            result.push({
              key: `${size}_${index}`,
              label: quantity > 0
                ? `إضافة مادة للخدمة ${sizeLabels[size]}`
                : `بدون مادة للخدمة ${sizeLabels[size]}`,
              before: '',
              after: String(quantity),
              changed: false,
            })
          }
        })
        const branchRows = diffEntries(
          detail.old_values,
          detail.new_values,
          detail.material_names,
          detail.branch_names,
        ).filter((row) => row.key === 'branch_id')
        return [...result, ...branchRows]
      }
    }
    return diffEntries(detail.old_values, detail.new_values, detail.material_names, detail.branch_names)
  }, [detail])

  return (
    <div className="w-full min-h-[calc(100dvh-7rem)] lg:min-h-[calc(100dvh-8rem)] flex flex-col gap-3">
      <PageHeader
        breadcrumb="الرئيسية › سجل التدقيق"
        title="سجل التدقيق"
        description="سجل العمليات وفرع كل عملية مع اسم المستخدم والتفاصيل"
        icon={<FaClipboardCheck className="text-white text-lg" />} />

      <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-xl overflow-hidden flex-1 min-h-[20rem] flex flex-col">
        <div className="px-3 sm:px-4 py-3 border-b border-[#E7E8EA] shrink-0">
          <div className="flex flex-col md:flex-row md:items-center gap-2">
            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_176px] gap-2 flex-1 min-w-0">
              <div className="relative min-w-0">
                <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#62666D] text-sm" />
                <input
                  type="text"
                  placeholder="ابحث باسم الفرع أو الإجراء أو المستخدم..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full h-10 bg-white border border-[#E7E8EA] shadow-sm rounded-lg pr-9 pl-3 text-[#111214] text-sm placeholder-slate-500 focus:outline-none focus:border-[#DC2626]"
                  autoComplete="off"/>
              </div>
              <SelectList
                value={kind}
                portal
                onChange={(v) => { setKind(v as AuditKind | ''); setPage(1) }}
                options={[
                  { value: '', label: 'كل العمليات' },
                  { value: 'create', label: 'إضافة' },
                  { value: 'update', label: 'تعديل' },
                  { value: 'delete', label: 'حذف' },
                  { value: 'status', label: 'تغيير حالة' },
                  { value: 'financial', label: 'مالي (فواتير / دفعات)' },
                  { value: 'auth', label: 'كلمات المرور والصلاحيات' },
                  { value: 'other', label: 'عمليات أخرى' },
                ]}
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => { setSearch(''); setKind(''); setPage(1) }}
                className="h-10 px-3 rounded-lg text-sm font-bold text-[#62666D] border border-[#E7E8EA] bg-white hover:bg-[#F7F7F5] hover:text-[#111214] transition-all"
              >
                مسح الفلاتر
              </button>
              <span className="inline-flex items-center gap-1 h-10 px-3 rounded-lg bg-[#FAFAF9] border border-[#ECEDEC] text-sm font-bold text-[#62666D] whitespace-nowrap">
                <span className="font-black text-[#111214]">{shownCount}</span> سجل
              </span>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="px-4 py-6 flex-1 min-h-[16rem] flex items-center justify-center gap-2">
            <FaSpinner className="animate-spin text-[#DC2626] text-base" />
            <p className="text-[#62666D] text-sm font-bold">جاري التحميل...</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="px-4 py-6 flex-1 min-h-[16rem] flex flex-col items-center justify-center text-center">
            <FaBoxOpen className="text-[#62666D] text-2xl mx-auto mb-2" />
            <p className="text-[#62666D] text-sm font-bold">لا توجد سجلات</p>
          </div>
        ) : (
          <ul className="divide-y divide-[#E7E8EA] flex-1 min-h-0 overflow-y-auto" aria-label="سجل العمليات">
            {visible.map((log) => {
              const k = kindOf(log.action)
              const hasDetails = !!(log.old_values || log.new_values)
              const branchName = branchLabel(log)
              return (
                <li key={log.id} className="px-3 sm:px-4 py-2.5 transition-colors hover:bg-[#FBFBFA]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className={`inline-flex max-w-full items-center rounded-md border px-2 py-1 text-xs font-bold leading-relaxed ${badgeClass(k)}`}>
                        <span className="min-w-0 break-words">{eventLabel(log)}</span>
                      </span>
                      <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-[#E7E8EA] bg-[#F7F7F5] px-2 py-1 text-xs font-bold leading-relaxed text-[#111214]">
                        <FaBuilding className="shrink-0 text-xs text-[#DC2626]" aria-hidden="true" />
                        <span className="min-w-0 break-words">{branchName}</span>
                      </span>
                    </div>
                    {hasDetails ? (
                      <button
                        type="button"
                        onClick={() => setDetail(log)}
                        className="inline-flex min-h-10 md:min-h-8 items-center justify-center gap-1.5 rounded-lg bg-[#F7F7F5] px-2.5 py-1 text-xs font-bold text-[#62666D] transition-colors hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                        aria-label={`عرض تفاصيل ${eventLabel(log)}`}
                      >
                        <FaEye className="shrink-0 text-sm" aria-hidden="true" />
                        التفاصيل
                      </button>
                    ) : (
                      <span className="text-xs text-[#9A9DA3]">لا توجد تفاصيل</span>
                    )}
                  </div>

                  <div className="mt-1.5 flex flex-col gap-1 text-xs leading-normal sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
                      <span className="min-w-0 break-words text-[#62666D]">
                        <b className="text-[#111214]">العنصر:</b> {resourceLabel(log.resource_type)}
                        {log.resource_id && (
                          <span className="font-mono text-[#9A9DA3]" dir="ltr" title={log.resource_id}> · {log.resource_id.substring(0, 8)}</span>
                        )}
                      </span>
                      <span className="min-w-0 break-words text-[#62666D]">
                        <b className="text-[#111214]">المستخدم:</b> {log.user_name || (log.user_id ? 'مستخدم غير موجود في النظام' : 'النظام')}
                      </span>
                    </div>
                    <time dateTime={log.created_at} className="flex min-w-0 items-center gap-1.5 text-[#62666D] sm:shrink-0">
                      <FaClock className="shrink-0 text-xs text-[#9A9DA3]" aria-hidden="true" />
                      <span className="break-words">{formatDateTime(log.created_at)}</span>
                    </time>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 shrink-0">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-3 py-1.5 rounded-lg bg-[#F7F7F5] text-[#62666D] text-xs font-bold disabled:opacity-30"
          >
            السابق
          </button>
          <span className="text-[#62666D] text-xs">{page} / {totalPages}</span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="px-3 py-1.5 rounded-lg bg-[#F7F7F5] text-[#62666D] text-xs font-bold disabled:opacity-30"
          >
            التالي
          </button>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-sm" onClick={() => setDetail(null)}>
          <div
            className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="تفاصيل العملية"
          >
            <div className="px-4 py-4 border-b border-[#E7E8EA] bg-gradient-to-l from-[#FFF7F7] to-white flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-11 h-11 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] flex items-center justify-center shrink-0">
                  <FaClipboardCheck className="text-lg" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-black text-[#111214]">تفاصيل العملية</h3>
                  <div className="flex items-center gap-2 flex-wrap mt-1.5">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-md border AUDIT_TEXT_10 font-bold ${badgeClass(kindOf(detail.action))}`}>
                      {KIND_LABELS[kindOf(detail.action)]}
                    </span>
                    <p className="text-sm font-bold text-[#4B4F55] break-words">{eventLabel(detail)}</p>
                  </div>
                  <p className="text-xs text-[#9A9DA3] mt-1">{resourceLabel(detail.resource_type)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="w-10 h-10 rounded-xl bg-white border border-[#E7E8EA] hover:bg-[#FEE2E2] hover:border-[#FECACA] text-[#62666D] hover:text-[#DC2626] flex items-center justify-center transition-colors shrink-0"
                aria-label="إغلاق"
              >
                <FaTimes className="text-base" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1">
              <div className="px-4 py-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="min-w-0 rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] p-3">
                  <div className="flex items-center gap-2 text-[#9A9DA3] mb-2">
                    <FaBuilding className="AUDIT_TEXT_13 text-[#DC2626]" aria-hidden="true" />
                    <p className="text-xs font-bold">فرع العملية</p>
                  </div>
                  <p className="text-sm font-black text-[#111214] leading-relaxed break-words">{branchLabel(detail)}</p>
                </div>

                <div className="min-w-0 rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] p-3">
                  <div className="flex items-center gap-2 text-[#9A9DA3] mb-2">
                    <FaUser className="AUDIT_TEXT_13 text-[#DC2626]" />
                    <p className="text-xs font-bold">المستخدم</p>
                  </div>
                  <p className="text-sm font-black text-[#111214] break-words">
                    {detail.user_name || (detail.user_id ? 'مستخدم غير موجود في النظام' : 'النظام')}
                  </p>
                  {detail.ip_address && (
                    <p className="text-xs text-[#9A9DA3] mt-2 flex items-center gap-1.5" dir="ltr">
                      <FaGlobe className="text-xs" /> {detail.ip_address}
                    </p>
                  )}
                </div>

                <div className="min-w-0 rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] p-3">
                  <div className="flex items-center gap-2 text-[#9A9DA3] mb-2">
                    <FaClock className="AUDIT_TEXT_13 text-[#DC2626]" />
                    <p className="text-xs font-bold">الوقت</p>
                  </div>
                  <p className="text-sm font-black text-[#111214] leading-relaxed">{formatDateTime(detail.created_at)}</p>
                </div>

                <div className="min-w-0 rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] p-3">
                  <div className="flex items-center gap-2 text-[#9A9DA3] mb-2">
                    <FaHashtag className="AUDIT_TEXT_13 text-[#DC2626]" />
                    <p className="text-xs font-bold">معرّف العنصر</p>
                  </div>
                  <p className="text-xs font-bold text-[#111214] font-mono break-all leading-relaxed" dir="ltr">{detail.resource_id || 'غير مسجل'}</p>
                </div>
              </div>

              <div className="px-4 pb-4">
                <div className="rounded-2xl border border-[#E7E8EA] overflow-hidden">
                  <div className="px-4 py-3.5 bg-[#FBFBFA] border-b border-[#E7E8EA] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <FaListAlt className="text-[#DC2626] AUDIT_TEXT_13" />
                      <h4 className="text-sm font-black text-[#111214]">التغييرات المسجلة</h4>
                    </div>
                    <span className="text-xs font-bold text-[#62666D] bg-white border border-[#E7E8EA] rounded-full px-2.5 py-1">
                      {detailRows.length === 1 ? 'تغيير واحد' : detailRows.length === 2 ? 'تغييران' : `${detailRows.length} تغييرات`}
                    </span>
                  </div>

                  {detailRows.length === 0 ? (
                    <div className="p-10 text-center">
                      <span className="w-12 h-12 rounded-2xl bg-[#F7F7F5] text-[#9A9DA3] flex items-center justify-center mx-auto mb-3">
                        <FaBoxOpen className="text-xl" />
                      </span>
                      <p className="text-sm font-bold text-[#4B4F55]">{eventLabel(detail)}</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F1F2F3]">
                      {detailRows.map((row) => {
                        const showBeforeAndAfter = !!row.before || row.changed
                        return (
                          <div key={row.key} className={`p-4 ${row.changed ? 'bg-[#FFFBEB]/50' : 'bg-white'}`}>
                            <div className="flex items-center gap-2 mb-3">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${row.changed ? 'bg-[#D97706]' : 'bg-[#C7C9CC]'}`} />
                              <p className="text-sm font-black text-[#111214] leading-relaxed">{row.label}</p>
                              {row.changed && (
                                <span className="AUDIT_TEXT_10 font-bold text-[#B45309] bg-[#FEF3C7] border border-[#FDE68A] rounded-full px-2 py-0.5">
                                  تم التغيير
                                </span>
                              )}
                            </div>

                            {showBeforeAndAfter ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="rounded-xl bg-[#F7F7F5] border border-[#E7E8EA] p-3 min-w-0">
                                  <p className="text-xs font-bold text-[#9A9DA3] mb-1.5">قبل</p>
                                  <p className="text-sm font-semibold text-[#62666D] break-words leading-relaxed">{row.before || 'غير مسجل'}</p>
                                </div>
                                <div className={`rounded-xl border p-3 min-w-0 ${row.changed ? 'bg-[#ECFDF5] border-[#A7F3D0]' : 'bg-[#F7F7F5] border-[#E7E8EA]'}`}>
                                  <p className={`text-xs font-bold mb-1.5 ${row.changed ? 'text-[#047857]' : 'text-[#9A9DA3]'}`}>بعد</p>
                                  <p className={`text-sm font-bold break-words leading-relaxed ${row.changed ? 'text-[#065F46]' : 'text-[#62666D]'}`}>{row.after || 'غير مسجل'}</p>
                                </div>
                              </div>
                            ) : (
                              <div className="rounded-xl bg-[#F7F7F5] border border-[#E7E8EA] p-3">
                                <p className="text-xs font-bold text-[#9A9DA3] mb-1.5">القيمة</p>
                                <p className="text-sm font-bold text-[#111214] break-words leading-relaxed">{row.after || 'غير مسجل'}</p>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="px-5 sm:px-6 py-4 border-t border-[#E7E8EA] bg-[#FBFBFA] flex justify-end">
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="min-h-10 px-5 py-2.5 rounded-xl bg-[#111214] hover:bg-[#DC2626] text-white text-sm font-bold transition-colors"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
