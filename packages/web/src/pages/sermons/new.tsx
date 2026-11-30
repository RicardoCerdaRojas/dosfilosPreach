import { useNavigate } from 'react-router-dom';
import { SermonForm, SermonFormData } from '@/components/sermons/sermon-form';
import { useCreateSermon } from '@/hooks/use-sermons';

export function SermonNewPage() {
  const navigate = useNavigate();
  const { createSermon, loading } = useCreateSermon();

  const handleSubmit = async (data: SermonFormData): Promise<boolean> => {
    try {
      // Al crear, «vacío» es simplemente no tenerlo.
      const sermon = await createSermon({
        ...data,
        category: data.category ?? undefined,
      });
      navigate(`/dashboard/sermons/${sermon.id}`);
      return true;
    } catch {
      // El hook ya avisó con un toast. `false`: lo escrito sigue «sin guardar»
      // y «Guardar y salir» no sale (revisión adversarial).
      return false;
    }
  };

  return (
    <div className="h-full">
      <SermonForm
        onSubmit={handleSubmit}
        submitLabel="Crear Sermón"
        loading={loading}
        onBack={() => navigate('/dashboard/sermons')}
      />
    </div>
  );
}
