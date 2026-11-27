<?php
/**
 * Kovovýroba Frank: příjem poptávky z formuláře /poptavka.
 *
 * - Jeden soubor bez závislostí, PHP 7.4 a novější.
 * - Úspěch ({ok:true} nebo 303 na /poptavka-odeslano) vrací JEN tehdy, když zprávu přijal
 *   poštovní přenos (mail() vrátil true, nebo SMTP server odpověděl 250 na konec DATA).
 * - Nahrané soubory se přikládají přímo z dočasného souboru PHP a nikam se neukládají.
 *   Poptávka se po odeslání nikde neuchovává.
 * - Konfigurace: viz config.example.php a docs/poptavka-nasazeni.md.
 */
declare(strict_types=1);

if (!defined('KOVOFRANK_POPTAVKA')) {
    define('KOVOFRANK_POPTAVKA', true);
}

const KF_PHONE = '602 536 359';
const KF_PUBLIC_EMAIL = 'info@kovofrank.cz';
const KF_HONEYPOT = 'url_stranky';
const KF_SUCCESS_URL = '/poptavka-odeslano';
const KF_ERROR_URL = '/poptavka-chyba';

const KF_TYPES = [
    'Nevím, posuďte', 'Soustružení', 'Frézování', 'Kusová a malosériová výroba',
    'Vývoj a výroba prototypů', 'Zámečnické práce', 'Jemné pískování',
    'Konstrukční spolupráce', 'Technologické poradenství',
];
const KF_MATERIALS = [
    'Dle výkresu', 'Ocel', 'Nerezová ocel', 'Titan', 'Mosaz', 'Bronz', 'Měď',
    'Hliníková slitina', 'Plast', 'Jiný materiál', 'Zatím nevím',
];
/** Délkové limity ve znacích */
const KF_LIMITS = [
    'jmeno' => 120, 'firma' => 160, 'email' => 254, 'telefon' => 40,
    'mnozstvi' => 120, 'termin' => 120, 'popis' => 5000, 'vyrobek' => 200,
];
const KF_EXTENSIONS = ['pdf', 'step', 'stp', 'dxf'];
/** Přípony, které nesmí být ani uvnitř názvu (shell.php.pdf) */
const KF_DANGEROUS_INNER = [
    'php', 'php3', 'php4', 'php5', 'php7', 'php8', 'phtml', 'pht', 'phps', 'phar', 'inc',
    'cgi', 'pl', 'py', 'rb', 'sh', 'bash', 'asp', 'aspx', 'jsp', 'exe', 'bat', 'cmd', 'com',
    'js', 'mjs', 'html', 'htm', 'shtml', 'svg', 'htaccess', 'ini', 'scr', 'vbs', 'jar',
    'dll', 'msi', 'ps1',
];

const KF_MSG_CONFIG = 'Odesílání poptávek není na serveru nastavené. Pošlete poptávku na info@kovofrank.cz, nebo volejte 602 536 359, Po–Pá 7:00–14:00.';
const KF_MSG_TRANSPORT = 'Poptávka se neodeslala. Chyba je na naší straně. Zkuste to znovu, nebo volejte 602 536 359, Po–Pá 7:00–14:00. Výkres můžete poslat na info@kovofrank.cz.';
const KF_MSG_FIELDS = 'Poptávku jsme neodeslali. Opravte označená pole.';
const KF_MSG_ORIGIN = 'Poptávka nepřišla z formuláře na webu kovofrank.cz, proto jsme ji nepřijali. Otevřete stránku www.kovofrank.cz/poptavka a odešlete ji znovu.';
const KF_MSG_RATE = 'Z tohoto připojení přišlo za poslední hodinu příliš mnoho poptávek. Zkuste to znovu za hodinu, nebo volejte 602 536 359, Po–Pá 7:00–14:00.';
const KF_MSG_HONEYPOT = 'Formulář obsahuje vyplněné skryté pole, proto jsme poptávku nepřijali. Načtěte stránku znovu a odešlete poptávku bez automatického vyplňování, nebo ji pošlete na info@kovofrank.cz.';
const KF_MSG_BAD_REQUEST = 'Požadavek neobsahoval data formuláře. Vyplňte formulář na stránce www.kovofrank.cz/poptavka a odešlete ho znovu.';
const KF_MSG_METHOD = 'Poptávku odešlete formulářem na stránce www.kovofrank.cz/poptavka.';

/* ------------------------------------------------------------------ */
/* Konfigurace                                                         */
/* ------------------------------------------------------------------ */

function kf_defaults(): array
{
    return [
        'recipient' => 'info@kovofrank.cz',
        'from' => 'poptavka@kovofrank.cz',
        'from_name' => 'Web Kovovýroba Frank',
        'allowed_hosts' => ['www.kovofrank.cz', 'kovofrank.cz'],
        'transport' => 'mail',
        'mail_envelope_sender' => true,
        'mail_eol' => 'crlf',
        'smtp' => [
            'host' => '', 'port' => 587, 'encryption' => 'starttls',
            'username' => '', 'password' => '', 'timeout' => 20,
            'helo' => 'www.kovofrank.cz', 'verify_peer' => true, 'peer_name' => '',
        ],
        'max_files' => 5,
        'max_file_bytes' => 15 * 1024 * 1024,
        'max_total_bytes' => 15 * 1024 * 1024,
        'rate_limit_max' => 5,
        'rate_limit_window' => 3600,
        'rate_limit_dir' => '',
        'trusted_proxies' => [],
        'log_file' => '',
    ];
}

/** Pořadí hledání config.php. Proměnná prostředí má přednost a pak se nic jiného nezkouší. */
function kf_config_candidates(): array
{
    $env = getenv('KOVOFRANK_POPTAVKA_CONFIG');
    if (is_string($env) && $env !== '') {
        return [$env];
    }
    return [
        dirname(__DIR__, 2) . '/kovofrank-config/poptavka.php', // o úroveň nad webrootem
        __DIR__ . '/config.php',                                  // záloha: chráněno .htaccess i konstantou
    ];
}

/** @return array{0: ?array, 1: string} */
function kf_load_config(): array
{
    foreach (kf_config_candidates() as $path) {
        if (!@is_file($path)) {
            continue;
        }
        if (!@is_readable($path)) {
            return [null, 'config_unreadable'];
        }
        try {
            $data = (static function (string $kfPath) {
                return require $kfPath;
            })($path);
        } catch (\Throwable $e) {
            return [null, 'config_invalid'];
        }
        if (!is_array($data)) {
            return [null, 'config_invalid'];
        }
        $d = kf_defaults();
        $cfg = array_replace($d, $data);
        $cfg['smtp'] = array_replace($d['smtp'], is_array($data['smtp'] ?? null) ? $data['smtp'] : []);
        $problem = kf_config_problem($cfg);
        return $problem === '' ? [$cfg, ''] : [null, $problem];
    }
    return [null, 'config_missing'];
}

