# Diseño — Lava Autos La 11 ("Azul eléctrico")

## Ambiente
Vivo, limpio y moderno, como un carro recién lavado y brillado. Azul rey intenso con brillo cian; claro por defecto (se lee al sol en el patio). Agua en los detalles: burbujas que suben en las tarjetas principales, un barrido de luz de vez en cuando, gota en el logo.

## Paleta (tokens en `src/styles.css`)
| Token | Hex | Uso |
|---|---|---|
| foam | #EEF3FF | Fondo general |
| surface | #FFFFFF | Tarjetas |
| ink | #0B1736 | Texto |
| muted | #4B5878 | Texto secundario (AA) |
| line | #DCE4F7 | Bordes |
| chip | #E8EEFB | Rellenos neutros |
| deep | #1D4ED8 | Principal: botones, seleccionado |
| hero (`--hero-bg`) | #1E3FBF→#2563EB + brillo #22D3EE | Tarjetas principales, logo, botón + |
| soft | #DCE7FF | Rellenos azules suaves |
| aqua | #22D3EE | Brillo / detalles de agua (solo decoración) |
| aqua-soft / aqua-ink | #CFFAFE / #0E7490 | Estado "Lavando" |
| money / money-soft | #15803D / #DCFCE7 | **Solo plata**: ganancias, cobrar, pagos |
| amber / amber-soft | #B45309 / #FEF3C7 | Por cobrar, toca pagar, poco inventario |
| danger | #B42318 | Anular, errores |
| whatsapp | #1F8F4E | Botones de WhatsApp |

## Efectos
- Tarjetas principales: burbujas que suben y un barrido de luz cada ~7 s.
- Celebración (`useCelebrate`) al registrar un vehículo, cobrar y pagar a un lavador: el check se dibuja y estallan burbujas (1,5 s, se toca para saltar).
- Tarjetas que se encogen al tocarlas (spring), el estado cambia con una transición, el + gira al tocarlo, esqueletos con brillo.
- Todo se apaga con "reducir movimiento" (`MotionConfig reducedMotion="user"` + media queries).

## Tipografía
- **Outfit** (variable) en toda la app: redonda, amigable y muy legible, con números claros. Títulos y cifras en 700, texto en 400–600.
- Números tabulares en precios y horas. Mínimo 16 px en inputs (evita el zoom del iPhone).

## Interacción
- Navegación inferior con el **+** grande al centro (nuevo servicio). Hojas inferiores (bottom sheets) en el celular, panel lateral en escritorio.
- Objetivos táctiles ≥ 44 px (manos mojadas). Botón principal sólido azul con texto blanco.
- Motion: listas que entran escalonadas, tarjetas que salen suaves, cifras que cuentan hacia arriba, indicador de pestaña que se desliza. `MotionConfig reducedMotion="user"`.
- Estados: En espera (gris) → Lavando (cian, punto pulsando) → Listo (azul) → Entregado (gris) · Por cobrar (ámbar).

## Escritorio
Barra lateral con todas las secciones, contenido en dos columnas.
