import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

/**
 * Puente al módulo nativo del atril (sólo iOS). En Android, en la web y en las
 * pruebas no existe: todo se vuelve inerte en vez de fallar.
 */

export type TeclaEvent = { codigo: number; mayus: boolean; otroModificador: boolean };
/** Lo elegido en Ajustes › Apple Pencil para el doble toque. */
export type AccionDobleToque = 'ignorar' | 'goma' | 'anterior' | 'colores' | 'otra';

export type AtrilTeclasProps = ViewProps & {
    /** Escuchar el teclado (pedal, pasador o teclado Bluetooth). */
    teclas: boolean;
    /** Escuchar el doble toque del Apple Pencil. */
    lapiz: boolean;
    onTecla?: (event: NativeSyntheticEvent<TeclaEvent>) => void;
    onDobleToqueLapiz?: (event: NativeSyntheticEvent<{ accion: AccionDobleToque }>) => void;
};

type AtrilNativoModule = {
    /** iPadOS 26 o posterior: hay cómo pedir la pantalla fija. */
    puedeBloquearOrientacion?: boolean;
    bloquearOrientacion(bloquear: boolean): Promise<boolean>;
};

const modulo = requireOptionalNativeModule<AtrilNativoModule>('AtrilNativo');

/** `null` donde no hay módulo nativo: quien lo use no dibuja nada. */
export const AtrilTeclasView: ComponentType<AtrilTeclasProps> | null = modulo
    ? requireNativeView<AtrilTeclasProps>('AtrilNativo')
    : null;

/** Si este iPad puede fijar la pantalla. Si no, la opción no se ofrece. */
export const puedeBloquearOrientacion = modulo?.puedeBloquearOrientacion === true;

/**
 * Pide que la pantalla no gire (o que vuelva a girar). `false`: este sistema
 * no tiene cómo pedirlo. Aunque devuelva `true`, iPadOS puede no respetarlo.
 */
export async function bloquearOrientacion(bloquear: boolean): Promise<boolean> {
    if (!modulo) return false;
    return modulo.bloquearOrientacion(bloquear);
}