function kf_config_problem(array $c): string
{
    if (!kf_valid_email((string)$c['recipient']) || !kf_valid_email((string)$c['from'])) {
        return 'config_address';
    }
    if (!is_array($c['allowed_hosts']) || $c['allowed_hosts'] === []) {
        return 'config_hosts';
    }
    foreach ($c['allowed_hosts'] as $h) {
        if (!is_string($h) || $h === '') {
            return 'config_hosts';
        }
    }
    if (!in_array($c['transport'], ['mail', 'smtp'], true)) {
        return 'config_transport';
    }
    if ($c['transport'] === 'smtp') {
        if ((string)$c['smtp']['host'] === '' || (int)$c['smtp']['port'] <= 0
            || !in_array($c['smtp']['encryption'], ['starttls', 'tls', 'none'], true)) {
            return 'config_smtp';
        }
    }
    foreach (['max_files', 'max_file_bytes', 'max_total_bytes', 'rate_limit_max', 'rate_limit_window'] as $k) {
        if (!is_int($c[$k]) || $c[$k] <= 0) {
            return 'config_limits';
        }
    }
    if (!is_array($c['trusted_proxies'])) {
        return 'config_proxies';
    }
    return '';
}

/* ------------------------------------------------------------------ */
/* Odpovědi a log                                                      */
/* ------------------------------------------------------------------ */

function kf_wants_json(): bool
{
    $accept = (string)($_SERVER['HTTP_ACCEPT'] ?? '');
    return stripos($accept, 'application/json') !== false || !empty($_SERVER['HTTP_X_REQUESTED_WITH']);
}

function kf_send(int $status, array $payload, string $redirect): void
{
    $GLOBALS['kf_responded'] = true;
    while (ob_get_level() > 0) {
        @ob_end_clean();
    }
    $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    if (headers_sent()) {
        // Výstup už začal (např. varování PHP při startu). Stav nejde nastavit; klient bez platného JSON hlásí chybu.
        echo kf_wants_json() ? $json : '<p><a href="' . htmlspecialchars($redirect, ENT_QUOTES) . '">Pokračovat</a></p>';
        exit;
    }
    if (function_exists('header_remove')) {
        header_remove('X-Powered-By');
    }
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
    if (kf_wants_json()) {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo $json;
    } else {
        http_response_code(303);
        header('Location: ' . $redirect);
        header('Content-Type: text/html; charset=utf-8');
        echo '<!doctype html><meta charset="utf-8"><title>Poptávka</title><p><a href="'
            . htmlspecialchars($redirect, ENT_QUOTES) . '">Pokračovat</a></p>';
    }
    exit;
}

function kf_ok(): void
{
    kf_send(200, ['ok' => true], KF_SUCCESS_URL);
}

/**
 * @param string $code   veřejný kód důvodu (duvod=…)
 * @param array  $errors pole => zpráva
 */
function kf_fail(int $status, string $code, string $message, array $errors = [], string $logReason = ''): void
{
    kf_log($logReason !== '' ? $logReason : $code);
    $url = KF_ERROR_URL . '?duvod=' . rawurlencode($code);
    if ($errors) {
        $keys = array_values(array_filter(array_keys($errors), static function ($k) {
            return is_string($k) && preg_match('/^[a-z_]{1,20}$/', $k) === 1;
        }));
        if ($keys) {
            $url .= '&pole=' . implode(',', $keys);
        }
    }
    $url .= '#duvod-' . $code;
    kf_send($status, ['ok' => false, 'code' => $code, 'message' => $message, 'errors' => (object)$errors], $url);
}

function kf_method_not_allowed(): void
{
    $GLOBALS['kf_responded'] = true;
    kf_log('method');
    while (ob_get_level() > 0) {
        @ob_end_clean();
    }
    http_response_code(405);
    header('Allow: POST');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    if (kf_wants_json()) {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ok' => false, 'code' => 'metoda', 'message' => KF_MSG_METHOD, 'errors' => (object)[]],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    } else {
        header('Content-Type: text/plain; charset=utf-8');
        echo KF_MSG_METHOD;
    }
    exit;
}

/** Loguje jen důvod selhání. Nikdy jméno, e-mail, IP ani obsah. */
function kf_log(string $reason): void
{
    $reason = (string)preg_replace('/[^a-z0-9_-]/i', '', $reason);
    $line = gmdate('Y-m-d\TH:i:s\Z') . ' poptavka reason=' . $reason;
    $file = (string)($GLOBALS['kf_cfg']['log_file'] ?? '');
    if ($file !== '') {
        $size = @filesize($file);
        if ($size !== false && $size > 5 * 1024 * 1024) {
            @rename($file, $file . '.1');
        }
        if (@file_put_contents($file, $line . "\n", FILE_APPEND | LOCK_EX) !== false) {
            return;
        }
    }
    @error_log($line);
}

function kf_on_shutdown(): void
{
    if (!empty($GLOBALS['kf_responded'])) {
        return;
    }
    $e = error_get_last();
    $reason = 'fatal';
    if ($e && strpos((string)$e['message'], 'Allowed memory size') !== false) {
        $reason = 'memory_limit';
    } elseif ($e && strpos((string)$e['message'], 'Maximum execution time') !== false) {
        $reason = 'time_limit';
    }
    kf_fail(500, 'odeslani', KF_MSG_TRANSPORT, [], $reason);
}

/* ------------------------------------------------------------------ */
/* Pomocné funkce pro text                                             */
/* ------------------------------------------------------------------ */

function kf_is_utf8(string $s): bool
{
    return preg_match('//u', $s) === 1;
}

function kf_len(string $s): int
{
    return function_exists('mb_strlen') ? mb_strlen($s, 'UTF-8') : (int)preg_match_all('/./us', $s);
}

/** Jednořádkový text: CR, LF a ostatní řídicí znaky se nahradí mezerou. */
function kf_line(string $s): string
{
    $s = (string)preg_replace('/[\x00-\x1F\x7F\x{0085}\x{2028}\x{2029}]+/u', ' ', $s);
    $s = (string)preg_replace('/ {2,}/', ' ', $s);
    return trim($s);
}

function kf_multiline(string $s): string
{
    $s = str_replace(["\r\n", "\r", "\u{2028}", "\u{2029}", "\u{0085}"], "\n", $s);
    $s = (string)preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $s);
    return trim($s);
}

function kf_valid_email(string $e): bool
{
    if ($e === '' || strlen($e) > 254) {
        return false;
    }
    if (preg_match('/[\x00-\x20\x7F"(),:;<>\[\]\\\\]/', $e)) {
        return false;
    }
    return filter_var($e, FILTER_VALIDATE_EMAIL) !== false;
}

