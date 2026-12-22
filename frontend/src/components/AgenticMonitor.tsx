'use client'
/**
 * IA agêntica: piloto automático, modo de decisão, raciocínio em tempo real, diretrizes,
 * tarefas agendadas e relatórios (diário e periódico).
 */
import { showToast } from '@/components/NotificationCenter'
import AppIcon from '@/components/ui/AppIcon'
import { apiUrl } from '@/config/api'
import { realtimeClient } from '@/services/realtimeClient'
import type { AgenticStatus, AgentMode, CustomInstruction, ReportAgentConfig, ScheduledTask, ThoughtLog } from '@/types/agentic'
import { apiJson } from '@/utils/authFetch'
import { useCallback, useEffect, useState } from 'react'
import AiDataRecommendation from './AiDataRecommendation'
import { Switch } from './devices/controls'

const MODES: Array<{ id: AgentMode; label: string; desc: string; icon: string }> = [
  { id: 'balanced', label: 'Equilibrado', desc: 'Observa e registra; luzes de presença seguem o padrão.', icon: 'scale' },
  { id: 'eco', label: 'Econômico', desc: 'Apaga luzes sem presença há muito tempo.', icon: 'leaf' },
  { id: 'security', label: 'Segurança', desc: 'Presença dispara alerta de emergência (Telegram/WhatsApp).', icon: 'security' },
  { id: 'performance', label: 'Conforto', desc: 'Prioriza resposta rápida, sem economia automática.', icon: 'rocket' },
]

const SEVERITY_DOT: Record<ThoughtLog['severity'], string> = {
  info: 'bg-cyan-400',
  action: 'bg-emerald-400',
  warning: 'bg-amber-400',
  critical: 'bg-rose-500',
}

interface DailyReport {
  id: string
  date: string
  timestamp: string
  fullFormattedText: string
}

const card = 'rounded-lg border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-2.5'
const title = 'flex items-center gap-2 text-sm font-bold text-zinc-100'
const post = (body?: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body ?? {}) })

function Instructions() {
  const [items, setItems] = useState<CustomInstruction[]>([])
  const [text, setText] = useState('')
  const load = useCallback(() => apiJson<{ instructions: CustomInstruction[] }>(apiUrl('/api/agentic/instructions')).then(r => setItems(r.instructions)), [])
  useEffect(() => {
    void load().catch(() => undefined)
  }, [load])
  const add = async () => {
    if (!text.trim()) return
    await apiJson(apiUrl('/api/agentic/instructions'), post({ text: text.trim() }))
    setText('')
    void load()
  }
  const toggle = async (i: CustomInstruction) => {
    await apiJson(apiUrl(`/api/agentic/instructions/${i.id}`), { method: 'PATCH', body: JSON.stringify({ enabled: !i.enabled }) })
    void load()
  }
  const remove = async (i: CustomInstruction) => {
    await apiJson(apiUrl(`/api/agentic/instructions/${i.id}`), { method: 'DELETE' })
    void load()
  }
  return (
    <section className={card}>
      <p className={title}>
        <AppIcon name="clipboard" size={15} className="text-cyan-400" /> Diretrizes para a IA
      </p>
      <p className="text-[11px] text-zinc-500">Regras que o assistente sempre segue (ex: “Nunca ligue a TV depois da meia-noite”).</p>
      <form
        className="flex gap-1.5"
        onSubmit={e => {
          e.preventDefault()
          void add()
        }}
      >
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Nova diretriz" className="flex-1 px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-cyan-600" />
        <button type="submit" disabled={!text.trim()} className="px-2.5 rounded-md bg-cyan-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-40">
          Adicionar
        </button>
      </form>
      <ul className="space-y-1">
        {items.map(i => (
          <li key={i.id} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-950/60 border border-zinc-800">
            <Switch checked={i.enabled} onChange={() => toggle(i)} label="Ativar diretriz" />
            <span className={`flex-1 text-xs ${i.enabled ? 'text-zinc-200' : 'text-zinc-500 line-through'}`}>{i.text}</span>
            <button type="button" onClick={() => remove(i)} className="text-zinc-500 hover:text-rose-400 cursor-pointer" aria-label="Remover diretriz">
              <AppIcon name="trash" size={13} />
            </button>
          </li>
        ))}
        {items.length === 0 && <li className="text-[11px] text-zinc-600">Nenhuma diretriz.</li>}
      </ul>
    </section>
  )
}

