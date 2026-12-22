'use client'
/** Controles visuais compartilhados pelos cards de dispositivos. */
import AppIcon from '@/components/ui/AppIcon'
import type { DeviceInstance, DriverInfo } from '@/types/devices'
import { ReactNode, useEffect, useState } from 'react'

export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  label?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative w-10 h-5.5 rounded-full border transition-colors shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-wait ${
        checked ? 'bg-cyan-600 border-cyan-500' : 'bg-zinc-800 border-zinc-700'
      }`}
    >
      <span
        className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0.5'}`}
      />
    </button>
  )
}

export function ToggleRow({
  label,
  icon,
  checked,
  onChange,
  disabled,
}: {
  label: string
  icon?: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
      <span className="flex items-center gap-2 text-xs text-zinc-300 min-w-0">
        {icon && <AppIcon name={icon} size={14} className="text-zinc-400 shrink-0" />}
        <span className="truncate">{label}</span>
      </span>
      <Switch checked={checked} onChange={onChange} disabled={disabled} label={label} />
    </div>
  )
}

/** Slider que só envia ao soltar (evita uma chamada por pixel). */
export function CommitSlider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '%',
  onCommit,
  disabled,
}: {
  label: string
  value: number
  min?: number
  max?: number
  step?: number
  unit?: string
  onCommit: (v: number) => void
  disabled?: boolean
}) {
  const [local, setLocal] = useState(value)
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- acompanha o valor vindo do servidor quando não está arrastando
    if (!dragging) setLocal(value)
  }, [value, dragging])
  const commit = () => {
    setDragging(false)
    if (local !== value) onCommit(local)
  }
  return (
    <label className="block space-y-1">
      <span className="flex justify-between text-[11px] text-zinc-400">
        <span>{label}</span>
        <span className="font-mono text-zinc-300">
          {local}
          {unit}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={local}
        disabled={disabled}
        onChange={e => {
          setDragging(true)
          setLocal(Number(e.target.value))
        }}
        onMouseUp={commit}
        onTouchEnd={commit}
        onKeyUp={commit}
        className="w-full accent-cyan-500 cursor-pointer disabled:opacity-50"
      />
    </label>
  )
}

export function ActionButton({
  children,
  onClick,
  disabled,
  busy,
  variant = 'default',
  title,
  className = '',
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  busy?: boolean
  variant?: 'default' | 'primary' | 'danger'
  title?: string
  className?: string
}) {
  const styles = {
    default: 'bg-zinc-950/70 border-zinc-800 text-zinc-200 hover:border-zinc-600',
    primary: 'bg-cyan-600 border-cyan-500 text-white hover:bg-cyan-500',
    danger: 'bg-rose-950/60 border-rose-800 text-rose-200 hover:bg-rose-900/60',
  }[variant]
  return (
    <button
      type="button"
      title={title}
      disabled={disabled || busy}
      onClick={onClick}
      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${styles} ${className}`}
    >
      {busy && <span className="w-3 h-3 border-2 border-current/30 border-t-current rounded-full animate-spin" />}
      {children}
    </button>
  )
}

const CATEGORY_ICON: Record<string, string> = {
  light: 'lightbulb',
  camera: 'camera',
  tv: 'tv',
  appliance: 'washer',
  switch: 'plug',
}

export function categoryIcon(category?: string): string {
  return (category && CATEGORY_ICON[category]) || 'devices'
}

/** Moldura comum: cabeçalho com nome, cômodo, status online e botão de atualizar. */
export function CardShell({
  device,
  driver,
  onRefresh,
  refreshing,
  headerRight,
  children,
}: {
  device: DeviceInstance
  driver?: DriverInfo
  onRefresh?: () => void
  refreshing?: boolean
  headerRight?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3 shadow-sm">
      <header className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-lg bg-zinc-950 border border-zinc-800 shrink-0">
            <AppIcon name={categoryIcon(driver?.category)} size={16} className="text-cyan-400" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-zinc-100 truncate">{device.name}</h3>
            <p className="text-[10px] text-zinc-500 truncate">
              {driver?.label ?? device.driverType}
              {device.room ? ` · ${device.room}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {headerRight}
          <span
            title={device.online ? 'Online' : 'Offline'}
            className={`w-2 h-2 rounded-full ${device.online ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-rose-500'}`}
          />
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              title="Atualizar estado"
              className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 cursor-pointer disabled:animate-spin"
            >
              <AppIcon name="refresh" size={13} />
            </button>
          )}
        </div>
      </header>
      {children}
    </section>
  )
}

export const bool = (v: unknown) => v === true
export const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
