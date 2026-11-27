# UX architektura – Kovovýroba Jiří Frank

Cíl: do minuty rozhodnout „umí to vyrobit?“ a odeslat výkres. Texty jen podle `fakta.md`.

## 0. Zjištění z dat

- **Fotky nestačí na full-bleed:** maximum 800×600, `slide*.jpg` jsou triptychy 978×312, dílna 294×196. Nutné focení dílny (6+ snímků ≥ 2400 px); stávající fotky nikdy nad nativní šířku.
- **Produkty:** 87 fotek = 64 výrobků. Poměry 51× 4:3, 23× 16:9, 11× jiné, 3:4 jen jednou; pozadí i bílá a dřevěná deska. Materiál v názvu jen u 18 (ocel 8, hliník 7, mosaz 3).
- **Služby:** fakta mají 9; osm vznikne sloučením obou konstrukčních.
- **Ověřit u klienta:** MN80A kleštiny Ø10, nebo Ø25; doba odpovědi (neslibujeme); výkres a 3D model pro prototypovou sekvenci chybí.
- **Kontrast:** #F28C28 na světlé 2,15:1. Text na oranžové vždy #101214; oranžový text jen na tmavé.

## 1. Navigace a toky

**Desktop:** plná lišta #101214, 64 px, stále viditelná: logo, Služby (4 podstránky), Výrobky, Stroje, Fotogalerie, O firmě, Kontakt, 602 536 359, **Poslat výkres**.

**Mobil:** lišta 56 px, logo a slovo „Menu“. Overlay začíná akcemi (Poslat výkres, Zavolat s pracovní dobou), pak stejné odkazy.

**Fixní mobilní CTA: ano.** Spodní lišta 56 px: **Poslat výkres** (2/3), Zavolat (1/3; mimo Po–Pá 7–14 E-mail). Objeví se po odjetí hero CTA. Skrytá na `/poptavka`, v detailu výrobku a při otevřené klávesnici.

| Úkol | Cesta |
|---|---|
| Umíte to vyrobit? | Limity v hero bez kliknutí → `/sluzby/*` → `/poptavka?typ=soustruzeni` |
| Podobná práce | Výrobky → filtr typu → detail → „Jak se vyrábělo“ → Poptat podobný výrobek |
| Pošlu výkres | CTA odkudkoli → `/poptavka`, první pole výkres → kontakt → odeslat |

## 2. Stránky

- **`/sluzby`:** obrábění (rozcestník) → příprava výroby (rozsah) → zámečnické práce a pískování → CTA.
- **`/sluzby/soustruzeni`, `/frezovani`:** H1 s limity (rozhodnutí) → stroje (důkaz) → varianty práce → fotky → CTA s typem.
- **`/sluzby/kusova-a-maloseriova-vyroba`:** rozsah zakázek → odlitky, atypické díly → výrobky → CTA.
- **`/sluzby/prototypy`:** výkres → model → díl → funkční vzorky podle oborů → přípravky → CTA.
- **`/produkty`:** H1 a filtr → katalog → showcase → CTA.
- **`/vybaveni`:** srovnávací tabulka 5 strojů → soustruhy → frézky → CTA.
- **`/fotogalerie`:** série bez duplicit (19 záznamů, 17 názvů) → světlo s kotvou `#serie` → odkaz na výrobek.
- **`/o-firme`:** Zbrojovka a rok 1996 (původ) → certifikáty (doklad) → dentální implantáty → obory → CTA.
- **`/kontakt`:** telefon, e-mail, hodiny → adresa a statická mapa → IČ, DIČ.
- **`/poptavka`:** formulář → přímý kontakt.
- **`/ochrana-osobnich-udaju`:** správce, účel, doba uložení příloh.

**Home, desktop** (pořadí ze zadání; střídání tmavá/světlá vychází):

