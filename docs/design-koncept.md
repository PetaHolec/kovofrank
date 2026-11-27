# Designový koncept: „Osa“

Kovovýroba Frank je soustružník. Každý soustružený díl má osu a všechno se od ní odvíjí.
Web je postavený stejně: čerchovaná osa prochází fotkou v úvodu, soustružením i výkresem
a návštěvník posouváním stránky sám díl obrábí.

**Jedna velká věc:** skrolování obrábí. Díl se tvoří pod nožem podle posunu stránky, včetně
dvouchodého závitu, který je specialita dílny. Všechno ostatní zůstává klidné a disciplinované.

## Barvy (ze zadání)
| Token | Hex | Použití |
|---|---|---|
| `--ink` | #101214 | hlavní tmavé pozadí, dílenské fotky |
| `--ink-2` | #1C2023 | sekundární tmavé plochy |
| `--paper` | #F1F0EC | světlé sekce, katalog výrobků |
| `--on-ink` | #F5F5F3 | text na tmavé |
| `--muted` | #A5AAAE | vedlejší text na tmavé |
| `--steel` | #70777D | čáry, kóty, popisky |
| `--cut` | #F28C28 | řezná hrana a výzva k akci, nic jiného |
| `--cut-text` | #A85500 | oranžový text na světlém (kontrast AA) |
| `--text` | #1A1D20 | text na světlém |

Oranžová znamená „tady se řeže“: nástroj v animaci, horká tříska, hlavní tlačítko. Nepoužívat ji jako
dekoraci, na zvýraznění slov v nadpisu ani na ikony.

Dílenské fotky (tmavé, třísky, stroje) patří na tmavé pozadí. Produktové fotky (světle modré a šedé
pozadí, pravítko) patří na světlé. Tím se mixy pozadí nebijí.

## Písmo
- **Sofia Sans Extra Condensed** 800–900: nadpisy. DIN-ová kresba, tedy technická norma, ne módní grotesk.
  H1 velkými písmeny přes celou šířku, H2 větou.
- **Sofia Sans** 400/600: text. Délka řádku max 68 znaků.
- **Osifont** (ISO 3098): výhradně čísla, rozměry a kóty. Je to skutečné technické písmo z výkresu,
  takže monospace nepoužíváme vůbec.

Měřítko: 16 / 18 / 22 / 28 / 40 / 64 / clamp až 200 px. Řádkování nadpisů 0,9–1.

## Kompozice
12sloupcová mřížka, ale obsah sedí asymetricky: text na sloupcích 1–5, fotky utíkají k pravému okraji
až za hranu obrazovky. Sekce se střídají tmavá a světlá s tvrdým přechodem, bez přechodů a stínů.
Žádné karty.

```
+--------------------------------------------------+
| FRANK           služby  výrobky  stroje  [poptat]|
|                                                  |
| PŘESNOST,            +---------------------------+
| KTERÁ DÁVÁ TVAR      |  foto: soustružení       -|-- osa
| VAŠIM NÁPADŮM.       |  čáry zvýrazní osazení    |
|                      |                           |
| podnadpis            +---------------------------+
| [poptat] [výrobky]                               |
| Ø 0,5–380 mm     750 mm točná délka     1 kus+   |
+--------------------------------------------------+
```

## Opakující se prvky (jen tři)
1. **Osa:** čerchovaná čára, tloušťka 1 px, `--steel`. V úvodu, u soustružení, na výkrese.
2. **Kóta:** tenká čára se šipkami a číslem v Osifontu. Jen se skutečnými čísly z `docs/fakta.md`.
3. **Sražení hrany 45°:** tlačítka a výřezy fotek mají jeden sražený roh přes `clip-path`, ne zaoblení.
   Je to jediné „zdobení“ a je to obráběcí detail.

## Pohyb
- Načtení: nadpis, odhalení fotky, kresba osy, pak tlačítka. Jednou, do 1,6 s.
- Soustružení, frézování a prototyp řídí skrol, nic neběží samo kromě otáčení vřetena.
- Hover jen tam, kde je klik. Vše respektuje `prefers-reduced-motion`.

## Kontrola proti šablonovým zlozvykům
Nepoužíváme: popisky velkými písmeny nad nadpisy, číslování sekcí, oddělovače s tečkou uprostřed,
šipky v textu tlačítek, zvýraznění jednoho slova v nadpisu barvou, monospace, skleněné efekty,
přechody jako výplň, stejné karty v mřížce, fade-up na každé sekci.
