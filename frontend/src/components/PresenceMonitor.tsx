'use client'
/**
 * Monitor de presença no navegador: roda detecção de rostos/pessoas (TensorFlow.js) sobre o
 * frame mais recente da câmera ou sobre a webcam deste computador. Ao detectar alguém, avisa o
 * backend (POST /api/events/presence, no máximo a cada 30 s), o que aciona luzes e o modo segurança.
 */
import AppIcon from '@/components/ui/AppIcon'
import { apiUrl } from '@/config/api'
import type { DeviceInstance } from '@/types/devices'
import { authFetch } from '@/utils/authFetch'
import { detectFacesInElement, reportPresence, type DetectedFaceBox } from '@/utils/faceTracker'
import { useEffect, useRef, useState } from 'react'
import { Switch } from './devices/controls'

const INTERVAL_MS = 2500

export default function PresenceMonitor({ cameras }: { cameras: DeviceInstance[] }) {
  const [enabled, setEnabled] = useState(false)
  const [source, setSource] = useState<string>('webcam')
  const [boxes, setBoxes] = useState<DetectedFaceBox[]>([])
  const [status, setStatus] = useState('Desligado')
  const [lastReport, setLastReport] = useState<string | null>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let stream: MediaStream | null = null
    let objectUrl: string | null = null
    const isWebcam = source === 'webcam'

    const start = async () => {
      if (isWebcam) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640 }, audio: false })
          if (videoRef.current) {
            videoRef.current.srcObject = stream
            await videoRef.current.play()
          }
          setStatus('Observando a webcam…')
        } catch {
          setStatus('Sem permissão para usar a webcam.')
          return
        }
      } else {
        setStatus('Observando a câmera…')
      }
    }

    const tick = async () => {
      if (cancelled) return
      let el: HTMLImageElement | HTMLVideoElement | null = null
      if (isWebcam) el = videoRef.current
      else {
        // frame via fetch autenticado → blob local (canvas não fica "contaminado" por CORS)
        const res = await authFetch(apiUrl(`/api/vision/capture-frame?deviceId=${encodeURIComponent(source)}&t=${Date.now()}`)).catch(() => null)
        if (!res || !res.ok) {
          setStatus('Sem frame: abra o vídeo ao vivo desta câmera.')
          setBoxes([])
          return
        }
        const url = URL.createObjectURL(await res.blob())
        if (objectUrl) URL.revokeObjectURL(objectUrl)
        objectUrl = url
        const img = imgRef.current
        if (!img) return
        await new Promise<void>(resolve => {
          img.onload = () => resolve()
          img.onerror = () => resolve()
          img.src = url
        })
        el = img
        setStatus('Observando a câmera…')
      }
      if (!el || cancelled) return
      const found = await detectFacesInElement(el)
      if (cancelled) return
      setBoxes(found)
      if (found.some(b => b.category === 'face' || b.category === 'person')) {
        const sent = await reportPresence(isWebcam ? undefined : source)
        if (sent) setLastReport(new Date().toLocaleTimeString('pt-BR'))
      }
    }

    void start().then(() => {
      void tick()
    })
    const timer = setInterval(() => void tick(), INTERVAL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
      stream?.getTracks().forEach(t => t.stop())
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      setBoxes([])
      setStatus('Desligado')
    }
  }, [enabled, source])

  const people = boxes.filter(b => b.category === 'face' || b.category === 'person').length
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-bold text-zinc-100">
          <AppIcon name="radar" size={15} className="text-cyan-400" /> Monitor de presença
        </p>
        <Switch checked={enabled} onChange={setEnabled} label="Ativar monitor de presença" />
      </div>
      <div className="flex items-center gap-2 text-xs text-zinc-400">
        <span>Fonte</span>
        <select value={source} onChange={e => setSource(e.target.value)} className="flex-1 px-2 py-1 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-200">
          <option value="webcam">Webcam deste computador</option>
          {cameras.map(c => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className={`relative aspect-video rounded-lg overflow-hidden bg-black border border-zinc-800 ${enabled ? '' : 'hidden'}`}>
        <video ref={videoRef} muted playsInline className={`w-full h-full object-contain ${source === 'webcam' ? '' : 'hidden'}`} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={imgRef} alt="Frame analisado" className={`w-full h-full object-contain ${source === 'webcam' ? 'hidden' : ''}`} />
        {boxes.map(b => (
          <div
            key={b.id}
            className={`absolute border-2 rounded ${b.category === 'object' ? 'border-amber-400/70' : 'border-cyan-400'}`}
            style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.width}%`, height: `${b.height}%` }}
          >
            <span className="absolute -top-4 left-0 text-[9px] font-bold px-1 rounded bg-black/70 text-cyan-200 whitespace-nowrap">
              {b.label} {b.confidence}%
            </span>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-zinc-500">
        {status}
        {enabled && ` · ${people} pessoa(s) na imagem`}
        {lastReport && ` · presença enviada às ${lastReport}`}
      </p>
    </section>
  )
}
