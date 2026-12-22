'use client'
import { showToast } from '@/components/NotificationCenter'
import { refreshDevice, runCapability } from '@/services/devicesApi'
import type { CapabilityResult, DeviceInstance } from '@/types/devices'
import { useCallback, useState } from 'react'

/**
 * Aciona capacidades de um dispositivo mostrando o resultado em toast.
 * `busy` guarda o nome da capacidade em execução (para desabilitar o botão certo).
 */
export function useCapability(device: DeviceInstance) {
  const [busy, setBusy] = useState<string | null>(null)

  const run = useCallback(
    async (cap: string, input: Record<string, unknown> = {}, opts: { silent?: boolean } = {}): Promise<CapabilityResult> => {
      setBusy(cap)
      const r = await runCapability(device.id, cap, input)
      setBusy(null)
      if (!opts.silent || !r.success) showToast(r.message || (r.success ? 'Comando enviado.' : 'Falha no comando.'), r.success ? 'success' : 'error')
      return r
    },
    [device.id]
  )

  const refresh = useCallback(async () => {
    setBusy('__refresh')
    try {
      const d = await refreshDevice(device.id)
      const err = (d as DeviceInstance & { error?: string }).error
      if (err) showToast(`Não foi possível atualizar ${device.name}`, 'error', err)
    } catch (e) {
      showToast(`Não foi possível atualizar ${device.name}`, 'error', (e as Error).message)
    } finally {
      setBusy(null)
    }
  }, [device.id, device.name])

  return { run, refresh, busy }
}