```
logo  Služby Výrobky Stroje Fotogalerie O·firmě Kontakt  602… [POSLAT VÝKRES]
== 1 HERO, odpověď bez scrollu, tmavá, 100svh =========================
SOUSTRUŽENÍ                 ████████ foto dílny až k okraji ████████
A FRÉZOVÁNÍ                 ████████████████████████████████████████
PODLE VÝKRESU               ████████████████████████████████████████
[POSLAT VÝKRES] Výrobky→ Materiály→
ø0,5–Ø380 mm │ délka 750 mm │ 370×170×320 mm │ kusy, malé série
== 2 SOUSTRUŽENÍ, scroll obrábí díl, sticky 250svh ====================
limity, závity, kužely      [WebGL: oranžový jen břit]   Přeskočit↓
== 3 FRÉZOVÁNÍ, totéž, #1C2023, sticky 250svh =========================
== 4 PROTOTYPY, výkres→model→díl, světlá, sticky 200svh ===============
== 5 MATERIÁLY, ověření materiálu, tmavá ==============================
▸oceli nerez titan barevné hliník plasty   ██ textura ██ [Poptat]
== 6 SLUŽBY, váha podle významu, #1C2023 ==============================
SOUSTRUŽENÍ→ FRÉZOVÁNÍ→ obří řádky │ 4 řádky přípravy │ 2 doplňky větou
== 7 VÝROBKY, důkaz, nativní poměry, světlá ===========================
== 8 STROJE, tabulka s fotkou dílny, tmavá ============================
== 9 O FIRMĚ, důvěra, světlá ==========================================
== 10 CTA, obří věta, telefon, tmavá ==================================
```

**Home, mobil** (bez pinů a WebGL):

```
logo               Menu
█████ foto 4:3 █████
SOUSTRUŽENÍ A FRÉZOVÁNÍ
[POSLAT VÝKRES]
-- ROZSAH: 4 řádky
-- VÝROBKY: swipe 6
-- SOUSTRUŽENÍ: SVG+foto
-- FRÉZOVÁNÍ: SVG+foto
-- MATERIÁLY: 6 pruhů
-- PROTOTYPY: 3 snímky
-- SLUŽBY: seznam
-- STROJE: 2 skupiny
-- O FIRMĚ: 3 věty
-- CTA, adresa
[POSLAT VÝKRES][ZAVOLAT]
```

Změny proti desktopu:
- Rozsah je samostatný blok; výrobky se posouvají ze 7. na 3. místo (důkaz před zážitkem).
- **Náhrada WebGL:** inline SVG řez ≤ 6 kB, špička nástroje se posouvá se scrollem bez pinu, vedle reálná fotka. Totéž na tabletech a při selhání WebGL2.
- Materiály: pruhy textury viditelné naráz, bez interakce. Prototypy: snímky pod sebou.

## 3. `/produkty`

**Filtry:** **typ dílu** (cca 8 hodnot, ruční mapování 64 názvů) a **materiál** (ocel, hliník, mosaz, dokud klient neotaguje zbylých 46). V dimenzi jedna hodnota, mezi dimenzemi AND. U hodnot počet, nulové neaktivní, takže prázdný stav nenastane. Změna okamžitá, `aria-live` s počtem, stav v `?typ=hridele&material=ocel`. Mobil: dva nativní `<select>`. Bez JS: vše pod nadpisy typů, filtry jsou kotvy.

**Karta:** fotka nikdy neořezaná (pravítko dává měřítko). Řádky stejné výšky čistým CSS: `flex: var(--ar) 1 calc(var(--ar) * 260px)`, mobil 120 px; zvládne všechny poměry, nulové CLS. Pod fotkou název, „Hřídele · ocel“, „3 snímky“. Rohy max. 2 px. Hover: podtržení názvu, bez zoomu a oranžové.

**Detail: panel, ne lightbox** (nese CTA a vazby). `<dialog>` přes celou plochu: 8/12 fotka s miniaturami, 4/12 název, typ, známý materiál, „Jak se vyrábělo“ (`/fotogalerie#serie`), 3 příbuzné. Mobil pod sebou, CTA dole. URL `/produkty#drazkova-hridel`: `pushState`, zpět zavře; Esc, ←/→ v rámci filtru; fokus zpět na kartu. Hash = `id` karty, bez JS na ni doskočí.

**Poptat podobný výrobek:** `/poptavka?vyrobek=drazkova-hridel`. Formulář ukáže pruh s miniaturou, názvem a „Odebrat“; popis se nepředvyplňuje. Bez JS PHP čte slug z `Referer`.

**Showcase:** pod katalogem, nahoře kotva. Díly s fotkami kusu i výroby: závit d65, táhlo s oblým závitem, uložení pro ventil. Sticky 150svh na díl: hotový díl → 2 fotky výroby → CTA, ze světlé do tmavé. Mobil: fotky pod sebou.

