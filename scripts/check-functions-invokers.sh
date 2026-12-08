#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# ¿Cada callable desplegada acepta que la llamen?
#
# POR QUÉ EXISTE: `cancelExtraction` se desplegó sin el binding
# `roles/run.invoker` para `allUsers`. El navegador reportaba un error de CORS
# —el síntoma— y la causa era otra: Cloud Run rechazaba la petición ANTES de
# ejecutar el código, y una respuesta rechazada ahí no lleva cabeceras CORS.
# Todas las demás callables sí lo tenían. El botón «Cancelar» no funcionaba
# para nadie y el mensaje del navegador apuntaba al lugar equivocado.
#
# EL INVARIANTE ES CALCULABLE, así que se calcula:
#
#   Toda función exportada como `onCall` u `onRequest` la invoca un navegador,
#   así que su servicio de Cloud Run tiene que tener `allUsers` con
#   `roles/run.invoker`. La autorización de verdad la hacen App Check y el
#   token del usuario DENTRO del código; el binding sólo decide si el código
#   llega a correr.
#
#   Y al revés: un disparador o una función programada NO la llama un
#   navegador. `allUsers` ahí es superficie abierta sin motivo.
#
# DOS GENERACIONES: las Gen2 viven en Cloud Run (`roles/run.invoker`). Las
# Gen1 (`functions.…`, p. ej. `functions.runWith(…).https.onCall`) no tienen
# servicio de Cloud Run: su permiso es `roles/cloudfunctions.invoker` en la
# propia función. Antes el script sólo miraba Cloud Run y daba las Gen1 por
# «sin desplegar», sin revisar sus permisos.
#
# NO CORRE EN CI: consultar los bindings exige credenciales de GCP. Esto se
# corre después de desplegar, junto al humo. Es la mitad viva del chequeo que
# `check-functions-secrets.sh` hace en estático.
#
# Uso:
#   ./scripts/check-functions-invokers.sh            # compara lo desplegado
#   ./scripts/check-functions-invokers.sh --list     # sólo dice qué espera
#
# Exit codes:
#   0 = cada callable acepta invocación
#   1 = hay una callable sin binding (o un disparador abierto de más)
#   2 = falta gcloud, faltan credenciales, no se pudo leer una política o el
#       uso es incorrecto (si además falta un binding, sale 1)
# ─────────────────────────────────────────────────────────────────────────────

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT="${FIREBASE_PROJECT:-dosfilosapp}"
REGION="${FUNCTIONS_REGION:-us-central1}"

MODE=""
case "${1:-}" in
    --list) MODE=list ;;
    "")     ;;
    *)      echo "uso: $0 [--list]" >&2; exit 2 ;;
esac

bold() { printf '\033[1m%s\033[0m' "$1"; }
red() { printf '\033[31m%s\033[0m' "$1"; }
green() { printf '\033[32m%s\033[0m' "$1"; }
yellow() { printf '\033[33m%s\033[0m' "$1"; }