function kf_ini_bytes($v): int
{
    $v = trim((string)$v);
    if ($v === '') {
        return 0;
    }
    $n = (int)$v;
    $unit = strtolower(substr($v, -1));
    if ($unit === 'g') {
        $n *= 1073741824;
    } elseif ($unit === 'm') {
        $n *= 1048576;
    } elseif ($unit === 'k') {
        $n *= 1024;
    }
    return $n;
}

function kf_size(int $bytes): string
{
    if ($bytes < 1024 * 1024) {
        return max(1, (int)round($bytes / 1024)) . ' kB';
    }
    $mb = $bytes / 1048576;
    return ($mb == floor($mb) ? (string)(int)$mb : str_replace('.', ',', (string)round($mb, 1))) . ' MB';
}

function kf_post(string $key): ?string
{
    if (!isset($_POST[$key])) {
        return '';
    }
    return is_string($_POST[$key]) ? $_POST[$key] : null;
}

/** Bezpečný název přílohy v UTF-8 (bez cesty, řídicích znaků a uvozovek). */
function kf_safe_filename($name): string
{
    $name = is_string($name) ? $name : '';
    if (!kf_is_utf8($name)) {
        $name = (string)preg_replace('/[^\x20-\x7E]/', '_', $name);
    }
    $name = str_replace('\\', '/', $name);
    $pos = strrpos($name, '/');
    if ($pos !== false) {
        $name = substr($name, $pos + 1);
    }
    $name = (string)preg_replace('/[\x00-\x1F\x7F\x{0085}\x{2028}\x{2029}"*:<>?|\/]+/u', '_', $name);
    $name = (string)preg_replace('/\s+/u', ' ', $name);
    $name = trim($name, " .\t");
    if (kf_len($name) > 120) {
        $dot = strrpos($name, '.');
        $ext = $dot !== false ? substr($name, $dot) : '';
        preg_match('/^.{0,100}/us', $name, $m);
        $name = rtrim($m[0] ?? 'soubor') . (strlen($ext) <= 10 ? $ext : '');
    }
    return $name === '' ? 'soubor' : $name;
}

/** ASCII náhrada názvu pro starší poštovní klienty. */
function kf_ascii_filename(string $name): string
{
    $map = [
        'á' => 'a', 'č' => 'c', 'ď' => 'd', 'é' => 'e', 'ě' => 'e', 'í' => 'i', 'ň' => 'n', 'ó' => 'o',
        'ř' => 'r', 'š' => 's', 'ť' => 't', 'ú' => 'u', 'ů' => 'u', 'ý' => 'y', 'ž' => 'z', 'ä' => 'a',
        'ö' => 'o', 'ü' => 'u', 'ľ' => 'l', 'ĺ' => 'l', 'ŕ' => 'r', 'ô' => 'o', 'ß' => 'ss',
        'Á' => 'A', 'Č' => 'C', 'Ď' => 'D', 'É' => 'E', 'Ě' => 'E', 'Í' => 'I', 'Ň' => 'N', 'Ó' => 'O',
        'Ř' => 'R', 'Š' => 'S', 'Ť' => 'T', 'Ú' => 'U', 'Ů' => 'U', 'Ý' => 'Y', 'Ž' => 'Z', 'Ä' => 'A',
        'Ö' => 'O', 'Ü' => 'U', 'Ľ' => 'L', 'Ĺ' => 'L', 'Ŕ' => 'R', 'Ô' => 'O',
    ];
    $name = (string)preg_replace('/\p{Mn}+/u', '', $name);
    $name = strtr($name, $map);
    $name = (string)preg_replace('/[^A-Za-z0-9._-]+/', '_', $name);
    $name = trim($name, '_');
    return $name === '' || $name[0] === '.' ? 'soubor' . $name : $name;
}

/* ------------------------------------------------------------------ */
/* Kontroly požadavku                                                  */
/* ------------------------------------------------------------------ */

function kf_url_host_allowed(string $url, array $hosts): bool
{
    $p = parse_url($url);
    if (!is_array($p) || empty($p['scheme']) || empty($p['host'])) {
        return false;
    }
    if (!in_array(strtolower($p['scheme']), ['http', 'https'], true)) {
        return false;
    }
    $host = strtolower($p['host']) . (isset($p['port']) ? ':' . $p['port'] : '');
    foreach ($hosts as $allowed) {
        if (strtolower($allowed) === $host) {
            return true;
        }
    }
    return false;
}

function kf_origin_allowed(array $hosts): bool
{
    $origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
    if ($origin !== '') {
        return kf_url_host_allowed($origin, $hosts);
    }
    $ref = (string)($_SERVER['HTTP_REFERER'] ?? '');
    return $ref !== '' && kf_url_host_allowed($ref, $hosts);
}

function kf_client_ip(array $cfg): string
{
    $remote = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    $trusted = $cfg['trusted_proxies'];
    if ($trusted && in_array($remote, $trusted, true)) {
        $parts = array_reverse(array_map('trim', explode(',', (string)($_SERVER['HTTP_X_FORWARDED_FOR'] ?? ''))));
        foreach ($parts as $ip) {
            if (filter_var($ip, FILTER_VALIDATE_IP) && !in_array($ip, $trusted, true)) {
                return $ip;
            }
        }
        $real = trim((string)($_SERVER['HTTP_X_REAL_IP'] ?? ''));
        if (filter_var($real, FILTER_VALIDATE_IP)) {
            return $real;
        }
    }
    return $remote !== '' ? $remote : 'unknown';
}

/* ------------------------------------------------------------------ */
/* Omezení počtu odeslání (soubor na hashovanou IP)                    */
/* ------------------------------------------------------------------ */

function kf_rate_dir(array $cfg): ?string
{
    $dir = (string)$cfg['rate_limit_dir'];
    if ($dir === '') {
        $dir = rtrim(sys_get_temp_dir(), '/\\') . '/kovofrank-poptavka';
    }
    if (!@is_dir($dir) && !@mkdir($dir, 0700, true) && !@is_dir($dir)) {
        return null;
    }
    return @is_writable($dir) ? $dir : null;
}

function kf_rate_path(string $dir, string $ip): ?string
{
    $file = $dir . '/.secret';
    $secret = @file_get_contents($file);
    if (!is_string($secret) || strlen($secret) < 32) {
        try {
            $secret = bin2hex(random_bytes(32));
        } catch (\Exception $e) {
            return null;
        }
        $h = @fopen($file, 'x');
        if ($h) {
            fwrite($h, $secret);
            fclose($h);
            @chmod($file, 0600);
        } else {
            $again = @file_get_contents($file);
            if (is_string($again) && strlen($again) >= 32) {
                $secret = $again;
            }
        }
    }
    return $dir . '/rl_' . hash_hmac('sha256', $ip, $secret);
}

/**
 * $op = peek (vrací true, když je limit vyčerpaný), reserve (vrací lístek, nebo false),
 * release (uvolní lístek po selhání přenosu). Když úložiště nejde použít, formulář
 * dál funguje (fail open) a do logu jde důvod.
 * @return bool|string
 */
