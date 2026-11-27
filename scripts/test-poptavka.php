<?php
/**
 * Integrační testy poptávkového endpointu public/api/poptavka.php.
 *
 *   php scripts/test-poptavka.php            spustí všechny testy a vytiskne tabulku
 *   php scripts/test-poptavka.php --keep     ponechá pracovní složku (zachycené zprávy, logy)
 *   php scripts/test-poptavka.php --serve [--docroot dist] [--port 8138]
 *                                            spustí vývojový server se zachytávacím sendmailem
 *                                            (pro astro dev proxy nebo ruční test v prohlížeči)
 *
 * Nikdy neposílá skutečný e-mail: sendmail_path ukazuje na skript, který zprávu jen uloží
 * do pracovní složky, a SMTP testy mluví s lokálním stub serverem z tohoto souboru.
 * Pracovní složka: $KF_TEST_DIR, jinak sys_get_temp_dir().
 */
declare(strict_types=1);

ini_set('memory_limit', '1G'); // jen pro testovací proces (parsování 14MB zprávy)

if (($argv[1] ?? '') === '--smtp-stub') {
    t_smtp_stub((int)$argv[2], (string)$argv[3], (string)$argv[4], (string)$argv[5]);
    exit(0);
}

$ROOT = dirname(__DIR__);
$PUBLIC = $ROOT . '/public';
$ROUTER = $ROOT . '/scripts/php-router.php';
$ENDPOINT = $PUBLIC . '/api/poptavka.php';
$base = getenv('KF_TEST_DIR') ?: sys_get_temp_dir();
$WORK = rtrim($base, '/') . '/kf-poptavka-test-' . getmypid();
@mkdir($WORK, 0700, true);
$KEEP = in_array('--keep', $argv, true);
$PROCS = [];
$RESULTS = [];
$ORIGIN = 'https://www.kovofrank.cz';

register_shutdown_function(static function () {
    global $PROCS, $WORK, $KEEP;
    foreach ($PROCS as $p) {
        if (is_resource($p)) {
            proc_terminate($p);
            proc_close($p);
        }
    }
    if (!$KEEP && is_dir($WORK)) {
        t_rmrf($WORK);
    }
});

/* ================================================================== */
/* Pomocné funkce                                                      */
/* ================================================================== */

function t_rmrf(string $dir): void
{
    foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST) as $f) {
        $f->isDir() ? @rmdir($f->getPathname()) : @unlink($f->getPathname());
    }
    @rmdir($dir);
}

function t_free_port(): int
{
    $s = stream_socket_server('tcp://127.0.0.1:0', $en, $es);
    $name = stream_socket_get_name($s, false);
    fclose($s);
    return (int)substr((string)strrchr((string)$name, ':'), 1);
}

function t_wait_port(int $port): void
{
    for ($i = 0; $i < 100; $i++) {
        $fp = @stream_socket_client("tcp://127.0.0.1:$port", $en, $es, 0.2);
        if ($fp) {
            fclose($fp);
            return;
        }
        usleep(50000);
    }
    throw new RuntimeException("port $port se neotevřel");
}

function t_stub_script(string $path, string $body): string
{
    file_put_contents($path, "#!/bin/sh\n" . $body . "\n");
    chmod($path, 0755);
    return $path;
}

function t_base_config(array $over = []): array
{
    return array_replace([
        'recipient' => 'info@kovofrank.cz',
        'from' => 'poptavka@kovofrank.cz',
        'from_name' => 'Web Kovovýroba Frank',
        'allowed_hosts' => ['www.kovofrank.cz', 'kovofrank.cz'],
        'transport' => 'mail',
        'rate_limit_max' => 10000,
    ], $over);
}

/**
 * Spustí php -S s routerem. $config = null → konfigurace chybí.
 * @return array{name: string, port: int, dir: string, cap: string, log: string}
 */
function t_server(string $name, ?array $config, array $ini = [], ?string $docroot = null, $configRaw = null, bool $router = true): array
{
    global $WORK, $PUBLIC, $ROUTER, $PROCS;
    $dir = "$WORK/$name";
    @mkdir("$dir/cap", 0700, true);
    @mkdir("$dir/tmp", 0700, true);
    @mkdir("$dir/rl", 0700, true);
    $cap = "$dir/cap";
    $capture = t_stub_script("$dir/sendmail-capture.sh",
        'f="' . $cap . '/$$-$(od -An -N4 -tx4 /dev/urandom | tr -d " ")"' . "\n"
        . 'printf "%s\n" "$@" > "$f.args"' . "\n"
        . 'cat > "$f.part" && mv "$f.part" "$f.eml"');
    $cfgPath = "$dir/config.php";
    if (is_string($configRaw)) {
        file_put_contents($cfgPath, $configRaw);
    } elseif ($config !== null) {
        $config += ['rate_limit_dir' => "$dir/rl", 'log_file' => "$dir/poptavka.log"];
        file_put_contents($cfgPath, "<?php\nif (!defined('KOVOFRANK_POPTAVKA')) { http_response_code(403); exit; }\nreturn "
            . var_export($config, true) . ";\n");
    }
    $iniAll = array_replace([
        'display_errors' => '0',
        'log_errors' => '1',
        'sendmail_path' => $capture,
        'upload_tmp_dir' => "$dir/tmp",
        'post_max_size' => '40M',
        'upload_max_filesize' => '40M',
        'max_file_uploads' => '20',
        'memory_limit' => '128M',
    ], $ini);
    $cmd = [PHP_BINARY];
    foreach ($iniAll as $k => $v) {
        $cmd[] = '-d';
        $cmd[] = "$k=$v";
    }
    $port = t_free_port();
    $cmd = array_merge($cmd, ['-S', "127.0.0.1:$port", '-t', $docroot ?? $PUBLIC]);
    if ($router) {
        $cmd[] = $ROUTER;
    }
    $env = getenv();
    $env['KOVOFRANK_POPTAVKA_CONFIG'] = ($config === null && !is_string($configRaw)) ? "$dir/neexistuje.php" : $cfgPath;
    $proc = proc_open($cmd, [0 => ['file', '/dev/null', 'r'], 1 => ['file', "$dir/server.log", 'a'], 2 => ['file', "$dir/server.log", 'a']], $pipes, null, $env);
    $PROCS[] = $proc;
    t_wait_port($port);
    return ['name' => $name, 'port' => $port, 'dir' => $dir, 'cap' => $cap, 'log' => "$dir/poptavka.log"];
}

/** @return array{status: int, headers: array, body: string} */
function t_http(int $port, string $method, string $path, array $headers = [], string $body = ''): array
{
    $fp = stream_socket_client("tcp://127.0.0.1:$port", $en, $es, 10);
    if (!$fp) {
        return ['status' => 0, 'headers' => [], 'body' => ''];
    }
    stream_set_timeout($fp, 120);
    $req = "$method $path HTTP/1.1\r\nHost: localhost:$port\r\nConnection: close\r\n";
    foreach ($headers as $k => $v) {
        $req .= "$k: $v\r\n";
    }
    if ($method === 'POST' || $method === 'PUT' || $body !== '') {
        $req .= 'Content-Length: ' . strlen($body) . "\r\n";
    }
    $data = $req . "\r\n" . $body;
    for ($off = 0, $len = strlen($data); $off < $len;) {
        $n = @fwrite($fp, substr($data, $off, 262144));
        if (!$n) {
            break;
        }
        $off += $n;
    }
    $resp = stream_get_contents($fp);
    fclose($fp);
    $pos = strpos((string)$resp, "\r\n\r\n");
    $head = $pos === false ? (string)$resp : substr($resp, 0, $pos);
    $bodyOut = $pos === false ? '' : substr($resp, $pos + 4);
    $lines = explode("\r\n", $head);
    preg_match('/^HTTP\/\S+ (\d{3})/', $lines[0] ?? '', $m);
    $h = [];
    foreach (array_slice($lines, 1) as $l) {
        $p = strpos($l, ':');
        if ($p !== false) {
            $h[strtolower(trim(substr($l, 0, $p)))] = trim(substr($l, $p + 1));
        }
    }
    if (stripos($h['transfer-encoding'] ?? '', 'chunked') !== false) {
        $dec = '';
        while ($bodyOut !== '') {
            $nl = strpos($bodyOut, "\r\n");
            $size = hexdec(substr($bodyOut, 0, (int)$nl));
            if ($size === 0) {
                break;
            }
            $dec .= substr($bodyOut, $nl + 2, $size);
            $bodyOut = substr($bodyOut, $nl + 2 + $size + 2);
        }
        $bodyOut = $dec;
    }
    return ['status' => (int)($m[1] ?? 0), 'headers' => $h, 'body' => $bodyOut];
}

/**
 * @param array $fields seznam [jméno, hodnota]
 * @param array $files  seznam [pole, název souboru, obsah, content-type]
 * @return array{0: string, 1: string} [tělo, content-type]
 */
function t_multipart(array $fields, array $files = []): array
{
    $b = '----kftest' . bin2hex(random_bytes(8));
    $out = '';
    foreach ($fields as [$k, $v]) {
        $out .= "--$b\r\nContent-Disposition: form-data; name=\"$k\"\r\n\r\n$v\r\n";
    }
    foreach ($files as [$k, $name, $content, $type]) {
        $out .= "--$b\r\nContent-Disposition: form-data; name=\"$k\"; filename=\"$name\"\r\nContent-Type: $type\r\n\r\n$content\r\n";
    }
    $out .= "--$b--\r\n";
    return [$out, "multipart/form-data; boundary=$b"];
}

/** POST na endpoint. $mode = json | form (bez JS) */
function t_post(array $srv, array $fields, array $files = [], string $mode = 'json', array $headers = []): array
{
    global $ORIGIN;
    [$body, $ct] = t_multipart($fields, $files);
    $h = ['Content-Type' => $ct, 'Origin' => $ORIGIN];
    if ($mode === 'json') {
        $h['Accept'] = 'application/json';
        $h['X-Requested-With'] = 'XMLHttpRequest';
    } else {
        $h['Accept'] = 'text/html,application/xhtml+xml';
    }
    foreach ($headers as $k => $v) {
        if ($v === null) {
            unset($h[$k]);
        } else {
            $h[$k] = $v;
        }
    }
    $r = t_http($srv['port'], 'POST', '/api/poptavka.php', $h, $body);
    $r['json'] = json_decode($r['body'], true);
    return $r;
}

