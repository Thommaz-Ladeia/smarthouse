'use client'
/** Cadastro de dispositivo: escolhe o driver, preenche a configuração (do configSchema) ou importa da descoberta. */
import { showToast } from '@/components/NotificationCenter'
import AppIcon from '@/components/ui/AppIcon'
import { addDevice, discover } from '@/services/devicesApi'
import type { DeviceInstance, DiscoveredDevice, DriverInfo } from '@/types/devices'
import { useMemo, useState } from 'react'
import { fieldKind } from './GenericCapabilityCard'
import { ActionButton, categoryIcon } from './controls'

const input = 'w-full px-2.5 py-2 rounded-md bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-cyan-600'

export default function AddDeviceModal({
  drivers,
  existing,
  onClose,
  onAdded,
}: {
  drivers: DriverInfo[]
  existing: DeviceInstance[]
  onClose: () => void
  onAdded: (d: DeviceInstance) => void
}) {
  const [driverType, setDriverType] = useState(drivers[0]?.type ?? '')
  const driver = useMemo(() => drivers.find(d => d.type === driverType), [drivers, driverType])
  const [name, setName] = useState('')
  const [room, setRoom] = useState('')
  const [config, setConfig] = useState<Record<string, unknown>>({})
  const [saving, setSaving] = useState(false)
  const [discovering, setDiscovering] = useState(false)
  const [found, setFound] = useState<DiscoveredDevice[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const fields = Object.entries(driver?.configSchema.properties ?? {})
  const required = new Set(driver?.configSchema.required ?? [])
  const knownConfigs = new Set(existing.filter(d => d.driverType === driverType).map(d => JSON.stringify(d.config)))

  const pickDriver = (t: string) => {
    setDriverType(t)
    setConfig({})
    setFound(null)
    setError(null)
  }

  const runDiscover = async () => {
    setDiscovering(true)
    setError(null)
    try {
      const r = await discover(driverType)
      setFound(r.discovered)
      if (r.error) setError(r.error)
      else if (r.discovered.length === 0) setError('Nenhum dispositivo encontrado. Confira a configuração da integração.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setDiscovering(false)
    }
  }

  const save = async (body: { name: string; room?: string; config: Record<string, unknown> }) => {
    setSaving(true)
    setError(null)
    try {
      const d = await addDevice({ driverType, name: body.name.trim(), room: body.room?.trim() || undefined, config: body.config })
      showToast(`${d.name} adicionado`, 'success')
      onAdded(d)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const cleanConfig = () =>
    Object.fromEntries(
      Object.entries(config)
        .filter(([, v]) => v !== '' && v !== undefined)
        .map(([k, v]) => [k, fieldKind(driver?.configSchema.properties?.[k] ?? {}) === 'number' || fieldKind(driver?.configSchema.properties?.[k] ?? {}) === 'slider' ? Number(v) : v])
    )

  const missing = !name.trim() || fields.some(([k]) => required.has(k) && !String(config[k] ?? '').trim())

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Adicionar dispositivo"
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-900 p-5 space-y-4 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-zinc-100">Adicionar dispositivo</h2>
          <button type="button" onClick={onClose} className="p-1 text-zinc-400 hover:text-white cursor-pointer" aria-label="Fechar">
            <AppIcon name="close" size={16} />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {drivers.map(d => (
            <button
              key={d.type}
              type="button"
              onClick={() => pickDriver(d.type)}
              className={`p-2 rounded-lg border text-left flex items-center gap-2 cursor-pointer ${
                d.type === driverType ? 'border-cyan-500 bg-zinc-800' : 'border-zinc-800 bg-zinc-950 hover:border-zinc-600'
              }`}
            >
              <AppIcon name={categoryIcon(d.category)} size={14} className="text-cyan-400 shrink-0" />
              <span className="text-[11px] text-zinc-200 truncate">{d.label}</span>
            </button>
          ))}
        </div>

        {driver?.canDiscover && (
          <div className="space-y-2">
            <ActionButton onClick={runDiscover} busy={discovering} className="w-full">
              <AppIcon name="search" size={13} /> Buscar dispositivos {driver.label}
            </ActionButton>
            {found && found.length > 0 && (
              <ul className="space-y-1">
                {found.map(f => {
                  const already = knownConfigs.has(JSON.stringify(f.config))
                  return (
                    <li key={f.externalId} className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800">
                      <span className="text-xs text-zinc-200 truncate">{f.name}</span>
                      <ActionButton onClick={() => save({ name: f.name, config: f.config })} disabled={already || saving} variant={already ? 'default' : 'primary'}>
                        {already ? 'Já adicionado' : 'Adicionar'}
                      </ActionButton>
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="text-[10px] text-zinc-500 text-center">ou preencha manualmente:</p>
          </div>
        )}

        <form
          className="space-y-3"
          onSubmit={e => {
            e.preventDefault()
            if (!missing) void save({ name, room, config: cleanConfig() })
          }}
        >
          <label className="block space-y-1">
            <span className="text-[11px] text-zinc-400">Nome *</span>
            <input className={input} value={name} onChange={e => setName(e.target.value)} placeholder="Ex: Luz da sala" />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-zinc-400">Cômodo</span>
            <input className={input} value={room} onChange={e => setRoom(e.target.value)} placeholder="Ex: sala" />
          </label>
          {fields.map(([k, p]) => (
            <label key={k} className="block space-y-1">
              <span className="text-[11px] text-zinc-400">
                {p.description || k}
                {required.has(k) ? ' *' : ''}
              </span>
              <input
                className={input}
                type={fieldKind(p) === 'number' || fieldKind(p) === 'slider' ? 'number' : 'text'}
                value={String(config[k] ?? '')}
                onChange={e => setConfig(c => ({ ...c, [k]: e.target.value }))}
                placeholder={k}
              />
            </label>
          ))}
          {error && <p className="text-xs text-rose-300">{error}</p>}
          <button
            type="submit"
            disabled={missing || saving}
            className="w-full py-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? 'Salvando…' : 'Adicionar dispositivo'}
          </button>
        </form>
      </div>
    </div>
  )
}
