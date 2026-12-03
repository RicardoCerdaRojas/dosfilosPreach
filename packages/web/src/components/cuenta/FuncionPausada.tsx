import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { PauseCircle } from 'lucide-react';
import type { MotivoDePausa } from '@dosfilos/domain';
import { escucharPausas } from '@dosfilos/infrastructure';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n';
import { useSubscription } from '@/hooks/useSubscription';

/**
 * Las funciones que el acceso esencial pausa (fase 2, §4.2). Cada una dice
 * QUÉ HARÍA, no «error»: el pastor entiende qué recupera al elegir plan.
 */
export type FuncionPausable =
    | 'estudio' | 'exegesis' | 'biblioteca' | 'proyectos' | 'series' | 'analizador' | 'tutores' | 'consultar' | 'asistente';

/** De la etiqueta del servidor a la función que ve el pastor. */
export function funcionDeLaEtiqueta(feature: string | null): FuncionPausable {
    if (!feature) return 'asistente';
    if (feature.startsWith('sermon')) return 'estudio'; // también sermonWizard.*
    if (feature.startsWith('exegesis')) return 'exegesis';
    if (feature.startsWith('series')) return 'series';
    if (feature.startsWith('greekTutor') || feature.startsWith('hebrewTutor')) return 'analizador';
    if (feature === 'facultyChat') return 'tutores';
    if (feature === 'consultar') return 'consultar';
    return 'asistente';
}

export function DialogoDeFuncionPausada({ open, onOpenChange, funcion, motivo = 'pausada' }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    funcion: FuncionPausable;
    motivo?: MotivoDePausa;
}) {
    const { t } = useTranslation('navigation');
    const navigate = useNavigate();
    // El tope de consultas lo alcanza cualquier plan: «tu trabajo sigue intacto»
    // es del acceso esencial; a un plan pagado se le dice cuándo se renueva.
    const { vista } = useSubscription();
    const nota = motivo === 'cuota' && vista?.estado !== 'esencial' ? 'funcionPausada.seRenueva' : 'funcionPausada.intacto';
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md" data-testid="funcion-pausada">
                <DialogHeader>
                    <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                        <PauseCircle className="h-5 w-5 text-primary" aria-hidden="true" />
                    </div>
                    <DialogTitle>{t(motivo === 'cuota' ? 'funcionPausada.tituloCuota' : 'funcionPausada.titulo')}</DialogTitle>
                    <DialogDescription>{t(`funcionPausada.queHaria.${funcion}`)}</DialogDescription>
                </DialogHeader>
                <p className="text-sm text-muted-foreground">{t(nota)}</p>
                <DialogFooter className="gap-2 sm:gap-2">
                    <Button variant="outline" onClick={() => onOpenChange(false)}>{t('funcionPausada.ahoraNo')}</Button>
                    <Button onClick={() => { onOpenChange(false); navigate('/dashboard/subscription'); }}>
                        {t('funcionPausada.elegirPlan')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

interface PausaAbierta { funcion: FuncionPausable; motivo: MotivoDePausa }
const ContextoDePausa = createContext<((funcion: FuncionPausable, motivo?: MotivoDePausa) => void) | null>(null);

/**
 * Abre el diálogo cuando cualquier cliente del asistente avisa una pausa del
 * servidor (`escucharPausas`), o cuando una pantalla lo pide (`usePausa`).
 */
export function ProveedorDePausa({ children }: { children: ReactNode }) {
    const [abierta, setAbierta] = useState<PausaAbierta | null>(null);
    const mostrar = useCallback((funcion: FuncionPausable, motivo: MotivoDePausa = 'pausada') => setAbierta({ funcion, motivo }), []);
    useEffect(() => escucharPausas((p) => mostrar(funcionDeLaEtiqueta(p.feature), p.motivo)), [mostrar]);
    const valor = useMemo(() => mostrar, [mostrar]);
    return (
        <ContextoDePausa.Provider value={valor}>
            {children}
            {abierta && (
                <DialogoDeFuncionPausada open onOpenChange={(o) => { if (!o) setAbierta(null); }} funcion={abierta.funcion} motivo={abierta.motivo} />
            )}
        </ContextoDePausa.Provider>
    );
}

/** Para pantallas que saben de antemano que la función está pausada. Fuera del proveedor no hace nada. */
export function usePausa(): (funcion: FuncionPausable, motivo?: MotivoDePausa) => void {
    return useContext(ContextoDePausa) ?? (() => undefined);
}
