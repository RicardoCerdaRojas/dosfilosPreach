import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Loader2, CheckCircle2 } from 'lucide-react';
import { useTranslation } from '@/i18n';
import { useUpdateSectionDoctrineLevel } from '@/hooks/admin/useUpdateSectionDoctrineLevel';
import type { ConfessionSection, DoctrineLevel } from '@dosfilos/domain';
import { DOCTRINE_LEVEL_TONE } from './tonos';

interface SectionRowProps {
    section: ConfessionSection;
    confessionId: string;
    onChanged: () => void;
}

export function SectionRow({ section, confessionId, onChanged }: SectionRowProps) {
    const { t } = useTranslation('admin');
    const { update, isLoading } = useUpdateSectionDoctrineLevel();
    const [pendingLevel, setPendingLevel] = useState<DoctrineLevel | undefined>(undefined);

    const level = pendingLevel ?? section.doctrineLevel;
    const isPendingReview = !!section.doctrineLevel && section.reviewStatus !== 'reviewed';

    const handleLevelChange = async (next: DoctrineLevel) => {
        setPendingLevel(next);
        const ok = await update({
            confessionId,
            sectionId: section.sectionId,
            doctrineLevel: next,
        });
        if (ok) onChanged();
        else setPendingLevel(undefined);
    };

    const handleMarkReviewed = async () => {
        const ok = await update({
            confessionId,
            sectionId: section.sectionId,
            reviewStatus: 'reviewed',
        });
        if (ok) onChanged();
    };

    return (
        <Card className="p-4">
            <div className="flex items-center gap-2 mb-2 flex-wrap">
                <Badge variant="outline" className="font-mono text-xs">{section.sectionReference}</Badge>
                {section.title && <h3 className="font-semibold text-sm">{section.title}</h3>}

                <div className="ml-auto flex items-center gap-2">
                    {level && (
                        <Badge variant="outline" className={`text-xs ${DOCTRINE_LEVEL_TONE[level] ?? ''}`}>
                            {level}
                        </Badge>
                    )}
                    {isPendingReview && (
                        <Badge variant="outline" className="text-xs bg-warning/15 text-warning border-warning/30">
                            {t('confessions.reviewPending')}
                        </Badge>
                    )}
                    {section.reviewStatus === 'reviewed' && (
                        <Badge variant="outline" className="text-xs bg-success/15 text-success border-success/30">
                            <CheckCircle2 className="h-3 w-3 mr-1" />
                            {t('confessions.reviewed')}
                        </Badge>
                    )}
                </div>
            </div>
            <p className="text-sm leading-relaxed mb-3">{section.text}</p>
            {section.es?.text && (
                <div className="text-sm leading-relaxed mb-3 border-l-2 border-border pl-3" lang="es">
                    <span className="text-xs font-semibold text-muted-foreground">{t('confessions.spanishText')}: </span>
                    {section.es.text}
                    {section.es.note && <span className="block text-xs text-muted-foreground mt-1">{section.es.note}</span>}
                </div>
            )}

            {section.levelRationale && (
                <div className="text-xs text-muted-foreground italic bg-muted/30 rounded p-2 mb-3">
                    <span className="font-semibold not-italic">{t('confessions.rationale')}: </span>
                    {section.levelRationale}
                </div>
            )}

            <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-muted-foreground">{t('confessions.levelLabel')}:</span>
                <Select
                    value={level ?? ''}
                    onValueChange={(v) => handleLevelChange(v as DoctrineLevel)}
                    disabled={isLoading}
                >
                    <SelectTrigger className="h-8 w-48 text-xs">
                        <SelectValue placeholder={t('confessions.levelPlaceholder')} />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="core">core</SelectItem>
                        <SelectItem value="distinctive">distinctive</SelectItem>
                        <SelectItem value="open-evangelical">open-evangelical</SelectItem>
                    </SelectContent>
                </Select>
                {isPendingReview && (
                    <Button size="sm" variant="outline" onClick={handleMarkReviewed} disabled={isLoading}>
                        <CheckCircle2 className="h-3 w-3 mr-1.5" />
                        {t('confessions.markReviewed')}
                    </Button>
                )}
                {isLoading && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
            </div>
        </Card>
    );
}
