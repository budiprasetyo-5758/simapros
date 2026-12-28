import { useEffect, useState } from 'react';
import { CalendarDays, Loader2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

export function GoogleCalendarCard() {
  const { toast } = useToast();
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const loadStatus = async () => {
      try {
        const { data, error } = await supabase.functions.invoke('google-calendar-oauth', {
          body: { action: 'status' },
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        setConnected(Boolean(data?.connected));
      } catch (err) {
        console.error('Gagal memuat status Google Calendar:', err);
      } finally {
        setLoading(false);
      }
    };

    void loadStatus();

    const params = new URLSearchParams(window.location.search);
    const result = params.get('gcal');
    if (!result) return;
    if (result === 'connected') {
      toast({ title: 'Google Calendar terhubung', description: 'Agenda meeting akan tersinkron otomatis.' });
    } else if (result === 'denied') {
      toast({ title: 'Izin ditolak', description: 'Akses Google Calendar tidak diberikan.', variant: 'destructive' });
    } else {
      toast({ title: 'Gagal menghubungkan Google Calendar', description: 'Silakan coba lagi.', variant: 'destructive' });
    }
    params.delete('gcal');
    const query = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
  }, []);

  const handleConnect = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('google-calendar-oauth', {
        body: { action: 'connect', origin: window.location.origin },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (!data?.url) throw new Error('URL OAuth Google tidak tersedia.');
      window.location.href = data.url;
    } catch (err) {
      setBusy(false);
      toast({
        title: 'Gagal menghubungkan Google Calendar',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      });
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('google-calendar-oauth', {
        body: { action: 'disconnect' },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setConnected(false);
      toast({ title: 'Google Calendar terputus', description: 'Agenda baru tidak lagi disinkronkan ke Google Calendar.' });
    } catch (err) {
      toast({
        title: 'Gagal memutuskan Google Calendar',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <CalendarDays className="h-5 w-5" />
          Google Calendar
        </CardTitle>
        <CardDescription>
          Sinkronkan meeting otomatis ke Google Calendar Anda
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Badge variant={connected ? 'default' : 'secondary'}>
              {loading ? 'Memeriksa...' : connected ? 'Terhubung' : 'Belum terhubung'}
            </Badge>
            <p className="text-sm text-muted-foreground">
              {connected
                ? 'Meeting yang Anda buat, ubah, atau hapus otomatis tersinkron.'
                : 'Hubungkan sekali agar meeting otomatis masuk ke Google Calendar.'}
            </p>
          </div>
          <Button
            type="button"
            variant={connected ? 'outline' : 'default'}
            disabled={loading || busy}
            onClick={connected ? handleDisconnect : handleConnect}
          >
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {connected ? 'Putuskan' : 'Hubungkan'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
