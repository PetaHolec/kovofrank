/** Obsah stránek služeb, zdroj docs/texty.md (ověřeno proti docs/fakta.md). */

export interface ServiceDetail {
  slug: string;
  typ: string; // hodnota pro ?typ= v poptávce
  name: string;
  title: string;
  description: string;
  h1: string;
  intro: string;
  makeTitle: string;
  make: string;
  params: { label: string; value: string }[][];
  paramsTitle: string;
  send: string;
  cta: string;
  photos: { src: string; alt: string; caption: string }[];
  machines: string[];
}

export const details: ServiceDetail[] = [
  {
    slug: 'soustruzeni',
    typ: 'soustruzeni',
    name: 'Soustružení',
    title: 'Soustružení Brno: Ø0,5 až Ø380 mm | Kovovýroba Jiří Frank',
    description: 'Soustružení v Brně na SV18RA a MN80A. Díly od Ø0,5 mm do Ø380 mm, točná délka 750 mm, vícechodé závity a kužely. Pošlete výkres.',
    h1: 'Soustružení v Brně',
    intro: 'Soustružení v Brně děláme na 2 vlastních konvenčních soustruzích, SV18RA a MN80A. Soustružíme kovy i nekovové materiály, kusově i v malých sériích. Sídlíme v Komárově. Od roku 1995 držíme evropský certifikát na soustružení. Firma navazuje na 23letou výrobní praxi v prototypové dílně Zbrojovky Brno.',
    makeTitle: 'Co soustružíme',
    make: 'Malé přesné součástky do přístrojů, strojů a zařízení. Osky, šrouby a kombinované hřídele. Nástroje a mikronástroje. Strojním posuvem děláme jednochodé i vícechodé závity, kužely, dlouhé kužely a kuželové závity. Ve fotogalerii najdete čtyřchodý závit, tříchodý plochý závit, levý dvouchodý trapézový závit d65 a táhlo s oblým závitem, včetně postupu výroby.',
    paramsTitle: 'Parametry soustruhů',
    params: [
      [
        { label: 'Stroj', value: 'SV18RA' },
        { label: 'Točná délka', value: '750 mm' },
        { label: 'Obrábění', value: 'do Ø380 mm' },
        { label: 'Tyčový materiál', value: 'do Ø41,5 mm, délka cca do 4 m' },
        { label: 'Kleštinové upínání', value: 'do Ø25 mm, krok 0,5 mm' },
      ],
      [
        { label: 'Stroj', value: 'MN80A' },
        { label: 'Točná délka', value: '300 mm' },
        { label: 'Obrábění', value: 'do Ø90 mm' },
        { label: 'Nejmenší průměr', value: 'Ø0,5 mm' },
        { label: 'Otáčky', value: 'do 2000 min⁻¹' },
      ],
    ],
    send: 'Výkres v PDF nebo DXF, případně 3D model ve STEP nebo STP. Materiál. Počet kusů. Požadavky na závity a povrch. Kde výkres nemáte, popište díl a jeho funkci.',
    cta: 'Vyplnit poptávku na soustružení',
    photos: [
      { src: 'gallery/vyroba-ctyrchodeho-zavitu-3.jpg', alt: 'Soustružení čtyřchodého závitu', caption: 'Soustružení čtyřchodého závitu' },
      { src: 'gallery/dvouchody-trapezovy-zavit-levy-d65mm-7.jpg', alt: 'Díl se dvouchodým trapézovým závitem na soustruhu', caption: 'Dvouchodý levý trapézový závit d65' },
      { src: 'gallery/vyroba-tahla-s-oblym-zavitem-4.jpg', alt: 'Výroba táhla s oblým závitem', caption: 'Táhlo s oblým závitem' },
      { src: 'gallery/vyroba-trichody-plochy-zavit-2.jpg', alt: 'Výroba tříchodého plochého závitu', caption: 'Tříchodý plochý závit' },
    ],
    machines: ['SV18RA', 'MN80A'],
  },
  {
    slug: 'frezovani',
    typ: 'frezovani',
    name: 'Frézování',
    title: 'Frézování Brno: FV32, FN22, FHU17 | Kovovýroba Jiří Frank',
    description: 'Frézování v Brně na 3 konvenčních frézkách. Vertikálně i horizontálně, kovy i nekovy do 370 × 170 × 320 mm, jiné rozměry po konzultaci.',
    h1: 'Frézování v Brně',
    intro: 'Frézování v Brně děláme na 3 vlastních konvenčních frézkách: FV32, FN22 a FHU17. Obrábíme vertikálním i horizontálním způsobem. Frézujeme kovové i nekovové materiály, kusově i v malých sériích. Ke strojům máme kompletní příslušenství, a tím i širokou škálu pracovních postupů.',
    makeTitle: 'Co frézujeme',
    make: 'Hřídele, drážky, šestihrany, matice a šrouby s různými typy závitů. Na FN22 s 3osým výklopným stolem děláme víceúhlové výrobky a součástky, například modely ze dřeva nebo duralu pro vakuové tvarování plastů. Na FHU17 děláme převážně součástky pro zdravotnické přístroje a dentální implantáty s příslušenstvím.',
    paramsTitle: 'Parametry frézek',
    params: [
      [
        { label: 'Stroj', value: 'FV32' },
        { label: 'Rozměr obrobku', value: '370 × 170 × 320 mm' },
        { label: 'Materiály', value: 'kovové i nekovové' },
      ],
      [
        { label: 'Stroj', value: 'FN22' },
        { label: 'Posuv', value: 'vertikální a horizontální' },
        { label: 'Další operace', value: 'obrážení' },
        { label: 'Příslušenství', value: '3osý výklopný stůl' },
      ],
      [
        { label: 'Stroj', value: 'FHU17' },
        { label: 'Vřeteno', value: 'výklopné' },
        { label: 'Upínání', value: 'kleštinové, nástroje i obrobky' },
      ],
    ],
    send: 'Výkres v PDF nebo DXF, případně 3D model ve STEP nebo STP. Materiál a počet kusů. Rozměry polotovaru nebo odlitku, pokud ho dodáváte. U dílů větších než 370 × 170 × 320 mm napište rozměry hned do poptávky.',
    cta: 'Vyplnit poptávku na frézování',
    photos: [
      { src: 'gallery/frezovani-ulozeni-pro-montaz-ventilu-2.jpg', alt: 'Frézování uložení pro montáž ventilu', caption: 'Frézování uložení pro montáž ventilu' },
      { src: 'gallery/frezovani-ulozeni-pro-montaz-ventilu-5.jpg', alt: 'Stopková fréza v plastovém bloku, kolem třísky', caption: 'Uložení pro ventil, další operace' },
      { src: 'gallery/vyroba-tahla-s-oblym-zavitem-6.jpg', alt: 'Frézování na frézce, obrobek upnutý ve svěráku', caption: 'Frézovací operace při výrobě táhla' },
      { src: 'products/zakladna-a-vsuvny-ramecek-dural.jpg', alt: 'Frézovaná základna a vsuvný rámeček z duralu', caption: 'Základna a vsuvný rámeček, dural' },
    ],
    machines: ['FV32', 'FN22', 'FHU17'],
  },
  {
    slug: 'kusova-a-maloseriova-vyroba',
    typ: 'kusova',
    name: 'Kusová a malosériová výroba',
    title: 'Kusová výroba kovových dílů a malé série | Kovovýroba Jiří Frank',
    description: 'Kusová výroba kovových dílů a malé série v Brně. Soustružení, frézování, atypické díly, opracování odlitků, přípravky. Pošlete výkres.',
    h1: 'Kusová a malosériová výroba',
    intro: 'Kusová výroba kovových dílů u nás začíná vaším návrhem nebo výkresem. Vyrobíme jeden kus i malou sérii. Obrábíme především soustružením a frézováním, na 2 soustruzích a 3 frézkách. Zpracováváme kovové i nekovové materiály. Děláme součásti běžných rozměrů i miniaturní. Když díl teprve vzniká, pomůžeme s jeho vývojem.',
    makeTitle: 'Co vyrábíme',
    make: 'Přesné díly a výrobky v kusech. Atypické díly pro stroje a zařízení. Opracování odlitků a dílčí úpravy součástí. Přípravky pro výrobu a montáž, speciální nářadí a měřicí pomůcky. Z našich výrobků: hřídelky, příruby, pouzdra, závitová pouzdra, ozubená kola, regulační spojka, upínací čelisti, odlévací formy a segmenty čerpadel. Součásti míří do lékařství, montáže strojů, automobilového a leteckého průmyslu.',
    paramsTitle: 'Parametry',
    params: [
      [
        { label: 'Soustružení', value: 'Ø0,5 až Ø380 mm' },
        { label: 'Točná délka', value: 'až 750 mm' },
        { label: 'Tyčový materiál', value: 'do Ø41,5 mm' },
        { label: 'Frézování na FV32', value: '370 × 170 × 320 mm' },
      ],
    ],
    send: 'Výkres v PDF nebo DXF, případně 3D model ve STEP nebo STP. Materiál. Počet kusů a jestli se bude výroba opakovat. U odlitků napište materiál a co je na nich potřeba opracovat.',
    cta: 'Vyplnit poptávku na kusovou výrobu',
    photos: [
      { src: 'products/priruby-ocel.jpg', alt: 'Ocelové příruby', caption: 'Příruby, ocel' },
      { src: 'products/regulacni-spojka.jpg', alt: 'Regulační spojka', caption: 'Regulační spojka' },
      { src: 'products/pohaneci-segmenty-cerpadla-typ-2-1.jpg', alt: 'Poháněcí segmenty čerpadla', caption: 'Poháněcí segmenty čerpadla' },
      { src: 'products/odlevaci-forma-almgsi.jpg', alt: 'Odlévací forma z AlMgSi', caption: 'Odlévací forma, AlMgSi' },
    ],
    machines: ['SV18RA', 'MN80A', 'FV32', 'FN22', 'FHU17'],
  },
  {
    slug: 'prototypy',
    typ: 'prototyp',
    name: 'Vývoj a výroba prototypů',
    title: 'Prototypová výroba a funkční vzorky, Brno | Kovovýroba Jiří Frank',
    description: 'Prototypová výroba v Brně. Prototypy, funkční vzorky, přípravky, speciální nářadí a měřicí pomůcky. Pomůžeme i s vývojem součásti.',
    h1: 'Prototypová výroba',
    intro: 'Naše prototypová výroba navazuje na 23letou výrobní praxi v prototypové dílně Zbrojovky Brno. Vyvíjíme a vyrábíme prototypy a funkční vzorky pro výrobu. Vývojové části dodáváme do vývojových programů tuzemských i zahraničních firem. Pomůžeme i s vývojem samotné součásti: poradíme s technologií a konstrukcí.',
    makeTitle: 'Co vyrábíme',
    make: 'Prototypové vzorky a funkční vzorky pro zdravotnictví, letectví a automobilový průmysl. Pomocné přípravky pro výrobu a dokončení součásti. Speciální nářadí a měřicí pomůcky. Od roku 1997 také vyvíjíme a modernizujeme sortiment dentálních implantátů včetně příslušenství a nástrojů. Z výrobků ukazujeme díl senzoru pro automobilový průmysl, díl inhalátoru a tlakové uzávěry pro testy těsnění ventilů.',
    paramsTitle: 'Parametry',
    params: [
      [
        { label: 'Soustruhy', value: 'Ø0,5 až Ø380 mm' },
        { label: 'Točná délka', value: 'až 750 mm' },
        { label: 'Frézka FV32', value: '370 × 170 × 320 mm' },
        { label: 'Frézka FN22', value: '3osý výklopný stůl' },
      ],
    ],
    send: 'Výkres v PDF nebo DXF, případně 3D model ve STEP nebo STP. Funkce dílu a podmínky, ve kterých bude pracovat. Materiál, pokud už je rozhodnutý. Počet vzorků. Co na vzorku budete zkoušet.',
    cta: 'Vyplnit poptávku na prototyp',
    photos: [
      { src: 'gallery/naklapeci-trapezova-matice-2.jpg', alt: 'Obrobek na soustruhu a za ním destička s rozměry nakreslenými fixou', caption: 'Naklápěcí trapézová matice, rozměry kreslené u stroje' },
      { src: 'products/dil-senzoru-pro-automobilovy-prumysl.jpg', alt: 'Díl senzoru pro automobilový průmysl', caption: 'Díl senzoru pro automobilový průmysl' },
      { src: 'gallery/vyroba-dilu-inhalatoru-2.jpg', alt: 'Soustružení plastového dílu inhalátoru', caption: 'Díl inhalátoru z plastu' },
      { src: 'products/tlakove-uzavery.jpg', alt: 'Tlakové uzávěry pro testy těsnění ventilů', caption: 'Tlakové uzávěry pro testy těsnění ventilů' },
    ],
    machines: ['SV18RA', 'MN80A', 'FV32', 'FN22', 'FHU17'],
  },
];