function t_clear(array $srv): void
{
    foreach ((array)glob($srv['cap'] . '/*') as $f) {
        @unlink((string)$f);
    }
}

/** @return string[] zachycené zprávy */
function t_mails(array $srv): array
{
    $out = [];
    foreach ((array)glob($srv['cap'] . '/*.eml') as $f) {
        $out[] = (string)file_get_contents((string)$f);
    }
    return $out;
}

function t_args(array $srv): string
{
    $s = '';
    foreach ((array)glob($srv['cap'] . '/*.args') as $f) {
        $s .= (string)file_get_contents((string)$f);
    }
    return $s;
}

function t_good_fields(array $over = []): array
{
    $f = [
        'jmeno' => 'Jiří Žluťoučký',
        'firma' => 'Kovovýroba Ťuhýk s.r.o.',
        'email' => 'jiri.zlutoucky@example.cz',
        'telefon' => '+420 602 536 359',
        'typ_vyroby' => 'Soustružení',
        'material' => 'Nerezová ocel',
        'mnozstvi' => '25 ks, další série 100 ks',
        'termin' => 'do konce března',
        'popis' => "Hřídel Ø 40 mm, délka 320 mm.\nZávit M20×1,5 vlevo, povrch Ra 0,8.\n.\n..dvě tečky\nFrom: řádek, který nesmí být hlavičkou\nPříliš žluťoučký kůň úpěl ďábelské ódy.",
        'url_stranky' => '',
        'rozsireno' => '1',
    ];
    $f = array_replace($f, $over);
    $list = [];
    foreach ($f as $k => $v) {
        if ($v !== null) {
            $list[] = [$k, $v];
        }
    }
    return $list;
}

function t_record(string $name, string $expected, string $actual, ?bool $pass): void
{
    global $RESULTS;
    $RESULTS[] = [$name, $expected, $actual, $pass === null ? 'INFO' : ($pass ? 'PASS' : 'FAIL')];
}

function t_skip(string $name, string $why): void
{
    global $RESULTS;
    $RESULTS[] = [$name, '-', $why, 'SKIP'];
}

function t_status(array $r): string
{
    $j = $r['json'] ?? null;
    $s = 'HTTP ' . $r['status'];
    if (is_array($j)) {
        $s .= ' ok=' . var_export($j['ok'] ?? null, true);
        if (!empty($j['code'])) {
            $s .= ' code=' . $j['code'];
        }
        if (!empty($j['errors']) && is_array($j['errors'])) {
            $s .= ' errors=' . implode(',', array_keys($j['errors']));
        }
    } elseif (isset($r['headers']['location'])) {
        $s .= ' → ' . $r['headers']['location'];
    }
    return $s;
}

/** Očekávané odmítnutí: daný stav, ok=false, žádná zpráva zachycená. */
function t_expect_reject(string $name, array $srv, array $r, int $status, string $code = '', array $errorKeys = []): void
{
    $mails = count(t_mails($srv));
    $j = $r['json'] ?? null;
    $pass = $r['status'] === $status && is_array($j) && ($j['ok'] ?? null) === false && $mails === 0;
    if ($code !== '') {
        $pass = $pass && ($j['code'] ?? '') === $code;
    }
    foreach ($errorKeys as $k) {
        $pass = $pass && isset($j['errors'][$k]);
    }
    $exp = "HTTP $status ok=false" . ($code ? " code=$code" : '') . ($errorKeys ? ' errors⊇' . implode(',', $errorKeys) : '') . ', 0 mails';
    t_record($name, $exp, t_status($r) . ", $mails mails", $pass);
}

/* ---------- MIME parser (vlastní, nezávislý na endpointu) ---------- */

function t_decode_words(string $s): string
{
    $s = (string)preg_replace('/(\?=)\s+(=\?)/', '$1$2', $s);
    return (string)preg_replace_callback('/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/', static function ($m) {
        $t = strtoupper($m[2]) === 'B' ? (string)base64_decode($m[3], true)
            : quoted_printable_decode(str_replace('_', ' ', $m[3]));
        return strtoupper($m[1]) === 'UTF-8' ? $t : (string)iconv($m[1], 'UTF-8', $t);
    }, $s);
}

function t_mime(string $raw): array
{
    $raw = str_replace("\r\n", "\n", $raw);
    $pos = strpos($raw, "\n\n");
    $head = $pos === false ? $raw : substr($raw, 0, $pos);
    $body = $pos === false ? '' : substr($raw, $pos + 2);
    $head = (string)preg_replace("/\n[ \t]+/", ' ', $head);
    $headers = [];
    foreach (explode("\n", $head) as $l) {
        $p = strpos($l, ':');
        if ($p !== false) {
            $headers[] = [strtolower(trim(substr($l, 0, $p))), trim(substr($l, $p + 1))];
        }
    }
    $get = static function (string $n) use ($headers): ?string {
        foreach ($headers as [$k, $v]) {
            if ($k === $n) {
                return $v;
            }
        }
        return null;
    };
    $params = static function (?string $v): array {
        $out = ['_value' => strtolower(trim(explode(';', (string)$v)[0]))];
        preg_match_all('/;\s*([A-Za-z0-9*_-]+)=("([^"]*)"|[^;\s]+)/', (string)$v, $mm, PREG_SET_ORDER);
        foreach ($mm as $m) {
            $out[strtolower($m[1])] = isset($m[3]) && $m[3] !== '' ? $m[3] : trim($m[2], '"');
        }
        return $out;
    };
    $ct = $params($get('content-type') ?? 'text/plain');
    $cd = $params($get('content-disposition'));
    $part = ['headers' => $headers, 'ctype' => $ct['_value'], 'params' => $ct, 'disposition' => $cd['_value'], 'parts' => [], 'body' => ''];
    $fn = null;
    if (isset($cd['filename*']) && preg_match("/^UTF-8''(.*)$/i", $cd['filename*'], $m)) {
        $fn = rawurldecode($m[1]);
    } elseif (isset($cd['filename'])) {
        $fn = t_decode_words($cd['filename']);
    }
    $part['filename'] = $fn;
    if (strpos($part['ctype'], 'multipart/') === 0 && isset($ct['boundary'])) {
        $chunks = explode("\n--" . $ct['boundary'], "\n" . $body);
        array_shift($chunks); // preambule
        foreach ($chunks as $c) {
            if (strpos($c, '--') === 0) {
                break;
            }
            $part['parts'][] = t_mime(ltrim(substr($c, (int)strpos($c, "\n") + 1), ''));
        }
        return $part;
    }
    $cte = strtolower((string)$get('content-transfer-encoding'));
    if ($cte === 'base64') {
        $part['body'] = (string)base64_decode((string)preg_replace('/\s+/', '', $body), true);
    } elseif ($cte === 'quoted-printable') {
        $part['body'] = quoted_printable_decode(str_replace("\n", "\r\n", $body));
        $part['body'] = str_replace("\r\n", "\n", $part['body']);
    } else {
        $part['body'] = $body;
    }
    return $part;
}

function t_header(array $mime, string $name): array
{
    $out = [];
    foreach ($mime['headers'] as [$k, $v]) {
        if ($k === $name) {
            $out[] = $v;
        }
    }
    return $out;
}

/** @return array [name => sha256] */
function t_attachments(array $mime): array
{
    $out = [];
    foreach ($mime['parts'] as $p) {
        if ($p['disposition'] === 'attachment') {
            $out[] = ['name' => $p['filename'], 'sha256' => hash('sha256', $p['body']), 'size' => strlen($p['body']), 'ctype' => $p['ctype']];
        }
    }
    return $out;
}

function t_text(array $mime): string
{
    if ($mime['parts']) {
        foreach ($mime['parts'] as $p) {
            if ($p['ctype'] === 'text/plain') {
                return $p['body'];
            }
        }
        return '';
    }
    return $mime['body'];
}

function t_python_check(string $raw): ?array
{
    global $WORK;
    $py = trim((string)shell_exec('command -v python3 2>/dev/null'));
    if ($py === '') {
        return null;
    }
    $f = "$WORK/py-" . bin2hex(random_bytes(4)) . '.eml';
    file_put_contents($f, $raw);
    $code = <<<'PY'
import sys, email, hashlib, json
from email import policy
msg = email.message_from_binary_file(open(sys.argv[1], 'rb'), policy=policy.default)
out = {'subject': str(msg['subject']), 'to': [str(x) for x in (msg.get_all('to') or [])],
       'from': str(msg['from']), 'reply_to': str(msg['reply-to']),
       'bcc': msg.get_all('bcc'), 'cc': msg.get_all('cc'),
       'defects': [type(d).__name__ for d in msg.defects], 'attachments': [], 'text': None}
for part in msg.walk():
    if part.is_multipart():
        out['defects'] += [type(d).__name__ for d in part.defects]
        continue
    out['defects'] += [type(d).__name__ for d in part.defects]
    if part.get_content_disposition() == 'attachment':
        data = part.get_payload(decode=True)
        out['attachments'].append({'name': part.get_filename(), 'sha256': hashlib.sha256(data).hexdigest()})
    elif part.get_content_type() == 'text/plain' and out['text'] is None:
        out['text'] = part.get_content()
print(json.dumps(out, ensure_ascii=False))
PY;
    $res = shell_exec(escapeshellarg($py) . ' -I -c ' . escapeshellarg($code) . ' ' . escapeshellarg($f) . ' 2>&1');
    $j = json_decode((string)$res, true);
    return is_array($j) ? $j : ['error' => (string)$res];
}

/* ---------- testovací soubory ---------- */

function t_pdf(string $extra = ''): string
{
    $objs = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 120] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    ];
    $stream = "BT /F1 18 Tf 20 60 Td (Kovofrank test) Tj ET";
    $objs[] = "<< /Length " . strlen($stream) . " >>\nstream\n$stream\nendstream";
    $objs[] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
    $bin = '';
    for ($i = 0; $i < 256; $i++) {
        $bin .= chr($i);
    }
    $bin .= $extra;
    $objs[] = "<< /Length " . strlen($bin) . " >>\nstream\n$bin\nendstream";
    $out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
    $offsets = [];
    foreach ($objs as $i => $o) {
        $offsets[] = strlen($out);
        $out .= ($i + 1) . " 0 obj\n$o\nendobj\n";
    }
    $xref = strlen($out);
    $out .= "xref\n0 " . (count($objs) + 1) . "\n0000000000 65535 f \n";
    foreach ($offsets as $off) {
        $out .= sprintf("%010d 00000 n \n", $off);
    }
    $out .= "trailer\n<< /Size " . (count($objs) + 1) . " /Root 1 0 R >>\nstartxref\n$xref\n%%EOF\n";
    return $out;
}