# ── Qué exporta el índice, y de qué tipo es cada cosa ────────────────────────
SCAN=$(cat <<'PY'
import os, re

SRC = 'packages/functions/src'
INDEX = os.path.join(SRC, 'index.ts')


def archivo_de(p):
    for cand in (p + '.ts', os.path.join(p, 'index.ts')):
        if os.path.isfile(cand):
            return cand
    return None


def sin_comentarios(texto):
    texto = re.sub(r'/\*.*?\*/', '', texto, flags=re.S)
    return re.sub(r'^\s*//.*$', '', texto, flags=re.M)


# `export { a, b } from './x'` — una entrada puede exportar varios nombres.
entradas = []
for m in re.finditer(r"export\s*\{([^}]*)\}\s*from\s*'(\.[^']+)'",
                     open(INDEX, encoding='utf-8').read()):
    destino = archivo_de(os.path.normpath(os.path.join(SRC, m.group(2))))
    if not destino:
        continue
    for nombre in re.findall(r'[A-Za-z0-9_]+', m.group(1)):
        entradas.append((nombre, destino))

for nombre, archivo in sorted(set(entradas)):
    texto = sin_comentarios(open(archivo, encoding='utf-8').read())
    # La cadena hasta el manejador: onCall en Gen2, o
    # functions.runWith(...).https.onCall en Gen1. Se corta también en `;` y
    # en el siguiente `export`, para no leer la declaración de otra función
    # cuando el manejador se pasa por referencia.
    # Límite conocido: una callable Gen2 envuelta en un helper
    # (`withAuth(onCall(...))`) sale como privada. Hoy no hay ninguna.
    decl = re.search(
        r'export\s+const\s+' + re.escape(nombre)
        + r'\s*(?::[^=]+)?=\s*([\s\S]*?)(?:\basync\b|=>|\bfunction\b|;|\bexport\b)',
        texto,
    )
    if not decl:
        continue
    cadena = decl.group(1).strip()
    if cadena.startswith('functions'):
        publica = re.search(r'\.https\s*\.\s*on(?:Call|Request)\b', cadena)
    else:
        publica = re.match(r'on(?:Call|Request)\b', cadena)
    tipo = 'publica' if publica else 'privada'
    print(f'{nombre} {tipo}')
PY
)

cd "$ROOT" || exit 2
FUNCIONES=$(python3 -c "$SCAN")

if [ "$MODE" = "list" ]; then
    printf '%s\n' "$FUNCIONES"
    exit 0
fi

command -v gcloud >/dev/null 2>&1 || {
    echo "$(red "✗") Falta gcloud. Este chequeo consulta los bindings desplegados."
    exit 2
}

echo "$(bold "Invocación de functions") — ¿lo desplegado acepta que lo llamen? ($PROJECT / $REGION)"
echo

POLITICAS=$(gcloud run services list \
    --region "$REGION" --project "$PROJECT" \
    --format="value(metadata.name)" 2>/dev/null) || {
    echo "$(red "✗") No se pudieron listar los servicios. ¿Sesión de gcloud activa?"
    exit 2
}

# Gen1: `gcloud functions list` deja vacío `environment` (o pone GEN_1).
GEN1=$(gcloud functions list \
    --regions "$REGION" --project "$PROJECT" \
    --format="value(name.basename(),environment)" 2>/dev/null) || {
    echo "$(red "✗") No se pudieron listar las funciones. ¿Sesión de gcloud activa?"
    exit 2
}
GEN1=$(printf '%s\n' "$GEN1" | awk -F'\t' '$1 != "" && $2 != "GEN_2" { print $1 }')

# Lee una política IAM en JSON por stdin; dice si `allUsers` tiene el rol $1.
abierta_con() {
    python3 -c "import json,sys
try:
    politica = json.load(sys.stdin)
except Exception:
    print('desconocido'); raise SystemExit
if not isinstance(politica, dict):
    print('desconocido'); raise SystemExit
enlaces = politica.get('bindings') or []
publica = any(b.get('role') == sys.argv[1] and 'allUsers' in b.get('members', [])
              for b in enlaces)
print('si' if publica else 'no')" "$1"
}

FALTAN=""
FALTAN_GEN1=""
ABIERTAS_DE_MAS=""
SIN_DESPLEGAR=""
DESCONOCIDAS=""
REVISADAS=0