function kf_rate(array $cfg, string $ip, string $op, string $ticket = '')
{
    $fallback = $op === 'peek' ? false : ($op === 'reserve' ? 'none' : true);
    $dir = kf_rate_dir($cfg);
    $path = $dir !== null ? kf_rate_path($dir, $ip) : null;
    $h = $path !== null ? @fopen($path, 'c+') : false;
    if (!$h) {
        kf_log('rate_storage');
        return $fallback;
    }
    flock($h, LOCK_EX);
    $raw = stream_get_contents($h);
    $list = json_decode(is_string($raw) && $raw !== '' ? $raw : '[]', true);
    $list = is_array($list) ? $list : [];
    $now = microtime(true);
    $window = (int)$cfg['rate_limit_window'];
    $list = array_values(array_filter($list, static function ($t) use ($now, $window) {
        return is_string($t) && (float)$t > $now - $window;
    }));
    $result = $fallback;
    $changed = true;
    if ($op === 'peek') {
        $result = count($list) >= (int)$cfg['rate_limit_max'];
        $changed = false;
    } elseif ($op === 'reserve') {
        if (count($list) >= (int)$cfg['rate_limit_max']) {
            $result = false;
        } else {
            $result = sprintf('%.6f', $now) . '-' . bin2hex(random_bytes(4));
            $list[] = $result;
        }
    } else {
        $list = array_values(array_filter($list, static function ($t) use ($ticket) {
            return $t !== $ticket;
        }));
        $result = true;
    }
    if ($changed) {
        ftruncate($h, 0);
        rewind($h);
        fwrite($h, (string)json_encode($list));
        fflush($h);
    }
    flock($h, LOCK_UN);
    fclose($h);
    if (mt_rand(1, 50) === 1) {
        foreach ((array)@glob($dir . '/rl_*') as $f) {
            if (is_string($f) && @filemtime($f) < time() - 2 * $window) {
                @unlink($f);
            }
        }
    }
    return $result;
}

/* ------------------------------------------------------------------ */
/* Pole formuláře                                                      */
/* ------------------------------------------------------------------ */

/** @return array{0: array, 1: array} [hodnoty, chyby] */
function kf_validate_fields(array $cfg): array
{
    $v = [];
    $err = [];
    $badInput = 'Hodnota pole má neplatný formát. Vyplňte ho znovu.';

    foreach (['jmeno', 'firma', 'telefon', 'mnozstvi', 'termin', 'vyrobek'] as $k) {
        $raw = kf_post($k);
        if ($raw === null || !kf_is_utf8($raw)) {
            $err[$k] = $badInput;
            $v[$k] = '';
            continue;
        }
        $v[$k] = kf_line($raw);
        if ($k === 'vyrobek' && kf_len($v[$k]) > KF_LIMITS[$k]) {
            // Skrytý odkaz, který uživatel nevidí: zkrátit, ne odmítnout
            preg_match('/^.{0,' . KF_LIMITS[$k] . '}/us', $v[$k], $cut);
            $v[$k] = $cut[0] ?? '';
        }
        if (kf_len($v[$k]) > KF_LIMITS[$k]) {
            $err[$k] = 'Text je příliš dlouhý. Zkraťte ho na ' . KF_LIMITS[$k] . ' znaků.';
        }
    }

    $raw = kf_post('popis');
    if ($raw === null || !kf_is_utf8($raw)) {
        $err['popis'] = $badInput;
        $v['popis'] = '';
    } else {
        $v['popis'] = kf_multiline($raw);
        if (kf_len($v['popis']) > KF_LIMITS['popis']) {
            $err['popis'] = 'Popis je příliš dlouhý. Zkraťte ho na ' . KF_LIMITS['popis'] . ' znaků, nebo podrobnosti přiložte jako PDF.';
        }
    }

    // E-mail se nečistí, jen ověří: CR/LF uvnitř = neplatná adresa.
    $raw = kf_post('email');
    $v['email'] = is_string($raw) ? trim($raw) : '';
    if ($v['email'] === '') {
        $err['email'] = 'Napište e-mail.';
    } elseif (!kf_valid_email($v['email'])) {
        $err['email'] = 'E-mail nemá správný tvar. Zkontrolujte zavináč a doménu.';
    }

    if (!isset($err['jmeno']) && $v['jmeno'] === '') {
        $err['jmeno'] = 'Napište jméno a příjmení.';
    }
    if (!isset($err['telefon']) && $v['telefon'] !== '') {
        $digits = strlen((string)preg_replace('/\D/', '', $v['telefon']));
        if (!preg_match('/^\+?[0-9 ()\/.-]+$/', $v['telefon']) || $digits < 9 || $digits > 15) {
            $err['telefon'] = 'Telefon nemá správný tvar. Použijte číslice, například 602 536 359.';
        }
    }
    if (!isset($err['mnozstvi']) && $v['mnozstvi'] !== '' && !preg_match('/[1-9]/', $v['mnozstvi'])) {
        $err['mnozstvi'] = 'Počet kusů musí být číslo od 1 výš.';
    }

    foreach (['typ_vyroby' => KF_TYPES, 'material' => KF_MATERIALS] as $k => $options) {
        $raw = kf_post($k);
        $val = is_string($raw) ? trim($raw) : null;
        if ($val === '') {
            $val = $options[0];
        }
        if ($val === null || !in_array($val, $options, true)) {
            $err[$k] = 'Vyberte jednu z nabízených možností.';
            $val = '';
        }
        $v[$k] = $val;
    }

    // Bez JS: odkaz „Poptat podobný výrobek“ nese ?vyrobek= v Refereru.
    if ($v['vyrobek'] === '' && !isset($_POST['rozsireno'])) {
        $v['vyrobek'] = kf_referer_reference($cfg);
    }
    return [$v, $err];
}

function kf_referer_reference(array $cfg): string
{
    $ref = (string)($_SERVER['HTTP_REFERER'] ?? '');
    if ($ref === '' || !kf_url_host_allowed($ref, $cfg['allowed_hosts'])) {
        return '';
    }
    // parse_url() poškozuje nezakódované bajty mimo ASCII, proto ruční výřez dotazu
    $qpos = strpos($ref, '?');
    $q = $qpos === false ? '' : explode('#', substr($ref, $qpos + 1), 2)[0];
    parse_str($q, $params);
    $val = $params['vyrobek'] ?? '';
    if (!is_string($val) || !kf_is_utf8($val)) {
        return '';
    }
    $val = kf_line($val);
    return kf_len($val) <= KF_LIMITS['vyrobek'] ? $val : '';
}

/* ------------------------------------------------------------------ */
/* Přílohy                                                             */
/* ------------------------------------------------------------------ */

