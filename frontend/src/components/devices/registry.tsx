'use client'
/**
 * Registro de cards por tipo de driver. Para um driver novo, adicione o card aqui;
 * sem card dedicado, o GenericCapabilityCard monta os controles a partir do catálogo.
 */
import type { DeviceInstance, DriverInfo } from '@/types/devices'
import type { ComponentType } from 'react'
import GenericCapabilityCard from './GenericCapabilityCard'
import LgTvCard from './LgTvCard'
import LgWasherCard from './LgWasherCard'
import TuyaCameraCard from './TuyaCameraCard'
import TuyaLightCard from './TuyaLightCard'

export type DeviceCardProps = { device: DeviceInstance; driver: DriverInfo }

export const deviceCards: Record<string, ComponentType<DeviceCardProps>> = {
  'tuya-light': TuyaLightCard,
  'tuya-camera': TuyaCameraCard,
  'lg-webos': LgTvCard,
  'lg-thinq': LgWasherCard,
}

export function cardFor(driverType: string): ComponentType<DeviceCardProps> {
  return deviceCards[driverType] ?? GenericCapabilityCard
}

/** Card do dispositivo com fallback para driver desconhecido (removido do backend). */
export function DeviceCard({ device, drivers }: { device: DeviceInstance; drivers: Record<string, DriverInfo> }) {
  const driver = drivers[device.driverType]
  if (!driver) {
    return (
      <section className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3.5 text-xs text-zinc-400">
        <p className="font-bold text-zinc-200">{device.name}</p>
        <p>Driver “{device.driverType}” não está carregado no backend.</p>
      </section>
    )
  }
  const Card = deviceCards[device.driverType] ?? GenericCapabilityCard
  return <Card device={device} driver={driver} />
}