function t_step(): string
{
    return implode("\r\n", [
        'ISO-10303-21;',
        'HEADER;',
        "FILE_DESCRIPTION(('Kovofrank test hridel'),'2;1');",
        "FILE_NAME('hridel.step','2026-11-26T12:00:00',('Test'),(''),'','','');",
        "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
        'ENDSEC;',
        'DATA;',
        "#1=CARTESIAN_POINT('',(0.,0.,0.));",
        "#2=DIRECTION('',(0.,0.,1.));",
        "#3=DIRECTION('',(1.,0.,0.));",
        "#4=AXIS2_PLACEMENT_3D('',#1,#2,#3);",
        'ENDSEC;',
        'END-ISO-10303-21;',
        '',
    ]);
}

function t_dxf(): string
{
    return implode("\n", [
        '999', 'výkres desky, test', '  0', 'SECTION', '  2', 'HEADER', '  9', '$ACADVER', '  1', 'AC1009',
        '  0', 'ENDSEC', '  0', 'SECTION', '  2', 'ENTITIES', '  0', 'LINE', '  8', '0',
        ' 10', '0.0', ' 20', '0.0', ' 30', '0.0', ' 11', '100.0', ' 21', '50.0', ' 31', '0.0',
        '  0', 'ENDSEC', '  0', 'EOF', '',
    ]);
}

function t_dxf_binary(): string
{
    return "AutoCAD Binary DXF\r\n\x1A\x00" . random_bytes(2048);
}

/* ---------- SMTP stub server (spouští se jako samostatný proces) ---------- */

function t_smtp_stub(int $port, string $mode, string $out, string $cert): void
{
    $ctx = stream_context_create(['ssl' => ['local_cert' => $cert, 'allow_self_signed' => true, 'verify_peer' => false]]);
    $srv = stream_socket_server("tcp://127.0.0.1:$port", $en, $es, STREAM_SERVER_BIND | STREAM_SERVER_LISTEN, $ctx);
    if (!$srv) {
        fwrite(STDERR, "bind failed: $es\n");
        exit(1);
    }
    $n = 0;
    while (true) {
        $c = @stream_socket_accept($srv, 3600);
        if (!$c) {
            continue;
        }
        $n++;
        stream_set_timeout($c, 30);
        try {
            t_smtp_session($c, $mode, "$out/$n");
        } catch (Throwable $e) {
            file_put_contents("$out/$n.error", $e->getMessage());
        }
        @fclose($c);
    }
}

function t_smtp_session($c, string $mode, string $prefix): void
{
    $tls = false;
    $authed = false;
    $meta = ['from' => null, 'rcpt' => [], 'tls_at_auth' => null, 'user' => null, 'mail_before_auth' => false];
    $say = static function (string $s) use ($c) {
        fwrite($c, $s . "\r\n");
    };
    if ($mode === 'tls') {
        stream_set_blocking($c, true);
        if (!@stream_socket_enable_crypto($c, true, STREAM_CRYPTO_METHOD_TLS_SERVER)) {
            return;
        }
        $tls = true;
    }
    $say('220 stub.local ESMTP test');
    while (($line = fgets($c, 4096)) !== false) {
        $cmd = rtrim($line, "\r\n");
        $u = strtoupper($cmd);
        if (strpos($u, 'EHLO') === 0 || strpos($u, 'HELO') === 0) {
            $caps = ['250-stub.local'];
            if (!$tls && $mode !== 'nostarttls') {
                $caps[] = '250-STARTTLS';
            }
            if ($tls || $mode === 'nostarttls') {
                $caps[] = '250-AUTH PLAIN LOGIN';
            }
            $caps[] = '250-SIZE ' . ($mode === 'size' ? 1000 : 52428800);
            $caps[] = '250 8BITMIME';
            foreach ($caps as $l) {
                $say($l);
            }
        } elseif ($u === 'STARTTLS') {
            $say('220 go ahead');
            stream_set_blocking($c, true);
            if (!@stream_socket_enable_crypto($c, true, STREAM_CRYPTO_METHOD_TLS_SERVER)) {
                return;
            }
            $tls = true;
        } elseif ($u === 'AUTH LOGIN') {
            $say('334 VXNlcm5hbWU6');
            $user = base64_decode(rtrim((string)fgets($c), "\r\n"));
            $say('334 UGFzc3dvcmQ6');
            $pass = base64_decode(rtrim((string)fgets($c), "\r\n"));
            $meta['tls_at_auth'] = $tls;
            $meta['user'] = $user;
            if ($mode !== 'authfail' && $user === 'kf-user' && $pass === 'kf-heslo') {
                $authed = true;
                $say('235 ok');
            } else {
                $say('535 5.7.8 bad credentials');
            }
        } elseif (strpos($u, 'AUTH PLAIN') === 0) {
            $parts = explode("\0", (string)base64_decode(substr($cmd, 11)));
            $meta['tls_at_auth'] = $tls;
            $meta['user'] = $parts[1] ?? null;
            if ($mode !== 'authfail' && ($parts[1] ?? '') === 'kf-user' && ($parts[2] ?? '') === 'kf-heslo') {
                $authed = true;
                $say('235 ok');
            } else {
                $say('535 5.7.8 bad credentials');
            }
        } elseif (strpos($u, 'MAIL FROM:') === 0) {
            if (!$authed) {
                $meta['mail_before_auth'] = true;
                $say('530 5.7.0 authentication required');
                continue;
            }
            $meta['from'] = substr($cmd, 10);
            $say('250 ok');
        } elseif (strpos($u, 'RCPT TO:') === 0) {
            if ($mode === 'rcpt550') {
                $say('550 5.1.1 no such user');
                continue;
            }
            $meta['rcpt'][] = substr($cmd, 8);
            $say('250 ok');
        } elseif ($u === 'DATA') {
            $say('354 end with .');
            $wire = '';
            while (($l = fgets($c, 65536)) !== false) {
                if ($l === ".\r\n") {
                    break;
                }
                $wire .= $l;
            }
            $plain = (string)preg_replace('/^\./m', '', $wire);
            file_put_contents("$prefix.wire", $wire);
            if ($mode === 'hang') {
                sleep(20);
                return;
            }
            if ($mode === 'data554') {
                $say('554 5.6.0 rejected');
                continue;
            }
            file_put_contents("$prefix.eml", $plain);
            file_put_contents("$prefix.json", json_encode($meta));
            $say('250 2.0.0 queued');
        } elseif ($u === 'QUIT') {
            $say('221 bye');
            return;
        } elseif ($u === 'RSET' || $u === 'NOOP') {
            $say('250 ok');
        } else {
            $say('500 unknown');
        }
    }
}

function t_smtp_start(string $mode, string $cert): array
{
    global $WORK, $PROCS;
    $port = t_free_port();
    $dir = "$WORK/smtp-$mode";
    @mkdir($dir, 0700, true);
    $proc = proc_open([PHP_BINARY, __FILE__, '--smtp-stub', (string)$port, $mode, $dir, $cert],
        [0 => ['file', '/dev/null', 'r'], 1 => ['file', "$dir/stub.log", 'a'], 2 => ['file', "$dir/stub.log", 'a']], $pipes);
    $PROCS[] = $proc;
    t_wait_port($port);
    return ['port' => $port, 'dir' => $dir];
}

function t_smtp_received(array $stub): array
{
    return array_map('file_get_contents', (array)glob($stub['dir'] . '/*.eml'));
}

/* ================================================================== */
/* --serve: vývojový server se zachytávacím sendmailem                 */
/* ================================================================== */

if (in_array('--serve', $argv, true)) {
    $i = array_search('--docroot', $argv, true);
    $arg = $i !== false ? (string)($argv[$i + 1] ?? '') : '';
    $docroot = $arg === '' ? $PUBLIC : realpath($arg[0] === '/' ? $arg : $ROOT . '/' . $arg);
    if (!$docroot || !is_dir($docroot)) {
        fwrite(STDERR, "Webroot $arg neexistuje (pro dist nejdřív npm run build).\n");
        exit(1);
    }
    $j = array_search('--port', $argv, true);
    $port = $j !== false ? (int)$argv[$j + 1] : 8138;
    $dir = "$WORK/serve";
    @mkdir("$dir/cap", 0700, true);
    @mkdir("$dir/rl", 0700, true);
    $capture = t_stub_script("$dir/sendmail-capture.sh",
        'f="' . "$dir/cap" . '/$(date +%Y%m%d-%H%M%S)-$$"' . "\n" . 'cat > "$f.part" && mv "$f.part" "$f.eml"');
    $cfg = t_base_config([
        'allowed_hosts' => ['localhost:8137', "localhost:$port", "127.0.0.1:$port", 'localhost:4321'],
        'rate_limit_max' => 50, 'rate_limit_dir' => "$dir/rl", 'log_file' => "$dir/poptavka.log",
    ]);
    file_put_contents("$dir/config.php", "<?php\nif (!defined('KOVOFRANK_POPTAVKA')) { exit; }\nreturn " . var_export($cfg, true) . ";\n");
    putenv("KOVOFRANK_POPTAVKA_CONFIG=$dir/config.php");
    $KEEP = true;
    fwrite(STDOUT, "Server: http://localhost:$port  (webroot $docroot)\nZachycené zprávy: $dir/cap\nNic se neodesílá skutečně. Ukončení: Ctrl+C\n");
    passthru(escapeshellarg(PHP_BINARY) . ' -d display_errors=0 -d post_max_size=40M -d upload_max_filesize=40M -d sendmail_path=' . escapeshellarg($capture)
        . ' -S ' . escapeshellarg("localhost:$port") . ' -t ' . escapeshellarg((string)$docroot) . ' ' . escapeshellarg($ROUTER));
    exit(0);
}

/* ================================================================== */
/* Testy                                                               */
/* ================================================================== */

