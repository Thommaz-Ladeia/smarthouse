'use client'
/** Diagnóstico da IA sobre a casa (GET /api/agentic/recommendation) com ações sugeridas executáveis. */
import { showToast } from '@/components/NotificationCenter'
import AppIcon from '@/components/ui/AppIcon'
import { apiUrl } from '@/config/api'
import type { AiActionItem, AiRecommendation } from '@/types/agentic'
import type { CapabilityResult } from '@/types/devices'
import { apiJson } from '@/utils/authFetch'
import { useCallback, useEffect, useState } from 'react'

const SEVERITY: Record<AiRecommendation['severity'], { label: string; cls: string }> = {
  optimal: { label: 'Tudo certo', cls: 'text-emerald-300 border-emerald-800 bg-emerald-950/40' },
  info: { label: 'Informação', cls: 'text-cyan-300 border-cyan-800 bg-cyan-950/40' },
  action: { label: 'Ação sugerida', cls: 'text-cyan-300 border-cyan-800 bg-cyan-950/40' },
  warning: { label: 'Atenção', cls: 'text-amber-300 border-amber-800 bg-amber-950/40' },
  critical: { label: 'Crítico', cls: 'text-rose-300 border-rose-800 bg-rose-950/40' },
}

export default function AiDataRecommendation() {
  const [rec, setRec] = useState<AiRecommendation | null>(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState<string | null>(null)

  const load = useCallback(async (force = false) => {
    setLoading(true)
    try {
      setRec(await apiJson<AiRecommendation>(apiUrl(force ? '/api/agentic/recommendation/refresh' : '/api/agentic/recommendation'), force ? { method: 'POST' } : {}))
    } catch (e) {
      showToast('Não foi possível obter o diagnóstico', 'error', (e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    void load()
  }, [load])

  const act = async (a: AiActionItem) => {
    setRunning(a.id)
    try {
      const r = await apiJson<CapabilityResult>(apiUrl('/api/agentic/actuate'), { method: 'POST', body: JSON.stringify({ tool: a.tool, args: a.args }) })
      showToast(r.message, r.success ? 'success' : 'error')
      if (r.success) setRec(cur => (cur ? { ...cur, actions: cur.actions.filter(x => x.id !== a.id) } : cur))
    } catch (e) {
      showToast('Falha ao executar', 'error', (e as Error).message)
    } finally {
      setRunning(null)
    }
  }

  const sev = rec ? SEVERITY[rec.severity] : null
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-sm font-bold text-zinc-100">
          <AppIcon name="sparkles" size={15} className="text-cyan-400" /> Diagnóstico da IA
        </p>
        <button type="button" onClick={() => load(true)} disabled={loading} title="Gerar novo diagnóstico" className="p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer disabled:animate-spin">
          <AppIcon name="refresh" size={14} />
        </button>
      </div>
      {loading && !rec ? (
        <p className="text-xs text-zinc-500">Analisando a casa…</p>
      ) : rec && sev ? (
        <>
          <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border ${sev.cls}`}>{sev.label}</span>
          <p className="text-sm text-zinc-200">{rec.analysis}</p>
          <p className="text-xs text-zinc-400">💡 {rec.suggestion}</p>
          {rec.actions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {rec.actions.map(a => (
                <button
                  key={a.id}
                  type="button"
                  disabled={running === a.id}
                  onClick={() => act(a)}
                  className="px-2.5 py-1.5 rounded-lg border border-zinc-700 bg-zinc-950 text-[11px] text-zinc-200 hover:border-cyan-600 cursor-pointer disabled:opacity-50"
                >
                  {a.icon} {a.label}
                </button>
              ))}
            </div>
          )}
          <p className="text-[10px] text-zinc-600">Atualizado {new Date(rec.timestamp).toLocaleTimeString('pt-BR')}</p>
        </>
      ) : (
        <p className="text-xs text-zinc-500">Sem diagnóstico.</p>
      )}
    </section>
  )
}
