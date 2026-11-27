# Poptávkový formulář: nasazení a ověření

**Ze začátku to hlavní:** skutečné doručení poptávky na info@kovofrank.cz jde ověřit jen na produkčním hostingu.
Lokálně je otestované všechno až po předání zprávy poštovnímu přenosu (zachytávací sendmail a testovací
SMTP server). Co se se zprávou stane dál (SPF, DKIM, spamový filtr, schránka), ukáže jen test na ostrém webu
podle oddílu 7.

Pravidlo od klienta platí i v kódu: **úspěch se zobrazí jen tehdy, když poštovní přenos zprávu přijal.**
Při chybějící konfiguraci endpoint vrací 503, při selhání odeslání 500, nikdy falešný úspěch.

## 1. Co se nasazuje

Build (`npm run build`) zkopíruje obsah `public/api/` do `dist/api/`:

| Soubor | Účel |
|---|---|
| `api/poptavka.php` | Endpoint formuláře. Jediný soubor bez závislostí, PHP 7.4 a novější. |
| `api/config.example.php` | Vzor konfigurace. Sám nic nenastavuje, z webu je blokovaný. |
| `api/.htaccess` | Z `/api/` povolí jen `poptavka.php`, vše ostatní vrací 403. |

Formulář je komponenta `src/components/InquiryForm.astro` se skriptem `src/scripts/inquiry.ts`.
Bez JavaScriptu odešle běžný POST a server přesměruje na `/poptavka-odeslano` nebo `/poptavka-chyba?duvod=…`.
Adresy bez přípony obsluhuje kořenový `public/.htaccess`.

Endpoint nic neukládá: přílohy přikládá přímo z dočasného souboru PHP, který PHP po požadavku samo smaže,
a poptávka se po odeslání nikde neuchovává. Na disk zapisuje jen počítadlo pro omezení počtu odeslání
(hash IP adresy s časy) a log selhání (čas a kód důvodu).

## 2. Konfigurace config.php

1. Zkopírujte `api/config.example.php` jako **`kovofrank-config/poptavka.php` o úroveň nad webrootem**.
   Když je webroot `/www/kovofrank.cz/`, patří soubor do `/www/kovofrank-config/poptavka.php`.
   Endpoint ho tam hledá jako první (`dirname(__DIR__, 2)/kovofrank-config/poptavka.php`).
2. Pokud hosting nad webroot zapisovat nedovolí (nebo to blokuje `open_basedir`), uložte ho jako
   `api/config.php` vedle `poptavka.php`. Chrání ho `.htaccess` a kontrola konstanty na prvním řádku.
   Pozor: synchronizace FTP s mazáním by ho při dalším nasazení smazala. Do `public/api/` v repozitáři
   ho nedávejte, build by ho zkopíroval do `dist`.
3. Jinou cestu lze určit proměnnou prostředí `KOVOFRANK_POPTAVKA_CONFIG`. Pak se nic jiného nezkouší.
4. První řádky s `defined('KOVOFRANK_POPTAVKA')` nemažte.

| Klíč | Co nastavit |
|---|---|
| `recipient` | `info@kovofrank.cz`. Příjemce je pevný, ze vstupu formuláře se nikdy nebere. |
| `from` | Pevná adresa na doméně, např. `poptavka@kovofrank.cz`. Musí ji hosting smět odesílat (viz oddíl 5). Zákazník jde do `Reply-To`, takže odpověď v poště půjde rovnou jemu. |
| `allowed_hosts` | `['www.kovofrank.cz', 'kovofrank.cz']`. Požadavek s jinou hlavičkou Origin (nebo Referer) se odmítne. Pro vývoj přidejte `localhost:8137` a `localhost:8138`. |
| `transport` | `'mail'` (výchozí, PHP `mail()` přes sendmail hostingu) nebo `'smtp'`. Viz oddíl 4. |
| `mail_envelope_sender` | `true` předá `-f<from>` (lepší SPF). Když hosting pátý parametr `mail()` zakazuje a odesílání vždy selže (log `mail_false`), nastavte `false`. |
| `mail_eol` | `'crlf'`. Jen když přílohy chodí rozbité (zdvojené prázdné řádky, typicky qmail), zkuste `'lf'`. |
| `smtp` | `host`, `port` (587 = `starttls`, 465 = `tls`), `username`, `password`. `verify_peer` nechte `true`. |
| `max_files`, `max_file_bytes`, `max_total_bytes` | 5 souborů, 15 MB na soubor i celkem. Když je změníte, upravte i konstanty v `InquiryForm.astro` a texty. |
| `rate_limit_max`, `rate_limit_window` | 5 odeslaných poptávek za hodinu z jedné IP. Chybně vyplněné pokusy a selhaná odeslání se nepočítají. |
| `rate_limit_dir` | Prázdné = `sys_get_temp_dir()/kovofrank-poptavka`. Jinak složka mimo webroot s právem zápisu. |
| `trusted_proxies` | Viz oddíl 6. Prázdné = rozhoduje `REMOTE_ADDR`. |
| `log_file` | Prázdné = `error_log` serveru. Jinak cesta mimo webroot. |

