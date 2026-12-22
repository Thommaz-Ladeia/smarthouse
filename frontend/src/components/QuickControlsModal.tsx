'use client'
/** Modal com o card completo de um dispositivo (aberto a partir dos controles rápidos). */
import AppIcon from '@/components/ui/AppIcon'
import { DeviceCard } from '@/components/devices/registry'
import type { DeviceInstance, DriverInfo } from '@/types/devices'
import { useEffect } from 'react'

export default function QuickControlsModal({
  device,
  drivers,
  onClose,
}: {
  device: DeviceInstance
  drivers: Record<string, DriverInfo>
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={device.name} className="relative w-full max-w-md max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className="absolute -top-1 -right-1 z-10 p-1.5 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white cursor-pointer"
        >
          <AppIcon name="close" size={14} />
        </button>
        <DeviceCard device={device} drivers={drivers} />
      </div>
    </div>
  )
}