function kf_sniff(string $path, string $ext): bool
{
    $h = @fopen($path, 'rb');
    if (!$h) {
        return false;
    }
    $head = fread($h, 65536);
    fclose($h);
    if (!is_string($head) || $head === '') {
        return false;
    }
    if ($ext === 'pdf') {
        return strncmp($head, '%PDF-', 5) === 0;
    }
    if ($ext === 'step' || $ext === 'stp') {
        // Na začátku smí být jen BOM, mezery a komentáře /* */, pak hlavička ISO-10303-21;
        return preg_match('~\A(?:\xEF\xBB\xBF)?(?:\s|/\*.*?\*/)*ISO-10303-21\s*;~s', $head) === 1;
    }
    if ($ext === 'dxf') {
        if (strncmp($head, "AutoCAD Binary DXF\r\n\x1A\x00", 22) === 0) {
            return true;
        }
        if (strpos($head, "\0") !== false) {
            return false;
        }
        return preg_match(
            '/\A(?:\xEF\xBB\xBF)?\s*(?:[ \t]*999[ \t]*\r?\n[^\r\n]*\r?\n)*[ \t]*0[ \t]*\r?\n[ \t]*SECTION[ \t]*\r?\n'
            . '[ \t]*2[ \t]*\r?\n[ \t]*(?:HEADER|CLASSES|TABLES|BLOCKS|ENTITIES|OBJECTS|THUMBNAILIMAGE|ACDSDATA)[ \t]*\r?\n/',
            $head
        ) === 1;
    }
    return false;
}

/**
 * @return array{files: array, errors: array, status: int, code: string}
 */
function kf_collect_files(array $cfg): array
{
    $res = ['files' => [], 'errors' => [], 'status' => 422, 'code' => ''];
    if (!isset($_FILES['vykres']) || !is_array($_FILES['vykres'])) {
        return $res;
    }
    $f = $_FILES['vykres'];
    if (!is_array($f['name'] ?? null)) {
        foreach (['name', 'type', 'tmp_name', 'error', 'size'] as $k) {
            $f[$k] = [$f[$k] ?? null];
        }
    }
    $entries = [];
    foreach (array_keys($f['name']) as $i) {
        if (is_array($f['name'][$i]) || is_array($f['error'][$i] ?? null)) {
            $res['errors'][] = 'Soubory se nenahrály. Vyberte je znovu.';
            $res['code'] = 'soubor-prenos';
            return $res;
        }
        $error = (int)($f['error'][$i] ?? UPLOAD_ERR_NO_FILE);
        if ($error === UPLOAD_ERR_NO_FILE) {
            continue;
        }
        $entries[] = ['name' => $f['name'][$i], 'tmp' => (string)($f['tmp_name'][$i] ?? ''), 'error' => $error];
    }
    $max = (int)$cfg['max_files'];
    if (count($entries) > $max) {
        $res['errors'][] = 'Vybrali jste ' . count($entries) . ' souborů. Nahrát jde nejvýše ' . $max
            . '. Další soubory pošlete na ' . KF_PUBLIC_EMAIL . '.';
        $res['code'] = 'soubor-pocet';
        return $res;
    }

    $perFile = (int)$cfg['max_file_bytes'];
    $total = 0;
    $sizeProblem = false;
    foreach ($entries as $e) {
        $name = kf_safe_filename($e['name']);
        $dot = strrpos($name, '.');
        $ext = $dot !== false ? strtolower(substr($name, $dot + 1)) : '';

        if ($e['error'] === UPLOAD_ERR_INI_SIZE || $e['error'] === UPLOAD_ERR_FORM_SIZE) {
            $limit = min($perFile, kf_ini_bytes(ini_get('upload_max_filesize')) ?: $perFile);
            $res['errors'][] = 'Soubor ' . $name . ' je větší než ' . kf_size($limit) . '. Pošlete ho na ' . KF_PUBLIC_EMAIL . '.';
            $sizeProblem = true;
            continue;
        }
        if ($e['error'] === UPLOAD_ERR_NO_TMP_DIR || $e['error'] === UPLOAD_ERR_CANT_WRITE || $e['error'] === UPLOAD_ERR_EXTENSION) {
            kf_fail(500, 'odeslani', KF_MSG_TRANSPORT, [], 'upload_server_' . $e['error']);
        }
        if ($e['error'] !== UPLOAD_ERR_OK || $e['tmp'] === '' || !is_uploaded_file($e['tmp'])) {
            $res['errors'][] = 'Soubor ' . $name . ' se nenahrál. Zkuste to znovu.';
            $res['code'] = $res['code'] ?: 'soubor-prenos';
            continue;
        }
        $inner = array_slice(explode('.', strtolower($name)), 1, -1);
        if (!in_array($ext, KF_EXTENSIONS, true) || array_intersect($inner, KF_DANGEROUS_INNER)) {
            $res['errors'][] = 'Soubor ' . $name . ' nejde nahrát. Použijte PDF, STEP, STP nebo DXF.';
            $res['code'] = $res['code'] ?: 'soubor-typ';
            continue;
        }
        $size = (int)@filesize($e['tmp']);
        if ($size <= 0) {
            $res['errors'][] = 'Soubor ' . $name . ' je prázdný. Vyberte ho znovu.';
            $res['code'] = $res['code'] ?: 'soubor-prenos';
            continue;
        }
        if ($size > $perFile) {
            $res['errors'][] = 'Soubor ' . $name . ' je větší než ' . kf_size($perFile) . '. Pošlete ho na ' . KF_PUBLIC_EMAIL . '.';
            $sizeProblem = true;
            continue;
        }
        if (!kf_sniff($e['tmp'], $ext)) {
            $label = $ext === 'pdf' ? 'PDF' : ($ext === 'dxf' ? 'DXF' : 'STEP');
            $res['errors'][] = 'Soubor ' . $name . ' má příponu .' . $ext . ', ale uvnitř není ' . $label
                . '. Uložte ho znovu jako PDF, STEP, STP nebo DXF.';
            $res['code'] = $res['code'] ?: 'soubor-typ';
            continue;
        }
        $total += $size;
        $res['files'][] = ['name' => $name, 'ext' => $ext, 'tmp' => $e['tmp'], 'size' => $size];
    }
    if ($total > (int)$cfg['max_total_bytes']) {
        $res['errors'][] = 'Soubory mají dohromady ' . kf_size($total) . ', povolených je ' . kf_size((int)$cfg['max_total_bytes'])
            . '. Větší soubory pošlete na ' . KF_PUBLIC_EMAIL . '.';
        $sizeProblem = true;
    }
    if ($sizeProblem) {
        $res['status'] = 413;
        $res['code'] = 'soubor-velikost';
    }
    return $res;
}

/* ------------------------------------------------------------------ */
/* Sestavení zprávy MIME                                               */
/* ------------------------------------------------------------------ */

