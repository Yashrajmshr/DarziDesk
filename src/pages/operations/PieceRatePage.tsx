import { useCallback, useEffect, useState } from 'react';
import { Wallet, Plus, Printer } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatPaise } from '@/lib/money';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

interface PieceRateRule {
  id: string;
  order_type: 'stitching' | 'alteration' | 'dry_clean';
  garment_name: string;
  rate_paise: number;
  is_active: boolean;
}

interface PayoutRow {
  staff_id: string | null;
  staff_name: string;
  garment_name: string;
  order_type: string;
  jobs_count: number;
  rate_paise: number;
  total_payout_paise: number;
}

export default function PieceRatePage() {
  const [rules, setRules] = useState<PieceRateRule[]>([]);
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [orderType, setOrderType] = useState<'stitching' | 'alteration' | 'dry_clean'>('stitching');
  const [garmentName, setGarmentName] = useState('');
  const [rateInr, setRateInr] = useState('');
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [rulesRes, reportRes] = await Promise.all([
      supabase.from('piece_rate_rules').select('*').order('garment_name'),
      supabase.rpc('get_piece_rate_report', { p_from: fromDate, p_to: toDate }),
    ]);

    if (rulesRes.error) toast.error(rulesRes.error.message);
    else setRules((rulesRes.data as PieceRateRule[]) || []);

    if (reportRes.error) toast.error(reportRes.error.message);
    else setPayouts((reportRes.data as PayoutRow[]) || []);

    setLoading(false);
  }, [fromDate, toDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const rateNum = Number(rateInr);
    if (!garmentName.trim() || Number.isNaN(rateNum) || rateNum < 0) {
      toast.error('Enter a valid garment name and rate in INR.');
      return;
    }
    const { error } = await supabase.from('piece_rate_rules').upsert(
      {
        order_type: orderType,
        garment_name: garmentName.trim(),
        rate_paise: Math.round(rateNum * 100),
        is_active: true,
      },
      { onConflict: 'order_type,garment_name' }
    );
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Piece-rate rule saved.');
    setGarmentName('');
    setRateInr('');
    loadData();
  };

  const totalPayoutPaise = payouts.reduce((sum, r) => sum + Number(r.total_payout_paise || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Wallet className="h-6 w-6 text-primary" />
            Staff Piece-Rate Pay
          </h1>
          <p className="text-sm text-muted-foreground">
            Per-garment piece rates and monthly payout report for delivered jobs.
          </p>
        </div>
        <Button variant="outline" onClick={() => window.print()} className="print:hidden">
          <Printer className="h-4 w-4 mr-1.5" />
          Print Report
        </Button>
      </div>

      <Card className="print:hidden">
        <CardHeader>
          <CardTitle className="text-base">Add / Update Piece-Rate Rule</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAddRule} className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Order Type</Label>
              <select
                value={orderType}
                onChange={(e) => setOrderType(e.target.value as 'stitching' | 'alteration' | 'dry_clean')}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="stitching">Stitching</option>
                <option value="alteration">Alteration</option>
                <option value="dry_clean">Dry Clean</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Garment Name</Label>
              <Input
                value={garmentName}
                onChange={(e) => setGarmentName(e.target.value)}
                placeholder="e.g. Shirt, Kurta, Suit"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Rate per Piece (₹)</Label>
              <Input
                type="number"
                min="0"
                step="1"
                value={rateInr}
                onChange={(e) => setRateInr(e.target.value)}
                placeholder="250"
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full">
                <Plus className="h-4 w-4 mr-1.5" />
                Save Rule
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
          <CardTitle className="text-base">
            Payout Report — Total: {formatPaise(totalPayoutPaise)}
          </CardTitle>
          <div className="flex items-center gap-2 print:hidden">
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-auto"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <Input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-auto"
            />
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Calculating payouts...</p>
          ) : payouts.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              No delivered jobs found in this date range.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-4">Staff</th>
                    <th className="py-2 pr-4">Garment</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4 text-right">Jobs</th>
                    <th className="py-2 pr-4 text-right">Rate</th>
                    <th className="py-2 text-right">Payout</th>
                  </tr>
                </thead>
                <tbody>
                  {payouts.map((row, idx) => (
                    <tr key={`${row.staff_id}-${row.garment_name}-${idx}`} className="border-b last:border-0">
                      <td className="py-2 pr-4 font-medium">{row.staff_name}</td>
                      <td className="py-2 pr-4">{row.garment_name}</td>
                      <td className="py-2 pr-4 capitalize">{row.order_type.replace('_', ' ')}</td>
                      <td className="py-2 pr-4 text-right">{row.jobs_count}</td>
                      <td className="py-2 pr-4 text-right">{formatPaise(row.rate_paise)}</td>
                      <td className="py-2 text-right font-semibold">{formatPaise(row.total_payout_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {rules.length > 0 && (
        <Card className="print:hidden">
          <CardHeader>
            <CardTitle className="text-base">Active Piece-Rate Rules ({rules.length})</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {rules.map((r) => (
              <div key={r.id} className="rounded-md border px-3 py-1.5 text-xs">
                <span className="font-medium">{r.garment_name}</span>{' '}
                <span className="text-muted-foreground">({r.order_type})</span>:{' '}
                <span className="font-semibold">{formatPaise(r.rate_paise)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