Když soubor chybí nebo je neplatný (chybná adresa, syntaktická chyba), formulář hlásí „Odesílání poptávek není
na serveru nastavené“ a nabídne e-mail a telefon. Nic se neodešle.

## 3. Limity PHP

| Direktiva | Potřeba | Proč |
|---|---|---|
| `file_uploads` | `On` | Bez toho nejdou přílohy. |
| `upload_max_filesize` | aspoň `15M` | Limit jednoho souboru. |
| `post_max_size` | aspoň `16M` | Celý požadavek včetně textu a režie multipartu. Při překročení PHP zahodí celé tělo; endpoint to pozná a vrátí 413 se srozumitelnou zprávou. |
| `max_file_uploads` | aspoň `5` | Nad limitem PHP soubory tiše zahazuje. Endpoint pak poptávku odmítne, aby neodešla neúplná. |
| `memory_limit` | aspoň `128M` | Zpráva se 14MB přílohou prošla testem s 128M. Při nedostatku paměti endpoint vrátí 500, nikdy úspěch. |
| `max_execution_time` | aspoň `60` | Endpoint si zkusí nastavit 180 s; když to hosting nedovolí, velké přílohy přes pomalé SMTP mohou dojít na limit (výsledek je 500, ne úspěch). |
| `display_errors` | `Off` | Varování PHP nesmí přijít do odpovědi. |

**Jak limity zjistit:** nahrajte dočasně do webrootu soubor `limity-overeni.php`:

```php
<?php
header('Content-Type: text/plain; charset=utf-8');
foreach (['file_uploads','upload_max_filesize','post_max_size','max_file_uploads','memory_limit',
          'max_execution_time','display_errors','sendmail_path','disable_functions','open_basedir'] as $k) {
    echo str_pad($k, 22), ini_get($k), "\n";
}
echo str_pad('PHP', 22), PHP_VERSION, "\n", str_pad('mail()', 22), function_exists('mail') ? 'ano' : 'ne', "\n";
echo str_pad('REMOTE_ADDR', 22), $_SERVER['REMOTE_ADDR'] ?? '', "\n";
echo str_pad('X-Forwarded-For', 22), $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '', "\n";
```

Otevřete ho v prohlížeči, opište hodnoty a **soubor hned smažte**.

**Jak limity změnit:** nejbezpečněji v administraci hostingu. U PHP-FPM/CGI obvykle funguje soubor `.user.ini`
ve webrootu (`upload_max_filesize = 16M` a další řádky). Direktivy `php_value` v `.htaccess` fungují jen
s `mod_php` a na PHP-FPM způsobí chybu 500, proto je v `api/.htaccess` záměrně nemáme.

Hosting má v hlavičce `openresty` (nginx). Pokud nginx stojí před PHP, má vlastní limit těla požadavku
(`client_max_body_size`, výchozí 1 MB). Pak větší přílohy skončí chybou 413 dřív, než se k PHP dostanou.
Formulář to ukáže jako chybu, ale je potřeba požádat hosting o limit aspoň 16 MB.

## 4. Volba přenosu: mail() nebo SMTP

- **`mail()`** funguje na většině sdílených hostingů bez nastavování. Úspěch znamená, že místní sendmail zprávu
  převzal do fronty. Pozor: PHP bere i návratový kód 75 (dočasná chyba, zpráva čeká ve frontě) jako úspěch.
  Je to vlastnost PHP a ověřili jsme ji testem. Když sendmail zprávu později nedoručí, formulář už to nezjistí.
