'use client'
/**
 * Assistente de IA: chat por texto ou voz (Web Speech API) com POST /api/chat.
 * Mostra as ferramentas que a IA executou e lê a resposta em voz alta (opcional).
 */
import AppIcon from '@/components/ui/AppIcon'
import { apiUrl } from '@/config/api'
import { speakSmoothVoice } from '@/services/voiceService'
import type { ChatResponse, ChatToolCall } from '@/types/agentic'
import { apiJson } from '@/utils/authFetch'
import { useEffect, useRef, useState } from 'react'

interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
  toolCalls?: ChatToolCall[]
  error?: boolean
}

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  start: () => void
  stop: () => void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
}

const STORAGE_KEY = 'smartfrank_chat'
const SUGGESTIONS = ['Quais dispositivos estão ligados?', 'Apague todas as luzes', 'Como está a câmera da sala?', 'Gere o relatório do dia']

function getRecognition(): SpeechRecognitionLike | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
  return Ctor ? new Ctor() : null
}

export default function VoiceAssistant({ compact = false }: { compact?: boolean }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [listening, setListening] = useState(false)
  const [speak, setSpeak] = useState(false)
  const [voiceSupported, setVoiceSupported] = useState(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]') as Message[]
       
      if (Array.isArray(saved)) setMessages(saved.slice(-30))
    } catch {
      // conversa salva inválida: começa vazia
    }
    setVoiceSupported(getRecognition() !== null)
    setSpeak(localStorage.getItem('smartfrank_tts') === '1')
  }, [])

  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-30)))
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  const send = async (content: string) => {
    const message = content.trim()
    if (!message || sending) return
    const history = messages.filter(m => !m.error).slice(-10).map(m => ({ role: m.role, text: m.text }))
    setMessages(m => [...m, { id: `u-${Date.now()}`, role: 'user', text: message }])
    setText('')
    setSending(true)
    try {
      const r = await apiJson<ChatResponse>(apiUrl('/api/chat'), { method: 'POST', body: JSON.stringify({ message, history }) })
      setMessages(m => [...m, { id: `a-${Date.now()}`, role: 'assistant', text: r.reply, toolCalls: r.toolCalls }])
      if (speak) void speakSmoothVoice(r.reply)
    } catch (e) {
      setMessages(m => [...m, { id: `e-${Date.now()}`, role: 'assistant', text: `Não consegui falar com o servidor: ${(e as Error).message}`, error: true }])
    } finally {
      setSending(false)
    }
  }

  const toggleListening = () => {
    if (listening) {
      recognitionRef.current?.stop()
      return
    }
    const rec = getRecognition()
    if (!rec) return
    recognitionRef.current = rec
    rec.lang = 'pt-BR'
    rec.interimResults = true
    rec.continuous = false
    let finalText = ''
    rec.onresult = e => {
      let interim = ''
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) finalText += r[0].transcript
        else interim += r[0].transcript
      }
      setText(finalText || interim)
    }
    rec.onerror = () => setListening(false)
    rec.onend = () => {
      setListening(false)
      if (finalText.trim()) void send(finalText)
    }
    setListening(true)
    rec.start()
  }

  const toggleSpeak = () => {
    const next = !speak
    setSpeak(next)
    localStorage.setItem('smartfrank_tts', next ? '1' : '0')
    if (!next && typeof window !== 'undefined') window.speechSynthesis?.cancel()
  }

  return (
    <section className={`flex flex-col rounded-lg border border-zinc-800 bg-zinc-900/70 ${compact ? 'h-[420px]' : 'h-[calc(100vh-170px)] min-h-[460px]'}`}>
      <header className="flex items-center justify-between px-3.5 py-2.5 border-b border-zinc-800">
        <p className="flex items-center gap-2 text-sm font-bold text-zinc-100">
          <AppIcon name="brain" size={16} className="text-cyan-400" /> Assistente smartfrank
        </p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleSpeak}
            title={speak ? 'Resposta falada ativada' : 'Ativar resposta falada'}
            className={`p-1.5 rounded-md cursor-pointer ${speak ? 'text-cyan-300' : 'text-zinc-500 hover:text-zinc-200'}`}
          >
            <AppIcon name={speak ? 'volume' : 'mute'} size={15} />
          </button>
          {messages.length > 0 && (
            <button type="button" onClick={() => setMessages([])} title="Limpar conversa" className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-200 cursor-pointer">
              <AppIcon name="eraser" size={15} />
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center gap-3">
            <p className="text-sm text-zinc-300">Peça algo para a sua casa.</p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {SUGGESTIONS.map(s => (
                <button key={s} type="button" onClick={() => send(s)} className="px-2.5 py-1 rounded-full border border-zinc-800 text-[11px] text-zinc-400 hover:text-zinc-100 hover:border-zinc-600 cursor-pointer">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map(m => (
          <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] rounded-lg px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                m.role === 'user' ? 'bg-cyan-700 text-white' : m.error ? 'bg-rose-950/60 border border-rose-800 text-rose-200' : 'bg-zinc-800 text-zinc-100'
              }`}
            >
              {m.text}
              {m.toolCalls && m.toolCalls.length > 0 && (
                <ul className="mt-2 pt-2 border-t border-white/10 space-y-0.5">
                  {m.toolCalls.map((t, i) => (
                    <li key={i} className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400" title={t.result.message}>
                      <AppIcon name={t.result.success ? 'checkCircle' : 'warning'} size={11} className={t.result.success ? 'text-emerald-400' : 'text-amber-400'} />
                      {t.name}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}
        {sending && (
          <div className="flex justify-start">
            <div className="rounded-lg px-3 py-2 bg-zinc-800 text-zinc-400 text-sm animate-pulse">Pensando…</div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={e => {
          e.preventDefault()
          void send(text)
        }}
        className="flex items-center gap-1.5 p-2.5 border-t border-zinc-800"
      >
        {voiceSupported && (
          <button
            type="button"
            onClick={toggleListening}
            title={listening ? 'Parar de ouvir' : 'Falar'}
            className={`p-2.5 rounded-lg border cursor-pointer ${listening ? 'bg-rose-600 border-rose-500 text-white animate-pulse' : 'border-zinc-800 text-zinc-300 hover:border-zinc-600'}`}
          >
            <AppIcon name="voice" size={16} />
          </button>
        )}
        <input
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder={listening ? 'Ouvindo…' : 'Digite um comando ou pergunta'}
          className="flex-1 px-3 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-cyan-600"
        />
        <button type="submit" disabled={sending || !text.trim()} className="p-2.5 rounded-lg bg-cyan-600 text-white cursor-pointer disabled:opacity-40" aria-label="Enviar">
          <AppIcon name="send" size={16} />
        </button>
      </form>
    </section>
  )
}
