'use client'

import React, { createContext, useContext, useEffect, useState } from 'react'

interface ScrollContextType {
  isScrolledDown: boolean
  isAtTop: boolean
}

const ScrollContext = createContext<ScrollContextType>({
  isScrolledDown: false,
  isAtTop: true,
})

export function ScrollProvider({ children }: { children: React.ReactNode }) {
  const [isScrolledDown, setIsScrolledDown] = useState(false)
  const [isAtTop, setIsAtTop] = useState(true)

  useEffect(() => {
    let lastScrollY = 0
    let accumulatedDown = 0
    let accumulatedUp = 0
    let ticking = false

    const handleScroll = (event: Event) => {
      const target = event.currentTarget as HTMLElement | Window
      const currentScrollY =
        target instanceof HTMLElement
          ? target.scrollTop
          : window.scrollY || document.documentElement.scrollTop

      if (!ticking) {
        window.requestAnimationFrame(() => {
          const diff = currentScrollY - lastScrollY

          if (currentScrollY <= 25) {
            setIsAtTop(true)
            setIsScrolledDown(false)
            accumulatedDown = 0
            accumulatedUp = 0
          } else {
            setIsAtTop(false)

            if (diff > 0) {
              // Rolando para baixo: acumula intenção contínua
              accumulatedDown += diff
              accumulatedUp = 0
              if (accumulatedDown > 50 && currentScrollY > 70) {
                setIsScrolledDown(true)
              }
            } else if (diff < 0) {
              // Rolando para cima: acumula intenção contínua
              accumulatedUp += Math.abs(diff)
              accumulatedDown = 0
              if (accumulatedUp > 35) {
                setIsScrolledDown(false)
              }
            }
          }

          lastScrollY = Math.max(0, currentScrollY)
          ticking = false
        })
        ticking = true
      }
    }

    const mainContainer = document.getElementById('main-scroll-container')
    if (mainContainer) {
      mainContainer.addEventListener('scroll', handleScroll, { passive: true })
    }
    window.addEventListener('scroll', handleScroll, { passive: true })

    return () => {
      if (mainContainer) {
        mainContainer.removeEventListener('scroll', handleScroll)
      }
      window.removeEventListener('scroll', handleScroll)
    }
  }, [])

  return (
    <ScrollContext.Provider value={{ isScrolledDown, isAtTop }}>
      {children}
    </ScrollContext.Provider>
  )
}

export function useScroll() {
  return useContext(ScrollContext)
}
