import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/auth/auth-layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authService } from '../../../../application/src/services/AuthService';
import { useTranslation } from '@/i18n';
import { useTrackActivity } from '@/hooks/useTrackActivity';
import { destinoTrasEntrar } from '@/lib/conexionMcp';
import { GoogleButton } from '@/components/auth/GoogleButton';
import { track } from '@/lib/analytics/track';

export function LoginPage() {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation('auth');
  const { trackLogin } = useTrackActivity();
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const loginSchema = z.object({
    email: z.string().email(t('login.errors.invalidEmail')),
    password: z.string().min(6, t('login.errors.passwordMin')),
  });

  type LoginFormData = z.infer<typeof loginSchema>;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginFormData) => {
    setIsLoading(true);
    try {
      await authService.login(data.email, data.password);
      trackLogin();
      track('login_completed', { metodo: 'correo' });
      toast.success(t('login.welcome'));
      navigate(destinoTrasEntrar());
    } catch (error: any) {
      toast.error(error.message || t('login.errors.loginFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    try {
      const { user: cuenta, cuentaNueva } = await authService.loginWithGoogle(i18n.language?.startsWith('en') ? 'en' : 'es');
      trackLogin();
      // Una cuenta de Google nueva es un ALTA (mismo id que el servidor), no un login.
      if (cuentaNueva) track('register_completed', { metodo: 'google' }, { eventId: `alta_${cuenta.id}`, soloNavegador: true });
      else track('login_completed', { metodo: 'google' });
      toast.success(t('login.welcome'));
      navigate(destinoTrasEntrar());
    } catch (error: any) {
      toast.error(error.message || t('login.errors.googleFailed'));
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <AuthLayout title={t('login.title')} subtitle={t('login.subtitle')}>
      <div className="space-y-6">
        {/* Google: entra o, si la cuenta es nueva, la crea con la prueba completa */}
        <GoogleButton
          label={t('login.google')}
          loadingLabel={t('login.googleLoading')}
          loading={isGoogleLoading}
          disabled={isLoading}
          onClick={handleGoogleSignIn}
        />

        {/* Divider */}
        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-slate-200" />
          </div>
          <div className="relative flex justify-center text-[11px] uppercase tracking-[0.18em]">
            <span className="bg-white px-3 text-slate-400">{t('login.divider')}</span>
          </div>
        </div>

        {/* Email/Password */}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="email" className="text-[13px] font-medium text-slate-700">
              {t('login.email')}
            </Label>
            <Input
              id="email"
              type="email"
              placeholder={t('login.emailPlaceholder')}
              autoComplete="email"
              {...register('email')}
              disabled={isLoading || isGoogleLoading}
              className="h-11 border-slate-300 focus-visible:ring-indigo-600"
            />
            {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password" className="text-[13px] font-medium text-slate-700">
                {t('login.password')}
              </Label>
              <Link
                to="/forgot-password"
                className="text-[13px] text-slate-500 hover:text-indigo-600"
              >
                {t('login.forgotPassword')}
              </Link>
            </div>
            <Input
              id="password"
              type="password"
              placeholder={t('login.passwordPlaceholder')}
              autoComplete="current-password"
              {...register('password')}
              disabled={isLoading || isGoogleLoading}
              className="h-11 border-slate-300 focus-visible:ring-indigo-600"
            />
            {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
          </div>

          <Button
            type="submit"
            className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white font-medium"
            disabled={isLoading || isGoogleLoading}
          >
            {isLoading ? t('login.submitting') : t('login.submit')}
          </Button>
        </form>

        <div className="pt-4 border-t border-slate-200 text-center text-sm text-slate-500">
          {t('login.noAccount')}{' '}
          <Link to="/pricing" className="text-slate-900 hover:text-indigo-600 font-medium">
            {t('login.register')}
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