- **SMTP** (doporučeno, pokud hosting dává poštovní schránku): úspěch znamená odpověď `250` poštovního serveru
  na konec zprávy. Endpoint vyžaduje šifrování (STARTTLS nebo TLS) a ověřuje certifikát. Přihlášení bez
  šifrování povolí jen na `localhost`. Když server STARTTLS nenabídne, odeslání odmítne (ochrana proti downgrade).

## 5. Doručitelnost: SPF, DKIM, DMARC

Aby poptávky nepadaly do spamu nebo je server příjemce neodmítl:

- `from` musí být na doméně `kovofrank.cz`. Adresu zákazníka do `From` nedáváme nikdy, porušilo by to SPF/DMARC.
- **SPF:** DNS záznam TXT pro `kovofrank.cz` musí povolit server, který poštu odesílá (např.
  `v=spf1 include:<hosting> -all`; přesný `include` dodá hosting). U `mail()` jde o odesílající webový
  server, u SMTP o poštovní server hostingu.
- **DKIM:** zapněte podepisování v administraci pošty hostingu, pokud ho nabízí. Při SMTP přes poštovní server
  hostingu se zprávy obvykle podepisují samy.
- **DMARC:** po zprovoznění SPF a DKIM doporučujeme `v=DMARC1; p=none; rua=mailto:…` a po kontrole přísnější politiku.
- Adresa `poptavka@kovofrank.cz` nemusí mít schránku, ale některé servery ověřují existenci odesílatele.
  Bezpečnější je založit ji jako alias na info@kovofrank.cz.
- Velikost: 15 MB příloh je po zakódování asi 20,5 MB zprávy. Ověřte, že schránka info@kovofrank.cz přijme
  aspoň 25 MB. Při SMTP endpoint respektuje limit `SIZE` serveru.

## 6. Reverzní proxy (openresty) a omezení počtu odeslání

Omezení 5 poptávek za hodinu počítá s IP adresou návštěvníka. Když před PHP stojí proxy, může být
`REMOTE_ADDR` u všech návštěvníků stejná (adresa proxy) a limit by se pak sdílel mezi všemi.

Ověření: v souboru `limity-overeni.php` z oddílu 3 porovnejte `REMOTE_ADDR` se svou veřejnou IP.

- Shodují se: nechte `trusted_proxies` prázdné.
- `REMOTE_ADDR` je adresa proxy a vaše IP je v `X-Forwarded-For`: zapište adresu proxy do
  `trusted_proxies`. Endpoint pak bere poslední adresu v `X-Forwarded-For`, která nepatří proxy.
  Hlavičce nikdy nevěřte bez tohoto nastavení, podvrhnout ji může kdokoli.

IP se ukládá jen jako HMAC hash s náhodným tajemstvím v souboru `.secret` ve složce limitu.

## 7. Kontrola po nasazení a test od začátku do konce

**Ochrana souborů** (nahraďte doménu):

```sh
curl -sI https://www.kovofrank.cz/api/config.example.php   # 403 (bez obsahu)
curl -sI https://www.kovofrank.cz/api/config.php           # 403 nebo 404, nikdy obsah
curl -sI https://www.kovofrank.cz/api/.htaccess            # 403
curl -sI https://www.kovofrank.cz/api/                     # 403 nebo 404, žádný výpis složky
curl -si https://www.kovofrank.cz/api/poptavka.php | head -1   # 405 (GET není povolen)
curl -si -X POST -H 'Origin: https://evil.example' -H 'Accept: application/json' \
  -F jmeno=Test https://www.kovofrank.cz/api/poptavka.php | head -1   # 400
```

Pokud `config.example.php` nevrátí 403 a místo toho se zobrazí zdrojový kód PHP, server PHP vůbec nespouští.
V tom případě nic dalšího nenasazujte a kontaktujte hosting. Pokud vrátí 403 s prázdnou stránkou, i když
`.htaccess` nefunguje (nginx), drží ochranu kontrola konstanty v souboru.

**Test od začátku do konce** (po nastavení config.php):

1. Na `https://www.kovofrank.cz/poptavka` vyplňte poptávku s českými znaky (např. „Žluťoučký kůň, Ø 40 mm“),
   přiložte malý PDF, STEP a DXF a odešlete. Má se ukázat „Poptávku máme.“ s rekapitulací.
