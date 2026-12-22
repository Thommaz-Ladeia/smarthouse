'use client'
/** Histórico de estados (GET /api/history): escolha dispositivo e métrica; atualiza em tempo real pelo SSE. */
import AppIcon from '@/components/ui/AppIcon'
import { apiUrl } from '@/config/api'
import { useRealtimeState } from '@/hooks/useRealtimeState'
import { realtimeClient } from '@/services/realtimeClient'
import { apiJson } from '@/utils/authFetch'
import { useCallback, useEffect, useMemo, useState } from 'react'

interface HistoryPoint {
  at: string
  deviceId: string
  metric: string
  value: number | string | boolean
}

const HOURS = [1, 6, 24, 72]
const W = 640
const H = 220
const PAD = { l: 36, r: 12, t: 12, b: 24 }

function LineChart({ points, boolean }: { points: Array<{ t: number; v: number }>; boolean: boolean }) {
  if (points.length < 2) return <p className="text-xs text-zinc-500 py-10 text-center">Poucos pontos para desenhar (mínimo 2).</p>
  const t0 = points[0].t
  const t1 = points[points.length - 1].t || t0 + 1
  const vs = points.map(p => p.v)
  const vMin = boolean ? 0 : Math.min(...vs)
  const vMax = boolean ? 1 : Math.max(...vs)
  const span = vMax - vMin || 1
  const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0 || 1)) * (W - PAD.l - PAD.r)
  const y = (v: number) => H - PAD.b - ((v - vMin) / span) * (H - PAD.t - PAD.b)
  // valores booleanos viram degraus
  const path = points
    .map((p, i) => {
      if (i === 0) return `M${x(p.t)},${y(p.v)}`
      return boolean ? `H${x(p.t)}V${y(p.v)}` : `L${x(p.t)},${y(p.v)}`
    })
    .join('')
  const ticks = boolean ? [0, 1] : [vMin, vMin + span / 2, vMax]
  const fmtT = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Gráfico do histórico">
      {ticks.map(v => (
        <g key={v}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="#27272a" strokeDasharray="3 3" />
          <text x={PAD.l - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="#71717a">
            {boolean ? (v ? 'lig.' : 'desl.') : Math.round(v * 10) / 10}
          </text>
        </g>
      ))}
      <path d={path} fill="none" stroke="#22d3ee" strokeWidth="2" strokeLinejoin="round" />
      {points.length <= 60 && points.map((p, i) => <circle key={i} cx={x(p.t)} cy={y(p.v)} r="2.5" fill="#22d3ee" />)}
      <text x={PAD.l} y={H - 6} fontSize="10" fill="#71717a">
        {fmtT(t0)}
      </text>
      <text x={W - PAD.r} y={H - 6} fontSize="10" fill="#71717a" textAnchor="end">
        {fmtT(t1)}
      </text>
    </svg>
  )
}

export default function RealtimeChartPanel() {
  const { devices } = useRealtimeState()
  const [hours, setHours] = useState(24)
  const [points, setPoints] = useState<HistoryPoint[]>([])
  const [deviceId, setDeviceId] = useState('')
  const [metric, setMetric] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const r = await apiJson<{ points: HistoryPoint[] }>(apiUrl(`/api/history?hours=${hours}`))
      setPoints(r.points)
    } finally {
      setLoading(false)
    }
  }, [hours])

  useEffect(() => {
     
    void load().catch(() => undefined)
    return realtimeClient.on('device_state', data => {
      const { deviceId: id, state } = data as { deviceId: string; state: Record<string, unknown> }
      const at = new Date().toISOString()
      const fresh = Object.entries(state)
        .filter(([, v]) => typeof v === 'number' || typeof v === 'boolean')
        .map(([m, v]) => ({ at, deviceId: id, metric: m, value: v as number | boolean }))
      if (fresh.length) setPoints(p => [...p, ...fresh])
    })
  }, [load])

  const series = useMemo(() => {
    const map = new Map<string, Set<string>>()
    for (const p of points) {
      if (typeof p.value !== 'number' && typeof p.value !== 'boolean') continue
      if (!map.has(p.deviceId)) map.set(p.deviceId, new Set())
      map.get(p.deviceId)!.add(p.metric)
    }
    return map
  }, [points])

  const selDevice = deviceId && series.has(deviceId) ? deviceId : (series.keys().next().value ?? '')
  const metrics = Array.from(series.get(selDevice) ?? [])
  const selMetric = metric && metrics.includes(metric) ? metric : (metrics[0] ?? '')
  const data = points
    .filter(p => p.deviceId === selDevice && p.metric === selMetric)
    .map(p => ({ t: Date.parse(p.at), v: typeof p.value === 'boolean' ? Number(p.value) : Number(p.value) }))
    .filter(p => Number.isFinite(p.v))
  const isBool = points.some(p => p.deviceId === selDevice && p.metric === selMetric && typeof p.value === 'boolean')
  const last = data[data.length - 1]

  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex items-center gap-2 text-sm font-bold text-zinc-100 mr-auto">
          <AppIcon name="charts" size={15} className="text-cyan-400" /> Histórico dos dispositivos
        </p>
        <div className="flex rounded-lg border border-zinc-800 overflow-hidden">
          {HOURS.map(h => (
            <button key={h} type="button" onClick={() => setHours(h)} className={`px-2.5 py-1 text-[11px] cursor-pointer ${hours === h ? 'bg-cyan-700 text-white' : 'text-zinc-400 hover:text-zinc-100'}`}>
              {h}h
            </button>
          ))}
        </div>
      </div>
      {loading ? (
        <p className="text-xs text-zinc-500">Carregando histórico…</p>
      ) : series.size === 0 ? (
        <p className="text-xs text-zinc-500 py-8 text-center">Nenhum ponto no período. O histórico registra brilho, volume, liga/desliga etc. conforme os dispositivos mudam.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <select value={selDevice} onChange={e => setDeviceId(e.target.value)} className="px-2 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-200">
              {Array.from(series.keys()).map(id => (
                <option key={id} value={id}>
                  {devices[id]?.name ?? id}
                </option>
              ))}
            </select>
            <select value={selMetric} onChange={e => setMetric(e.target.value)} className="px-2 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-200">
              {metrics.map(m => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            {last && (
              <span className="text-xs text-zinc-400 self-center">
                atual: <b className="text-zinc-100 font-mono">{isBool ? (last.v ? 'ligado' : 'desligado') : last.v}</b> · {data.length} ponto(s)
              </span>
            )}
          </div>
          <LineChart points={data} boolean={isBool} />
        </>
      )}
    </section>
  )
}
