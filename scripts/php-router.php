<?php
/**
 * Router pro vestavěný server PHP.
 *
 *   npm run php                                   → webroot public/, port 8138 (proxy z astro dev na /api/*)
 *   php -S localhost:8138 -t dist scripts/php-router.php
 *                                                 → plný lokální test produkčního buildu
 *
 * Pravidla odpovídají produkci:
 * - /api/: spustit lze jen /api/poptavka.php, vše ostatní (config*, *.log, .htaccess…) je 403,
 *   stejně jako public/api/.htaccess. Jiné .php soubory se nikde nespouštějí.
 * - Skryté soubory (.*) jsou 403.
 * - Adresy bez přípony: /foo → foo.html, /foo/bar → foo/bar.html, /sekce → sekce/index.html.
 * - /foo.html a /foo/ přesměruje 301 na /foo (trailingSlash: 'never', build.format: 'file').
 * - Neexistující stránka → 404.html, pokud ho build obsahuje.
 */
declare(strict_types=1);

$root = rtrim((string)($_SERVER['DOCUMENT_ROOT'] ?? ''), '/');
$uri = (string)($_SERVER['REQUEST_URI'] ?? '/');
$path = rawurldecode((string)parse_url($uri, PHP_URL_PATH));
$query = (string)parse_url($uri, PHP_URL_QUERY);

function kf_router_deny(int $code, string $text): bool
{
    http_response_code($code);
    header('Content-Type: text/plain; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    echo $text, "\n";
    return true;
}

function kf_router_redirect(string $to, string $query): bool
{
    http_response_code(301);
    header('Location: ' . $to . ($query !== '' ? '?' . $query : ''));
    return true;
}

function kf_router_serve(string $file): bool
{
    $types = [
        'html' => 'text/html; charset=utf-8', 'css' => 'text/css; charset=utf-8', 'js' => 'text/javascript; charset=utf-8',
        'json' => 'application/json', 'svg' => 'image/svg+xml', 'woff2' => 'font/woff2', 'webp' => 'image/webp',
        'avif' => 'image/avif', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png',
        'xml' => 'application/xml', 'txt' => 'text/plain; charset=utf-8', 'ico' => 'image/x-icon',
    ];
    $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
    header('Content-Type: ' . ($types[$ext] ?? 'application/octet-stream'));
    header('Content-Length: ' . (string)filesize($file));
    readfile($file);
    return true;
}

if (strpos($path, "\0") !== false || preg_match('#(^|/)\.\.(/|$)#', $path)) {
    return kf_router_deny(400, 'Neplatná adresa.');
}
// Skryté soubory a složky (.htaccess, .env, .git…), kromě /.well-known/
if (preg_match('#/\.(?!well-known/)#', $path)) {
    return kf_router_deny(403, 'Přístup zakázán.');
}
// /api: jen poptavka.php, stejně jako public/api/.htaccess
if ($path === '/api' || strpos($path, '/api/') === 0) {
    if ($path === '/api/poptavka.php') {
        return false; // vestavěný server skript spustí sám
    }
    return kf_router_deny(403, 'Přístup zakázán.');
}
// Žádný jiný PHP skript se nespouští
if (preg_match('#\.(php\d?|phtml|phar)$#i', $path)) {
    return kf_router_deny(403, 'Přístup zakázán.');
}

if ($path !== '/' && substr($path, -1) === '/') {
    return kf_router_redirect(rtrim($path, '/'), $query);
}
if (preg_match('#^(.*?)(?:/index)?\.html$#', $path, $m)) {
    return kf_router_redirect($m[1] === '' ? '/' : $m[1], $query);
}

$file = $root . $path;
if ($path !== '/' && is_file($file)) {
    return kf_router_serve($file);
}
if (is_file($file . '.html')) {
    return kf_router_serve($file . '.html');
}
if (is_file(rtrim($file, '/') . '/index.html')) {
    return kf_router_serve(rtrim($file, '/') . '/index.html');
}

http_response_code(404);
if (is_file($root . '/404.html')) {
    header('Content-Type: text/html; charset=utf-8');
    readfile($root . '/404.html');
    return true;
}
header('Content-Type: text/plain; charset=utf-8');
echo "Stránka nenalezena. Stránky webu obsluhuje astro dev (port 8137) nebo build v dist/.\n";
return true;
