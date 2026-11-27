<?php
/**
 * Vzor konfigurace poptávkového formuláře. Tento soubor NIC NENASTAVUJE.
 *
 * Postup (podrobně v docs/poptavka-nasazeni.md):
 * 1. Zkopírujte ho jako  <složka nad webrootem>/kovofrank-config/poptavka.php  (doporučeno),
 *    nebo jako  api/config.php  vedle poptavka.php (záloha, chráněná .htaccess a konstantou níže).
 *    Cestu lze určit i proměnnou prostředí KOVOFRANK_POPTAVKA_CONFIG.
 * 2. Upravte hodnoty. Bez platného souboru endpoint vrací 503 a nikdy neohlásí úspěch.
 * 3. Kontrolu konstanty na prvním řádku nemažte: zabrání spuštění souboru přímo z prohlížeče.
 */
if (!defined('KOVOFRANK_POPTAVKA')) {
    http_response_code(403);
    exit;
}

return [
    // Kam poptávky chodí. Nikdy se nebere ze vstupu formuláře.
    'recipient' => 'info@kovofrank.cz',

    // Odesílatel: pevná adresa na doméně kovofrank.cz, kterou hosting smí odesílat (SPF/DKIM).
    // Zákazníkova adresa jde do Reply-To.
    'from' => 'poptavka@kovofrank.cz',
    'from_name' => 'Web Kovovýroba Frank',

    // Povolené hostitele pro kontrolu Origin/Referer (host, případně host:port).
    // Pro vývoj přidejte 'localhost:8137' (astro dev) a 'localhost:8138' (npm run php).
    'allowed_hosts' => ['www.kovofrank.cz', 'kovofrank.cz'],

    // 'mail' = PHP mail() přes sendmail hostingu, 'smtp' = přímé SMTP přihlášení.
    'transport' => 'mail',

    // mail(): předat obálkového odesílatele -f<from> (pomáhá SPF). Když hosting
    // pátý parametr mail() zakazuje a mail() pak vrací false, nastavte false.
    'mail_envelope_sender' => true,
    // Konce řádků pro mail(): 'crlf' (RFC). Jen když přílohy v doručené poště chodí
    // rozbité (zdvojené prázdné řádky, typicky qmail), zkuste 'lf'.
    'mail_eol' => 'crlf',

    'smtp' => [
        'host' => '',              // např. smtp.hosting.cz
        'port' => 587,             // 587 = STARTTLS, 465 = TLS
        'encryption' => 'starttls',// 'starttls' | 'tls' | 'none' (none jen pro localhost)
        'username' => '',
        'password' => '',
        'timeout' => 20,
        'helo' => 'www.kovofrank.cz',
        'verify_peer' => true,     // ověřovat certifikát serveru; nevypínat
        'peer_name' => '',         // jen když certifikát zní na jiné jméno než host
    ],

    // Přílohy: nejvýše 5 souborů, každý i dohromady do 15 MB.
    // post_max_size v PHP musí být aspoň max_total_bytes + 1 MB, upload_max_filesize aspoň max_file_bytes.
    'max_files' => 5,
    'max_file_bytes' => 15 * 1024 * 1024,
    'max_total_bytes' => 15 * 1024 * 1024,

    // Nejvýše 5 odeslaných poptávek za hodinu z jedné IP adresy (uložena jen jako HMAC hash).
    'rate_limit_max' => 5,
    'rate_limit_window' => 3600,
    // Prázdné = sys_get_temp_dir()/kovofrank-poptavka. Jinak složka MIMO webroot.
    'rate_limit_dir' => '',

    // IP adresy reverzní proxy (např. openresty před Apachem), jejichž X-Forwarded-For se smí věřit.
    // Prázdné = použije se REMOTE_ADDR. Viz dokumentace, jak to po nasazení ověřit.
    'trusted_proxies' => [],

    // Log selhání (jen čas a kód důvodu, žádné osobní údaje). Prázdné = error_log() serveru.
    // Pokud vyplníte, zvolte cestu MIMO webroot.
    'log_file' => '',
];
