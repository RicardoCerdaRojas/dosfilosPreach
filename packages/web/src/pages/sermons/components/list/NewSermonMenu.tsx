import React from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Plus, Sparkles, Sprout } from 'lucide-react';
import { PASTORAL_SEED_STEP_ORDER } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { usePastoralFidelityGate } from '@/hooks/usePastoralFidelityGate';
import { useTranslation } from '@/i18n';

/**
 * «Nuevo sermón», en la barra única (fase 3.5). El estudio guiado aparece
 * solo con su flag; el editor en blanco está siempre: «ya estudié, solo
 * quiero escribir».
 */
export const NewSermonMenu: React.FC = () => {
    const { t } = useTranslation('sermons');
    const navigate = useNavigate();
    const gate = usePastoralFidelityGate();
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button size="sm" className="gap-1.5" aria-label={t('header.newButton')} data-testid="sermons-new">
                    <Plus className="h-4 w-4" aria-hidden />
                    <span className="hidden sm:inline">{t('header.newButton')}</span>
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuItem onClick={() => navigate('/dashboard/sermons/tutor')} className="cursor-pointer">
                    <Sparkles className="mr-2 h-4 w-4 text-primary-text" aria-hidden />
                    {t('header.generateWithTutor')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {gate.allowed && (
                    <DropdownMenuItem onClick={() => navigate('/dashboard/sermons/generate?new=true')} className="cursor-pointer">
                        <Sprout className="mr-2 h-4 w-4 text-success" aria-hidden />
                        <div className="flex flex-col">
                            <span>{t('list.guided', { count: PASTORAL_SEED_STEP_ORDER.length })}</span>
                            <span className="text-xs text-muted-foreground">{t('list.guidedHint')}</span>
                        </div>
                    </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => navigate('/dashboard/sermons/new')} className="cursor-pointer">
                    <FileText className="mr-2 h-4 w-4 text-muted-foreground" aria-hidden />
                    <div className="flex flex-col">
                        <span>{t('header.createBlank')}</span>
                        <span className="text-xs text-muted-foreground">{t('header.createBlankHint')}</span>
                    </div>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
};
