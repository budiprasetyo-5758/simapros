import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { isValidEmail } from '@/lib/passwordReset';
import { ArrowLeft, Loader2, Mail, MailCheck } from 'lucide-react';
import logoImage from '@/assets/logo.jpeg';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { requestPasswordReset } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!isValidEmail(email)) {
      setErrorMessage('Format email tidak valid. Contoh: nama@gmail.com');
      return;
    }

    setIsSubmitting(true);
    try {
      const target = email.trim().toLowerCase();
      const { error } = await requestPasswordReset(target);
      if (error) {
        setErrorMessage(error.message);
        toast({
          title: 'Gagal mengirim instruksi',
          description: error.message,
          variant: 'destructive',
        });
        return;
      }
      setSentTo(target);
      toast({
        title: 'Instruksi terkirim',
        description: 'Instruksi pemulihan telah dikirim ke email Anda.',
      });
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
          {sentTo ? (
            <>
              <div className="mx-auto w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center">
                <MailCheck className="w-8 h-8 text-primary" />
              </div>
              <div>
                <CardTitle className="text-xl">Periksa Email Anda</CardTitle>
                <CardDescription className="mt-2">
                  Instruksi pemulihan telah dikirim ke email Anda{' '}
                  <strong className="text-foreground break-all">{sentTo}</strong>. Buka tautan reset
                  password di email tersebut untuk membuat password baru.
                </CardDescription>
              </div>
            </>
          ) : (
            <div>
              <CardTitle className="text-xl">Lupa Password</CardTitle>
              <CardDescription className="mt-2">
                Masukkan email akun SIMAPROS Anda. Kami akan mengirimkan tautan untuk membuat password baru.
              </CardDescription>
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {sentTo ? (
            <>
              <div className="bg-muted/50 rounded-lg p-4 text-sm text-muted-foreground space-y-1">
                <p>Tautan hanya bisa dipakai sekali dan memiliki batas waktu berlaku.</p>
                <p>Periksa folder inbox dan spam jika email belum terlihat.</p>
              </div>
              <Button className="w-full h-11" onClick={() => navigate('/auth')}>
                Kembali ke Halaman Login
              </Button>
              <Button
                variant="ghost"
                className="w-full h-11"
                onClick={() => {
                  setSentTo(null);
                  setEmail(sentTo);
                }}
              >
                Gunakan Email Lain
              </Button>
            </>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="space-y-2">
                <Label htmlFor="forgot-email">Email</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <Input
                    id="forgot-email"
                    type="email"
                    placeholder="contoh@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-10"
                    required
                    maxLength={255}
                    aria-invalid={errorMessage ? true : undefined}
                    aria-describedby={errorMessage ? 'forgot-email-error' : undefined}
                  />
                </div>
                <p className="text-xs text-muted-foreground">Gunakan email yang terdaftar di akun Anda</p>
                {errorMessage && (
                  <p id="forgot-email-error" role="alert" className="text-sm text-destructive">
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
                  'Kirim Instruksi Pemulihan'
                )}
              </Button>

              <Button
                type="button"
                variant="ghost"
                className="w-full h-11"
                onClick={() => navigate('/auth')}
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Kembali ke Halaman Login
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