$started = microtime(true);
$publicBefore = shell_exec('cd ' . escapeshellarg($PUBLIC) . ' && find . -type f | sort | xargs shasum 2>/dev/null');

$PDF = t_pdf();
$STEP = t_step();
$DXF = t_dxf();
$DXFB = t_dxf_binary();
$main = t_server('main', t_base_config());

/* ---------- 1. Platná poptávka se třemi přílohami ---------- */
t_clear($main);
$r = t_post($main, t_good_fields(['vyrobek' => 'Drážková hřídel Ø 40']), [
    ['vykres[]', 'výkres hřídele.pdf', $PDF, 'application/pdf'],
    ['vykres[]', 'hridel.step', $STEP, 'application/octet-stream'],
    ['vykres[]', 'deska.dxf', $DXF, 'application/octet-stream'],
]);
$mails = t_mails($main);
t_record('good: PDF+STEP+DXF accepted', 'HTTP 200 ok=true, 1 mail', t_status($r) . ', ' . count($mails) . ' mails',
    $r['status'] === 200 && ($r['json']['ok'] ?? null) === true && count($mails) === 1);
$raw = $mails[0] ?? '';
$mime = t_mime($raw);
$att = t_attachments($mime);
$want = [
    ['výkres hřídele.pdf', hash('sha256', $PDF)],
    ['hridel.step', hash('sha256', $STEP)],
    ['deska.dxf', hash('sha256', $DXF)],
];
$okAtt = count($att) === 3;
foreach ($want as $i => [$n, $h]) {
    $okAtt = $okAtt && ($att[$i]['name'] ?? '') === $n && ($att[$i]['sha256'] ?? '') === $h;
}
t_record('good: attachments byte-for-byte (sha256, own MIME parser)', '3 attachments, names + sha256 match',
    implode('; ', array_map(static function ($a) {
        return $a['name'] . ' ' . substr($a['sha256'], 0, 12) . ' ' . $a['size'] . 'B';
    }, $att)), $okAtt);
$subject = t_decode_words(t_header($mime, 'subject')[0] ?? '');
$text = t_text($mime);
$popis = "Hřídel Ø 40 mm, délka 320 mm.\nZávit M20×1,5 vlevo, povrch Ra 0,8.\n.\n..dvě tečky\nFrom: řádek, který nesmí být hlavičkou\nPříliš žluťoučký kůň úpěl ďábelské ódy.";
$okText = strpos($text, $popis) !== false && strpos($text, 'Služba: Soustružení') !== false
    && strpos($text, 'Materiál: Nerezová ocel') !== false && strpos($text, 'Počet kusů: 25 ks, další série 100 ks') !== false
    && strpos($text, 'Podobný výrobek z webu: Drážková hřídel Ø 40') !== false && strpos($text, 'Jméno a příjmení: Jiří Žluťoučký') !== false
    && strpos($text, 'Telefon: +420 602 536 359') !== false && preg_match('/<[a-z]/i', $text) === 0;
t_record('good: UTF-8 Czech body intact, plain text, all fields listed', 'popis incl. "." lines exact, fields present, no HTML',
    $okText ? 'all present' : 'missing/garbled', $okText);
t_record('good: Subject RFC 2047 decodes to Czech', 'Poptávka z webu: Jiří Žluťoučký (Kovovýroba Ťuhýk s.r.o.)', $subject,
    $subject === 'Poptávka z webu: Jiří Žluťoučký (Kovovýroba Ťuhýk s.r.o.)');
$to = t_header($mime, 'to');
$from = t_header($mime, 'from');
$reply = t_header($mime, 'reply-to');
$hdrOk = count($to) === 1 && $to[0] === 'info@kovofrank.cz' && strpos($from[0] ?? '', '<poptavka@kovofrank.cz>') !== false
    && strpos($reply[0] ?? '', '<jiri.zlutoucky@example.cz>') !== false && t_header($mime, 'bcc') === [] && t_header($mime, 'cc') === []
    && t_decode_words($reply[0] ?? '') === 'Jiří Žluťoučký <jiri.zlutoucky@example.cz>';
t_record('good: To fixed, From fixed on domain, Reply-To = customer', 'To info@, From <poptavka@kovofrank.cz>, Reply-To customer, no Cc/Bcc',
    'To=' . implode('|', $to) . ' From=' . t_decode_words($from[0] ?? '') . ' Reply-To=' . t_decode_words($reply[0] ?? ''), $hdrOk);
$args = t_args($main);
t_record('good: envelope sender -f passed to sendmail', '-fpoptavka@kovofrank.cz', trim(str_replace("\n", ' ', $args)),
    strpos($args, '-fpoptavka@kovofrank.cz') !== false);
$longLines = 0;
foreach (explode("\r\n", $raw) as $l) {
    if (strlen($l) > 998) {
        $longLines++;
    }
}
$bareLf = preg_match('/(?<!\r)\n/', $raw) === 1;
t_record('good: wire format (CRLF only, no line > 998, no line starting with ".")', 'CRLF, 0 long lines, 0 dot lines',
    ($bareLf ? 'bare LF found' : 'CRLF') . ", $longLines long lines, " . preg_match_all('/^\./m', $raw) . ' dot lines',
    !$bareLf && $longLines === 0 && preg_match('/^\./m', $raw) === 0);
$py = t_python_check($raw);
if ($py === null) {
    t_skip('good: independent parse with Python email module', 'python3 not available');
} else {
    $pyOk = !isset($py['error']) && ($py['subject'] ?? '') === $subject && ($py['to'] ?? []) === ['info@kovofrank.cz']
        && empty($py['bcc']) && empty($py['cc']) && ($py['defects'] ?? ['x']) === [] && count($py['attachments'] ?? []) === 3
        && strpos((string)($py['text'] ?? ''), $popis) !== false;
    foreach ($want as $i => [$n, $h]) {
        $pyOk = $pyOk && ($py['attachments'][$i]['name'] ?? '') === $n && ($py['attachments'][$i]['sha256'] ?? '') === $h;
    }
    t_record('good: independent parse with Python email module', 'same subject/To/3 hashes, 0 MIME defects',
        isset($py['error']) ? 'error: ' . substr($py['error'], 0, 80) : 'defects=' . count($py['defects']) . ', attachments=' . implode(',', array_map(static function ($a) {
            return $a['name'] . ':' . substr((string)$a['sha256'], 0, 8);
        }, $py['attachments'])) . ', subject ' . (($py['subject'] ?? '') === $subject ? 'same' : 'DIFF: ' . ($py['subject'] ?? '')) . ', text ' . (strpos((string)($py['text'] ?? ''), $popis) !== false ? 'same' : 'DIFF'), $pyOk);
}

/* ---------- 2. Další platné varianty ---------- */
t_clear($main);
$r = t_post($main, t_good_fields(['popis' => '', 'firma' => '', 'telefon' => '', 'mnozstvi' => '', 'termin' => '']), [
    ['vykres[]', 'Výkres DESKY.PDF', $PDF, 'application/pdf'],
    ['vykres[]', 'deska-bin.dxf', $DXFB, 'application/octet-stream'],
    ['vykres[]', 'C:\\fakepath\\zlý:název?.stp', $STEP, 'application/octet-stream'],
]);
$mails = t_mails($main);
$att = t_attachments(t_mime($mails[0] ?? ''));
$names = array_column($att, 'name');
$ok = $r['status'] === 200 && count($mails) === 1 && count($att) === 3 && ($att[1]['sha256'] ?? '') === hash('sha256', $DXFB)
    && $names[0] === 'Výkres DESKY.PDF' && ($names[2] ?? '') === 'zlý_název_.stp';
t_record('good: drawing without description, binary DXF, uppercase .PDF, path/quote in filename sanitized',
    'HTTP 200, binary DXF sha256 ok, names sanitized', t_status($r) . ' names=' . implode(' | ', $names) . (isset($r['json']['errors']['vykres']) ? ' ' . $r['json']['errors']['vykres'] : ''), $ok);

t_clear($main);
$r = t_post($main, t_good_fields());
$mails = t_mails($main);
$m = t_mime($mails[0] ?? '');
t_record('good: description only, no attachment (single text/plain part)', 'HTTP 200, 1 mail, text/plain',
    t_status($r) . ', ' . count($mails) . ' mails, ' . $m['ctype'], $r['status'] === 200 && count($mails) === 1 && $m['ctype'] === 'text/plain' && strpos(t_text($m), $popis) !== false);

t_clear($main);
$r = t_post($main, t_good_fields(), [], 'form');
t_record('no-JS: success → 303 /poptavka-odeslano', 'HTTP 303 → /poptavka-odeslano, 1 mail', t_status($r) . ', ' . count(t_mails($main)) . ' mails',
    $r['status'] === 303 && ($r['headers']['location'] ?? '') === '/poptavka-odeslano' && count(t_mails($main)) === 1);

t_clear($main);
$f = array_values(array_filter(t_good_fields(['vyrobek' => '']), static function ($p) {
    return $p[0] !== 'rozsireno';
}));
$r = t_post($main, $f, [], 'form', ['Origin' => null, 'Referer' => 'https://www.kovofrank.cz/poptavka?vyrobek=Naklápěcí%20trapézová%20matice']);
$t = t_text(t_mime(t_mails($main)[0] ?? ''));
t_record('no-JS: Referer fallback for origin check + ?vyrobek reference', '303 success, mail contains "Naklápěcí trapézová matice"',
    t_status($r) . ' | ' . (preg_match('/Podobný výrobek z webu: .*/u', $t, $mx) ? $mx[0] : 'no reference line'), $r['status'] === 303 && strpos($t, 'Podobný výrobek z webu: Naklápěcí trapézová matice') !== false);

$big = t_pdf(random_bytes(14 * 1024 * 1024 - 2000));
t_clear($main);
$t0 = microtime(true);
$r = t_post($main, t_good_fields(), [['vykres[]', 'velky-vykres.pdf', $big, 'application/pdf']]);
$att = t_attachments(t_mime(t_mails($main)[0] ?? ''));
t_record('good: 14 MB PDF under memory_limit=128M, byte-for-byte', 'HTTP 200, sha256 match',
    t_status($r) . sprintf(', %.1f s, ', microtime(true) - $t0) . (($att[0]['sha256'] ?? '') === hash('sha256', $big) ? 'sha256 match' : 'sha256 MISMATCH'),
    $r['status'] === 200 && ($att[0]['sha256'] ?? '') === hash('sha256', $big));

