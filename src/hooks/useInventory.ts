import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { hasPermission } from '@/lib/roles'
import type {
  Brand,
  Category,
  EnrichedVariant,
  Product,
  ProductPhoto,
  ProductVariant,
  StockLevelRow,
  Supplier,
  VariantCost,
} from '@/lib/inventoryTypes'
import type { TaxRate } from '@/lib/types'

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const { data, error } = await supabase.from('categories').select('*').order('name')
      if (error) throw error
      return data as Category[]
    },
  })
}

export function useBrands() {
  return useQuery({
    queryKey: ['brands'],
    queryFn: async () => {
      const { data, error } = await supabase.from('brands').select('*').order('name')
      if (error) throw error
      return data as Brand[]
    },
  })
}

export function useSuppliers(enabled = true) {
  return useQuery({
    queryKey: ['suppliers'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('suppliers').select('*').order('name')
      if (error) throw error
      return data as Supplier[]
    },
  })
}

export function useEnrichedVariants() {
  const { profile } = useAuth()
  const canViewCosts = hasPermission(profile?.role, 'view_cost_prices')

  return useQuery({
    queryKey: ['enriched_variants', canViewCosts],
    queryFn: async (): Promise<EnrichedVariant[]> => {
      const [productsRes, variantsRes, categoriesRes, brandsRes, taxRes, stockRes, photosRes] =
        await Promise.all([
          supabase.from('products').select('*').order('name'),
          supabase.from('product_variants').select('*').order('sku'),
          supabase.from('categories').select('*'),
          supabase.from('brands').select('*'),
          supabase.from('tax_rates').select('*'),
          supabase.from('variant_stock_levels').select('*'),
          supabase.from('product_photos').select('*').order('sort_order'),
        ])

      if (productsRes.error) throw productsRes.error
      if (variantsRes.error) throw variantsRes.error
      if (categoriesRes.error) throw categoriesRes.error
      if (brandsRes.error) throw brandsRes.error
      if (taxRes.error) throw taxRes.error
      if (stockRes.error) throw stockRes.error
      if (photosRes.error) throw photosRes.error

      let costMap = new Map<string, number>()
      if (canViewCosts) {
        const costsRes = await supabase.from('variant_costs').select('*')
        if (!costsRes.error && costsRes.data) {
          costMap = new Map((costsRes.data as VariantCost[]).map((c) => [c.variant_id, c.cost_paise]))
        }
      }

      const productMap = new Map((productsRes.data as Product[]).map((p) => [p.id, p]))
      const catMap = new Map((categoriesRes.data as Category[]).map((c) => [c.id, c]))
      const brandMap = new Map((brandsRes.data as Brand[]).map((b) => [b.id, b]))
      const taxMap = new Map((taxRes.data as TaxRate[]).map((t) => [t.id, t]))
      const stockMap = new Map((stockRes.data as StockLevelRow[]).map((s) => [s.variant_id, Number(s.on_hand_qty)]))
      const photoMap = new Map<string, string>()
      for (const ph of photosRes.data as ProductPhoto[]) {
        if (!photoMap.has(ph.product_id)) photoMap.set(ph.product_id, ph.public_url)
      }

      return (variantsRes.data as ProductVariant[])
        .map((v) => {
          const p = productMap.get(v.product_id)
          if (!p) return null
          const cat = catMap.get(p.category_id)
          const brand = p.brand_id ? brandMap.get(p.brand_id) : undefined
          const tax = v.tax_override_id
            ? taxMap.get(v.tax_override_id)
            : cat?.tax_rate_id
              ? taxMap.get(cat.tax_rate_id)
              : undefined

          return {
            ...v,
            product_name: p.name,
            product_type: p.product_type,
            unit: p.unit,
            hsn_code: p.hsn_code || cat?.hsn_sac || '',
            category_name: cat?.name || 'Uncategorized',
            brand_name: brand?.name || '',
            tax_rate_bps: tax?.rate_bps ?? 0,
            on_hand_qty: stockMap.get(v.id) ?? 0,
            cost_paise: canViewCosts ? (costMap.get(v.id) ?? 0) : null,
            photo_url: photoMap.get(v.product_id) ?? null,
          } satisfies EnrichedVariant
        })
        .filter((item): item is EnrichedVariant => item !== null)
    },
  })
}
