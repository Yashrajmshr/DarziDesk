import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { MeasurementUnit, ShopSettings } from '@/lib/types'
import { useAuth } from './AuthContext'

const UNIT_STORAGE_KEY = 'darzidesk-measurement-unit'

interface SettingsContextValue {
  settings: ShopSettings | null
  isLoading: boolean
  error: string | null
  appName: string
  shopName: string
  unit: MeasurementUnit
  setUnit: (unit: MeasurementUnit) => void
  toggleUnit: () => void
  refetchSettings: () => Promise<void>
}

const SettingsContext = createContext<SettingsContextValue | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { session, isConfigured } = useAuth()
  const queryClient = useQueryClient()

  const [storedUnit, setStoredUnit] = useState<MeasurementUnit | null>(() => {
    if (typeof window === 'undefined') return null
    const stored = window.localStorage.getItem(UNIT_STORAGE_KEY)
    return stored === 'cm' || stored === 'in' ? stored : null
  })

  const { data, isLoading, error } = useQuery({
    queryKey: ['shop_settings'],
    enabled: Boolean(isConfigured && session),
    queryFn: async () => {
      const { data: row, error: fetchError } = await supabase
        .from('shop_settings')
        .select('*')
        .eq('id', 1)
        .single()
      if (fetchError) throw fetchError
      return row as ShopSettings
    },
  })

  const appName = data?.app_name || 'DarziDesk'
  const shopName = data?.shop_name || 'DarziDesk Garments'
  const unit: MeasurementUnit = storedUnit ?? data?.default_unit ?? 'in'

  useEffect(() => {
    document.title = appName
  }, [appName])

  const setUnit = (next: MeasurementUnit) => {
    setStoredUnit(next)
    window.localStorage.setItem(UNIT_STORAGE_KEY, next)
  }

  const toggleUnit = () => setUnit(unit === 'in' ? 'cm' : 'in')

  const refetchSettings = async () => {
    await queryClient.invalidateQueries({ queryKey: ['shop_settings'] })
  }

  return (
    <SettingsContext.Provider
      value={{
        settings: data ?? null,
        isLoading,
        error: error ? (error as Error).message : null,
        appName,
        shopName,
        unit,
        setUnit,
        toggleUnit,
        refetchSettings,
      }}
    >
      {children}
    </SettingsContext.Provider>
  )
}

export function useSettings() {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider')
  return ctx
}