2. Ve schránce info@kovofrank.cz (i ve spamu) zkontrolujte: předmět „Poptávka z webu: …“, české znaky
   v textu, všechna pole, tři přílohy a to, že jdou otevřít. Odpovězte: odpověď musí jít na adresu zákazníka.
3. V hlavičkách zprávy zkontrolujte `SPF: pass` a `DKIM: pass` (Gmail: Zobrazit originál).
4. Totéž zopakujte s vypnutým JavaScriptem (bez přílohy stačí). Po odeslání se má otevřít `/poptavka-odeslano`.
5. Chybový stav: dočasně přejmenujte config.php. Formulář musí ukázat „Odesílání poptávek není na serveru
   nastavené“, ne úspěch. Pak soubor vraťte.
6. Otevřete `/poptavka?vyrobek=<slug výrobku>&typ=soustruzeni`. Má se ukázat pruh s názvem výrobku
   a předvybraná služba. V e-mailu bude „Podobný výrobek z webu: Název (slug)“.

Omezení 5 odeslání za hodinu platí i pro vás. Při delším testování ho dočasně zvyšte v config.php.

## 8. Log a kódy důvodů

Log obsahuje jen řádky `2026-11-26T12:00:00Z poptavka reason=<kód>`, bez jmen, adres, IP a obsahu.
Zapisují se jen selhání.

| Kód v logu | Význam |
|---|---|
| `config_missing`, `config_invalid`, `config_address`, `config_hosts`, `config_smtp`… | config.php chybí nebo je chybný (503). |
| `mail_disabled` | Hosting má zakázané `mail()` (503). Použijte SMTP. |
| `mail_false` | `mail()` vrátil false (500). Zkuste `mail_envelope_sender => false`, případně SMTP. |
| `smtp_connect`, `smtp_tls_failed`, `smtp_starttls_missing`, `smtp_auth_535`, `smtp_rcpt_550`, `smtp_data_end_554`, `smtp_timeout`, `smtp_too_large` | Selhání SMTP podle kroku a kódu serveru (500). |
| `memory_limit`, `time_limit`, `fatal`, `exception` | Chyba PHP při zpracování (500). |
| `bad_origin`, `honeypot`, `rate_limited`, `empty_post`, `method` | Odmítnutý požadavek (400, 422, 429, 400, 405). |
| `validation`, `soubor-typ`, `soubor-velikost`, `soubor-pocet`, `soubor-prenos`, `post_too_large`, `max_file_uploads` | Chyba ve vyplnění nebo v souborech (422, 413). |
| `rate_storage` | Složku pro omezení nejde zapisovat. Formulář funguje dál bez limitu, opravte `rate_limit_dir`. |

Veřejné kódy v adrese chybové stránky (`/poptavka-chyba?duvod=…`): `udaje`, `soubor-typ`, `soubor-velikost`,
`soubor-pocet`, `soubor-prenos`, `odeslani`, `nastaveni`, `omezeni`, `puvod`, `ochrana`, `pozadavek`.

## 9. Lokální vývoj a testy

- `npm run php`: PHP server na portu 8138 s webrootem `public/`, astro dev (8137) na něj posílá `/api/*`.
  Bez konfigurace endpoint záměrně vrací 503. Lokálně nikdy nenastavujte skutečný přenos: `mail()` na tomto
  počítači by mohl poslat skutečný e-mail.
- `php scripts/test-poptavka.php --serve`: totéž na portu 8138, ale se zachytávacím sendmailem a vývojovou
  konfigurací. Zprávy se jen ukládají do pracovní složky, kterou skript vypíše. Pro test produkčního buildu:
  `npm run build && php scripts/test-poptavka.php --serve --docroot dist`, pak `http://localhost:8138/poptavka`.
- `php scripts/test-poptavka.php`: všechny integrační testy (zachytávací sendmail, testovací SMTP server
  se STARTTLS, rozbor MIME a porovnání příloh podle SHA-256). Vytiskne tabulku PASS/FAIL. Nic neodesílá.
- `php -S localhost:8138 -t dist scripts/php-router.php`: produkční build se stejnými pravidly adres jako
  `.htaccess` (bez přípony, 301 z `.html` a z lomítka na konci, blokované `/api/*` kromě `poptavka.php`).
