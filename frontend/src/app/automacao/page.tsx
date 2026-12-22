'use client'
// Página provisória: substituída pelo painel completo de automação.
import { useRealtimeState } from '@/hooks/useRealtimeState'

export default function AutomacaoPage() {
  const { devices, loading, error } = useRealtimeState()
  const list = Object.values(devices)
  return (
    <div className="p-6 text-sm text-zinc-300">
      {loading ? 'Carregando dispositivos…' : error ? `Erro: ${error}` : `${list.length} dispositivo(s) cadastrado(s).`}
    </div>
  )
}
