import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ListOrdered, X } from 'lucide-react';
import { seriesService } from '@dosfilos/application';
import { SermonForm, SermonFormData } from '@/components/sermons/sermon-form';
import { SermonPlanLinkDialog, type PlanLinkChoice } from '@/components/sermons/SermonPlanLinkDialog';
import { Button } from '@/components/ui/button';
import { useFirebase } from '@/context/firebase-context';
import { useCreateSermon } from '@/hooks/use-sermons';

export function SermonNewPage() {
  const navigate = useNavigate();
  const { t } = useTranslation('sermons');
  const { user } = useFirebase();
  const { createSermon, loading } = useCreateSermon();
  // D6: un sermón escrito fuera de Preach también puede ser parte de una serie.
  const [plan, setPlan] = useState<PlanLinkChoice | null>(null);
  const [eligiendo, setEligiendo] = useState(false);

  const handleSubmit = async (data: SermonFormData): Promise<boolean> => {
    let sermon;
    try {
      // Al crear, «vacío» es simplemente no tenerlo.
      sermon = await createSermon({
        ...data,
        category: data.category ?? undefined,
      });
    } catch {
      // El hook ya avisó con un toast. `false`: lo escrito sigue «sin guardar»
      // y «Guardar y salir» no sale (revisión adversarial).
      return false;
    }
    if (plan) {
      try {
        await seriesService.linkSermonToPericope(plan.seriesId, plan.plannedSermonId, sermon.id);
      } catch {
        // El sermón ya existe: no se pierde; se asocia después desde su página.
        toast.warning(t('planLink.linkAfterCreateFailed'));
      }
    }
    navigate(`/dashboard/sermons/${sermon.id}`);
    return true;
  };

  const elegirPlan = user ? (
    plan ? (
      <span className="inline-flex items-center gap-1 rounded-full border bg-muted px-2.5 py-1 text-xs max-w-[9rem] sm:max-w-[16rem]" data-testid="new-sermon-plan-choice">
        <ListOrdered className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="truncate" title={plan.label}>{plan.label}</span>
        <button type="button" onClick={() => setPlan(null)} aria-label={t('planLink.remove')} className="ml-0.5 -my-1 inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <X className="h-3 w-3" aria-hidden />
        </button>
      </span>
    ) : (
      <Button type="button" variant="ghost" size="sm" onClick={() => setEligiendo(true)} data-testid="new-sermon-plan-pick" aria-label={t('planLink.pick')}>
        <ListOrdered className="h-4 w-4 sm:mr-1.5" aria-hidden />
        <span className="hidden sm:inline">{t('planLink.pick')}</span>
      </Button>
    )
  ) : null;

  return (
    <div className="h-full">
      <SermonForm
        onSubmit={handleSubmit}
        submitLabel="Crear Sermón"
        loading={loading}
        onBack={() => navigate('/dashboard/sermons')}
        headerActions={elegirPlan}
      />
      {user && (
        <SermonPlanLinkDialog
          open={eligiendo}
          onOpenChange={setEligiendo}
          userId={user.uid}
          sermonId={null}
          onDone={setPlan}
        />
      )}
    </div>
  );
}
