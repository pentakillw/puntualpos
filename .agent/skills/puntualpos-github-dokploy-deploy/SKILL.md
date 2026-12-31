---
name: puntualpos-github-dokploy-deploy
description: >
  Estándar obligatorio para subir PuntualPOS a GitHub y coordinar despliegues
  en Dokploy detrás del túnel Cloudflare servidor-dokploy sin romper
  producción (main) ni pruebas (staging).
---

# PuntualPOS — GitHub & Dokploy Deploy Skill

Usa estas reglas siempre que el usuario pida hacer commit, push, PR, merge o preparar un despliegue de **PuntualPOS**.

## Topología oficial (no alterar sin confirmación explícita)
- **Producción (`puntualpos-prod`)**: rama `main` -> dominio `https://puntualpos.com` -> túnel `servidor-dokploy` -> `http://192.168.1.78:3012` -> contenedor puerto `3000`.
- **Desarrollo / Pruebas (`puntualpos-staging`)**: rama `staging` -> dominio `https://staging.puntualpos.com` -> túnel `servidor-dokploy` -> `http://192.168.1.78:3014` -> contenedor puerto `3000`.
- **Puerto reservado del panel Dokploy**: `3000` en host (nunca asignar como `Published Port` de apps).

## Reglas de seguridad antes de subir
1. Verifica que `.gitignore` excluya `.env*`, `node_modules/`, `.next/`, `coverage/`, temporales y secretos locales (Supabase, PAC CFDI 4.0, Mercado Pago, Cloudinary).
2. Revisa `git status` y `git diff --cached` antes de cualquier push. Si detectas llaves, tokens o archivos sensibles ya rastreados o en historial, **detente y avisa** antes de publicar.
3. No incluyas datos mock/demo en código de producción ni archivos de respaldo locales.

## Flujo Git obligatorio
1. Ejecuta validaciones del proyecto con `pnpm` (`pnpm lint` y `pnpm build`, o los scripts activos del repo) y corrige errores reales antes de hacer commit.
2. Agrupa cambios en commits claros con formato convencional (`feat:`, `fix:`, `chore:`, `refactor:`).
3. Trabaja en `staging` para cambios de prueba; promociona a `main` solo cuando esté validado.
4. **Prohibido** ejecutar `git push --force` sobre `main`.

## Entrega obligatoria al terminar
Reporta siempre:
- Rama y hash del commit subido.
- Archivos sensibles/generados omitidos.
- Qué servicio en Dokploy debe redeployarse (`puntualpos-staging` o `puntualpos-prod`).
- Recordatorio de validar `NEXT_PUBLIC_APP_URL` y el mapeo de puertos (`3012` / `3014` -> `3000`) si hubo cambios de config.