/** RFC 2047: celé kódovaná slova UTF-8 base64, max. 39 bajtů textu na slovo. */
function kf_encode_header(string $text, string $eol): string
{
    $text = kf_line($text);
    if ($text === '') {
        return '';
    }
    if (preg_match('/^[A-Za-z0-9 .,_-]{1,60}$/', $text)) {
        return $text;
    }
    preg_match_all('/./us', $text, $m);
    $words = [];
    $buf = '';
    foreach ($m[0] as $ch) {
        if (strlen($buf) + strlen($ch) > 39) {
            $words[] = '=?UTF-8?B?' . base64_encode($buf) . '?=';
            $buf = '';
        }
        $buf .= $ch;
    }
    if ($buf !== '') {
        $words[] = '=?UTF-8?B?' . base64_encode($buf) . '?=';
    }
    return implode($eol . ' ', $words);
}

function kf_mailbox(string $name, string $address, string $eol): string
{
    $enc = kf_encode_header($name, $eol);
    return $enc === '' ? $address : $enc . ' <' . $address . '>';
}

function kf_qp(string $text, string $eol): string
{
    $text = str_replace("\n", "\r\n", str_replace(["\r\n", "\r"], "\n", $text));
    $qp = quoted_printable_encode($text);
    // Řádek začínající tečkou nebo „From “ nesmí projít beze změny (sendmail bez -i, mbox).
    $qp = (string)preg_replace('/^\./m', '=2E', $qp);
    $qp = (string)preg_replace('/^From /m', '=46rom ', $qp);
    return $eol === "\r\n" ? $qp : str_replace("\r\n", $eol, $qp);
}

function kf_body_text(array $v, array $files): string
{
    $val = static function (string $s): string {
        return $s !== '' ? $s : 'neuvedeno';
    };
    $lines = [
        'Nová poptávka z webu kovofrank.cz',
        '',
        'Co potřebuje vyrobit',
        '--------------------',
        'Služba: ' . $val($v['typ_vyroby']),
        'Materiál: ' . $val($v['material']),
        'Počet kusů: ' . $val($v['mnozstvi']),
        'Kdy díly potřebuje: ' . $val($v['termin']),
    ];
    if ($v['vyrobek'] !== '') {
        $lines[] = 'Podobný výrobek z webu: ' . $v['vyrobek'];
    }
    $lines[] = 'Přílohy: ' . ($files ? count($files) : 'žádné');
    foreach ($files as $f) {
        $lines[] = '  - ' . $f['name'] . ' (' . kf_size($f['size']) . ')';
    }
    $lines[] = '';
    $lines[] = 'Popis dílu:';
    $lines[] = $v['popis'] !== '' ? $v['popis'] : 'neuvedeno (poptávka má přiložený výkres)';
    $lines[] = '';
    $lines[] = 'Kontakt';
    $lines[] = '-------';
    $lines[] = 'Jméno a příjmení: ' . $v['jmeno'];
    $lines[] = 'Firma: ' . $val($v['firma']);
    $lines[] = 'E-mail: ' . $v['email'];
    $lines[] = 'Telefon: ' . $val($v['telefon']);
    $lines[] = '';
    $lines[] = 'Odpověď na tento e-mail půjde přímo zákazníkovi (Reply-To).';
    $lines[] = 'Přijato: ' . date('j. n. Y H:i');
    return implode("\n", $lines) . "\n";
}

/** @return array{to: string, subject: string, headers: array, body: string} */
function kf_build_message(array $cfg, array $v, array $files, string $eol): array
{
    $from = (string)$cfg['from'];
    $domain = substr($from, strrpos($from, '@') + 1);
    $subject = 'Poptávka z webu: ' . $v['jmeno'] . ($v['firma'] !== '' ? ' (' . $v['firma'] . ')' : '');
    if (kf_len($subject) > 150) {
        preg_match('/^.{0,150}/us', $subject, $m);
        $subject = $m[0];
    }
    $headers = [
        'Date: ' . date('r'),
        'From: ' . kf_mailbox((string)$cfg['from_name'], $from, $eol),
        'Reply-To: ' . kf_mailbox($v['jmeno'], $v['email'], $eol),
        'Message-ID: <' . bin2hex(random_bytes(16)) . '@' . $domain . '>',
        'MIME-Version: 1.0',
    ];
    $text = kf_qp(kf_body_text($v, $files), $eol);

    if (!$files) {
        $headers[] = 'Content-Type: text/plain; charset=UTF-8';
        $headers[] = 'Content-Transfer-Encoding: quoted-printable';
        return ['to' => (string)$cfg['recipient'], 'subject' => kf_encode_header($subject, $eol), 'headers' => $headers, 'body' => $text];
    }

    $b = '=_kf_' . bin2hex(random_bytes(12));
    $headers[] = 'Content-Type: multipart/mixed; boundary="' . $b . '"';
    $body = '--' . $b . $eol
        . 'Content-Type: text/plain; charset=UTF-8' . $eol
        . 'Content-Transfer-Encoding: quoted-printable' . $eol . $eol
        . $text . $eol;
    $types = ['pdf' => 'application/pdf', 'step' => 'application/step', 'stp' => 'application/step', 'dxf' => 'application/dxf'];
    foreach ($files as $f) {
        $ascii = kf_ascii_filename($f['name']);
        // filename* (RFC 2231, UTF-8) první: klienti, kteří berou první výskyt, ukážou český název
        $disp = 'Content-Disposition: attachment;';
        if ($ascii !== $f['name']) {
            $disp .= $eol . " filename*=UTF-8''" . rawurlencode($f['name']) . ';';
        }
        $disp .= $eol . ' filename="' . $ascii . '"';
        $body .= '--' . $b . $eol
            . 'Content-Type: ' . $types[$f['ext']] . '; name="' . $ascii . '"' . $eol
            . 'Content-Transfer-Encoding: base64' . $eol
            . $disp . $eol . $eol;
        $h = @fopen($f['tmp'], 'rb');
        if (!$h) {
            throw new \RuntimeException('file_read');
        }
        $read = 0;
        while (!feof($h)) {
            $chunk = '';
            while (strlen($chunk) < 58368 && !feof($h)) { // 57 × 1024: base64 řádky po 76 znacích
                $part = fread($h, 58368 - strlen($chunk));
                if ($part === false) {
                    fclose($h);
                    throw new \RuntimeException('file_read');
                }
                $chunk .= $part;
            }
            if ($chunk === '') {
                break;
            }
            $read += strlen($chunk);
            $body .= chunk_split(base64_encode($chunk), 76, $eol);
        }
        fclose($h);
        if ($read !== $f['size']) {
            throw new \RuntimeException('file_read');
        }
    }
    $body .= '--' . $b . '--' . $eol;
    return ['to' => (string)$cfg['recipient'], 'subject' => kf_encode_header($subject, $eol), 'headers' => $headers, 'body' => $body];
}

/* ------------------------------------------------------------------ */
/* Přenos: mail()                                                      */
/* ------------------------------------------------------------------ */

