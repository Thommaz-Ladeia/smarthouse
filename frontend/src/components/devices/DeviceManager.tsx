'use client'
/** Lista de dispositivos com filtros por categoria, cadastro, edição de nome/cômodo e remoção. */
import { showToast } from '@/components/NotificationCenter'
import AppIcon from '@/components/ui/AppIcon'
import { useDrivers } from '@/hooks/useDrivers'
import { useRealtimeState } from '@/hooks/useRealtimeState'
import { removeDevice, updateDevice } from '@/services/devicesApi'
import type { DeviceInstance } from '@/types/devices'
import { useState } from 'react'
import AddDeviceModal from './AddDeviceModal'
import IntegrationSettings from './IntegrationSettings'
import { categoryIcon } from './controls'
import { DeviceCard } from './registry'

const CATEGORY_LABEL: Record<string, string> = { light: 'Luzes', camera: 'Câmeras', tv: 'TVs', appliance: 'Eletrodomésticos', switch: 'Tomadas' }

function DeviceActions({ device, onChanged }: { device: DeviceInstance; onChanged: () => void }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(device.name)
  const [room, setRoom] = useState(device.room ?? '')

  const save = async () => {
    try {
      await updateDevice(device.id, { name: name.trim(), room: room.trim() || undefined })
      setEditing(false)
      onChanged()
    } catch (e) {
      showToast('Não foi possível salvar', 'error', (e as Error).message)
    }
  }
  const remove = async () => {
    if (!window.confirm(`Remover ${device.name}?`)) return
    try {
      await removeDevice(device.id)
      showToast(`${device.name} removido`, 'success')
      onChanged()
    } catch (e) {
      showToast('Não foi possível remover', 'error', (e as Error).message)
    }
  }

  if (editing) {
    return (
      <div className="flex flex-wrap items-center gap-1.5 px-1 pb-1">
        <input value={name} onChange={e => setName(e.target.value)} className="flex-1 min-w-24 px-2 py-1 rounded-md bg-zinc-950 border border-zinc-800 text-xs" aria-label="Nome" />
        <input value={room} onChange={e => setRoom(e.target.value)} placeholder="cômodo" className="w-24 px-2 py-1 rounded-md bg-zinc-950 border border-zinc-800 text-xs" aria-label="Cômodo" />
        <button type="button" onClick={save} disabled={!name.trim()} className="px-2 py-1 rounded-md bg-cyan-600 text-white text-xs cursor-pointer disabled:opacity-50">
          Salvar
        </button>
        <button type="button" onClick={() => setEditing(false)} className="px-2 py-1 rounded-md text-zinc-400 text-xs cursor-pointer">
          Cancelar
        </button>
      </div>
    )
  }
  return (
    <div className="flex justify-end gap-1 px-1 pb-1 text-[10px]">
      <span className="mr-auto font-mono text-zinc-600 truncate" title="id usado pela IA">
        {device.id}
      </span>
      <button type="button" onClick={() => setEditing(true)} className="flex items-center gap-1 text-zinc-500 hover:text-zinc-200 cursor-pointer">
        <AppIcon name="edit" size={11} /> Editar
      </button>
      <button type="button" onClick={remove} className="flex items-center gap-1 text-zinc-500 hover:text-rose-400 cursor-pointer">
        <AppIcon name="trash" size={11} /> Remover
      </button>
    </div>
  )
}

export default function DeviceManager() {
  const { devices, loading, error, reload, connectionStatus } = useRealtimeState()
  const { drivers, byType, error: driversError } = useDrivers()
  const [filter, setFilter] = useState<string>('all')
  const [adding, setAdding] = useState(false)

  const list = Object.values(devices).sort((a, b) => (a.room ?? '').localeCompare(b.room ?? '') || a.name.localeCompare(b.name))
  const categories = Array.from(new Set(list.map(d => byType[d.driverType]?.category).filter(Boolean))) as string[]
  const visible = filter === 'all' ? list : list.filter(d => byType[d.driverType]?.category === filter)
  const online = list.filter(d => d.online).length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 mr-auto text-xs text-zinc-400">
          <span className="font-bold text-zinc-100 text-sm">{list.length} dispositivo(s)</span>
          <span>· {online} online</span>
          {connectionStatus !== 'connected' && <span className="text-amber-400">· tempo real {connectionStatus === 'connecting' ? 'conectando' : 'desconectado'}</span>}
        </div>
        <button
          type="button"
          onClick={() => setAdding(true)}
          disabled={drivers.length === 0}
          className="px-3 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <AppIcon name="plus" size={14} /> Adicionar dispositivo
        </button>
      </div>

      {categories.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {['all', ...categories].map(c => (
            <button
              key={c}
              type="button"
              onClick={() => setFilter(c)}
              className={`px-2.5 py-1 rounded-full border text-[11px] flex items-center gap-1.5 cursor-pointer ${
                filter === c ? 'border-cyan-500 bg-zinc-800 text-cyan-200' : 'border-zinc-800 text-zinc-400 hover:border-zinc-600'
              }`}
            >
              {c !== 'all' && <AppIcon name={categoryIcon(c)} size={12} />}
              {c === 'all' ? 'Todos' : (CATEGORY_LABEL[c] ?? c)}
            </button>
          ))}
        </div>
      )}

      <IntegrationSettings driverTypes={drivers.map(d => d.type)} />

      {(error || driversError) && <p className="text-xs text-rose-300">Erro ao carregar: {error || driversError}</p>}
      {loading ? (
        <p className="text-xs text-zinc-500">Carregando dispositivos…</p>
      ) : list.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-700 p-8 text-center space-y-2">
          <AppIcon name="devices" size={28} className="mx-auto text-zinc-600" />
          <p className="text-sm text-zinc-300">Nenhum dispositivo cadastrado.</p>
          <p className="text-xs text-zinc-500">Adicione lâmpadas, câmeras, TVs ou qualquer dispositivo com driver no smartfrank.</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3 items-start">
          {visible.map(d => (
            <div key={d.id} className="space-y-1">
              <DeviceCard device={d} drivers={byType} />
              <DeviceActions device={d} onChanged={reload} />
            </div>
          ))}
        </div>
      )}

      {adding && (
        <AddDeviceModal
          drivers={drivers}
          existing={list}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false)
            void reload()
          }}
        />
      )}
    </div>
  )
}
