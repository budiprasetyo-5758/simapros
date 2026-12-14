import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, MailCheck, MailX } from 'lucide-react';
import logoImage from '@/assets/logo.jpeg';

export default function AuthConfirm() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const tokenHash = params.get('token_hash');
    if (!tokenHash) {
      setFailed(true);
      return;
    }

    supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'signup' }).then(({ error }) => {
      if (error) setFailed(true);
      else navigate('/', { replace: true });
    });
  }, [params, navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="text-center space-y-4">
          <div className="mx-auto w-20 h-20 rounded-2xl overflow-hidden">
            <img src={logoImage} alt="SIMAPROS Logo" className="w-full h-full object-cover" />
          </div>
          <div className="mx-auto w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center">
            {failed ? (
              <MailX className="w-8 h-8 text-destructive" />
            ) : (
              <MailCheck className="w-8 h-8 text-primary" />
            )}
          </div>
          <div>
            <CardTitle className="text-xl">
              {failed ? 'Verifikasi Gagal' : 'Memverifikasi Email...'}
            </CardTitle>
            <CardDescription className="mt-2">
              {failed
                ? 'Link verifikasi tidak valid atau sudah kedaluwarsa. Silakan kirim ulang email verifikasi dari halaman login.'
                : 'Mohon tunggu sebentar, akun Anda sedang diaktifkan.'}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {failed ? (
            <Button className="w-full" onClick={() => navigate('/auth', { replace: true })}>
              Kembali ke Halaman Login
            </Button>
          ) : (
            <div className="flex justify-center py-2">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
