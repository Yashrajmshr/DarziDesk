import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import type { ShopLocation } from '@/lib/locationTypes'

const STORAGE_KEY = 'darzidesk-active-location'

interface LocationContextValue {
  locations: ShopLocation[]
  activeLocationId: string // uuid or 'all' (Owner only)
  setActiveLocationId: (id: string) => void
  activeLocation: ShopLocation | null
  isAllLocations: boolean
  isLoading: boolean
  refetchLocations: () => void
}

const LocationContext = createContext<LocationContextValue | null>(null)

export function LocationProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth()
  const isOwner = profile?.role === 'owner'

  const [selectedId, setSelectedId] = useState<string>(() => {
    if (typeof window === 'undefined') return ''
    return window.localStorage.getItem(STORAGE_KEY) || ''
  })

  const locationsQuery = useQuery({
    queryKey: ['locations', session?.user?.id],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('locations')
        .select('*')
        .eq('is_active', true)
        .order('is_default', { ascending: false })
        .order('name')
      if (error) throw error
      return data as ShopLocation[]
    },
  })

  const locations = locationsQuery.data ?? []

  const activeLocationId = useMemo(() => {
    if (selectedId === 'all' && isOwner) return 'all'
    if (selectedId && locations.some((l) => l.id === selectedId)) return selectedId
    const def = locations.find((l) => l.is_default) ?? locations[0]
    return def?.id ?? ''
  }, [selectedId, isOwner, locations])

  useEffect(() => {
    if (activeLocationId) {
      window.localStorage.setItem(STORAGE_KEY, activeLocationId)
    }
  }, [activeLocationId])

  const activeLocation = useMemo(
    () => (activeLocationId === 'all' ? null : locations.find((l) => l.id === activeLocationId) ?? null),
    [locations, activeLocationId],
  )

  return (
    <LocationContext.Provider
      value={{
        locations,
        activeLocationId,
        setActiveLocationId: setSelectedId,
        activeLocation,
        isAllLocations: activeLocationId === 'all',
        isLoading: locationsQuery.isLoading,
        refetchLocations: () => {
          void locationsQuery.refetch()
        },
      }}
    >
      {children}
    </LocationContext.Provider>
  )
}

export function useLocationContext() {
  const ctx = useContext(LocationContext)
  if (!ctx) throw new Error('useLocationContext must be used inside LocationProvider')
  return ctx
}