/* ---------- 3. Povinná pole a validace ---------- */
t_clear($main);
$r = t_post($main, t_good_fields(['jmeno' => '', 'email' => '', 'popis' => '']));
t_expect_reject('missing required (jméno, e-mail, popis without drawing)', $main, $r, 422, 'udaje', ['jmeno', 'email', 'popis']);
t_clear($main);
$r = t_post($main, t_good_fields(['popis' => '']));
t_expect_reject('neither drawing nor description', $main, $r, 422, 'udaje', ['popis']);
foreach (['jan', 'jan@', '@example.cz', 'jan@example', 'jan novak@example.cz', 'jan@exa mple.cz', '"jan"@example.cz', 'a@b.cz, evil@evil.test', 'jan@example..cz'] as $bad) {
    t_clear($main);
    $r = t_post($main, t_good_fields(['email' => $bad]));
    t_expect_reject("bad e-mail: $bad", $main, $r, 422, 'udaje', ['email']);
}
t_clear($main);
$r = t_post($main, t_good_fields(['telefon' => 'zavolejte mi']));
t_expect_reject('bad phone', $main, $r, 422, 'udaje', ['telefon']);
t_clear($main);
$r = t_post($main, t_good_fields(['mnozstvi' => '0']));
t_expect_reject('quantity 0', $main, $r, 422, 'udaje', ['mnozstvi']);
t_clear($main);
$r = t_post($main, t_good_fields(['typ_vyroby' => 'Výroba atomovek']));
t_expect_reject('select value outside whitelist', $main, $r, 422, 'udaje', ['typ_vyroby']);
t_clear($main);
$r = t_post($main, t_good_fields(['jmeno' => str_repeat('ž', 121)]));
t_expect_reject('name over 120 chars', $main, $r, 422, 'udaje', ['jmeno']);
t_clear($main);
$r = t_post($main, t_good_fields(['popis' => str_repeat('ř', 5001)]));
t_expect_reject('description over 5000 chars', $main, $r, 422, 'udaje', ['popis']);
t_clear($main);
$r = t_post($main, array_merge(t_good_fields(['jmeno' => null]), [['jmeno[]', 'pole']]));
t_expect_reject('array instead of string (jmeno[])', $main, $r, 422, 'udaje', ['jmeno']);
t_clear($main);
$r = t_post($main, t_good_fields(['jmeno' => "Jan \xC3\x28 Novák"]));
t_expect_reject('invalid UTF-8 in name', $main, $r, 422, 'udaje', ['jmeno']);
t_clear($main);
$r = t_post($main, t_good_fields(['jmeno' => '', 'email' => 'x']), [], 'form');
t_record('no-JS: validation failure → 303 /poptavka-chyba with reason code', '303 → /poptavka-chyba?duvod=udaje&pole=…#duvod-udaje, 0 mails',
    t_status($r), $r['status'] === 303 && strpos($r['headers']['location'] ?? '', '/poptavka-chyba?duvod=udaje&pole=') === 0
    && substr($r['headers']['location'] ?? '', -12) === '#duvod-udaje' && count(t_mails($main)) === 0);

/* ---------- 4. Header injection ---------- */
t_clear($main);
$r = t_post($main, array_merge(t_good_fields([
    'jmeno' => "Eva\r\nBcc: evil@evil.test",
    'firma' => "Firma\r\nCc: evil2@evil.test\r\nX-Evil: 1",
    'termin' => "zítra\nTo: evil3@evil.test",
    'vyrobek' => "Hřídel\r\n\r\nInjected body",
]), [['subject', "Ahoj\r\nBcc: evil4@evil.test"], ['to', 'evil5@evil.test'], ['recipient', 'evil6@evil.test']]));
$raw = t_mails($main)[0] ?? '';
$mm = t_mime($raw);
$hdrNames = array_column($mm['headers'], 0);
$evilHdr = array_intersect($hdrNames, ['bcc', 'cc', 'x-evil']);
$to = t_header($mm, 'to');
$args = t_args($main);
$subj = t_decode_words(t_header($mm, 'subject')[0] ?? '');
$ok = $r['status'] === 200 && !$evilHdr && $to === ['info@kovofrank.cz'] && strpos($args, 'evil') === false
    && strpos($subj, "\n") === false && strpos($subj, "\r") === false && preg_match('/^(bcc|cc|x-evil):/mi', explode("\r\n\r\n", $raw)[0]) === 0;
t_record('injection: CRLF in name/company/term/reference + extra subject/to/recipient fields', 'accepted with CR/LF stripped; no Bcc/Cc/X-Evil header; To only info@; envelope clean',
    t_status($r) . ' headers=' . implode(',', $hdrNames) . ' | Subject=' . $subj, $ok);
foreach (["a@b.cz\r\nBcc: evil@evil.test", "a@b.cz\nBcc: evil@evil.test", "a@b.cz%0D%0ABcc:evil@evil.test", "evil@evil.test\r\n"] as $i => $bad) {
    t_clear($main);
    $r = t_post($main, t_good_fields(['email' => $bad]));
    if ($i === 3) {
        // koncové CRLF se ořízne; adresa je pak platná a do hlavičky nesmí projít nic navíc
        $m2 = t_mime(t_mails($main)[0] ?? '');
        t_record('injection: trailing CRLF on e-mail is trimmed, not injected', 'HTTP 200, Reply-To single line',
            t_status($r) . ' Reply-To=' . (t_header($m2, 'reply-to')[0] ?? ''), $r['status'] === 200 && count(t_header($m2, 'reply-to')) === 1 && !array_intersect(array_column($m2['headers'], 0), ['bcc', 'cc']));
        continue;
    }
    t_expect_reject('injection: e-mail ' . json_encode($bad), $main, $r, 422, 'udaje', ['email']);
}
t_clear($main);
[$body, $ct] = t_multipart(t_good_fields(), [['vykres[]', "a.pdf\r\nX-Evil: 1", $PDF, 'application/pdf']]);
$r = t_http($main['port'], 'POST', '/api/poptavka.php', ['Content-Type' => $ct, 'Origin' => $ORIGIN, 'Accept' => 'application/json'], $body);
$r['json'] = json_decode($r['body'], true);
$raw = implode('', t_mails($main));
t_record('injection: CRLF inside upload filename', 'no "X-Evil:" header in any MIME part, never ok without mail',
    t_status($r) . ', ' . count(t_mails($main)) . ' mails', preg_match('/^X-Evil:/mi', $raw) === 0 && !(($r['json']['ok'] ?? false) === true && $raw === ''));

/* ---------- 5. Soubory ---------- */
$php = "<?php system(\$_GET['c']); ?>\n";
$png = "\x89PNG\r\n\x1A\n" . random_bytes(200);
$fileCases = [
    ['fake.pdf is a PHP script', [['vykres[]', 'fake.pdf', $php, 'application/pdf']], 'soubor-typ'],
    ['fake.pdf is a PNG', [['vykres[]', 'fake.pdf', $png, 'application/pdf']], 'soubor-typ'],
    ['shell.php.pdf with real PDF content', [['vykres[]', 'shell.php.pdf', $PDF, 'application/pdf']], 'soubor-typ'],
    ['shell.php.pdf with PHP content', [['vykres[]', 'shell.php.pdf', $php, 'application/pdf']], 'soubor-typ'],
    ['shell.php', [['vykres[]', 'shell.php', $php, 'application/x-php']], 'soubor-typ'],
    ['fake.step: PHP with ISO-10303-21 later in file', [['vykres[]', 'fake.step', $php . "/* ISO-10303-21; */\n", 'application/octet-stream']], 'soubor-typ'],
    ['fake.dxf: plain text', [['vykres[]', 'fake.dxf', "toto neni dxf\n0\nSECTION\n", 'application/octet-stream']], 'soubor-typ'],
    ['fake.dxf: PHP before SECTION', [['vykres[]', 'fake.dxf', $php . $DXF, 'application/octet-stream']], 'soubor-typ'],
    ['archive.zip', [['vykres[]', 'vykresy.zip', "PK\x03\x04" . random_bytes(100), 'application/zip']], 'soubor-typ'],
    ['empty 0-byte PDF', [['vykres[]', 'prazdny.pdf', '', 'application/pdf']], 'soubor-prenos'],
    ['valid PDF + invalid file → whole request rejected', [['vykres[]', 'ok.pdf', $PDF, 'application/pdf'], ['vykres[]', 'x.exe', 'MZ' . random_bytes(50), 'application/octet-stream']], 'soubor-typ'],
];
foreach ($fileCases as [$name, $files, $code]) {
    t_clear($main);
    $r = t_post($main, t_good_fields(), $files);
    t_expect_reject("upload: $name", $main, $r, 422, $code, ['vykres']);
}
t_clear($main);
$six = [];
for ($i = 1; $i <= 6; $i++) {
    $six[] = ['vykres[]', "dil-$i.pdf", $PDF, 'application/pdf'];
}
$r = t_post($main, t_good_fields(), $six);
t_expect_reject('upload: 6 files (max 5)', $main, $r, 422, 'soubor-pocet', ['vykres']);

$lim = t_server('limits', t_base_config(['max_file_bytes' => 1024 * 1024, 'max_total_bytes' => 1536 * 1024]));
t_clear($lim);
$r = t_post($lim, t_good_fields(), [['vykres[]', 'velky.pdf', t_pdf(random_bytes(1200 * 1024)), 'application/pdf']]);
t_expect_reject('upload: single file over per-file limit (1 MB)', $lim, $r, 413, 'soubor-velikost', ['vykres']);
t_clear($lim);
$r = t_post($lim, t_good_fields(), [['vykres[]', 'a.pdf', t_pdf(random_bytes(800 * 1024)), 'application/pdf'], ['vykres[]', 'b.pdf', t_pdf(random_bytes(800 * 1024)), 'application/pdf']]);
t_expect_reject('upload: total over limit (2 × 0.8 MB > 1.5 MB)', $lim, $r, 413, 'soubor-velikost', ['vykres']);