function kf_mail_available(): bool
{
    if (!function_exists('mail')) {
        return false;
    }
    $disabled = array_map('trim', explode(',', strtolower((string)ini_get('disable_functions'))));
    return !in_array('mail', $disabled, true);
}

/** @return array{ok: bool, reason: string} */
function kf_send_mail(array $cfg, array $msg, string $eol): array
{
    $headers = implode($eol, $msg['headers']);
    $ok = !empty($cfg['mail_envelope_sender'])
        ? @mail($msg['to'], $msg['subject'], $msg['body'], $headers, '-f' . $cfg['from'])
        : @mail($msg['to'], $msg['subject'], $msg['body'], $headers);
    return ['ok' => $ok === true, 'reason' => $ok === true ? '' : 'mail_false'];
}

/* ------------------------------------------------------------------ */
/* Přenos: SMTP (STARTTLS / TLS, AUTH LOGIN nebo PLAIN)                */
/* ------------------------------------------------------------------ */

function kf_tls_client_methods(): int
{
    $m = STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT;
    if (defined('STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT')) {
        $m |= STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT;
    }
    return $m;
}

/** @return array{0: int, 1: array} */
function kf_smtp_read($fp): array
{
    $lines = [];
    for ($i = 0; $i < 200; $i++) {
        $line = fgets($fp, 2048);
        if ($line === false) {
            $meta = stream_get_meta_data($fp);
            throw new \RuntimeException(!empty($meta['timed_out']) ? 'smtp_timeout' : 'smtp_closed');
        }
        $lines[] = rtrim($line, "\r\n");
        if (!preg_match('/^(\d{3})([ -])/', $line, $m)) {
            throw new \RuntimeException('smtp_protocol');
        }
        if ($m[2] === ' ') {
            return [(int)$m[1], $lines];
        }
    }
    throw new \RuntimeException('smtp_protocol');
}

function kf_smtp_write($fp, string $data): void
{
    $len = strlen($data);
    for ($off = 0; $off < $len;) {
        $n = @fwrite($fp, substr($data, $off, 65536));
        if ($n === false || $n === 0) {
            $meta = stream_get_meta_data($fp);
            throw new \RuntimeException(!empty($meta['timed_out']) ? 'smtp_timeout' : 'smtp_write');
        }
        $off += $n;
    }
}

function kf_smtp_cmd($fp, string $cmd, array $expect, string $stage): array
{
    kf_smtp_write($fp, $cmd . "\r\n");
    return kf_smtp_expect($fp, $expect, $stage);
}

function kf_smtp_expect($fp, array $expect, string $stage): array
{
    [$code, $lines] = kf_smtp_read($fp);
    if (!in_array($code, $expect, true)) {
        throw new \RuntimeException('smtp_' . $stage . '_' . $code);
    }
    return $lines;
}

function kf_smtp_ehlo($fp, string $helo): array
{
    $lines = kf_smtp_cmd($fp, 'EHLO ' . $helo, [250], 'ehlo');
    $caps = [];
    foreach (array_slice($lines, 1) as $l) {
        $l = substr($l, 4);
        if (preg_match('/^AUTH[ =](.*)$/i', $l, $m)) {
            $caps['AUTH'] = trim(($caps['AUTH'] ?? '') . ' ' . $m[1]);
            continue;
        }
        $parts = explode(' ', $l, 2);
        $caps[strtoupper($parts[0])] = $parts[1] ?? '';
    }
    return $caps;
}

/** Tečky na začátku řádku se zdvojí, konce řádků se sjednotí na CRLF (RFC 5321 4.5.2). */
function kf_dot_stuff(string $data): string
{
    $data = (string)preg_replace("/\r\n|\r|\n/", "\r\n", $data);
    if ($data !== '' && $data[0] === '.') {
        $data = '.' . $data;
    }
    $data = str_replace("\r\n.", "\r\n..", $data);
    if (substr($data, -2) !== "\r\n") {
        $data .= "\r\n";
    }
    return $data;
}

function kf_is_loopback(string $host): bool
{
    return in_array(strtolower($host), ['localhost', '127.0.0.1', '::1', '[::1]'], true);
}

/** @return array{ok: bool, reason: string} */
function kf_smtp_send(array $s, string $from, string $to, string $raw): array
{
    $fp = null;
    try {
        $enc = (string)$s['encryption'];
        $host = (string)$s['host'];
        $timeout = max(3, (int)$s['timeout']);
        $verify = !empty($s['verify_peer']);
        $ctx = stream_context_create(['ssl' => [
            'verify_peer' => $verify,
            'verify_peer_name' => $verify,
            'allow_self_signed' => !$verify,
            'peer_name' => (string)($s['peer_name'] ?? '') !== '' ? (string)$s['peer_name'] : $host,
            'SNI_enabled' => true,
            'crypto_method' => kf_tls_client_methods(),
        ]]);
        $remote = ($enc === 'tls' ? 'tls://' : 'tcp://') . $host . ':' . (int)$s['port'];
        $fp = @stream_socket_client($remote, $errno, $errstr, $timeout, STREAM_CLIENT_CONNECT, $ctx);
        if (!$fp) {
            throw new \RuntimeException('smtp_connect');
        }
        stream_set_timeout($fp, $timeout);
        kf_smtp_expect($fp, [220], 'greeting');
        $helo = (string)$s['helo'] !== '' ? (string)$s['helo'] : 'localhost';
        $caps = kf_smtp_ehlo($fp, $helo);
        if ($enc === 'starttls') {
            if (!array_key_exists('STARTTLS', $caps)) {
                throw new \RuntimeException('smtp_starttls_missing');
            }
            kf_smtp_cmd($fp, 'STARTTLS', [220], 'starttls');
            if (@stream_socket_enable_crypto($fp, true, kf_tls_client_methods()) !== true) {
                throw new \RuntimeException('smtp_tls_failed');
            }
            $caps = kf_smtp_ehlo($fp, $helo);
        }
        $user = (string)$s['username'];
        if ($user !== '') {
            if ($enc === 'none' && !kf_is_loopback($host)) {
                throw new \RuntimeException('smtp_insecure_auth');
            }
            $mech = strtoupper((string)($caps['AUTH'] ?? ''));
            if (preg_match('/\bLOGIN\b/', $mech)) {
                kf_smtp_cmd($fp, 'AUTH LOGIN', [334], 'auth');
                kf_smtp_cmd($fp, base64_encode($user), [334], 'auth');
                kf_smtp_cmd($fp, base64_encode((string)$s['password']), [235], 'auth');
            } elseif (preg_match('/\bPLAIN\b/', $mech)) {
                kf_smtp_cmd($fp, 'AUTH PLAIN ' . base64_encode("\0" . $user . "\0" . (string)$s['password']), [235], 'auth');
            } else {
                throw new \RuntimeException('smtp_auth_unsupported');
            }
        }
        $data = kf_dot_stuff($raw);
        $size = strlen($data);
        $limit = isset($caps['SIZE']) ? (int)$caps['SIZE'] : 0;
        if ($limit > 0 && $size > $limit) {
            throw new \RuntimeException('smtp_too_large');
        }
        kf_smtp_cmd($fp, 'MAIL FROM:<' . $from . '>' . (isset($caps['SIZE']) ? ' SIZE=' . $size : ''), [250], 'mail');
        kf_smtp_cmd($fp, 'RCPT TO:<' . $to . '>', [250, 251], 'rcpt');
        kf_smtp_cmd($fp, 'DATA', [354], 'data');
        kf_smtp_write($fp, $data . ".\r\n");
        kf_smtp_expect($fp, [250], 'data_end'); // teprve tady server zprávu přijal
        @fwrite($fp, "QUIT\r\n");
        return ['ok' => true, 'reason' => ''];
    } catch (\RuntimeException $e) {
        return ['ok' => false, 'reason' => $e->getMessage()];
    } finally {
        if (is_resource($fp)) {
            @fclose($fp);
        }
    }
}