while read -r nombre tipo; do
    [ -z "${nombre:-}" ] && continue
    servicio=$(printf '%s' "$nombre" | tr '[:upper:]' '[:lower:]')
    # Gen1 primero y por nombre exacto: el servicio de Cloud Run se busca en
    # minúsculas y podría coincidir con otro.
    if printf '%s\n' "$GEN1" | grep -qx "$nombre"; then
        gen=1
        abierta=$(gcloud functions get-iam-policy "$nombre" \
            --region "$REGION" --project "$PROJECT" --format=json 2>/dev/null \
            | abierta_con roles/cloudfunctions.invoker)
    elif printf '%s\n' "$POLITICAS" | grep -qx "$servicio"; then
        gen=2
        abierta=$(gcloud run services get-iam-policy "$servicio" \
            --region "$REGION" --project "$PROJECT" --format=json 2>/dev/null \
            | abierta_con roles/run.invoker)
    else
        SIN_DESPLEGAR="${SIN_DESPLEGAR}${nombre}\n"
        continue
    fi
    REVISADAS=$((REVISADAS + 1))

    if [ "$abierta" != "si" ] && [ "$abierta" != "no" ]; then
        DESCONOCIDAS="${DESCONOCIDAS}${nombre}\n"
    elif [ "$tipo" = "publica" ] && [ "$abierta" = "no" ]; then
        if [ "$gen" = "1" ]; then
            FALTAN_GEN1="${FALTAN_GEN1}${nombre}\n"
        else
            FALTAN="${FALTAN}${nombre}\n"
        fi
    elif [ "$tipo" = "privada" ] && [ "$abierta" = "si" ]; then
        ABIERTAS_DE_MAS="${ABIERTAS_DE_MAS}${nombre}\n"
    fi
done <<< "$FUNCIONES"

SALIDA=0

if [ -n "$FALTAN" ]; then
    echo "  $(red "✗") Callable(s) desplegadas que RECHAZAN la invocación antes de correr:"
    printf "$FALTAN" | while read -r fn; do
        [ -z "${fn:-}" ] && continue
        echo "        $(bold "$fn")"
    done
    echo
    echo "     El navegador va a reportar esto como error de CORS. No lo es."
    echo "     Arreglo, por función:"
    echo "       gcloud run services add-iam-policy-binding <servicio> \\"
    echo "         --region=$REGION --project=$PROJECT \\"
    echo "         --member=allUsers --role=roles/run.invoker"
    echo
    SALIDA=1
fi

if [ -n "$FALTAN_GEN1" ]; then
    echo "  $(red "✗") Callable(s) Gen1 desplegadas que RECHAZAN la invocación antes de correr:"
    printf "$FALTAN_GEN1" | while read -r fn; do
        [ -z "${fn:-}" ] && continue
        echo "        $(bold "$fn")"
    done
    echo
    echo "     Arreglo, por función:"
    echo "       gcloud functions add-iam-policy-binding <función> \\"
    echo "         --region=$REGION --project=$PROJECT \\"
    echo "         --member=allUsers --role=roles/cloudfunctions.invoker"
    echo
    SALIDA=1
fi

if [ -n "$DESCONOCIDAS" ]; then
    echo "  $(red "✗") No se pudo leer la política IAM de:"
    printf "$DESCONOCIDAS" | while read -r fn; do
        [ -z "${fn:-}" ] && continue
        echo "        $fn"
    done
    echo
    # Un binding que falta (1) pesa más que una lectura fallida (2).
    [ "$SALIDA" = "0" ] && SALIDA=2
fi

if [ -n "$ABIERTAS_DE_MAS" ]; then
    echo "  $(yellow "!") Disparador(es)/programada(s) con \`allUsers\` — superficie abierta sin motivo:"
    printf "$ABIERTAS_DE_MAS" | while read -r fn; do
        [ -z "${fn:-}" ] && continue
        echo "        $fn"
    done
    echo
fi

if [ -n "$SIN_DESPLEGAR" ]; then
    COUNT=$(printf "$SIN_DESPLEGAR" | grep -c . || true)
    echo "  $(yellow "!") $COUNT función(es) exportada(s) todavía sin desplegar (normal antes del primer deploy)."
    echo
fi

if [ "$SALIDA" = "0" ] && [ -z "$ABIERTAS_DE_MAS" ]; then
    echo "  $(green "✓") $REVISADAS función(es) revisada(s) (Gen1 y Gen2); los bindings coinciden con el tipo de disparador."
fi

exit "$SALIDA"