$phpl = t_server('phplimits', t_base_config(), ['post_max_size' => '2M', 'upload_max_filesize' => '1M', 'max_file_uploads' => '2']);
t_clear($phpl);
$r = t_post($phpl, t_good_fields(), [['vykres[]', 'velky.pdf', t_pdf(random_bytes(1500 * 1024)), 'application/pdf']]);
t_expect_reject('PHP upload_max_filesize exceeded (UPLOAD_ERR_INI_SIZE)', $phpl, $r, 413, 'soubor-velikost', ['vykres']);
t_clear($phpl);
$r = t_post($phpl, t_good_fields(), [['vykres[]', 'obri.pdf', t_pdf(random_bytes(3 * 1024 * 1024)), 'application/pdf']]);
t_expect_reject('PHP post_max_size exceeded (empty $_POST) JSON', $phpl, $r, 413, 'soubor-velikost');
t_clear($phpl);
$r = t_post($phpl, t_good_fields(), [['vykres[]', 'obri.pdf', t_pdf(random_bytes(3 * 1024 * 1024)), 'application/pdf']], 'form');
t_record('PHP post_max_size exceeded, no-JS', '303 → /poptavka-chyba?duvod=soubor-velikost…, 0 mails', t_status($r),
    $r['status'] === 303 && strpos($r['headers']['location'] ?? '', 'duvod=soubor-velikost') !== false && count(t_mails($phpl)) === 0);
t_clear($phpl);
$r = t_post($phpl, t_good_fields(), [['vykres[]', 'a.pdf', $PDF, 'application/pdf'], ['vykres[]', 'b.pdf', $PDF, 'application/pdf'], ['vykres[]', 'c.pdf', $PDF, 'application/pdf']]);
t_expect_reject('PHP max_file_uploads=2 silently drops 3rd file → rejected, not sent incomplete', $phpl, $r, 422, 'soubor-pocet');

$disp = t_server('display-errors', t_base_config(), ['post_max_size' => '1M', 'display_errors' => '1']);
t_clear($disp);
$r = t_post($disp, t_good_fields(), [['vykres[]', 'obri.pdf', t_pdf(random_bytes(2 * 1024 * 1024)), 'application/pdf']]);
$okFlag = $r['json']['ok'] ?? null;
t_record('post_max_size exceeded with display_errors=1 (startup warning in output)', 'never ok=true, 0 mails',
    'HTTP ' . $r['status'] . ', JSON ' . ($r['json'] === null ? 'unparseable (warning prefix)' : 'ok=' . var_export($okFlag, true)) . ', ' . count(t_mails($disp)) . ' mails',
    $okFlag !== true && count(t_mails($disp)) === 0);

/* ---------- 6. Metoda, původ, honeypot, prázdný požadavek ---------- */
$r = t_http($main['port'], 'GET', '/api/poptavka.php');
t_record('GET (browser) → 405', 'HTTP 405, Allow: POST', 'HTTP ' . $r['status'] . ', Allow: ' . ($r['headers']['allow'] ?? '-'),
    $r['status'] === 405 && ($r['headers']['allow'] ?? '') === 'POST');
$r = t_http($main['port'], 'GET', '/api/poptavka.php', ['Accept' => 'application/json']);
$j = json_decode($r['body'], true);
t_record('GET (JSON) → 405 JSON ok=false', 'HTTP 405 ok=false', 'HTTP ' . $r['status'] . ' ok=' . var_export($j['ok'] ?? null, true), $r['status'] === 405 && ($j['ok'] ?? null) === false);
foreach (['PUT', 'DELETE'] as $mth) {
    $r = t_http($main['port'], $mth, '/api/poptavka.php', ['Accept' => 'application/json'], 'x');
    t_record("$mth → 405", 'HTTP 405', 'HTTP ' . $r['status'], $r['status'] === 405);
}
foreach ([
    ['wrong Origin', ['Origin' => 'https://evil.test']],
    ['Origin: null', ['Origin' => 'null']],
    ['look-alike Origin www.kovofrank.cz.evil.test', ['Origin' => 'https://www.kovofrank.cz.evil.test']],
    ['Origin with other port', ['Origin' => 'https://www.kovofrank.cz:8443']],
    ['no Origin, foreign Referer', ['Origin' => null, 'Referer' => 'https://evil.test/poptavka']],
    ['no Origin, no Referer', ['Origin' => null]],
] as [$name, $h]) {
    t_clear($main);
    $r = t_post($main, t_good_fields(), [], 'json', $h);
    t_expect_reject("origin: $name", $main, $r, 400, 'puvod');
}
t_clear($main);
$r = t_post($main, t_good_fields(['url_stranky' => 'http://spam.test']));
t_expect_reject('honeypot filled', $main, $r, 422, 'ochrana');
t_clear($main);
$r = t_http($main['port'], 'POST', '/api/poptavka.php', ['Origin' => $ORIGIN, 'Accept' => 'application/json', 'Content-Type' => 'application/json'], '{"jmeno":"x"}');
$r['json'] = json_decode($r['body'], true);
t_expect_reject('JSON body instead of form data', $main, $r, 400, 'pozadavek');

/* ---------- 7. Rate limit ---------- */
$rl = t_server('ratelimit', t_base_config(['rate_limit_max' => 5]));
t_clear($rl);
$codes = [];
for ($i = 0; $i < 2; $i++) {
    $codes[] = t_post($rl, t_good_fields(['email' => 'spatne']))['status'];
}
for ($i = 0; $i < 5; $i++) {
    $codes[] = t_post($rl, t_good_fields())['status'];
}
$sent = count(t_mails($rl));
$r6 = t_post($rl, t_good_fields());
$r7 = t_post($rl, t_good_fields(), [], 'json', ['X-Forwarded-For' => '203.0.113.9', 'X-Real-IP' => '203.0.113.9']);
t_record('rate limit: 2 invalid (not counted) + 5 sent, 6th → 429', '422,422,200×5 then 429; 5 mails',
    implode(',', $codes) . ' then ' . $r6['status'] . " ($sent mails)", $codes === [422, 422, 200, 200, 200, 200, 200] && $r6['status'] === 429 && ($r6['json']['code'] ?? '') === 'omezeni' && $sent === 5);
t_record('rate limit: spoofed X-Forwarded-For does not bypass (no trusted proxy)', 'HTTP 429', 'HTTP ' . $r7['status'] . ', mails=' . count(t_mails($rl)),
    $r7['status'] === 429 && count(t_mails($rl)) === 5);
$rlFiles = array_map('basename', (array)glob($rl['dir'] . '/rl/{,.}*', GLOB_BRACE));
$rlContent = implode('', array_map('file_get_contents', array_filter((array)glob($rl['dir'] . '/rl/rl_*'), 'is_file')));
t_record('rate limit storage: hashed IP only', 'files rl_<hmac> + .secret, no "127.0.0.1"',
    implode(' ', array_diff($rlFiles, ['.', '..'])), strpos(implode('', $rlFiles) . $rlContent, '127.0.0.1') === false && (bool)preg_grep('/^rl_[0-9a-f]{64}$/', $rlFiles));

$prx = t_server('proxy', t_base_config(['rate_limit_max' => 1, 'trusted_proxies' => ['127.0.0.1']]));
t_clear($prx);
$a = t_post($prx, t_good_fields(), [], 'json', ['X-Forwarded-For' => '198.51.100.1, 203.0.113.1'])['status'];
$b = t_post($prx, t_good_fields(), [], 'json', ['X-Forwarded-For' => '203.0.113.1'])['status'];
$c = t_post($prx, t_good_fields(), [], 'json', ['X-Forwarded-For' => '203.0.113.2'])['status'];
t_record('rate limit behind trusted proxy uses right-most X-Forwarded-For', '200, 429 (same client), 200 (other client)', "$a, $b, $c", [$a, $b, $c] === [200, 429, 200]);

/* ---------- 8. Selhání přenosu a konfigurace ---------- */
$fail = t_server('transport-fail', t_base_config(['rate_limit_max' => 3]), ['sendmail_path' => t_stub_script("$WORK/sendmail-fail.sh", 'cat >/dev/null; exit 1')]);
$st = [];
for ($i = 0; $i < 5; $i++) {
    $r = t_post($fail, t_good_fields(), [['vykres[]', 'a.pdf', $PDF, 'application/pdf']]);
    $st[] = $r['status'] . '/' . var_export($r['json']['ok'] ?? null, true);
}
t_record('transport failure: sendmail exits 1 (×5)', 'HTTP 500 ok=false every time, never 200; failed attempts do not use up rate limit (3)', implode(' ', $st),
    $st === array_fill(0, 5, '500/false') && ($r['json']['code'] ?? '') === 'odeslani');
$r = t_post($fail, t_good_fields(), [], 'form');
t_record('transport failure, no-JS', '303 → /poptavka-chyba?duvod=odeslani#duvod-odeslani', t_status($r),
    $r['status'] === 303 && ($r['headers']['location'] ?? '') === '/poptavka-chyba?duvod=odeslani#duvod-odeslani');
$nosm = t_server('no-sendmail', t_base_config(), ['sendmail_path' => '/nonexistent/sendmail -t -i']);
$r = t_post($nosm, t_good_fields());
t_record('transport failure: sendmail binary missing', 'HTTP 500 ok=false', t_status($r), $r['status'] === 500 && ($r['json']['ok'] ?? null) === false);
$dis = t_server('mail-disabled', t_base_config(), ['disable_functions' => 'mail']);
$r = t_post($dis, t_good_fields());
t_record('mail() disabled by host (disable_functions)', 'HTTP 503 ok=false code=nastaveni', t_status($r), $r['status'] === 503 && ($r['json']['code'] ?? '') === 'nastaveni');
$tmpf = t_server('tempfail', t_base_config(), ['sendmail_path' => t_stub_script("$WORK/sendmail-75.sh", 'cat >/dev/null; exit 75')]);
$r = t_post($tmpf, t_good_fields());
t_record('INFO: sendmail exits 75 (EX_TEMPFAIL)', 'PHP mail() treats 75 as accepted (queued)', t_status($r), null);

$nocfg = t_server('no-config', null);
$r = t_post($nocfg, t_good_fields());
t_record('missing config → 503', 'HTTP 503 ok=false code=nastaveni, 0 mails', t_status($r) . ', ' . count(t_mails($nocfg)) . ' mails',
    $r['status'] === 503 && ($r['json']['ok'] ?? null) === false && count(t_mails($nocfg)) === 0);
