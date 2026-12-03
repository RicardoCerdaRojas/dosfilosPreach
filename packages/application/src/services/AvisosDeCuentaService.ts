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
}

export const avisosDeCuentaService = new AvisosDeCuentaService();
