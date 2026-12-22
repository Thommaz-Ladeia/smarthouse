'use client'
import { listDrivers } from '@/services/devicesApi'
import type { DriverInfo } from '@/types/devices'
import { useEffect, useState } from 'react'

let cache: DriverInfo[] | null = null

/** Drivers carregados no backend (com catálogo de capacidades e configSchema). */
export function useDrivers(): { drivers: DriverInfo[]; byType: Record<string, DriverInfo>; error: string | null } {
  const [drivers, setDrivers] = useState<DriverInfo[]>(cache ?? [])
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    listDrivers()
      .then(d => {
        cache = d
        setDrivers(d)
      })
      .catch(e => setError((e as Error).message))
  }, [])
  return { drivers, byType: Object.fromEntries(drivers.map(d => [d.type, d])), error }
}
