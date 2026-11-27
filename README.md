# kovofrank.cz – web Kovovýroby Jiří Frank

Statický web v Astro 5 (TypeScript, vlastní CSS), animace obrábění v Three.js, poptávky přes PHP endpoint.

## Vývoj

```
npm install
npm run dev        # web na http://localhost:8137
npm run php        # PHP endpoint poptávky na :8138 (dev server na něj přesměruje /api)
```

Test poptávkového backendu (posílá jen do lokálního zachytávače, žádný skutečný e-mail):

```
php scripts/test-poptavka.php
```

## Sestavení a nasazení

```
npm run build      # výstup v dist/
php -S localhost:8140 -t dist scripts/php-router.php   # lokální test produkční verze
```

Na hosting se nahrává obsah `dist/` (včetně `.htaccess` a složky `api/`).
Postup pro poptávkový formulář (config.php, limity PHP, SPF/DKIM, test po nasazení): `docs/poptavka-nasazeni.md`.

## Podklady

- `docs/fakta.md`: jediný zdroj ověřených faktů o firmě
- `docs/texty.md`: texty všech stránek, včetně míst k potvrzení klientem (`[POTVRDIT]`, `[DOPLNIT]`)
- `docs/design-koncept.md`, `docs/ux-architektura.md`, `docs/inspirace.md`: designový koncept, struktura, rešerše
- `archive/`: předchozí verze webu

## Náhled na GitHub Pages

Každý push do `main` sestaví náhled na https://petaholec.github.io/kovofrank/ (`.github/workflows/pages.yml`).
Náhled běží pod cestou `/kovofrank` (`BASE_PATH`), nemá PHP backend, formulář v něm neodesílá
a stránky mají `noindex`. Odkazy ve zdrojích proto skládejte přes `u('/cesta')` z `src/lib/site.ts`.
Lokálně: `BASE_PATH=/kovofrank PUBLIC_PREVIEW=1 npx astro build`.
