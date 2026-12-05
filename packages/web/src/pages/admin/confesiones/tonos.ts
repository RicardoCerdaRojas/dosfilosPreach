/** Colores de los niveles doctrinales y del estado de carga, con los tokens del tema. */
export const DOCTRINE_LEVEL_TONE: Record<string, string> = {
    core: 'bg-destructive/15 text-destructive border-destructive/30',
    distinctive: 'bg-warning/15 text-warning border-warning/30',
    'open-evangelical': 'bg-success/15 text-success border-success/30',
};

export const STATUS_TONE: Record<string, string> = {
    complete: 'bg-success/15 text-success border-success/30',
    partial: 'bg-warning/15 text-warning border-warning/30',
    pending: 'bg-muted text-muted-foreground border-muted-foreground/30',
    'not-applicable': 'bg-muted/50 text-muted-foreground border-muted-foreground/20',
};
