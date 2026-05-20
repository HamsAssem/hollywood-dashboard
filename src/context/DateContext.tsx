'use client'

import { createContext, useContext, useState, useEffect, ReactNode } from 'react'

function getCairoDate(): string {
  const now = new Date()
  const cairo = new Date(now.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }))
  const y = cairo.getFullYear()
  const m = String(cairo.getMonth() + 1).padStart(2, '0')
  const d = String(cairo.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

type DateMode = 'single' | 'range'

interface DateContextType {
  mode: DateMode
  setMode: (mode: DateMode) => void
  selectedDate: string
  setSelectedDate: (date: string) => void
  startDate: string
  setStartDate: (date: string) => void
  endDate: string
  setEndDate: (date: string) => void
}

const DateContext = createContext<DateContextType>({
  mode: 'single',
  setMode: () => {},
  selectedDate: getCairoDate(),
  setSelectedDate: () => {},
  startDate: getCairoDate(),
  setStartDate: () => {},
  endDate: getCairoDate(),
  setEndDate: () => {},
})

export function DateProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<DateMode>('single')
  const [selectedDate, setSelectedDate] = useState(getCairoDate())
  const [startDate, setStartDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() - 6)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  })
  const [endDate, setEndDate] = useState(getCairoDate())

  useEffect(() => {
    const check = setInterval(() => {
      const now = getCairoDate()
      if (now !== selectedDate && mode === 'single') {
        setSelectedDate(now)
        setEndDate(now)
      }
    }, 60000)
    return () => clearInterval(check)
  }, [selectedDate, mode])

  return (
    <DateContext.Provider
      value={{ mode, setMode, selectedDate, setSelectedDate, startDate, setStartDate, endDate, setEndDate }}
    >
      {children}
    </DateContext.Provider>
  )
}

export function useDate() {
  return useContext(DateContext)
}

export { getCairoDate }
