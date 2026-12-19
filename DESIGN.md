# Diseño — Lava Autos La 11 ("Espuma")

## Ambiente
Limpio, fresco y moderno, como un carro recién lavado. Claro por defecto (se lee al sol en el patio). Agua y espuma en detalles (burbujas en las tarjetas principales, gota en el logo), nunca como decoración pesada.

## Paleta (tokens en `src/styles.css`)
| Token | Hex | Uso |
|---|---|---|
| foam | #F3F7FA | Fondo general |
| surface | #FFFFFF | Tarjetas |
| ink | #0B2233 | Texto |
| muted | #5B6B78 | Texto secundario (AA) |
| line | #E2E9EF | Bordes |
| chip | #EEF2F5 | Rellenos neutros |
| deep | #0A4D7A | Principal: botones, seleccionado, tarjetas héroe |
| soft | #E6F1F8 | Rellenos azules suaves |
| aqua | #14B8C4 | Detalles de agua (solo decoración) |
| aqua-soft / aqua-ink | #DDF6F8 / #0A6B73 | Estado "Lavando" |
| money / money-soft | #2F7A12 / #E7F7D6 | **Solo plata**: ganancias, cobrar, pagos |
| amber / amber-soft | #A15C07 / #FDF0D5 | Por cobrar, toca pagar, poco inventario |
| danger | #B42318 | Anular, errores |
| whatsapp | #1F8F4E | Botones de WhatsApp |

## Tipografía
- **Bricolage Grotesque** (display): títulos, placas y cifras grandes.
- **Figtree** (UI): todo lo demás. Números tabulares. Mínimo 16 px en inputs.

## Interacción
- Navegación inferior con el **+** grande al centro (nuevo servicio). Hojas inferiores (bottom sheets) en el celular, panel lateral en escritorio.
- Objetivos táctiles ≥ 44 px (manos mojadas). Botón principal sólido azul con texto blanco.
- Motion: listas que entran escalonadas, tarjetas que salen suaves, cifras que cuentan hacia arriba, indicador de pestaña que se desliza. `MotionConfig reducedMotion="user"`.
- Estados: En espera (gris) → Lavando (aqua, punto pulsando) → Listo (azul) → Entregado (gris) · Por cobrar (ámbar).

## Escritorio
Barra lateral con todas las secciones, contenido en dos columnas.
