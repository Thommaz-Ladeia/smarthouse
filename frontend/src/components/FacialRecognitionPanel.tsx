'use client'
/**
 * Reconhecimento facial: cadastro de pessoas (foto enviada ou frame ao vivo), identificação
 * e análise de segurança da cena — tudo pelo servidor MCP de visão (Gemini).
 */
import { showToast } from '@/components/NotificationCenter'
import AppIcon from '@/components/ui/AppIcon'
import { apiUrl } from '@/config/api'
import { apiJson } from '@/utils/authFetch'
import { clearRegisteredPersonsCache } from '@/utils/faceTracker'
import { useCallback, useEffect, useState } from 'react'

interface Person {
  name: string
  role?: string
  registeredAt?: string
  photoBase64?: string
}

type VisionResult = Record<string, unknown> & { success?: boolean; message?: string; error?: string }

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

async function liveFrame(): Promise<string | null> {
  try {
    const r = await apiJson<{ success: boolean; imageBase64?: string }>(apiUrl('/api/vision/capture-frame'), { method: 'POST', body: '{}' })
    return r.imageBase64 ?? null
  } catch {
    return null
  }
}

/** Mostra o JSON da visão de forma legível (campos simples primeiro). */
function ResultView({ result }: { result: VisionResult }) {
  const entries = Object.entries(result).filter(([k]) => k !== 'success')
  return (
    <dl className="text-[11px] space-y-1 bg-zinc-950/60 border border-zinc-800 rounded-lg p-2.5">
      {entries.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[110px_1fr] gap-2">
          <dt className="text-zinc-500 truncate">{k}</dt>
          <dd className="text-zinc-200 break-words">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function FacialRecognitionPanel() {
  const [persons, setPersons] = useState<Person[]>([])
  const [name, setName] = useState('')
  const [role, setRole] = useState('morador')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [result, setResult] = useState<{ title: string; data: VisionResult } | null>(null)

  const load = useCallback(async () => {
    const r = await apiJson<VisionResult & { persons?: Person[] }>(apiUrl('/api/vision/persons?photos=1')).catch(() => ({ persons: [] }) as { persons: Person[] })
    setPersons(Array.isArray(r.persons) ? r.persons : [])
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    void load()
  }, [load])

  const register = async (source: 'file' | 'live') => {
    if (!name.trim()) return showToast('Informe o nome da pessoa', 'warning')
    setBusy('register')
    try {
      const imageBase64 = source === 'file' && file ? await fileToDataUrl(file) : await liveFrame()
      if (!imageBase64) throw new Error(source === 'live' ? 'Nenhum frame ao vivo: abra o vídeo de uma câmera primeiro.' : 'Escolha uma foto.')
      const r = await apiJson<VisionResult>(apiUrl('/api/vision/register'), { method: 'POST', body: JSON.stringify({ name: name.trim(), role, imageBase64 }) })
      showToast(r.success === false ? String(r.message || r.error || 'Falha no cadastro') : `${name.trim()} cadastrado(a)`, r.success === false ? 'error' : 'success')
      if (r.success !== false) {
        setName('')
        setFile(null)
        clearRegisteredPersonsCache()
        void load()
      }
    } catch (e) {
      showToast('Falha no cadastro', 'error', (e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const remove = async (p: Person) => {
    if (!window.confirm(`Remover ${p.name} do reconhecimento facial?`)) return
    await apiJson(apiUrl(`/api/vision/persons/${encodeURIComponent(p.name)}`), { method: 'DELETE' }).catch(() => undefined)
    clearRegisteredPersonsCache()
    void load()
  }

  const runVision = async (kind: 'identify' | 'analyze' | 'detect', title: string) => {
    setBusy(kind)
    setResult(null)
    try {
      const data = await apiJson<VisionResult>(apiUrl(`/api/vision/${kind}`), { method: 'POST', body: '{}' })
      setResult({ title, data })
      if (data.success === false) showToast(String(data.message || data.error || 'A visão não respondeu'), 'error')
    } catch (e) {
      showToast('Falha na visão computacional', 'error', (e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const input = 'px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-cyan-600'
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3">
      <p className="flex items-center gap-2 text-sm font-bold text-zinc-100">
        <AppIcon name="user" size={15} className="text-cyan-400" /> Reconhecimento facial
      </p>

      <div className="grid grid-cols-3 gap-1.5">
        <button type="button" disabled={busy !== null} onClick={() => runVision('identify', 'Identificação')} className="px-2 py-1.5 rounded-lg border border-zinc-700 text-[11px] text-zinc-200 hover:border-cyan-600 cursor-pointer disabled:opacity-50">
          {busy === 'identify' ? 'Identificando…' : 'Quem está na câmera?'}
        </button>
        <button type="button" disabled={busy !== null} onClick={() => runVision('analyze', 'Análise de segurança')} className="px-2 py-1.5 rounded-lg border border-zinc-700 text-[11px] text-zinc-200 hover:border-cyan-600 cursor-pointer disabled:opacity-50">
          {busy === 'analyze' ? 'Analisando…' : 'Analisar cena'}
        </button>
        <button type="button" disabled={busy !== null} onClick={() => runVision('detect', 'Rostos detectados')} className="px-2 py-1.5 rounded-lg border border-zinc-700 text-[11px] text-zinc-200 hover:border-cyan-600 cursor-pointer disabled:opacity-50">
          {busy === 'detect' ? 'Detectando…' : 'Contar rostos'}
        </button>
      </div>
      <p className="text-[10px] text-zinc-500">Usa o frame mais recente de uma câmera com vídeo aberto. Requer GEMINI_API_KEY no backend.</p>
      {result && (
        <div className="space-y-1">
          <p className="text-[11px] font-semibold text-zinc-300">{result.title}</p>
          <ResultView result={result.data} />
        </div>
      )}

      <div className="space-y-1.5 pt-2 border-t border-zinc-800">
        <p className="text-[11px] font-semibold text-zinc-300">Cadastrar pessoa</p>
        <div className="grid grid-cols-[1fr_110px] gap-1.5">
          <input className={input} placeholder="Nome" value={name} onChange={e => setName(e.target.value)} />
          <select className={input} value={role} onChange={e => setRole(e.target.value)}>
            <option value="morador">Morador</option>
            <option value="visitante">Visitante frequente</option>
            <option value="funcionario">Funcionário</option>
          </select>
        </div>
        <input type="file" accept="image/jpeg,image/png" onChange={e => setFile(e.target.files?.[0] ?? null)} className="block w-full text-[11px] text-zinc-400 file:mr-2 file:px-2 file:py-1 file:rounded file:border-0 file:bg-zinc-800 file:text-zinc-200" />
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" disabled={!file || busy !== null} onClick={() => register('file')} className="px-2 py-1.5 rounded-lg bg-cyan-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-40">
            Cadastrar com a foto
          </button>
          <button type="button" disabled={busy !== null} onClick={() => register('live')} className="px-2 py-1.5 rounded-lg border border-zinc-700 text-[11px] text-zinc-200 hover:border-cyan-600 cursor-pointer disabled:opacity-40">
            Usar frame da câmera
          </button>
        </div>
      </div>

      <ul className="space-y-1">
        {persons.map(p => (
          <li key={p.name} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-950/60 border border-zinc-800">
            {p.photoBase64 ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.photoBase64} alt={p.name} className="w-7 h-7 rounded-full object-cover" />
            ) : (
              <AppIcon name="user" size={16} className="text-zinc-500" />
            )}
            <span className="flex-1 text-xs text-zinc-200">
              {p.name} <span className="text-[10px] text-zinc-500">{p.role}</span>
            </span>
            <button type="button" onClick={() => remove(p)} className="text-zinc-500 hover:text-rose-400 cursor-pointer" aria-label={`Remover ${p.name}`}>
              <AppIcon name="trash" size={13} />
            </button>
          </li>
        ))}
        {persons.length === 0 && <li className="text-[11px] text-zinc-600">Ninguém cadastrado.</li>}
      </ul>
    </section>
  )
}
