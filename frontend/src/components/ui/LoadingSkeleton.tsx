'use client'

import React from 'react'

interface LoadingSkeletonProps {
  height?: string
  title?: string
  description?: string
  className?: string
}

export default function LoadingSkeleton({
  height = 'h-64',
  title = 'Carregando módulo...',
  description,
  className = '',
}: LoadingSkeletonProps) {
  return (
    <div
      className={`w-full ${height} rounded-2xl bg-zinc-900/60 border border-zinc-800/80 backdrop-blur-sm p-6 flex flex-col items-center justify-center gap-3 relative overflow-hidden ${className}`}
    >
      {/* Shimmer Effect */}
      <div className="absolute inset-0 -translate-x-full animate-[shimmer_2s_infinite] bg-gradient-to-r from-transparent via-zinc-800/20 to-transparent" />

      {/* Spinner/Pulse Indicator */}
      <div className="relative flex items-center justify-center w-12 h-12 rounded-xl bg-zinc-800/80 border border-zinc-700/50 shadow-inner">
        <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>

      <div className="flex flex-col items-center text-center gap-1">
        <span className="text-xs font-semibold text-zinc-300 font-mono tracking-wide">{title}</span>
        {description && <span className="text-[11px] text-zinc-500 max-w-xs">{description}</span>}
      </div>
    </div>
  )
}
