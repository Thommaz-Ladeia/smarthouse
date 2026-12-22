'use client'
/**
 * Controles rápidos: um bloco por dispositivo com liga/desliga direto (quando o driver tem)
 * e o card completo em um modal. Inclui a caixa de instrução para a IA.
 */
import { categoryIcon, Switch } from '@/components/devices/controls'
import { useCapability } from '@/components/devices/useCapability'
import QuickControlsModal from '@/components/QuickControlsModal'
import AppIcon from '@/components/ui/AppIcon'
import { useDrivers } from '@/hooks/useDrivers'
import { useRealtimeState } from '@/hooks/useRealtimeState'
import type { DeviceInstance, DriverInfo } from '@/types/devices'
import Link from 'next/link'
import { useState } from 'react'
import QuickAgentInstruction from './QuickAgentInstruction'

/** Resumo de uma linha do estado, independente do driver. */
export function summarizeState(d: DeviceInstance): string {
  const s = d.state
  const parts: string[] = []
  if (typeof s.isOn === 'boolean') parts.push(s.isOn ? 'Ligado' : 'Desligado')
  if (typeof s.powerOn === 'boolean') parts.push(s.powerOn ? 'Ligada' : 'Desligada')
  if (typeof s.brightness === 'number' && s.isOn) parts.push(`${s.brightness}%`)
  if (typeof s.volume === 'number' && s.powerOn) parts.push(`vol ${s.volume}`)
  if (typeof s.currentStep === 'string') parts.push(s.currentStep)
  if (typeof s.remainTimeMinutes === 'number' && s.remainTimeMinutes > 0) parts.push(`${s.remainTimeMinutes} min`)
  if (s.privacyMode === true) parts.push('privacidade')
  return parts.join(' · ') || (d.online ? 'Online' : 'Offline')
}

function powerOf(d: DeviceInstance, driver?: DriverInfo): { on: boolean; toggle: (run: (cap: string, input?: Record<string, unknown>) => unknown) => void } | null {
  const caps = new Set(driver?.capabilities.map(c => c.capability))
  if (caps.has('set_power')) return { on: d.state.isOn === true, toggle: run => run('set_power', { isOn: d.state.isOn !== true }) }
  if (caps.has('power_on') && caps.has('power_off')) {
    const on = d.state.powerOn === true
    return { on, toggle: run => run(on ? 'power_off' : 'power_on') }
  }
  if (caps.has('power')) {
    const on = d.state.runState !== undefined ? d.state.runState !== 'POWER_OFF' : d.state.powerOn === true
    return { on, toggle: run => run('power', { on: !on }) }
  }
  return null
}

function QuickTile({ device, driver, onOpen }: { device: DeviceInstance; driver?: DriverInfo; onOpen: () => void }) {
  const { run, busy } = useCapability(device)
  const power = powerOf(device, driver)
  return (
    <div className={`rounded-lg border p-3 flex flex-col gap-2 transition-colors ${power?.on ? 'border-cyan-700/60 bg-cyan-950/20' : 'border-zinc-800 bg-zinc-900/70'}`}>
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={onOpen} className="flex items-center gap-2 min-w-0 text-left cursor-pointer group">
          <AppIcon name={categoryIcon(driver?.category)} size={18} className={power?.on ? 'text-cyan-300' : 'text-zinc-500'} />
          <span className="min-w-0">
            <span className="block text-xs font-bold text-zinc-100 truncate group-hover:text-cyan-300">{device.name}</span>
            <span className="block text-[10px] text-zinc-500 truncate">{device.room || driver?.label}</span>
          </span>
        </button>
        {power && <Switch checked={power.on} disabled={busy !== null} onChange={() => power.toggle(run)} label={`Ligar/desligar ${device.name}`} />}
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] text-zinc-400 truncate">{summarizeState(device)}</span>
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${device.online ? 'bg-emerald-400' : 'bg-rose-500'}`} />
      </div>
    </div>
  )
}

export default function QuickControls() {
  const { devices, loading } = useRealtimeState()
  const { byType } = useDrivers()
  const [open, setOpen] = useState<string | null>(null)
  const list = Object.values(devices).sort((a, b) => (a.room ?? '').localeCompare(b.room ?? '') || a.name.localeCompare(b.name))
  const opened = open ? devices[open] : null

  const suggestions = [
    list.some(d => byType[d.driverType]?.category === 'light') && 'Apague todas as luzes',
    list.length > 0 && 'Como está a casa agora?',
    'Envie um relatório no Telegram',
  ].filter(Boolean) as string[]

  return (
    <div className="space-y-4">
      <QuickAgentInstruction suggestions={suggestions} />
      {loading ? (
        <p className="text-xs text-zinc-500">Carregando dispositivos…</p>
      ) : list.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-700 p-6 text-center text-xs text-zinc-400">
          Nenhum dispositivo ainda.{' '}
          <Link href="/dispositivos" className="text-cyan-400 hover:underline">
            Cadastrar dispositivos
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5">
          {list.map(d => (
            <QuickTile key={d.id} device={d} driver={byType[d.driverType]} onOpen={() => setOpen(d.id)} />
          ))}
        </div>
      )}
      {opened && <QuickControlsModal device={opened} drivers={byType} onClose={() => setOpen(null)} />}
    </div>
  )
}