function Tasks() {
  const [tasks, setTasks] = useState<ScheduledTask[]>([])
  const load = useCallback(() => apiJson<{ tasks: ScheduledTask[] }>(apiUrl('/api/agentic/tasks')).then(r => setTasks(r.tasks)), [])
  useEffect(() => {
    void load().catch(() => undefined)
    const t = setInterval(() => void load().catch(() => undefined), 5000)
    return () => clearInterval(t)
  }, [load])
  const pending = tasks.filter(t => t.status === 'pending')
  if (tasks.length === 0) return null
  return (
    <section className={card}>
      <p className={title}>
        <AppIcon name="timer" size={15} className="text-cyan-400" /> Tarefas agendadas
      </p>
      <ul className="space-y-1">
        {tasks.slice(0, 8).map(t => (
          <li key={t.id} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-950/60 border border-zinc-800 text-xs">
            <span className="flex-1 text-zinc-200 truncate">{t.actionCommand}</span>
            {t.status === 'pending' ? (
              <>
                <span className="font-mono text-amber-300">{t.remainingSeconds ?? 0}s</span>
                <button type="button" title="Executar agora" onClick={() => apiJson(apiUrl(`/api/agentic/tasks/${t.id}/execute`), post()).then(load)} className="text-zinc-400 hover:text-emerald-400 cursor-pointer">
                  <AppIcon name="play" size={13} />
                </button>
                <button type="button" title="Cancelar" onClick={() => apiJson(apiUrl(`/api/agentic/tasks/${t.id}`), { method: 'DELETE' }).then(load)} className="text-zinc-400 hover:text-rose-400 cursor-pointer">
                  <AppIcon name="close" size={13} />
                </button>
              </>
            ) : (
              <span className="text-[10px] text-zinc-500">{t.status === 'completed' ? 'executada' : 'cancelada'}</span>
            )}
          </li>
        ))}
      </ul>
      {pending.length === 0 && <p className="text-[11px] text-zinc-600">Nenhuma tarefa pendente.</p>}
    </section>
  )
}

function Reports() {
  const [cfg, setCfg] = useState<ReportAgentConfig | null>(null)
  const [daily, setDaily] = useState<DailyReport | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  useEffect(() => {
    apiJson<ReportAgentConfig>(apiUrl('/api/agentic/report-agent')).then(setCfg).catch(() => undefined)
    apiJson<{ report: DailyReport | null }>(apiUrl('/api/agentic/reports/daily/latest')).then(r => setDaily(r.report)).catch(() => undefined)
  }, [])
  const update = async (patch: Partial<ReportAgentConfig>) => setCfg(await apiJson<ReportAgentConfig>(apiUrl('/api/agentic/report-agent'), post(patch)))
  const sendNow = async () => {
    setBusy('send')
    const r = await apiJson<{ success: boolean; message: string }>(apiUrl('/api/agentic/report-trigger'), post()).catch(e => ({ success: false, message: (e as Error).message }))
    showToast(r.message, r.success ? 'success' : 'error')
    setBusy(null)
  }
  const generate = async (sendNotifications: boolean) => {
    setBusy(sendNotifications ? 'daily-send' : 'daily')
    try {
      const r = await apiJson<{ report: DailyReport }>(apiUrl('/api/agentic/reports/daily/generate'), post({ sendNotifications }))
      setDaily(r.report)
      if (sendNotifications) showToast('Relatório diário enviado', 'success')
    } catch (e) {
      showToast('Falha ao gerar relatório', 'error', (e as Error).message)
    } finally {
      setBusy(null)
    }
  }
  return (
    <section className={card}>
      <p className={title}>
        <AppIcon name="file" size={15} className="text-cyan-400" /> Relatórios
      </p>
      {cfg && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
          <Switch checked={cfg.enabled} onChange={v => update({ enabled: v })} label="Relatório periódico" />
          <span>Relatório periódico a cada</span>
          <select value={cfg.intervalSeconds} onChange={e => update({ intervalSeconds: Number(e.target.value) })} className="px-2 py-1 rounded-md bg-zinc-950 border border-zinc-800 text-xs">
            {[1800, 3600, 7200, 14400, 43200, 86400].map(s => (
              <option key={s} value={s}>
                {s < 3600 ? `${s / 60} min` : `${s / 3600} h`}
              </option>
            ))}
          </select>
          <button type="button" onClick={sendNow} disabled={busy === 'send'} className="px-2.5 py-1 rounded-md border border-zinc-700 text-xs hover:border-cyan-600 cursor-pointer disabled:opacity-50">
            Enviar agora
          </button>
          <span className="text-[10px] text-zinc-500 w-full">
            {cfg.totalReportsSent} enviado(s){cfg.lastSentTimestamp ? ` · último ${new Date(cfg.lastSentTimestamp).toLocaleString('pt-BR')}` : ''}
          </span>
        </div>
      )}
      <div className="flex gap-1.5">
        <button type="button" onClick={() => generate(false)} disabled={busy !== null} className="px-2.5 py-1.5 rounded-md border border-zinc-700 text-xs text-zinc-200 hover:border-cyan-600 cursor-pointer disabled:opacity-50">
          {busy === 'daily' ? 'Gerando…' : 'Gerar relatório do dia'}
        </button>
        <button type="button" onClick={() => generate(true)} disabled={busy !== null} className="px-2.5 py-1.5 rounded-md border border-zinc-700 text-xs text-zinc-200 hover:border-cyan-600 cursor-pointer disabled:opacity-50">
          Gerar e enviar no Telegram
        </button>
      </div>
      {daily && (
        <pre className="text-[11px] text-zinc-300 whitespace-pre-wrap font-sans bg-zinc-950/60 border border-zinc-800 rounded-lg p-2.5">
          {daily.date} · {daily.timestamp}
          {'\n'}
          {daily.fullFormattedText.replace(/\*/g, '')}
        </pre>
      )}
      <p className="text-[10px] text-zinc-600">O relatório diário é gerado e enviado automaticamente às 20:00.</p>
    </section>
  )
}

