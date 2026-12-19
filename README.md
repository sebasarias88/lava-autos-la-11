# Lava Autos La 11

Control diario del lavadero: vehículos, cobros, lo de cada lavador, inventario, gastos y reportes.
Vite + React + Cloudflare Workers + D1 + KV. Ver `docs/SPEC.md` y `DESIGN.md`.

## Desarrollo
```bash
pnpm install
pnpm db:migrate:local   # crea la base local en .wrangler/
pnpm dev                # http://localhost:5173 (la primera vez crea la cuenta del dueño)
```

## Primera puesta en producción (cuenta de Cloudflare del lavadero)
```bash
pnpm wrangler login                              # con la cuenta del lavadero
pnpm wrangler d1 create lava-autos-la-11         # copia el database_id en wrangler.jsonc
pnpm wrangler kv namespace create MEDIA_KV       # copia el id en wrangler.jsonc
pnpm db:migrate                                  # crea las tablas y los servicios con sus precios
pnpm setup:push                                  # llaves de notificaciones
pnpm run deploy
```
Luego abre la URL, crea la cuenta del dueño y agrega a los lavadores en Más → Lavadores.
