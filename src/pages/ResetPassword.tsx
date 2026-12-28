import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { validateNewPassword } from '@/lib/passwordReset';
import { ArrowLeft, Loader2, Lock, MailX } from 'lucide-react';
import logoImage from '@/assets/logo.jpeg';

type Status = 'verifying' | 'ready' | 'invalid';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [status, setStatus] = useState<Status>('verifying');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const started = useRef(false);

  const tokenHash = params.get('token_hash');

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    if (!tokenHash) {
      setStatus('invalid');
      return;
    }

    // verifyOtp validates expiry and consumes the recovery token, so it cannot be reused.
    supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' }).then(({ error }) => {
      setStatus(error ? 'invalid' : 'ready');
    });
  }, [tokenHash]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const validationError = validateNewPassword(password, confirmPassword);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        const message = 'Gagal menyimpan password baru. Silakan minta tautan reset baru.';
        setErrorMessage(message);
        toast({
          title: 'Gagal menyimpan password',
          description: error.message,
          variant: 'destructive',
        });
        return;
      }
      await supabase.auth.signOut();
      setPassword('');
      setConfirmPassword('');
      toast({
        title: 'Password berhasil diubah',
        description: 'Silakan masuk kembali dengan password baru Anda.',
      });
      navigate('/auth', { replace: true });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="text-center space-y-4">
          <div className="mx-auto w-20 h-20 rounded-2xl overflow-hidden">
            <img src={logoImage} alt="SIMAPROS Logo" className="w-full h-full object-cover" />
          </div>

          {status === 'verifying' && (
            <div>
              <CardTitle className="text-xl">Memverifikasi Tautan...</CardTitle>
              <CardDescription className="mt-2">
                Mohon tunggu sebentar, tautan reset password Anda sedang diperiksa.
              </CardDescription>
            </div>
          )}

          {status === 'invalid' && (
            <>
              <div className="mx-auto w-16 h-16 bg-destructive/10 rounded-full flex items-center justify-center">
                <MailX className="w-8 h-8 text-destructive" aria-hidden="true" />
              </div>
              <div>
                <CardTitle className="text-xl">Tautan Tidak Valid</CardTitle>
                <CardDescription className="mt-2">
                  Tautan reset password tidak valid, sudah pernah digunakan, atau sudah kedaluwarsa.
                  Silakan minta tautan baru.
                </CardDescription>
              </div>
            </>
          )}

          {status === 'ready' && (
            <div>
              <CardTitle className="text-xl">Reset Password</CardTitle>
              <CardDescription className="mt-2">
                Buat password baru untuk akun SIMAPROS Anda. Setelah disimpan, Anda akan diarahkan
                ke halaman login.
              </CardDescription>
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {status === 'verifying' && (
            <div className="flex justify-center py-2">
              <Loader2 className="w-6 h-6 animate-spin text-primary" aria-hidden="true" />
            </div>
          )}

          {status === 'invalid' && (
            <>
              <Button className="w-full h-11" onClick={() => navigate('/forgot-password')}>
                Minta Tautan Baru
              </Button>
              <Button variant="ghost" className="w-full h-11" onClick={() => navigate('/auth')}>
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Kembali ke Halaman Login
              </Button>
            </>
          )}

          {status === 'ready' && (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="space-y-2">
                <Label htmlFor="reset-password">Password Baru</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <Input
                    id="reset-password"
                    type="password"
                    placeholder="Minimal 6 karakter"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-10"
                    required
                    minLength={6}
                    autoComplete="new-password"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="reset-confirm">Konfirmasi Password Baru</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <Input
                    id="reset-confirm"
                    type="password"
                    placeholder="Ulangi password baru"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="pl-10"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    aria-invalid={errorMessage ? true : undefined}
                    aria-describedby={errorMessage ? 'reset-password-error' : undefined}
                  />
                </div>
                {errorMessage && (
                  <p id="reset-password-error" role="alert" className="text-sm text-destructive">
                    {errorMessage}
                  </p>
                )}
              </div>

              <Button type="submit" className="w-full h-11" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                    Memproses...
                  </>
                ) : (
                  'Simpan Password Baru'
                )}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