$r = t_post($nocfg, t_good_fields(), [], 'form');
t_record('missing config, no-JS', '303 → /poptavka-chyba?duvod=nastaveni#duvod-nastaveni', t_status($r),
    $r['status'] === 303 && ($r['headers']['location'] ?? '') === '/poptavka-chyba?duvod=nastaveni#duvod-nastaveni');
$badcfg = t_server('bad-config', null, [], null, "<?php\nreturn ['recipient' => 'neni-adresa', 'allowed_hosts' => ['www.kovofrank.cz']];\n");
$r = t_post($badcfg, t_good_fields());
t_record('invalid config (bad recipient) → 503', 'HTTP 503', t_status($r), $r['status'] === 503 && count(t_mails($badcfg)) === 0);
$synt = t_server('syntax-config', null, [], null, "<?php\nreturn [ 'recipient' => ;\n");
$r = t_post($synt, t_good_fields());
t_record('config with PHP syntax error → 503', 'HTTP 503', t_status($r), $r['status'] === 503 && count(t_mails($synt)) === 0);
$low = t_server('low-memory', t_base_config(), ['memory_limit' => '16M']);
$r = t_post($low, t_good_fields(), [['vykres[]', 'velky.pdf', t_pdf(random_bytes(12 * 1024 * 1024)), 'application/pdf']]);
t_record('fatal error (out of memory while building mail) → shutdown handler', 'HTTP 500 ok=false, 0 mails', t_status($r) . ', ' . count(t_mails($low)) . ' mails',
    $r['status'] === 500 && ($r['json']['ok'] ?? null) === false && count(t_mails($low)) === 0);

/* ---------- 9. SMTP ---------- */
$cert = "$WORK/stub-cert.pem";
$key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
$x509 = openssl_csr_sign(openssl_csr_new(['commonName' => 'localhost'], $key, ['digest_alg' => 'sha256']), null, $key, 2, ['digest_alg' => 'sha256']);
openssl_x509_export($x509, $certPem);
openssl_pkey_export($key, $keyPem);
file_put_contents($cert, $certPem . $keyPem);

$smtpCfg = static function (int $port, array $over = []) {
    return t_base_config(['transport' => 'smtp', 'smtp' => array_replace([
        'host' => '127.0.0.1', 'port' => $port, 'encryption' => 'starttls', 'username' => 'kf-user', 'password' => 'kf-heslo',
        'timeout' => 5, 'helo' => 'www.kovofrank.cz', 'verify_peer' => false,
    ], $over)]);
};

$stub = t_smtp_start('ok', $cert);
$s1 = t_server('smtp-ok', $smtpCfg($stub['port']));
$r = t_post($s1, t_good_fields(), [['vykres[]', 'výkres hřídele.pdf', $PDF, 'application/pdf'], ['vykres[]', 'hridel.step', $STEP, 'application/octet-stream'], ['vykres[]', 'deska.dxf', $DXF, 'application/octet-stream']]);
$got = t_smtp_received($stub);
$meta = json_decode((string)@file_get_contents((string)(glob($stub['dir'] . '/*.json')[0] ?? '')), true);
$m = t_mime($got[0] ?? '');
$att = t_attachments($m);
$ok = $r['status'] === 200 && ($r['json']['ok'] ?? null) === true && count($got) === 1 && ($meta['tls_at_auth'] ?? null) === true
    && strpos((string)($meta['from'] ?? ''), '<poptavka@kovofrank.cz>') === 0 && ($meta['rcpt'] ?? []) === ['<info@kovofrank.cz>'] && count($att) === 3;
foreach ($want as $i => [$n, $h]) {
    $ok = $ok && ($att[$i]['name'] ?? '') === $n && ($att[$i]['sha256'] ?? '') === $h;
}
t_record('SMTP: STARTTLS + AUTH LOGIN, attachments byte-for-byte', 'HTTP 200; TLS before AUTH; envelope from/rcpt fixed; 3 sha256 match',
    t_status($r) . '; tls_at_auth=' . var_export($meta['tls_at_auth'] ?? null, true) . '; rcpt=' . implode(',', $meta['rcpt'] ?? []), $ok);
t_record('SMTP: Czech subject and body intact', 'subject + popis exact', t_decode_words(t_header($m, 'subject')[0] ?? ''),
    t_decode_words(t_header($m, 'subject')[0] ?? '') === 'Poptávka z webu: Jiří Žluťoučký (Kovovýroba Ťuhýk s.r.o.)' && strpos(t_text($m), $popis) !== false);

// Dot-stuffing přímo na úrovni SMTP klienta (zpráva s řádky začínajícími tečkou)
define('KOVOFRANK_POPTAVKA_LIB', true);
require $ENDPOINT;
foreach ((array)glob($stub['dir'] . '/*') as $f) {
    if (preg_match('/\.(eml|wire|json)$/', (string)$f)) {
        unlink((string)$f);
    }
}
$rawDots = "Subject: dots\r\nFrom: a@kovofrank.cz\r\n\r\n.\r\n..\r\n.leading dot\r\nnormal\r\n. space\r\n.";
$res = kf_smtp_send($smtpCfg($stub['port'])['smtp'], 'poptavka@kovofrank.cz', 'info@kovofrank.cz', $rawDots);
$wire = (string)@file_get_contents((string)(glob($stub['dir'] . '/*.wire')[0] ?? ''));
$plain = (string)@file_get_contents((string)(glob($stub['dir'] . '/*.eml')[0] ?? ''));
t_record('SMTP: dot-stuffing (lines ".", "..", ".x", final ".")', 'wire has doubled dots, un-stuffed == original, server 250',
    ($res['ok'] ? 'ok' : $res['reason']) . '; wire dots: ' . preg_match_all('/^\.\./m', $wire),
    $res['ok'] && strpos($wire, "\r\n..\r\n...\r\n..leading dot\r\nnormal\r\n.. space\r\n..\r\n") !== false && $plain === $rawDots . "\r\n");

$tlsStub = t_smtp_start('tls', $cert);
$s = t_server('smtp-tls', $smtpCfg($tlsStub['port'], ['encryption' => 'tls']));
$r = t_post($s, t_good_fields());
t_record('SMTP: implicit TLS (port 465 style)', 'HTTP 200 ok=true, 1 mail at stub', t_status($r) . ', ' . count(t_smtp_received($tlsStub)) . ' at stub',
    $r['status'] === 200 && count(t_smtp_received($tlsStub)) === 1);

$smtpFails = [
    ['STARTTLS not offered (downgrade) → refuse', 'nostarttls', []],
    ['self-signed cert with verify_peer=true → refuse', 'ok', ['verify_peer' => true]],
    ['wrong credentials (535)', 'authfail', []],
    ['RCPT rejected (550)', 'rcpt550', []],
    ['message rejected after DATA (554)', 'data554', []],
    ['server hangs after DATA (timeout 5 s)', 'hang', []],
    ['SIZE limit smaller than message', 'size', []],
];
foreach ($smtpFails as [$name, $mode, $over]) {
    $st = $mode === 'ok' ? $stub : t_smtp_start($mode, $cert);
    $before = count(t_smtp_received($st));
    $s = t_server('smtp-' . $mode . (empty($over) ? '' : '-verify'), $smtpCfg($st['port'], $over));
    $t0 = microtime(true);
    $r = t_post($s, t_good_fields());
    $logLine = trim((string)@file_get_contents($s['log']));
    t_record("SMTP: $name", 'HTTP 500 ok=false, nothing accepted', t_status($r) . sprintf(' (%.1f s) ', microtime(true) - $t0) . substr($logLine, strpos($logLine, 'reason=') ?: 0),
        $r['status'] === 500 && ($r['json']['ok'] ?? null) === false && count(t_smtp_received($st)) === $before);
}
$s = t_server('smtp-refused', $smtpCfg(t_free_port()));
$r = t_post($s, t_good_fields());
t_record('SMTP: connection refused', 'HTTP 500 ok=false', t_status($r), $r['status'] === 500 && ($r['json']['ok'] ?? null) === false);

/* ---------- 10. Router, ochrana souborů ---------- */
$dist = "$WORK/dist";
@mkdir("$dist/sub", 0700, true);
@mkdir("$dist/sekce", 0700, true);
@mkdir("$dist/api", 0700, true);
file_put_contents("$dist/index.html", 'INDEX');
file_put_contents("$dist/poptavka-odeslano.html", 'ODESLANO');
file_put_contents("$dist/sub/bar.html", 'BAR');
file_put_contents("$dist/sekce/index.html", 'SEKCE');
file_put_contents("$dist/404.html", 'NENALEZENO');
file_put_contents("$dist/test.php", '<?php echo "EXECUTED";');
file_put_contents("$dist/.env", 'SECRET=1');
foreach (['poptavka.php', 'config.example.php', '.htaccess'] as $f) {
    copy("$PUBLIC/api/$f", "$dist/api/$f");
}
file_put_contents("$dist/api/config.php", "<?php if (!defined('KOVOFRANK_POPTAVKA')) { http_response_code(403); exit; } return ['password' => 'TAJNE'];");
file_put_contents("$dist/api/poptavka.log", 'log');
file_put_contents("$dist/api/jiny.php", '<?php echo "EXECUTED";');
$d = t_server('dist', t_base_config(), [], $dist);
$routes = [
    ['/', 200, 'INDEX'], ['/poptavka-odeslano', 200, 'ODESLANO'], ['/sub/bar', 200, 'BAR'], ['/sekce', 200, 'SEKCE'],
    ['/poptavka-odeslano.html', 301, '/poptavka-odeslano'], ['/sub/bar/', 301, '/sub/bar'], ['/sekce/index.html', 301, '/sekce'],
    ['/neexistuje', 404, 'NENALEZENO'], ['/api/config.php', 403, ''], ['/api/config.example.php', 403, ''], ['/api/.htaccess', 403, ''],
    ['/api/poptavka.log', 403, ''], ['/api/jiny.php', 403, ''], ['/api/', 403, ''], ['/test.php', 403, ''], ['/.env', 403, ''],
];
$bad = [];
foreach ($routes as [$path, $code, $expect]) {
    $r = t_http($d['port'], 'GET', $path);
    $okR = $r['status'] === $code && ($code === 301 ? ($r['headers']['location'] ?? '') === $expect : ($expect === '' || $r['body'] === $expect))
        && strpos($r['body'], 'EXECUTED') === false && strpos($r['body'], 'TAJNE') === false;
    if (!$okR) {
        $bad[] = "$path→{$r['status']}";
    }
}
t_record('router (dist): extensionless pages, 301 for .html and trailing slash, 404 page', count($routes) . ' rules incl. 403 for config/log/.htaccess/other .php',
    $bad ? 'failed: ' . implode(' ', $bad) : 'all ' . count($routes) . ' ok', !$bad);
