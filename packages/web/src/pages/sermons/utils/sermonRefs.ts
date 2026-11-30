/**
 * Los pasajes de un sermón para mostrar. Algunos sermones viejos guardan
 * varios en un solo texto separado por «;» o «,»: se separan y se recortan
 * para que la tarjeta o la fila no se desborden.
 */
export function sermonRefs(bibleReferences: readonly string[] | undefined, max = 2): { preview: string; full: string; count: number } {
    const todas = (bibleReferences ?? []).flatMap((r) => (typeof r === 'string' ? r.split(/;\s*|,\s+(?=\D)/).map((x) => x.trim()).filter(Boolean) : []));
    const extra = todas.length > max ? ` +${todas.length - max}` : '';
    return { preview: todas.slice(0, max).join('; ') + extra, full: todas.join('; '), count: todas.length };
}
