import { FirebaseAvisosDeCuentaRepository } from '@dosfilos/infrastructure';

/** Los avisos de la cuenta que se muestran una sola vez (fase 2 del relanzamiento). */
export class AvisosDeCuentaService {
    constructor(private repository = new FirebaseAvisosDeCuentaRepository()) {}

    bienvenidaEsencialVista(userId: string): Promise<string | null> {
        return this.repository.bienvenidaEsencialVista(userId);
    }

    marcarBienvenidaEsencial(userId: string, clave: string): Promise<void> {
        return this.repository.marcarBienvenidaEsencial(userId, clave);
    }

    /** Guarda la zona del navegador si cambió (una lectura, y una escritura solo si hace falta). */
    async sincronizarZonaHoraria(userId: string, zona: string): Promise<boolean> {
        if (!zona || zona.length > 64) return false;
        if ((await this.repository.zonaHoraria(userId)) === zona) return false;
        await this.repository.guardarZonaHoraria(userId, zona);
        return true;
    }
}

export const avisosDeCuentaService = new AvisosDeCuentaService();
