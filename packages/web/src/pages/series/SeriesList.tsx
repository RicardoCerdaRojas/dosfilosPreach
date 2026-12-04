import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Calendar, MoreVertical, Pencil, Trash2, Eye } from 'lucide-react';
import { SermonSeriesEntity } from '@dosfilos/domain';
import { seriesService } from '@dosfilos/application';
import { useFirebase } from '@/context/firebase-context';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PlansEmptyState } from './components/PlansEmptyState';
import { NewPlanDialog } from './components/NewPlanDialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useTranslation } from '@/i18n';
import { mesDeInicio } from './utils/mesDeInicio';

export function SeriesList() {
  const navigate = useNavigate();
  const { user } = useFirebase();
  const { t, i18n } = useTranslation('series');
  const [series, setSeries] = useState<SermonSeriesEntity[]>([]);
  const [loading, setLoading] = useState(true);
  const [seriesToDelete, setSeriesToDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [newPlanDialogOpen, setNewPlanDialogOpen] = useState(false);

  useEffect(() => {
    if (user) {
      loadSeries();
    }
  }, [user]);

  const loadSeries = async () => {
    try {
      if (!user) return;
      const data = await seriesService.getUserSeries(user.uid);
      setSeries(data);
    } catch (error) {
      console.error('Error loading series:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!seriesToDelete) return;
    setDeleting(true);
    try {
      await seriesService.deleteSeries(seriesToDelete);
      setSeries(prev => prev.filter(s => s.id !== seriesToDelete));
      setSeriesToDelete(null);
    } catch (error) {
      console.error('Error deleting series:', error);
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center space-y-4">
          <div className="h-8 w-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-muted-foreground">{t('loading')}</p>
        </div>
      </div>
    );
  }

  if (series.length === 0) {
    return <PlansEmptyState />;
  }



  return (
    <div className="space-y-6 p-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">{t('header.title')}</h1>
          <p className="text-muted-foreground">{t('header.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setNewPlanDialogOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            {t('header.newPlanButton')}
          </Button>
        </div>
      </div>

      {/* Series Grid */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {series.map((item) => (
          <Card
            key={item.id}
            role="link"
            tabIndex={0}
            onClick={() => navigate(`/dashboard/plans/${item.id}`)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigate(`/dashboard/plans/${item.id}`);
              }
            }}
            className="py-0 group flex flex-col hover:shadow-lg transition-all duration-300 border-muted hover:border-primary/50 overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            {item.coverUrl && (
              <div className="h-48 w-full overflow-hidden">
                <img
                  src={item.coverUrl}
                  alt={item.title}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </div>
            )}
            <div className="px-6 pt-6 pb-4 flex-1 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider font-medium">
                  <Calendar className="h-3.5 w-3.5" />
                  {mesDeInicio(item.startDate, i18n.language || 'es') ?? t('detail.header.noStart')}
                </div>
                <Badge variant="secondary">
                  {/* Count only plannedSermons as source of truth for the plan */}
                  {item.metadata?.plannedSermons?.length || 0} {t('sermonCount')}
                </Badge>
              </div>

              <div className="space-y-2">
                <h3 className="text-xl font-bold font-serif leading-tight group-hover:text-primary transition-colors">
                  {item.title}
                </h3>
                <p className="text-sm text-muted-foreground line-clamp-2">
                  {item.description}
                </p>
              </div>
            </div>

            <div
              className="py-2 px-3 border-t bg-muted/20 flex items-center justify-end gap-1"
              onClick={(e) => e.stopPropagation()}
            >
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 hover:text-primary"
                onClick={() => navigate(`/dashboard/plans/${item.id}`)}
              >
                <Eye className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 hover:text-primary"
                onClick={() => navigate(`/dashboard/plans/${item.id}/edit`)}
              >
                <Pencil className="h-4 w-4" />
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => setSeriesToDelete(item.id)}
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    {t('actions.delete')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </Card>
        ))}
      </div>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!seriesToDelete} onOpenChange={() => setSeriesToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteDialog.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('deleteDialog.description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('deleteDialog.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={deleting}>
              {deleting ? t('deleteDialog.deleting') : t('deleteDialog.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <NewPlanDialog open={newPlanDialogOpen} onOpenChange={setNewPlanDialogOpen} />
    </div>
  );
}
