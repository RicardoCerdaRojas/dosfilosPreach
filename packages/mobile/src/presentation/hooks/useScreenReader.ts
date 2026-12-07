import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** ¿Está prendido VoiceOver? Escucha los cambios mientras la pantalla vive. */
export function useScreenReader(): boolean {
    const [on, setOn] = useState(false);
    useEffect(() => {
        let alive = true;
        void AccessibilityInfo.isScreenReaderEnabled().then((value) => {
            if (alive) setOn(value);
        });
        const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
        return () => {
            alive = false;
            sub.remove();
        };
    }, []);
    return on;
}
