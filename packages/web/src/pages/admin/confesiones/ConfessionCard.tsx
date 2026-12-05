import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { BookOpen, RefreshCw } from 'lucide-react';
import { useTranslation } from '@/i18n';
import { porRevisar, sinEtiquetar, type Confession, type ProgresoDeSecciones } from '@dosfilos/domain';
import { STATUS_TONE } from './tonos';

interface ConfessionCardProps {
    confession: Confession;
    progreso?: ProgresoDeSecciones;
    onOpen: () => void;
    onIngest: () => void;
    ingesting: boolean;
}

export function ConfessionCard({ confession, progreso, onOpen, onIngest, ingesting }: ConfessionCardProps) {
    const { t } = useTranslation('admin');
    const tone = STATUS_TONE[confession.ingestStatus] ?? '';

    return (
        <Card className="p-5 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                    <h3 className="font-semibold truncate">{confession.shortTitle}</h3>
                    <p className="text-xs text-muted-foreground line-clamp-2 mt-1">{confession.title}</p>
                </div>
                <Badge variant="outline" className={tone}>
                    {t(`confessions.status.${confession.ingestStatus}`)}
                </Badge>
            </div>

            <div className="text-xs text-muted-foreground space-y-1">
                <div>
                    <span className="font-medium">{t('confessions.tradition')}:</span> {confession.tradition}
                </div>
                <div>
                    <span className="font-medium">{t('confessions.year')}:</span> {String(confession.year)}
                </div>
                <div>
                    <span className="font-medium">{t('confessions.license')}:</span> {confession.license}
                </div>
                {confession.sectionType === 'sectioned' && (
                    <div>
                        <span className="font-medium">{t('confessions.sectionCount')}:</span> {confession.sectionCount}
                    </div>
                )}
                {progreso && sinEtiquetar(progreso) > 0 && (
                    <div className="text-warning font-medium">
                        {t('confessions.untaggedCount', { count: sinEtiquetar(progreso) })}
                    </div>
                )}
                {progreso && porRevisar(progreso) > 0 && (
                    <div>{t('confessions.pendingReviewCount', { count: porRevisar(progreso) })}</div>
                )}
            </div>

            <div className="flex gap-2 mt-auto">
                {confession.sectionType === 'sectioned' && (
                    <Button size="sm" variant="outline" onClick={onOpen} className="flex-1">
                        <BookOpen className="h-3 w-3 mr-1.5" />
                        {t('confessions.viewSections')}
                    </Button>
                )}
                <Button size="sm" variant="ghost" onClick={onIngest} disabled={ingesting}>
                    <RefreshCw className={`h-3 w-3 mr-1.5 ${ingesting ? 'animate-spin' : ''}`} />
                    {t('confessions.reingest')}
                </Button>
            </div>
        </Card>
    );
}
