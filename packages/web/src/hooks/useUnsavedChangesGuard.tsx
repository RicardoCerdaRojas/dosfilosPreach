import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

/**
 * Avisa antes de salir con cambios sin guardar (fase 1 del módulo de
 * sermones). Antes la flecha «Volver», un enlace del menú, recargar o cerrar
 * la pestaña perdían todo lo escrito sin decir nada.
 *
 * - Recargar o cerrar: el aviso nativo del navegador (`beforeunload`).
 * - Enlaces internos (menú, migas): se interceptan en captura, antes que el
 *   `Link` de React Router. La app usa `BrowserRouter`, sin `useBlocker`.
 * - Acciones propias (la flecha «Volver»): `confirmLeave(accion)`.
 *
 * La flecha «atrás» del navegador NO se puede detener sin `useBlocker`; para
 * eso queda el borrador local del editor.
 */
export function useUnsavedChangesGuard(
    dirty: boolean,
    opts: {
        /** `true` = guardado y se puede salir; `false` = quedarse. */
        onSave?: () => Promise<boolean>;
        /** Si lo no guardado queda en un borrador local (cambia lo que dice el aviso). */
        keepsLocalDraft?: boolean;
    } = {},
): { confirmLeave: (accion: () => void) => void; dialog: ReactNode } {
    const { t } = useTranslation('sermonDetail');
    const navigate = useNavigate();
    const [pendiente, setPendiente] = useState<(() => void) | null>(null);
    const [guardando, setGuardando] = useState(false);
    const dirtyRef = useRef(dirty);
    dirtyRef.current = dirty;
    const paso = useRef(false);

    useEffect(() => {
        if (!dirty) return;
        const aviso = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', aviso);
        return () => window.removeEventListener('beforeunload', aviso);
    }, [dirty]);

    useEffect(() => {
        const alClic = (e: MouseEvent) => {
            if (!dirtyRef.current || e.defaultPrevented || e.button !== 0) return;
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // abre en otra pestaña: no se sale
            if (paso.current) return; // el clic que se repite tras confirmar
            const el = e.target as Element | null;
            // Un enlace DENTRO del texto que se edita: el clic es para poner el cursor.
            if (el?.closest?.('[contenteditable="true"]')) return;
            const a = el?.closest?.('a[href]') as HTMLAnchorElement | null;
            if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
            const destino = new URL(a.href, window.location.href);
            if (destino.origin !== window.location.origin) return;
            if (destino.pathname === window.location.pathname && destino.search === window.location.search) return;
            e.preventDefault();
            e.stopPropagation();
            const ruta = destino.pathname + destino.search + destino.hash;
            // Al confirmar se repite el MISMO clic: así corren los onClick del
            // enlace (cerrar el menú en móvil) y su state/replace. Si el enlace
            // ya no está, se navega a la ruta.
            setPendiente(() => () => {
                if (a.isConnected) {
                    paso.current = true;
                    try {
                        a.click();
                    } finally {
                        paso.current = false;
                    }
                } else {
                    navigate(ruta);
                }
            });
        };
        document.addEventListener('click', alClic, true);
        return () => document.removeEventListener('click', alClic, true);
    }, [navigate]);

    const confirmLeave = useCallback((accion: () => void) => {
        if (dirtyRef.current) setPendiente(() => accion);
        else accion();
    }, []);

    const salir = () => {
        const accion = pendiente;
        setPendiente(null);
        accion?.();
    };

    const guardarYSalir = async () => {
        if (!opts.onSave) return;
        setGuardando(true);
        try {
            if (await opts.onSave()) salir();
        } finally {
            setGuardando(false);
        }
    };

    const dialog = (
        <AlertDialog open={!!pendiente} onOpenChange={(open) => { if (!open && !guardando) setPendiente(null); }}>
            <AlertDialogContent data-testid="unsaved-changes-dialog">
                <AlertDialogHeader>
                    <AlertDialogTitle>{t('leaveDialog.title')}</AlertDialogTitle>
                    <AlertDialogDescription>
                        {t(opts.keepsLocalDraft ? 'leaveDialog.description' : 'leaveDialog.descriptionNoDraft')}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={guardando}>{t('leaveDialog.stay')}</AlertDialogCancel>
                    <Button
                        variant="outline"
                        onClick={salir}
                        disabled={guardando}
                        className="text-destructive-solid hover:text-destructive-solid-hover"
                    >
                        {t('leaveDialog.discard')}
                    </Button>
                    {opts.onSave && (
                        <Button onClick={guardarYSalir} disabled={guardando}>
                            {guardando ? t('form.saving') : t('leaveDialog.saveAndLeave')}
                        </Button>
                    )}
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );

    return { confirmLeave, dialog };
}
