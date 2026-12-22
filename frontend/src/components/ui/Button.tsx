'use client'

import React, { forwardRef } from 'react'

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'danger'
  | 'danger-subtle'
  | 'success'
  | 'success-subtle'
  | 'outline'
  | 'ghost'
  | 'purple'

export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg'

export type Buttonrounded = 'none' | 'sm' | 'md' | 'lg' | 'xl' | 'full'

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /**
   * Estilo visual / paleta de cores padrão do sistema
   * @default 'primary'
   */
  variant?: ButtonVariant
  /**
   * Tamanho do botão (padding e tamanho de fonte)
   * @default 'sm'
   */
  size?: ButtonSize
  /**
   * Grau de arredondamento das bordas
   * @default 'full'
   */
  rounded?: Buttonrounded
  /**
   * Exibe estado de carregamento com spinner
   * @default false
   */
  isLoading?: boolean
  /**
   * Texto opcional exibido durante o carregamento
   */
  loadingText?: string
  /**
   * Ícone ou elemento exibido à esquerda do texto
   */
  leftIcon?: React.ReactNode
  /**
   * Ícone ou elemento exibido à direita do texto
   */
  rightIcon?: React.ReactNode
}

/**
 * Mapa de variantes com as cores padrão do sistema IoT.
 * Você pode adicionar novas cores ou modificar as classes aqui se quiser!
 */
export const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  // Azul característico do app (Ações principais / Confirmar / Salvar)
  primary:
    'bg-blue-500 hover:bg-blue-700 active:bg-blue-800 text-white shadow-sm shadow-blue-500/30 border border-blue-500/50',

  // Cinza escuro neutro com borda sutil (Ações secundárias / Filtros)
  secondary:
    'bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-800 text-zinc-200 border border-zinc-700 shadow-sm',

  // Vermelho vibrante (Ações destrutivas / Limpar / Deletar)
  danger:
    'bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white shadow-sm shadow-rose-900/30 border border-rose-500/50',

  // Vermelho translúcido suave com borda de destaque
  'danger-subtle':
    'bg-rose-950/60 hover:bg-rose-900/80 active:bg-rose-950 border border-rose-500/40 text-rose-300',

  // Verde vibrante (Sucesso / Conectar / Ativar)
  success:
    'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white shadow-sm shadow-emerald-900/30 border border-emerald-500/50',

  // Verde translúcido suave com borda
  'success-subtle':
    'bg-emerald-950/60 hover:bg-emerald-900/80 active:bg-emerald-950 border border-emerald-500/40 text-emerald-300',

  // Roxo translúcido (Deduplicação / IA / Otimizações)
  purple:
    'bg-purple-950/60 hover:bg-purple-900/80 active:bg-purple-950 border border-purple-500/40 text-purple-300',

  // Apenas contorno (Bordas zinc com fundo transparente)
  outline:
    'bg-transparent hover:bg-zinc-800/80 active:bg-zinc-800 text-zinc-200 border border-zinc-700',

  // Botão limpo sem fundo (para menus de ícones ou links sutis)
  ghost:
    'bg-transparent hover:bg-zinc-800/60 active:bg-zinc-800 text-zinc-400 hover:text-zinc-100 border border-transparent',
}

/**
 * Tamanhos do botão (padding horizontal/vertical, tamanho de fonte e gap)
 */
export const BUTTON_SIZES: Record<ButtonSize, string> = {
  xs: 'px-2 py-1 text-[11px] gap-1 font-semibold',
  sm: 'px-3 py-1.5 text-xs gap-1.5 font-bold',
  md: 'px-4 py-2 text-sm gap-2 font-bold',
  lg: 'px-5 py-2.5 text-base gap-2.5 font-bold',
}

/**
 * Arredondamento do botão
 */
export const BUTTON_rounded: Record<Buttonrounded, string> = {
  none: 'rounded-lg-none',
  sm: 'rounded-lg',
  md: 'rounded-lg',
  lg: 'rounded-lg', // Padrão adotado no redesign móvel moderno
  xl: 'rounded-lg',
  full: 'rounded-lg',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    children,
    variant = 'primary',
    size = 'sm',
    rounded = 'full',
    isLoading = false,
    loadingText,
    leftIcon,
    rightIcon,
    disabled = false,
    className = '',
    type = 'button',
    ...rest
  },
  ref,
) {
  const isDisabled = disabled || isLoading

  const baseStyles =
    'inline-flex items-center justify-center font-mono select-none transition-all duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70'

  const variantStyle = BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.primary
  const sizeStyle = BUTTON_SIZES[size] || BUTTON_SIZES.sm
  const roundedStyle = BUTTON_rounded[rounded] || BUTTON_rounded.full

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      className={`${baseStyles} ${sizeStyle} ${roundedStyle} ${variantStyle} ${className}`.trim()}
      {...rest}
    >
      {isLoading ? (
        <>
          <svg
            className="animate-spin h-3.5 w-3.5 shrink-0 text-current"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
          {loadingText ? <span>{loadingText}</span> : children}
        </>
      ) : (
        <>
          {leftIcon && <span className="shrink-0">{leftIcon}</span>}
          {children && <span>{children}</span>}
          {rightIcon && <span className="shrink-0">{rightIcon}</span>}
        </>
      )}
    </button>
  )
})

Button.displayName = 'Button'

export default Button
