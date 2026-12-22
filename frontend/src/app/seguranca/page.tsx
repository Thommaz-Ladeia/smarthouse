'use client'
import { DeviceCard } from '@/components/devices/registry'
import FacialRecognitionPanel from '@/components/FacialRecognitionPanel'
import PresenceMonitor from '@/components/PresenceMonitor'
import { useDrivers } from '@/hooks/useDrivers'
import { useRealtimeState } from '@/hooks/useRealtimeState'
import Link from 'next/link'

export default function SegurancaPage() {
  const { devices, loading } = useRealtimeState()
  const { byType } = useDrivers()
  const cameras = Object.values(devices).filter(d => byType[d.driverType]?.category === 'camera')

  return (
    <div className="p-3 sm:p-6 grid gap-3 xl:grid-cols-[minmax(0,1fr)_380px] items-start">
      <div className="space-y-3">
        {loading ? (
          <p className="text-xs text-zinc-500">Carregando câmeras…</p>
        ) : cameras.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-700 p-8 text-center text-xs text-zinc-400">
            Nenhuma câmera cadastrada.{' '}
            <Link href="/dispositivos" className="text-cyan-400 hover:underline">
              Adicionar câmera
            </Link>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2 items-start">
            {cameras.map(cam => (
              <DeviceCard key={cam.id} device={cam} drivers={byType} />
            ))}
          </div>
        )}
      </div>
      <div className="space-y-3">
        <PresenceMonitor cameras={cameras} />
        <FacialRecognitionPanel />
      </div>
    </div>
  )
}
