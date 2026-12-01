import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/auth/auth-layout';
import { GoogleButton } from '@/components/auth/GoogleButton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authService } from '@dosfilos/application';
import { useTranslation } from '@/i18n';
import { track } from '@/lib/analytics/track';

/** Planes que se pueden sugerir desde precios (`/register?plan=pro`). */
const PLANES_SUGERIBLES = ['basic', 'pro', 'team'];

/**
 * Registro (relanzamiento, fase 1): TODA cuenta nueva nace con la prueba
 * completa de 30 días, sin tarjeta, y al terminar sigue en el acceso esencial.
 * El perfil lo crea el servidor (`crearCuentaEnPrueba`).
 *
 * `?plan=` ya no elige un camino de pago: solo queda como plan sugerido para
 * el final de la prueba. El registro con pago primero se retiró (decisión D7).
 * Google también registra (D11).
 */
export function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, i18n } = useTranslation('auth');
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const planPedido = searchParams.get('plan') ?? '';
  const planSugerido = PLANES_SUGERIBLES.includes(planPedido) ? planPedido : undefined;
  const idioma: 'en' | 'es' = i18n.language?.startsWith('en') ? 'en' : 'es';

  const registerSchema = z
    .object({
      displayName: z.string().min(2, t('register.errors.nameMin')).max(50, t('register.errors.nameMax')),
      email: z.string().email(t('register.errors.invalidEmail')),
      password: z.string().min(6, t('register.errors.passwordMin')),
      passwordConfirm: z.string(),
    })
    .refine((data) => data.password === data.passwordConfirm, {
      message: t('register.errors.passwordMismatch'),
      path: ['passwordConfirm'],
    });
  type RegisterFormData = z.infer<typeof registerSchema>;

  const { register, handleSubmit, formState: { errors } } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
  });

  // Gate de correo verificado: la cuenta entra a /dashboard después de
  // confirmar el correo (ProtectedRoute). Cierra la puerta a bots y typos.
  const onSubmit = async (data: RegisterFormData) => {
    setIsLoading(true);
    track('register_started', { metodo: 'correo', planSugerido });
    try {
      const nueva = await authService.registerWithTrial({
        email: data.email,
        password: data.password,
        displayName: data.displayName,
        locale: idioma,
        ...(planSugerido ? { planSugerido } : {}),
      });
      // Mismo id que el servidor (`crearCuentaEnPrueba`): Meta cuenta una sola alta.
      track('register_completed', { metodo: 'correo' }, { eventId: `alta_${nueva.id}`, soloNavegador: true });
      toast.success(t('register.success'));
      navigate('/auth/verify-email', { replace: true });
    } catch (error: any) {
      console.error('Signup error:', error);
      toast.error(error?.message ?? t('register.errors.signupFailed'));
      setIsLoading(false);
    }
  };

  const conGoogle = async () => {
    setIsGoogleLoading(true);
    track('register_started', { metodo: 'google', planSugerido });
    try {
      const { user: cuenta, cuentaNueva } = await authService.loginWithGoogle(idioma);
      if (cuentaNueva) track('register_completed', { metodo: 'google' }, { eventId: `alta_${cuenta.id}`, soloNavegador: true });
      toast.success(t('register.success'));
      navigate('/dashboard', { replace: true });
    } catch (error: any) {
      console.error('Google signup error:', error);
      toast.error(error?.message ?? t('register.errors.signupFailed'));
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const ocupado = isLoading || isGoogleLoading;
  const campo = 'h-11 border-slate-300 focus-visible:ring-indigo-600';
  const etiqueta = 'text-[13px] font-medium text-slate-700';

  return (
    <AuthLayout eyebrow={t('register.eyebrow')} title={t('register.title')} subtitle={t('register.subtitle')}>
      <div className="space-y-6">
        {/* Qué trae la prueba y qué pasa al terminar: sin letra chica */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-5">
          <div className="flex items-start justify-between gap-4">
            <p className="font-reading text-xl text-slate-900">{t('register.trialCardTitle')}</p>
            <span className="shrink-0 text-sm font-medium text-slate-900">{t('register.trialBadge')}</span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{t('register.trialCardBody')}</p>
        </div>

        <GoogleButton
          label={t('register.google')}
          loadingLabel={t('register.submitting')}
          loading={isGoogleLoading}
          disabled={isLoading}
          onClick={conGoogle}
        />

        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-slate-200" />
          </div>
          <div className="relative flex justify-center text-xs uppercase tracking-wider">
            <span className="bg-white px-3 text-slate-500">{t('register.divider')}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="displayName" className={etiqueta}>{t('register.displayName')}</Label>
            <Input id="displayName" type="text" placeholder={t('register.displayNamePlaceholder')} autoComplete="name"
              {...register('displayName')} disabled={ocupado} className={campo} />
            {errors.displayName && <p className="text-xs text-red-600">{errors.displayName.message}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="email" className={etiqueta}>{t('register.email')}</Label>
            <Input id="email" type="email" placeholder={t('register.emailPlaceholder')} autoComplete="email"
              {...register('email')} disabled={ocupado} className={campo} />
            {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="password" className={etiqueta}>{t('register.password')}</Label>
            <Input id="password" type="password" placeholder={t('register.passwordPlaceholder')} autoComplete="new-password"
              {...register('password')} disabled={ocupado} className={campo} />
            {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="passwordConfirm" className={etiqueta}>{t('register.passwordConfirm')}</Label>
            <Input id="passwordConfirm" type="password" placeholder={t('register.passwordConfirmPlaceholder')} autoComplete="new-password"
              {...register('passwordConfirm')} disabled={ocupado} className={campo} />
            {errors.passwordConfirm && <p className="text-xs text-red-600">{errors.passwordConfirm.message}</p>}
          </div>

          <Button type="submit" className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white font-medium" disabled={ocupado}>
            {isLoading ? t('register.submitting') : t('register.createAccount')}
          </Button>

          <p className="text-[12px] leading-relaxed text-slate-500 text-center">{t('register.disclaimer')}</p>
        </form>

        <div className="pt-4 border-t border-slate-200 text-center text-sm text-slate-500">
          {t('register.hasAccount')}{' '}
          <Link to="/login" className="text-slate-900 hover:text-indigo-600 font-medium">
            {t('register.login')}
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
