# Inspirace pro redesign: Kovovýroba Frank

Čteno 8. 11. 2026. **Omezení:** nástroj četl text a strukturu stránek, ne jejich vykreslení, takže vizuální poznámky vycházejí z popisků a rozložení a animace nešlo posoudit. Kern, Haas a Xometry přístup zablokovaly: Kern je doložen z odborného tisku a brožury, Xometry z výsledků vyhledávání, Haas není hodnocen. Formuláře Mazaku a Ardelu se nenačetly. Hodnoty `[…]` musí dodat dílna.

## 1. Weby

- **[Hermle](https://www.hermle.de/en/machining-centres-automation/models/machining-centre-c-400-gen2/):** korporátní čistota, slider vede na uživatelské reporty. Stroj jako tabulka (850 × 700 × 500 mm, kolizní kruh Ø 885 mm), aplikace s materiálem. [Formulář](https://www.hermle.de/en/contact/) chce povinně celou adresu. *Poučení: díl + číslo materiálu.*
- **[Mazak](https://www.mazak.com/us-en/products/):** katalog tabulek, méně fotek. Sloupce sklíčidlo, max. průměr, max. délka. „Request a Quote“ v hlavičce. *Poučení: srovnatelné sloupce a poctivý popisek „shown with optional equipment“.*
- **[DMG Mori](https://us.dmgmori.com/products/machines/turning/universal-turning/nlx/nlx-2500):** rozsahy v mm i palcích, videa, konfigurátor a „Product inquiry“. Technická data za účtem. *Poučení: nic neschovávat.*
- **[Sandvik Coromant](https://www.sandvik.coromant.com/en-us/knowledge/threading):** bílý katalog s dlaždicemi, ceny po přihlášení. Závity jako kontrolní seznamy a tabulka profilů (použití, tvar, typ, kód). *Poučení: znalostní tabulka buduje autoritu.*
- **[Starrag](https://www.starrag.com/en-us/):** zdržené karty, video, příběh „9 000 hodin“. Kontakt jen e-mail a zpráva. *Poučení: příběh nést jedním číslem.*
- **[Renishaw](https://www.renishaw.com/en/):** velké fotky, specifikace až v dokumentaci. Závěrečná mřížka šesti cest včetně „Expert advice or quotations“. *Poučení: třídit poptávky podle záměru.*
- **[Mebsa](https://www.mebsa.es/en/)** ([Awwwards 2016](https://www.awwwards.com/sites/mebsa-precision-machining), „obrábění jako šperk“): velké fotky, jmenované stroje, „setina milimetru“, „Request information“. *Poučení: FAQ o tolerancích a sériích připraví poptávku.*
- **[Haruchika](https://www.haruchika.co.jp/)** ([Awwwards 2025](https://www.awwwards.com/sites/haruchika-manufacturing-co-ltd)): střídání tmavých a světlých sekcí, karty 01–08. Nabídka nejdříve za 2 pracovní dny, prototyp za 2 týdny, telefon i exkurze. *Poučení: rychlost uvádět číslem.*
- **[Oguro](https://oguro-mfg.com/)** ([Awwwards 2024](https://www.awwwards.com/sites/oguro)): obraz napřed, soustružené díly zřejmě v kulatých výřezech, ±1/100 mm, formulář nebo telefon. *Poučení: malá fotka jako sbírkový předmět.*
- **[Scovie Precision Turning](https://scovieprecisionturning.com/capabilities/):** prostý web malé dílny. Jmenuje ruční Hardinge, ±0,0001″, Ø 6″, 20″ mezi hroty. Jen kontakt. *Poučení: ruční stroj je schopnost, ne omluva.*

## 2. Co signalizuje skutečnou kompetenci

- **Rozsah s mezními podmínkami:** průměr, délka, hmotnost, kolizní kruh místo „velké díly“.
- **Materiál jako označení:** Hermle uvádí 1.2367, 1.4404, AlMgSi1 přímo u dílu.
- **Stroje jmenovitě:** Mebsa „dvě Hermle C32“, Haruchika počty podle typů.
- **Tolerance s kontextem:** [Kern Evo](https://www.dksh.com/sites/dksh_cn/downloads/1412898329732/prospekt_kern_evo_englisch.pdf) Pa ±0,5 µm dle VDI/DGQ 3441; [uživatel Kernu](https://www.etmm-online.com/milling-more-accurately-than-you-can-measure-a-1051469/) má místnost ±0,05 K a protokoly na vyžádání. Oproti tomu [„tight tolerances“](https://vprecision.com/) bez hodnoty nic neříká.
- **Provozní sliby:** dny do nabídky, týdny do prototypu.
- **Procesy:** v přečteném textu šlo o videa nebo seznamy, vysvětlující animaci jsem nenašel. Možná příležitost; ověřit v prohlížeči.

## 3. Co je dělá stejnými (vyhnout se)

- **Hesla bez obsahu:** „Milling at its best“, [„Driven by passion for precision“](https://www.mikron.com/), „Standard is never enough“, „REDEFINE EXCELLENCE“.
- **Závěrečná otázka:** „Do you have any questions?“ (Hermle), [„…a project you would like to discuss?“](https://www.machining.com/) (GF, nyní United Machining), „…a project in mind?“ (Mebsa).
- **Slider, dlaždice, „Learn more“**, oborové segmenty a roky historie ([Tornos](https://www.tornos.com/en), Renishaw, Mikron).
- **Specifikace za přihlášením nebo PDF** a stěna certifikátů bez dat ([Ardel](https://www.ardelengineering.com/)).
- **Pozor na naši paletu:** [šablona zdarma](https://zadie.com/templates/free-machine-shop-website-template/) nabízí tmavou modrou, oranžovou a blueprint mřížku. Mřížka v pozadí proto nepřipadá v úvahu.

## 4. Pět nápadů pro Franka

1. **Datasheet místo hesla:** hero je tabulka: TOS `[typ]`, Ø `[…]` × `[…]` mm, kusy `[…]`, odpověď do `[…]` dnů. Plus „Co neděláme“; tento filtr jsem na přečtených webech nenašel.
2. **Karta dílu jako důkaz:** fotka + materiál, kusy, nejužší tolerance, měřidlo, stroj. Fotky do 400 CSS px na retině, do 800 px na běžném displeji, v kontaktním archu, žádný full-bleed ani AI upscaling, který by vymýšlel geometrii. Ostrost dodá vektorový detail vedle fotky.
3. **Vícechodé závity jako podpis:** vlastní stránka s tabulkou podle Sandviku a kalkulačkou označení: Tr 20×8 P4 → [8/4](https://baer.tools/en/blog/multi-start-thread-unlike-other-threads) = 2 chody, dělení 180° nebo 4 mm.
4. **Poctivá pozice:** ruční stroje, malá dílna, přímý telefon. Instant-quote platformy míří na CAD, [místní dílna na jeden díl podle výkresu](https://lanpdt.com/best-prototyping-companies/). Tón: Hermle report „Open and honest, but without the show“.
5. **Oranžová jako měřicí jazyk:** výhradně kóty, aktivní řez a hlavní CTA. Skutečné kótovací čáry, tabulkové číslice.

### Scroll animace, která obstojí před inženýrem

- **Scroll řídí jeden parametr,** zbytek se počítá: poloha Z, otáčka φ = 360° · Z / stoupání. Na 8 mm přesně jedna otáčka.
- **Skutečný [postup na ručním soustruhu](https://ctemag.com/articles/cutting-multiple-start-threads/):** převodovka na celé stoupání (ne rozteč), škrábací průchod, první chod na hloubku, dělení, druhý chod. Mezi průchody odjezd v X, teprve pak návrat v Z.
- **Odečty místo G-kódu,** ten by u ručních TOS byl lež: otáčky jen ze skutečných stupňů převodovky, stoupání, hloubka, průchod 4/9.
- **Fyzika:** třísky, ne jiskry (ty patří k broušení); nůž ve výšce osy; nízké otáčky u velkého stoupání; pohyb nikdy nepřeskočí.
- **Forma:** ortogonální řez v měřítku (SVG/Canvas), žádné lesklé 3D; štítek „schéma“; závěr je fotka skutečného dílu.
- **Provoz:** max. 3–4 obrazovky, odkaz „Přeskočit na poptávku“, při `prefers-reduced-motion` čtyři statické snímky. Každý krok schválí dílna.

## 5. Struktura RFQ

Velké značky mají většinou jen obecný kontakt, lepší vzory jsou u platforem a v příručkách pro nákupčí.

- **Soubor napřed:** [Hubs](https://www.hubs.com/help-center/how-to-get-a-quote/) začíná nahráním, pak upřesňuje. Výkres je u nich [povinný při závitech a užších tolerancích](https://www.hubs.com/help-center/ordering-custom-parts/1-uploading-parts/uploading-cad-files/).
- **Dvě pole navíc:** s výkresem Hubs vyžaduje „má závity?“ a „nejužší tolerance“.
- **Ruční posouzení jako plnohodnotná cesta:** „Request a review“; [Xometry](https://xometry.asia/en/instant-quoting-engine) 2D výkres nacení ručně do 24 h.
- **Skupiny a nevyřešené položky:** [DXSCNC](https://dxscnc-b2b.pages.dev/request-quote/) dělí kontakt, projekt a volitelné technické údaje; [HMaking](https://hmaking.com/how-to-prepare-rfq-files-for-fast-accurate-quotes/) dovoluje „upřesníme“.
- **Důvěrnost konkrétně:** DXSCNC říká, k čemu výkres slouží a že se bez svolení nesdílí; [Accurate](https://accuratemachining.com/?p=303) ho nedává do veřejné AI.
- **Obsah:** [Makerverse](https://www.makerverse.com/resources/cnc-manufacturing-rfq/) radí materiál, kritické rozměry, množství, povrch, kontrolu, termín, účel.

**Návrh pro Franka:**

1. Výkres: PDF, DXF, DWG, STEP, ZIP.
2. Povinné: počet kusů, termín, e-mail. Materiál předvyplnit „dle výkresu“.
3. Závit: ne / ano / vícechodý (označení). Nejužší tolerance: „dle výkresu“ nebo hodnota.
4. Volitelné: tepelné zpracování, povrch, protokol, NDA, telefon, poznámka.
5. Potvrzení: kdo odpoví a do kdy. Záložní cesta: e-mail s přílohou.

Na rozdíl od Hubs platí přednost výkresu před formulářem. Zda přijmout i skicu nebo vzorek, rozhodne dílna.
