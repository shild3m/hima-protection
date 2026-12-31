'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FaCheck, FaChevronDown, FaClock } from 'react-icons/fa'

export type DurationOption = {
  value: number
  label: string
  hint: string
}

interface AppointmentDurationSelectProps {
  value: number
  onChange: (minutes: number) => void
  options: DurationOption[]
  disabled?: boolean
}

type MenuPosition = {
  top: number
  right: number
  width: number
  maxHeight: number
}

const GROUPS = [
  { key: 'saved', label: 'المدة المحفوظة' },
  { key: 'hours', label: 'مدد بالساعات' },
  { key: 'days', label: 'مدد بالأيام' },
] as const

function groupFor(option: DurationOption, isCustom: boolean): 'saved' | 'hours' | 'days' {
  if (isCustom) return 'saved'
  return option.value >= 1440 ? 'days' : 'hours'
}

export default function AppointmentDurationSelect({
  value,
  onChange,
  options,
  disabled = false,
}: AppointmentDurationSelectProps) {
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const [position, setPosition] = useState<MenuPosition | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const optionRefs = useRef<Record<number, HTMLButtonElement | null>>({})

  const knownSelection = options.find((option) => option.value === value)
  const allOptions = useMemo(() => {
    if (knownSelection) return options
    const customOption: DurationOption = {
      value,
      label: value > 0 ? `${value} دقيقة` : 'اختر المدة',
      hint: 'المدة المحفوظة',
    }
    return [customOption, ...options]
  }, [knownSelection, options, value])

  const selected = knownSelection || allOptions[0]
  const activeIndex = Math.min(highlight, Math.max(0, allOptions.length - 1))

  const closeMenu = () => {
    setOpen(false)
    setPosition(null)
  }

  const calculatePosition = () => {
    const trigger = triggerRef.current
    if (!trigger) return null
    const rect = trigger.getBoundingClientRect()
    const width = Math.min(Math.max(rect.width, 292), window.innerWidth - 16)
    const right = Math.min(
      Math.max(8, window.innerWidth - rect.right),
      Math.max(8, window.innerWidth - width - 8),
    )
    const spaceBelow = window.innerHeight - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const openAbove = spaceBelow < 250 && spaceAbove > spaceBelow
    const maxHeight = Math.max(160, Math.min(360, openAbove ? spaceAbove : spaceBelow))
    const top = openAbove
      ? Math.max(8, rect.top - maxHeight - 8)
      : Math.min(rect.bottom + 8, Math.max(8, window.innerHeight - maxHeight - 8))
    return { top, right, width, maxHeight }
  }

  const openMenu = () => {
    if (disabled) return
    const selectedIndex = allOptions.findIndex((option) => option.value === value)
    setHighlight(selectedIndex >= 0 ? selectedIndex : 0)
    setPosition(calculatePosition())
    setOpen(true)
  }

  const choose = (option: DurationOption) => {
    onChange(option.value)
    closeMenu()
    triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return
      closeMenu()
    }
    const onScroll = (event: Event) => {
      if (panelRef.current?.contains(event.target as Node)) return
      closeMenu()
    }
    const onResize = () => closeMenu()
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  useEffect(() => {
    if (disabled && open) closeMenu()
  }, [disabled, open])

  useEffect(() => {
    if (!open) return
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, open])

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (disabled) return
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        openMenu()
      }
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      closeMenu()
      triggerRef.current?.focus()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlight((current) => Math.min(current + 1, allOptions.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlight((current) => Math.max(current - 1, 0))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const option = allOptions[activeIndex]
      if (option) choose(option)
    } else if (event.key === 'Tab') {
      closeMenu()
    }
  }

  const menu = open && position ? createPortal(
    <div
      ref={panelRef}
      dir="rtl"
      style={{
        position: 'fixed',
        top: position.top,
        right: position.right,
        width: position.width,
        zIndex: 120,
      }}
      className="overflow-hidden rounded-2xl border border-[#E7E8EA] bg-white shadow-2xl shadow-black/15 animate-[fade-in_.15s_ease]"
      onKeyDown={handleKeyDown}
    >
      <div className="border-b border-[#F1F2F3] bg-gradient-to-l from-[#FFF7F7] to-white px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#DC2626]">
            <FaClock className="text-[13px]" />
          </span>
          <div>
            <p className="text-sm font-black text-[#111214]">مدة الخدمة المتوقعة</p>
            <p className="mt-0.5 text-[11px] font-semibold text-[#9A9DA3]">اختر مدة بقاء السيارة بالمركز</p>
          </div>
        </div>
      </div>

      <div
        role="listbox"
        aria-label="مدة الخدمة المتوقعة"
        style={{ maxHeight: Math.max(110, position.maxHeight - 74) }}
        className="overflow-y-auto p-2"
      >
        {GROUPS.map((group) => {
          const groupOptions = allOptions.filter((option) => {
            const isCustom = !knownSelection && option.value === value
            return groupFor(option, isCustom) === group.key
          })
          if (groupOptions.length === 0) return null
          return (
            <div key={group.key} className="mb-1.5 last:mb-0">
              <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-black text-[#9A9DA3]">{group.label}</p>
              <div className="space-y-1">
                {groupOptions.map((option) => {
                  const optionIndex = allOptions.findIndex((item) => item.value === option.value)
                  const isSelected = option.value === value
                  const isActive = optionIndex === activeIndex
                  return (
                    <button
                      key={option.value}
                      ref={(element) => { optionRefs.current[optionIndex] = element }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlight(optionIndex)}
                      onClick={() => choose(option)}
                      className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-right transition-all ${
                        isSelected
                          ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] shadow-sm shadow-red-500/5'
                          : isActive
                            ? 'border-[#F1F2F3] bg-[#F7F7F5] text-[#111214]'
                            : 'border-transparent bg-white text-[#111214] hover:bg-[#F7F7F5]'
                      }`}
                    >
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        isSelected ? 'bg-white text-[#DC2626]' : 'bg-[#F7F7F5] text-[#8A8F98]'
                      }`}>
                        <FaClock className="text-xs" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-black">{option.label}</span>
                        <span className={`mt-0.5 block text-[11px] font-semibold ${isSelected ? 'text-[#DC2626]/75' : 'text-[#9A9DA3]'}`}>
                          {option.hint}
                        </span>
                      </span>
                      {isSelected && (
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#DC2626] text-white">
                          <FaCheck className="text-[10px]" />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>,
    document.body,
  ) : null

  return (
    <div className="w-full" dir="rtl" onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="مدة الخدمة المتوقعة"
        className={`flex min-h-12 w-full items-center gap-3 rounded-xl border bg-white px-3 py-2 text-right shadow-sm transition-all focus:outline-none focus:ring-4 focus:ring-red-500/10 disabled:cursor-not-allowed disabled:opacity-50 ${
          open
            ? 'border-[#DC2626] ring-4 ring-red-500/10'
            : 'border-[#E7E8EA] hover:border-[#DC2626]/40'
        }`}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FEF2F2] text-[#DC2626]">
          <FaClock className="text-[13px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-black text-[#111214]">{selected.label}</span>
          <span className="mt-0.5 block truncate text-[11px] font-semibold text-[#9A9DA3]">{selected.hint}</span>
        </span>
        <FaChevronDown className={`shrink-0 text-xs text-[#62666D] transition-transform duration-200 ${open ? 'rotate-180 text-[#DC2626]' : ''}`} />
      </button>
      {menu}
    </div>
  )
}
