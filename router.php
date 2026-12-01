<?php
/** Router for PHP's local development server. */
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/');
if (str_contains($path, "\0") || preg_match('~(?:^|/)(?:\.|app(?:/|$)|tests(?:/|$)|files_config\.json$|zip_progress\.json$)~i', str_replace('\\', '/', $path))) {
    http_response_code(403);
    exit('Forbidden');
}
// PHP's development server otherwise falls back to index.php for missing files,
// returning the manager's HTML login page even for optional JSON resources.
if ($path === '/') {
    header('Location: admin.html', true, 302);
    exit;
}
if (!file_exists(__DIR__ . $path)) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    exit('Not Found');
}
return false;
