'use client'

import { useEffect, useState } from 'react'

/**
 * Hook para monitorar se a aba/janela do navegador está ativa e visível.
 * Usado para pausar automaticamente streams de vídeo (HLS / MJPEG) e requisições
 * de polling contínuas quando o usuário minimiza ou sai da aba, evitando consumo
 * desnecessário de Egress (tráfego de saída) no Railway.
 */
export function usePageVisibility(): boolean {
  const [isVisible, setIsVisible] = useState<boolean>(() => {
    if (typeof document !== 'undefined') {
      return document.visibilityState === 'visible'
    }
    return true
  })

  useEffect(() => {
    if (typeof document === 'undefined') return

    const handleVisibilityChange = () => {
      setIsVisible(document.visibilityState === 'visible')
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  return isVisible
}
