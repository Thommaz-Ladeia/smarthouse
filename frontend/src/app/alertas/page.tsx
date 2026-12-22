'use client'
import EmergencyAlertSettings from '@/components/EmergencyAlertSettings'
import { showToast } from '@/components/NotificationCenter'
import AppIcon from '@/components/ui/AppIcon'
import { apiUrl, resolveMediaUrl } from '@/config/api'
import { useRealtimeState } from '@/hooks/useRealtimeState'
import { realtimeClient } from '@/services/realtimeClient'
import type { AlertRecord } from '@/types/devices'
import { apiJson, withToken } from '@/utils/authFetch'
import { useCallback, useEffect, useMemo, useState } from 'react'

const LEVELS: Array<{ id: 'all' | AlertRecord['level']; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'critical', label: 'Críticos' },
  { id: 'warning', label: 'Avisos' },
  { id: 'info', label: 'Informativos' },
]
const LEVEL_STYLE: Record<AlertRecord['level'], string> = {
  critical: 'border-rose-800/70 bg-rose-950/30',
  warning: 'border-amber-800/60 bg-amber-950/20',
  info: 'border-zinc-800 bg-zinc-900/70',
}
const LEVEL_ICON: Record<AlertRecord['level'], string> = { critical: 'siren', warning: 'warning', info: 'info' }

export default function AlertasPage() {
  const { devices } = useRealtimeState()
  const [alerts, setAlerts] = useState<AlertRecord[]>([])
  const [level, setLevel] = useState<(typeof LEVELS)[number]['id']>('all')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      setAlerts((await apiJson<{ alerts: AlertRecord[] }>(apiUrl('/api/alerts?limit=200'))).alerts)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
     
    void load().catch(() => undefined)
    return realtimeClient.on('alert', a => setAlerts(list => [a as AlertRecord, ...list.filter(x => x.id !== (a as AlertRecord).id)]))
  }, [load])

  const clear = async () => {
    if (!window.confirm('Apagar todo o histórico de alertas?')) return
    await apiJson(apiUrl('/api/alerts'), { method: 'DELETE' })
    setAlerts([])
    showToast('Histórico de alertas apagado', 'success')
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return alerts.filter(a => (level === 'all' || a.level === level) && (!q || `${a.title} ${a.message}`.toLowerCase().includes(q)))
  }, [alerts, level, query])

  const counts = { critical: 0, warning: 0, info: 0 } as Record<AlertRecord['level'], number>
  for (const a of alerts) counts[a.level]++

  return (
    <div className="p-3 sm:p-6 grid gap-3 xl:grid-cols-[minmax(0,1fr)_400px] items-start">
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {(['critical', 'warning', 'info'] as const).map(l => (
            <div key={l} className={`rounded-lg border p-3 ${LEVEL_STYLE[l]}`}>
              <p className="text-xl font-black text-zinc-100">{counts[l]}</p>
              <p className="text-[11px] text-zinc-400">{LEVELS.find(x => x.id === l)?.label}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-zinc-800 overflow-hidden">
            {LEVELS.map(l => (
              <button key={l.id} type="button" onClick={() => setLevel(l.id)} className={`px-2.5 py-1.5 text-[11px] cursor-pointer ${level === l.id ? 'bg-cyan-700 text-white' : 'text-zinc-400 hover:text-zinc-100'}`}>
                {l.label}
              </button>
            ))}
          </div>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar" className="flex-1 min-w-32 px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-cyan-600" />
          {alerts.length > 0 && (
            <button type="button" onClick={clear} className="px-2.5 py-1.5 rounded-md border border-zinc-800 text-[11px] text-zinc-400 hover:text-rose-400 cursor-pointer">
              Limpar histórico
            </button>
          )}
        </div>

        {loading ? (
          <p className="text-xs text-zinc-500">Carregando alertas…</p>
        ) : visible.length === 0 ? (
          <p className="text-xs text-zinc-500 py-8 text-center">Nenhum alerta {alerts.length ? 'com esse filtro' : 'registrado ainda'}.</p>
        ) : (
          <ul className="space-y-2">
            {visible.map(a => (
              <li key={a.id} className={`rounded-lg border p-3 flex gap-3 ${LEVEL_STYLE[a.level]}`}>
                <AppIcon name={LEVEL_ICON[a.level]} size={16} className={a.level === 'critical' ? 'text-rose-400' : a.level === 'warning' ? 'text-amber-400' : 'text-cyan-400'} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="text-sm font-bold text-zinc-100">{a.title}</p>
                    <span className="text-[10px] font-mono text-zinc-500">{new Date(a.at).toLocaleString('pt-BR')}</span>
                  </div>
                  <p className="text-xs text-zinc-300 break-words">{a.message}</p>
                  {a.deviceId && <p className="text-[10px] text-zinc-500 mt-0.5">{devices[a.deviceId]?.name ?? a.deviceId}</p>}
                  {a.snapshotUrl && (
                    <a href={withToken(resolveMediaUrl(a.snapshotUrl))} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={withToken(resolveMediaUrl(a.snapshotUrl))} alt="Foto do alerta" className="mt-2 rounded border border-zinc-800 max-h-40" />
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <EmergencyAlertSettings />
    </div>
  )
}