t_clear($d);
$r = t_post($d, t_good_fields(), [['vykres[]', 'a.pdf', $PDF, 'application/pdf']]);
t_record('router (dist): full POST through production-like webroot', 'HTTP 200 ok=true, 1 mail', t_status($r) . ', ' . count(t_mails($d)) . ' mails',
    $r['status'] === 200 && count(t_mails($d)) === 1);
$r = t_http($main['port'], 'GET', '/api/config.example.php');
t_record('router (public, npm run php): /api/config.example.php blocked', 'HTTP 403', 'HTTP ' . $r['status'], $r['status'] === 403);
$nr = t_server('no-router', t_base_config(), [], $dist, null, false);
$r1 = t_http($nr['port'], 'GET', '/api/config.php');
$r2 = t_http($nr['port'], 'GET', '/api/config.example.php');
t_record('config guard without any .htaccess/router (like nginx ignoring .htaccess)', 'HTTP 403 with empty body for config.php and config.example.php',
    "HTTP {$r1['status']} '" . substr($r1['body'], 0, 20) . "', HTTP {$r2['status']} '" . substr($r2['body'], 0, 20) . "'",
    $r1['status'] === 403 && $r1['body'] === '' && $r2['status'] === 403 && $r2['body'] === '');

// .htaccess proti skutečnému Apachi (pokud je v systému)
$httpd = is_executable('/usr/sbin/httpd') ? '/usr/sbin/httpd' : trim((string)shell_exec('command -v httpd 2>/dev/null'));
$modDir = is_dir('/usr/libexec/apache2') ? '/usr/libexec/apache2' : '';
if ($httpd !== '' && $modDir !== '') {
    $ap = "$WORK/apache";
    @mkdir("$ap/root/api", 0700, true);
    foreach (['poptavka.php', 'config.example.php', '.htaccess'] as $f) {
        copy("$PUBLIC/api/$f", "$ap/root/api/$f");
    }
    file_put_contents("$ap/root/api/config.php", '<?php return [];');
    file_put_contents("$ap/root/api/poptavka.log", 'x');
    file_put_contents("$ap/root/api/backup.php.bak", 'x');
    $apPort = t_free_port();
    file_put_contents("$ap/httpd.conf", implode("\n", [
        "ServerRoot \"/usr\"", "Listen 127.0.0.1:$apPort", "ServerName localhost",
        "LoadModule mpm_prefork_module $modDir/mod_mpm_prefork.so", "LoadModule authz_core_module $modDir/mod_authz_core.so",
        "LoadModule unixd_module $modDir/mod_unixd.so", "LoadModule mime_module $modDir/mod_mime.so", "LoadModule dir_module $modDir/mod_dir.so",
        "PidFile \"$ap/httpd.pid\"", "ErrorLog \"$ap/error.log\"", "DocumentRoot \"$ap/root\"",
        "<Directory \"$ap/root\">", "  AllowOverride All", "  Require all granted", "</Directory>", "TypesConfig /dev/null", '',
    ]));
    exec(escapeshellarg($httpd) . ' -f ' . escapeshellarg("$ap/httpd.conf") . ' -k start 2>&1', $o, $rc);
    try {
        t_wait_port($apPort);
        $res = [];
        foreach (['/api/poptavka.php' => 200, '/api/config.php' => 403, '/api/config.example.php' => 403, '/api/.htaccess' => 403, '/api/poptavka.log' => 403, '/api/backup.php.bak' => 403, '/api/' => 403] as $p => $code) {
            $r = t_http($apPort, 'GET', $p);
            $res[] = [$p, $code, $r['status']];
        }
        $okA = true;
        $txt = [];
        foreach ($res as [$p, $code, $got]) {
            $okA = $okA && $code === $got;
            $txt[] = "$p=$got";
        }
        t_record('.htaccess on real Apache 2.4 (AllowOverride All, no PHP module)', 'poptavka.php 200, everything else in /api 403', implode(' ', $txt), $okA);
    } catch (Throwable $e) {
        t_skip('.htaccess on real Apache 2.4', 'httpd did not start: ' . trim(implode(' ', $o)));
    }
    exec(escapeshellarg($httpd) . ' -f ' . escapeshellarg("$ap/httpd.conf") . ' -k stop 2>&1');
} else {
    t_skip('.htaccess on real Apache 2.4', 'httpd not installed');
}

/* ---------- 11. Úklid a logy ---------- */
usleep(300000);
$leftover = [];
foreach ((array)glob("$WORK/*/tmp/*") as $f) {
    $leftover[] = (string)$f;
}
t_record('uploads not kept: PHP upload_tmp_dir empty after all requests', '0 files', count($leftover) . ' files', $leftover === []);
$publicAfter = shell_exec('cd ' . escapeshellarg($PUBLIC) . ' && find . -type f | sort | xargs shasum 2>/dev/null');
t_record('nothing written into webroot (public/)', 'file list + hashes unchanged', $publicBefore === $publicAfter ? 'unchanged' : 'CHANGED', $publicBefore === $publicAfter);
$logs = '';
foreach ((array)glob("$WORK/*/poptavka.log") as $f) {
    $logs .= (string)file_get_contents((string)$f);
}
foreach ((array)glob("$WORK/*/server.log") as $f) {
    foreach (file((string)$f) as $l) {
        if (strpos($l, 'poptavka reason=') !== false) {
            $logs .= $l;
        }
    }
}
$pii = ['Žluťoučký', 'zlutoucky', 'example.cz', 'Ťuhýk', '602 536', '203.0.113', '127.0.0.1', 'Hřídel', 'kf-heslo', 'evil'];
$found = array_filter($pii, static function ($s) use ($logs) {
    return stripos($logs, $s) !== false;
});
preg_match_all('/reason=([a-z0-9_-]+)/', $logs, $mm);
$reasons = array_count_values($mm[1]);
ksort($reasons);
$onlyCodes = preg_match_all('/^.*$/m', trim($logs)) === preg_match_all('/^(\[[^\]]+\] )?\d{4}-\d\d-\d\dT[\d:]+Z poptavka reason=[a-z0-9_-]+$/m', trim($logs));
t_record('logs: only timestamp + reason code, no PII/IP/password', 'no name/e-mail/IP/password; every line "… poptavka reason=<code>"',
    count($mm[1]) . ' lines, ' . count($reasons) . ' distinct codes' . ($found ? '; FOUND: ' . implode(',', $found) : ''), !$found && $onlyCodes);
$noLogOnSuccess = !isset($reasons['ok']);
t_record('INFO: logged reason codes', 'failures only', implode(' ', array_map(static function ($k, $v) {
    return "{$k}×{$v}";
}, array_keys($reasons), $reasons)), null);

$src = (string)file_get_contents($ENDPOINT) . (string)file_get_contents($ROUTER) . (string)file_get_contents("$PUBLIC/api/config.example.php");
$code = '';
foreach (token_get_all($src) as $tok) {
    if (is_array($tok) && in_array($tok[0], [T_COMMENT, T_DOC_COMMENT, T_CONSTANT_ENCAPSED_STRING, T_ENCAPSED_AND_WHITESPACE, T_INLINE_HTML], true)) {
        continue;
    }
    $code .= is_array($tok) ? $tok[1] : $tok;
}
$p8 = [
    'str_contains(' => '/\bstr_contains\s*\(/', 'str_starts_with(' => '/\bstr_starts_with\s*\(/', 'str_ends_with(' => '/\bstr_ends_with\s*\(/',
    'match()' => '/\bmatch\s*\(/', '?->' => '/\?->/', '#[attr]' => '/#\[/', 'readonly' => '/\breadonly\b/', 'enum' => '/^\s*enum\s/m',
    'catch w/o var' => '/catch\s*\(\s*[\\\\A-Za-z_|]+\s*\)/', 'mixed/never type' => '/\)\s*:\s*\??(mixed|never|static)\b/',
    'union type' => '/function\s+\w+\([^)]*\b\w+\|\w+\s+\$/', 'trailing comma in params' => '/function\s*\w*\s*\([^)]*,\s*\)/',
    'named args' => '/\w\(\s*[a-z_]+:\s[^:]/', 'array_is_list' => '/\barray_is_list\s*\(/', 'new in initializer' => '/=\s*new\s+\w+\s*\([^)]*\)\s*[,)]/',
];
$hits = [];
foreach ($p8 as $label => $re) {
    if (preg_match($re, $code)) {
        $hits[] = $label;
    }
}
t_record('PHP 7.4 compatibility (static scan for PHP 8 syntax/functions)', 'no PHP 8-only constructs', $hits ? 'found: ' . implode(', ', $hits) : 'none found (runtime on 7.4 not executed)', $hits === []);

/* ================================================================== */
/* Tabulka                                                             */
/* ================================================================== */

$w = [3, 0, 0, 0, 4];
foreach ($RESULTS as $row) {
    $w[1] = max($w[1], mb_strlen($row[0]));
}
$w[1] = min($w[1], 72);
$pass = $fail = $info = $skip = 0;
$line = str_repeat('-', 160);
echo "\nTesty poptávky (PHP " . PHP_VERSION . ', ' . date('Y-m-d H:i') . ")\n$line\n";
printf("%-3s  %-4s  %s\n", '#', 'stav', 'test / očekáváno / skutečnost');
echo "$line\n";
foreach ($RESULTS as $i => [$name, $exp, $act, $res]) {
    $pass += $res === 'PASS';
    $fail += $res === 'FAIL';
    $info += $res === 'INFO';
    $skip += $res === 'SKIP';
    printf("%-3d  %-4s  %s\n           očekáváno:  %s\n           skutečnost: %s\n", $i + 1, $res, $name, $exp, $act);
}
echo "$line\n";
printf("PASS %d   FAIL %d   INFO %d   SKIP %d   (%.1f s)%s\n", $pass, $fail, $info, $skip, microtime(true) - $started, $KEEP ? "   pracovní složka: $WORK" : '');
exit($fail > 0 ? 1 : 0);
