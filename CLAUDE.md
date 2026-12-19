# Lava Autos La 11 — guía para Claude

Sistema para el lavadero de autos del tío de Sebastián (Armenia, Quindío). Reemplaza la hoja "Control diario" en papel.
**Lee primero `docs/SPEC.md` (qué hace) y `DESIGN.md` (cómo se ve).**

## Stack
Vite + React 19 + TypeScript + TanStack Router/Query + Tailwind 4 + Motion · Cloudflare Worker (`worker/`, solo `/api/*` y `/media/*`) · D1 (`migrations/`) · Workers KV (fotos) · Cron Triggers + Web Push. Todo en la capa gratis de Cloudflare, en la cuenta del lavadero. Mismo patrón que `tatiana-arias-studio`.

## Reglas
- Hablar con Sebastián en **español**; código, nombres y commits en **inglés**.
- **pnpm** siempre (nunca npm). Nunca `git push`, merge ni PR: Sebastián hace los push. Commits locales sí.
- Ramas: `feat/…`, `fix/…`, `chore/…` desde `develop`. Sugerir siempre el nombre de la rama.
- Antes de un commit: `pnpm typecheck` y `pnpm build` sin errores.
- **WhatsApp:** solo enlaces `wa.me` con el mensaje prellenado. Nunca la API de Meta ni bots.
- Mobile-first (iPhone 13 del dueño, Android viejos de los lavadores), correcto también en escritorio.
- Estados de carga en cada botón que haga peticiones, esqueletos en las listas, sin `<select>` nativo, Motion para entradas y salidas, sin código muerto.
- Fechas: guardar en UTC ISO y mostrar en America/Bogota (`shared/time.ts`). Dinero: enteros en pesos.
- **Dinero de los lavadores:** lo de cada lavador por servicio se congela al crear el servicio (`job_workers.share/pct/earning`). Cambiar un porcentaje o un precio nunca reescribe la historia.
- **Roles:** el dueño ve y hace todo; el lavador solo registra, mueve sus carros y ve lo suyo. Toda ruta del dueño llama `ownerOnly(user)` en el Worker. Un lavador nunca recibe lo que ganan los demás (`earning: null`).
- Explicar el porqué de los cambios de seguridad e infraestructura: Sebastián está aprendiendo.