## 4. `/poptavka`

Jedna stránka bez kroků; začíná tím, co uživatel drží v ruce.

| Skupina | Pole | Povinné |
|---|---|---|
| Díl | výkres; popis | jedno z nich |
| | typ výroby (výchozí „Nevím, posuďte“) | ne |
| | materiál (výchozí „Dle výkresu“) | ne |
| | množství; termín (volný text) | ne |
| Kontakt | jméno a příjmení; e-mail | ano |
| | firma; telefon | ne |

**Validace:** nikdy při psaní. Na blur jen u vyplněného pole, soubor hned po výběru. Po neúspěšném odeslání souhrn s fokusem a odkazy na pole, opravy pak živě.

**Upload** (jeden multipart POST, max. 5 souborů / 20 MB, ověřit hosting a `accept` na iOS):
- prázdný: „Vybrat soubor“, na desktopu i drop zóna;
- ověřený: název, velikost, Odebrat;
- odmítnutý: důvod, ostatní soubory zůstávají;
- odesílání: procenta, Zrušit;
- přerušený: vše zachováno, Zkusit znovu.

Server kontroluje příponu i obsah (`%PDF`, `ISO-10303-21`, sekce DXF); MIME je u STEP/DXF nespolehlivý.

**Úspěch:** formulář nahradí „Poptávka je odeslaná“ s fokusem, rekapitulací a telefonem, bez slibu termínu.

**Selhání:** 413 nabídne poslání na info@kovofrank.cz. Síť/5xx: data zůstávají, Zkusit znovu, e-mail, telefon. PHP poptávku uloží před odesláním mailu.

**Bez JS:** nativní POST. PHP validuje a pošle 303 na `/poptavka#odeslano` (zpráva přes `:target`); při chybě vykreslí formulář s hodnotami a vyzve k novému připojení souboru. Honeypot, bez CAPTCHA.

## 5. Přístupnost a výkon

- **Mechanika:** CSS `sticky`, výška jen pod třídou `motion` z `<head>`; nativní scroll, bez pin-spaceru. `motion` = ≥ 1024 px, `pointer: fine`, výška ≥ 700 px (zoom 200 % ji vypne), WebGL2, bez Save-Data a reduced motion.
- **Klávesnice:** před scénou „Přeskočit animaci“, viditelné při fokusu; odkazy ve scéně dostupné v každé fázi; materiály jako `radiogroup`.
- **Reduced motion:** bez sticky, WebGL a reveal; poster finálního stavu a celý text.
- **Texty:** kroky jsou HTML, canvas `aria-hidden`, poster s `alt`. Vřeteno se točí jen při scrollu.
- **Ostatní:** fokus ring neoranžový; cíle na mobilu ≥ 44 px; `scroll-padding-bottom` pod fixní lištu.

| Stránka (gzip) | LCP | Obrázky | JS | Celkem |
|---|---|---|---|---|
| `/` desktop | foto | 180 kB | 50 kB | 400 kB |
| `/` mobil | foto | 70 kB | 10 kB | 220 kB |
| `/sluzby*` | H1/foto | 120 kB | 50 kB | 300 kB |
| `/produkty` | 1. fotka | 150 kB | 60 kB | 350 kB |
| `/vybaveni`, `/o-firme`, `/fotogalerie` | foto | 150 kB | 15 kB | 320 kB |
| `/kontakt`, `/poptavka` | H1 | 30 kB | 15 kB | 150 kB |
| `/ochrana-osobnich-udaju` | text | 0 | 0 | 80 kB |

Three.js a scéna ≤ 210 kB navíc, jen pod `motion`, načtení 1 viewport předem. GSAP na mobilu až u SVG.

- **LCP < 2,5 s:** AVIF, `fetchpriority=high`, preload jen `sofia-xc-latin`. Reveal ≤ 600 ms bez prodlevy, jen transform, nikdy `opacity: 0` na H1.
- **CLS < 0,1:** `width/height` všude; fallback fontu se `size-adjust` (obří nadpisy jsou hlavní riziko); poster a canvas stejný box.
- **INP < 200 ms:** `renderer.compileAsync`, DPR ≤ 1,5, render jen v aktivní scéně; katalog `content-visibility: auto`.