export default function AgenticMonitor() {
  const [status, setStatus] = useState<AgenticStatus | null>(null)
  const [thoughts, setThoughts] = useState<ThoughtLog[]>([])

  useEffect(() => {
    apiJson<AgenticStatus>(apiUrl('/api/agentic/status'))
      .then(s => {
        setStatus(s)
        setThoughts(s.thoughtLogs)
      })
      .catch(e => showToast('Não foi possível carregar a IA agêntica', 'error', (e as Error).message))
    return realtimeClient.on('thought', t => setThoughts(list => [t as ThoughtLog, ...list.filter(x => x.id !== (t as ThoughtLog).id)].slice(0, 50)))
  }, [])

  const setMode = async (mode: AgentMode) => setStatus(await apiJson<AgenticStatus>(apiUrl('/api/agentic/mode'), post({ mode })))
  const toggle = async (enabled: boolean) => setStatus(await apiJson<AgenticStatus>(apiUrl('/api/agentic/autopilot'), post({ enabled })))

  return (
    <div className="grid gap-3 xl:grid-cols-2 items-start">
      <div className="space-y-3">
        <section className={card}>
          <div className="flex items-center justify-between">
            <p className={title}>
              <AppIcon name="agentic" size={15} className="text-cyan-400" /> Piloto automático
            </p>
            {status && <Switch checked={status.autopilotEnabled} onChange={toggle} label="Piloto automático" />}
          </div>
          {status && (
            <p className="text-[11px] text-zinc-500">
              {status.totalActionsTaken} ação(ões) autônoma(s)
              {status.lastPresenceAt ? ` · última presença ${new Date(status.lastPresenceAt).toLocaleTimeString('pt-BR')}` : ''}
            </p>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            {MODES.map(m => (
              <button
                key={m.id}
                type="button"
                disabled={!status}
                onClick={() => setMode(m.id)}
                className={`p-2.5 rounded-lg border text-left cursor-pointer ${
                  status?.activeMode === m.id ? 'border-cyan-500 bg-zinc-800' : 'border-zinc-800 bg-zinc-950 hover:border-zinc-600'
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-100">
                  <AppIcon name={m.icon} size={13} className="text-cyan-400" /> {m.label}
                </span>
                <span className="block text-[10px] text-zinc-500 mt-0.5">{m.desc}</span>
              </button>
            ))}
          </div>
        </section>
        <AiDataRecommendation />
        <Instructions />
        <Tasks />
        <Reports />
      </div>

      <section className={`${card} xl:sticky xl:top-3`}>
        <p className={title}>
          <AppIcon name="brain" size={15} className="text-cyan-400" /> Raciocínio da IA
        </p>
        <ul className="space-y-2 max-h-[70vh] overflow-y-auto">
          {thoughts.map(t => (
            <li key={t.id} className="flex gap-2.5">
              <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${SEVERITY_DOT[t.severity]}`} />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-100">
                  {t.title} <span className="font-mono font-normal text-[10px] text-zinc-500">{new Date(t.timestamp).toLocaleTimeString('pt-BR')}</span>
                </p>
                <p className="text-[11px] text-zinc-400 break-words">{t.reasoning}</p>
                {t.actionTaken && <p className="text-[10px] text-emerald-400/90">→ {t.actionTaken}</p>}
              </div>
            </li>
          ))}
          {thoughts.length === 0 && <li className="text-[11px] text-zinc-600">Nada registrado ainda. Envie um comando ou aguarde eventos.</li>}
        </ul>
      </section>
    </div>
  )
}