function kf_send_smtp(array $cfg, array $msg): array
{
    $raw = 'To: ' . $msg['to'] . "\r\n" . 'Subject: ' . $msg['subject'] . "\r\n"
        . implode("\r\n", $msg['headers']) . "\r\n\r\n" . $msg['body'];
    return kf_smtp_send($cfg['smtp'], (string)$cfg['from'], (string)$cfg['recipient'], $raw);
}

/* ------------------------------------------------------------------ */
/* Hlavní tok                                                          */
/* ------------------------------------------------------------------ */

function kf_handle(): void
{
    $startup = $GLOBALS['kf_startup_error'] ?? null;
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
        kf_method_not_allowed();
    }

    [$cfg, $why] = kf_load_config();
    if ($cfg === null) {
        kf_fail(503, 'nastaveni', KF_MSG_CONFIG, [], $why);
    }
    $GLOBALS['kf_cfg'] = $cfg;
    if ($cfg['transport'] === 'mail' && !kf_mail_available()) {
        kf_fail(503, 'nastaveni', KF_MSG_CONFIG, [], 'mail_disabled');
    }
    if (!kf_origin_allowed($cfg['allowed_hosts'])) {
        kf_fail(400, 'puvod', KF_MSG_ORIGIN, [], 'bad_origin');
    }

    // Překročený post_max_size: PHP zahodí celé tělo a $_POST i $_FILES jsou prázdné.
    if (empty($_POST) && empty($_FILES)) {
        $len = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
        $pms = kf_ini_bytes(ini_get('post_max_size'));
        if ($len > 0 && $pms > 0 && $len > $pms) {
            $limit = kf_size(min($pms, (int)$cfg['max_total_bytes']));
            kf_fail(413, 'soubor-velikost', 'Soubory jsou dohromady větší než ' . $limit . '. Větší soubory pošlete na ' . KF_PUBLIC_EMAIL . '.',
                ['vykres' => 'Soubory jsou dohromady větší než ' . $limit . '. Větší soubory pošlete na ' . KF_PUBLIC_EMAIL . '.'], 'post_too_large');
        }
        kf_fail(400, 'pozadavek', KF_MSG_BAD_REQUEST, [], 'empty_post');
    }
    // PHP tiše zahodí soubory nad max_file_uploads: radši odmítnout než poslat neúplnou poptávku.
    if (is_array($startup) && strpos((string)$startup['message'], 'Maximum number of allowable file uploads') !== false) {
        $m = 'Vybrali jste víc souborů, než server přijme najednou. Nahrajte nejvýše ' . min((int)$cfg['max_files'], (int)ini_get('max_file_uploads'))
            . ' souborů, další pošlete na ' . KF_PUBLIC_EMAIL . '.';
        kf_fail(422, 'soubor-pocet', $m, ['vykres' => $m], 'max_file_uploads');
    }

    $hp = $_POST[KF_HONEYPOT] ?? '';
    if (!is_string($hp) || trim($hp) !== '') {
        kf_fail(422, 'ochrana', KF_MSG_HONEYPOT, [], 'honeypot');
    }

    $ip = kf_client_ip($cfg);
    if (kf_rate($cfg, $ip, 'peek') === true) {
        kf_fail(429, 'omezeni', KF_MSG_RATE, [], 'rate_limited');
    }

    [$fields, $errors] = kf_validate_fields($cfg);
    $up = kf_collect_files($cfg);
    if (!$up['files'] && !$up['errors'] && !isset($errors['popis']) && $fields['popis'] === '') {
        $errors['popis'] = 'Přiložte výkres, nebo popište díl v tomto poli.';
    }
    if ($up['errors']) {
        $errors['vykres'] = implode(' ', $up['errors']);
    }
    if ($errors) {
        $onlyFiles = array_keys($errors) === ['vykres'];
        $status = $up['status'] === 413 ? 413 : 422;
        $code = $onlyFiles || $status === 413 ? ($up['code'] ?: 'udaje') : 'udaje';
        kf_fail($status, $code, $onlyFiles ? $errors['vykres'] : KF_MSG_FIELDS, $errors, $code === 'udaje' ? 'validation' : $code);
    }

    $ticket = kf_rate($cfg, $ip, 'reserve');
    if ($ticket === false) {
        kf_fail(429, 'omezeni', KF_MSG_RATE, [], 'rate_limited');
    }
    @set_time_limit(180);

    $smtp = $cfg['transport'] === 'smtp';
    $eol = $smtp || $cfg['mail_eol'] !== 'lf' ? "\r\n" : "\n";
    try {
        $msg = kf_build_message($cfg, $fields, $up['files'], $eol);
        $result = $smtp ? kf_send_smtp($cfg, $msg) : kf_send_mail($cfg, $msg, $eol);
    } catch (\Throwable $e) {
        $result = ['ok' => false, 'reason' => $e instanceof \RuntimeException ? $e->getMessage() : 'build_failed'];
    }
    unset($msg);

    if ($result['ok'] !== true) {
        if (is_string($ticket)) {
            kf_rate($cfg, $ip, 'release', $ticket);
        }
        kf_fail(500, 'odeslani', KF_MSG_TRANSPORT, [], $result['reason'] !== '' ? $result['reason'] : 'transport');
    }
    kf_ok();
}

function kf_main(): void
{
    $GLOBALS['kf_startup_error'] = error_get_last();
    @ini_set('display_errors', '0');
    $GLOBALS['kf_responded'] = false;
    ob_start();
    ignore_user_abort(true);
    date_default_timezone_set('Europe/Prague');
    register_shutdown_function('kf_on_shutdown');
    try {
        kf_handle();
    } catch (\Throwable $e) {
        kf_fail(500, 'odeslani', KF_MSG_TRANSPORT, [], 'exception');
    }
}

if (!defined('KOVOFRANK_POPTAVKA_LIB')) {
    kf_main();
}
