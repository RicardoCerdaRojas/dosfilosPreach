import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase-functions/v1', () => ({ runWith: () => ({ auth: { user: () => ({ onCreate: (h: unknown) => h }) } }) }));
vi.mock('firebase-functions', () => ({ runWith: () => ({ auth: { user: () => ({ onCreate: (h: unknown) => h }) } }) }));
vi.mock('../resendClient', () => ({ resend: {} }));

const { entroConGoogle } = await import('../sendWelcomeEmail');

describe('entroConGoogle (bienvenida sin enlaces de contraseña)', () => {
    it('cuenta de Google: sí', () => {
        expect(entroConGoogle({ providerData: [{ providerId: 'google.com' }] } as never)).toBe(true);
    });
    it('correo y contraseña, o creada por el servidor sin proveedor: no', () => {
        expect(entroConGoogle({ providerData: [{ providerId: 'password' }] } as never)).toBe(false);
        expect(entroConGoogle({ providerData: [] } as never)).toBe(false);
    });
});
