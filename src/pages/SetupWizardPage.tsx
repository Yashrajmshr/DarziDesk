import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { CheckCircle2, Loader2, Store } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useSettings } from '@/contexts/SettingsContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function SetupWizardPage() {
  const navigate = useNavigate()
  const { settings, refetchSettings } = useSettings()

  const [shopName, setShopName] = useState(settings?.shop_name || 'My Clothing Store')
  const [phone, setPhone] = useState(settings?.phone || '')
  const [gstin, setGstin] = useState(settings?.gstin || '')
  const [address, setAddress] = useState(settings?.address || '')

  const saveSetup = useMutation({
    mutationFn: async () => {
      if (shopName.trim().length < 2) throw new Error('Enter your shop name')
      const { error } = await supabase.rpc('update_shop_settings', {
        p_patch: {
          shop_name: shopName.trim(),
          phone: phone.trim(),
          gstin: gstin.trim().toUpperCase(),
          address: address.trim(),
          setup_completed: true,
        },
      })
      if (error) throw error
    },
    onSuccess: () => {
      refetchSettings()
      toast.success('Shop setup saved!')
      navigate('/dashboard')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  return (
    <div className="mx-auto max-w-xl space-y-6 py-4">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 text-primary text-xs font-bold uppercase tracking-wider">
            <Store className="h-4 w-4" /> First-Time Setup Wizard
          </div>
          <CardTitle className="text-2xl">Configure Your Shop</CardTitle>
          <CardDescription>
            These details appear on all GST invoices, booking slips, and garment tags. You can edit them anytime in Shop Settings.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label>Shop Name *</Label>
            <Input value={shopName} onChange={(e) => setShopName(e.target.value)} placeholder="e.g. Royal Tailors & Fabrics" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Shop Phone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9876543210" />
            </div>
            <div className="space-y-1.5">
              <Label>GSTIN (optional)</Label>
              <Input value={gstin} onChange={(e) => setGstin(e.target.value)} placeholder="27AABCD1234F1Z5" className="font-mono uppercase" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Address</Label>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Shop No. 12, Main Market" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => navigate('/dashboard')}>Skip for now</Button>
            <Button onClick={() => saveSetup.mutate()} disabled={saveSetup.isPending}>
              {saveSetup.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Save &amp; Go to Dashboard
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
