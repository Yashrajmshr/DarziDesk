import { useCallback, useEffect, useState } from 'react';
import { Truck, Plus, CheckCircle2, Clock, XCircle, MapPin } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useLocationContext } from '@/contexts/LocationContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

interface DeliveryTask {
  id: string;
  task_type: 'pickup' | 'delivery';
  address: string;
  slot_date: string;
  slot_window: string;
  status: 'scheduled' | 'out' | 'completed' | 'failed';
  notes: string | null;
  customers?: { full_name: string; phone: string } | null;
  profiles?: { full_name: string } | null;
}

const STATUS_BADGE: Record<DeliveryTask['status'], string> = {
  scheduled: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  out: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  completed: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  failed: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
};

export default function DeliverySchedulePage() {
  const { activeLocationId } = useLocationContext();
  const [tasks, setTasks] = useState<DeliveryTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [taskType, setTaskType] = useState<'pickup' | 'delivery'>('delivery');
  const [address, setAddress] = useState('');
  const [slotDate, setSlotDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [slotWindow, setSlotWindow] = useState('10:00 AM - 01:00 PM');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from('delivery_tasks')
      .select('id, task_type, address, slot_date, slot_window, status, notes, customers(full_name, phone), profiles(full_name)')
      .order('slot_date', { ascending: true })
      .order('created_at', { ascending: false });

    if (activeLocationId && activeLocationId !== 'all') {
      q = q.eq('location_id', activeLocationId);
    }

    const { data, error } = await q;
    if (error) {
      toast.error(error.message);
    } else {
      setTasks((data as unknown as DeliveryTask[]) || []);
    }
    setLoading(false);
  }, [activeLocationId]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!address.trim()) {
      toast.error('Please enter an address.');
      return;
    }
    setSaving(true);
    const { error } = await supabase.from('delivery_tasks').insert({
      location_id: activeLocationId && activeLocationId !== 'all' ? activeLocationId : null,
      task_type: taskType,
      address: address.trim(),
      slot_date: slotDate,
      slot_window: slotWindow,
      notes: notes.trim() || null,
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Delivery task scheduled.');
    setAddress('');
    setNotes('');
    loadTasks();
  };

  const updateStatus = async (id: string, status: DeliveryTask['status']) => {
    const { error } = await supabase
      .from('delivery_tasks')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Marked ${status}`);
    loadTasks();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Truck className="h-6 w-6 text-primary" />
            Pickup &amp; Home Delivery
          </h1>
          <p className="text-sm text-muted-foreground">
            Schedule garment pickups and home deliveries with time slots and live status.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Schedule New Task</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as 'pickup' | 'delivery')}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="delivery">Home Delivery</option>
                <option value="pickup">Customer Pickup</option>
              </select>
            </div>
            <div className="space-y-1.5 lg:col-span-2">
              <Label>Address</Label>
              <Input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="House/Flat, Street, Landmark"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Slot Date</Label>
              <Input
                type="date"
                value={slotDate}
                onChange={(e) => setSlotDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Time Slot</Label>
              <select
                value={slotWindow}
                onChange={(e) => setSlotWindow(e.target.value)}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="10:00 AM - 01:00 PM">10:00 AM - 01:00 PM</option>
                <option value="02:00 PM - 05:00 PM">02:00 PM - 05:00 PM</option>
                <option value="05:00 PM - 08:00 PM">05:00 PM - 08:00 PM</option>
              </select>
            </div>
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
              <Label>Notes (optional)</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Call before arriving, collect balance ₹500, etc."
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={saving} className="w-full">
                <Plus className="h-4 w-4 mr-1.5" />
                {saving ? 'Saving...' : 'Schedule'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Scheduled Tasks ({tasks.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Loading delivery tasks...</p>
          ) : tasks.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              No pickup or delivery tasks scheduled yet.
            </p>
          ) : (
            <div className="space-y-3">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div className="space-y-1 min-w-[220px]">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="uppercase text-[10px]">
                        {task.task_type}
                      </Badge>
                      <Badge className={STATUS_BADGE[task.status]}>{task.status}</Badge>
                      <span className="text-xs text-muted-foreground">
                        {task.slot_date} • {task.slot_window}
                      </span>
                    </div>
                    <p className="text-sm font-medium flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      {task.address}
                    </p>
                    {task.notes && (
                      <p className="text-xs text-muted-foreground">{task.notes}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => updateStatus(task.id, 'out')}
                      disabled={task.status === 'out'}
                    >
                      <Clock className="h-3.5 w-3.5 mr-1" />
                      Out
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => updateStatus(task.id, 'completed')}
                      disabled={task.status === 'completed'}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                      Done
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => updateStatus(task.id, 'failed')}
                      disabled={task.status === 'failed'}
                    >
                      <XCircle className="h-3.5 w-3.5 text-red-500" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
