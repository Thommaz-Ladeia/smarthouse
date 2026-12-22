'use client'

import { useEffect, useRef } from 'react'

interface Star {
  x: number
  y: number
  originX: number
  originY: number
  vx: number
  vy: number
  size: number
  alpha: number
  baseAlpha: number
  twinkleSpeed: number
  twinklePhase: number
  depth: number
}

export default function ParticleBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animationFrameId: number
    let stars: Star[] = []

    // Estado do cursor do mouse
    const mouse = {
      x: -3000,
      y: -3000,
      targetX: -3000,
      targetY: -3000,
      radius: 140,
      active: false,
    }

    const resize = () => {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
      initStars()
    }

    const initStars = () => {
      stars = []
      const density = 0.00018
      const count = Math.min(260, Math.max(100, Math.floor(canvas.width * canvas.height * density)))

      for (let i = 0; i < count; i++) {
        const x = Math.random() * canvas.width
        const y = Math.random() * canvas.height
        const depth = Math.random() * 0.7 + 0.3 // 0.3 a 1.0
        const size = Math.random() < 0.75 ? Math.random() * 0.9 + 0.6 : Math.random() * 1.6 + 0.9
        const baseAlpha = Math.random() * 0.45 + 0.25

        stars.push({
          x,
          y,
          originX: x,
          originY: y,
          vx: 0,
          vy: 0,
          size: size * depth,
          alpha: baseAlpha,
          baseAlpha,
          twinkleSpeed: Math.random() * 0.025 + 0.008,
          twinklePhase: Math.random() * Math.PI * 2,
          depth,
        })
      }
    }

    const handleMouseMove = (e: MouseEvent) => {
      mouse.targetX = e.clientX
      mouse.targetY = e.clientY
      mouse.active = true
    }

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        mouse.targetX = e.touches[0].clientX
        mouse.targetY = e.touches[0].clientY
        mouse.active = true
      }
    }

    const handleMouseLeave = () => {
      mouse.active = false
      mouse.targetX = -3000
      mouse.targetY = -3000
    }

    const updatePhysics = () => {
      // Suavização do movimento do mouse
      if (mouse.x === -3000) {
        mouse.x = mouse.targetX
        mouse.y = mouse.targetY
      } else {
        mouse.x += (mouse.targetX - mouse.x) * 0.15
        mouse.y += (mouse.targetY - mouse.y) * 0.15
      }

      for (let i = 0; i < stars.length; i++) {
        const star = stars[i]

        // Cintilação suave sem blur
        star.twinklePhase += star.twinkleSpeed
        star.alpha = Math.max(
          0.15,
          Math.min(0.85, star.baseAlpha + Math.sin(star.twinklePhase) * 0.25),
        )

        // Interação física simples com o mouse
        const dx = mouse.x - star.x
        const dy = mouse.y - star.y
        const dist = Math.sqrt(dx * dx + dy * dy)

        if (dist < mouse.radius && mouse.active) {
          const force = (mouse.radius - dist) / mouse.radius
          const angle = Math.atan2(dy, dx)
          star.vx -= Math.cos(angle) * force * 2.2 * star.depth
          star.vy -= Math.sin(angle) * force * 2.2 * star.depth
        }

        // Força elástica para a posição de origem
        const homeDx = star.originX - star.x
        const homeDy = star.originY - star.y
        star.vx += homeDx * 0.04
        star.vy += homeDy * 0.04

        // Amortecimento
        star.vx *= 0.88
        star.vy *= 0.88

        star.x += star.vx
        star.y += star.vy
      }
    }

    const render = () => {
      // Fundo com Gradiente Ultra Escuro (Leve matiz azul quase preto no centro esmaecendo para Preto Puro)
      const grad = ctx.createRadialGradient(
        canvas.width * 0.5,
        canvas.height * 0.42,
        40,
        canvas.width * 0.5,
        canvas.height * 0.5,
        Math.max(canvas.width, canvas.height) * 0.8
      );
      grad.addColorStop(0, '#040915'); // Azul escuro ultra profundo (quase preto)
      grad.addColorStop(0.35, '#02050c'); // Transição ultra escura
      grad.addColorStop(0.65, '#010206'); // Praticamente preto
      grad.addColorStop(1, '#000000'); // Preto absoluto
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Renderização limpa e nítida dos pontinhos de estrelas
      for (let i = 0; i < stars.length; i++) {
        const star = stars[i]
        ctx.save()
        ctx.globalAlpha = star.alpha
        ctx.fillStyle = '#ffffff'

        ctx.beginPath()
        ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
    }

    const animate = () => {
      updatePhysics()
      render()
      animationFrameId = requestAnimationFrame(animate)
    }

    window.addEventListener('resize', resize)
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('touchmove', handleTouchMove)
    window.addEventListener('mouseleave', handleMouseLeave)

    resize()
    animationFrameId = requestAnimationFrame(animate)

    return () => {
      window.removeEventListener('resize', resize)
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('touchmove', handleTouchMove)
      window.removeEventListener('mouseleave', handleMouseLeave)
      cancelAnimationFrame(animationFrameId)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full pointer-events-none z-0 bg-[#020617]"
    />
  )
}
