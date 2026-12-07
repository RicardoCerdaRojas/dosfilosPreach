import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** La hora de ahora, renovada al volver a la app: el inicio puede quedar abierto días. */
export function useNow(): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const sub = AppState.addEventListener('change', (state) => {
            if (state === 'active') setNow(Date.now());
        });
        return () => sub.remove();
    }, []);
    return now;
}
