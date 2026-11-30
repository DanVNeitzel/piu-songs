<?php
require_once __DIR__ . '/app/security.php';
require_once __DIR__ . '/app/media_optimizer.php';
piu_require_auth();
header('Content-Type: application/json; charset=utf-8');
try {
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
        echo json_encode(['success' => true, 'xsrf' => piu_csrf_token(), 'profiles' => piu_media_profiles()]);
        exit;
    }
    piu_require_post();
    session_write_close();
    set_time_limit(240);
    $action = $_POST['action'] ?? '';
    $data = match ($action) {
        'scan' => piu_media_scan(__DIR__),
        'convert' => ['result' => piu_media_convert(__DIR__, (string)($_POST['path'] ?? ''), (string)($_POST['profile'] ?? 'balanced'), ($_POST['replace'] ?? '0') === '1')],
        'activate' => ['active' => piu_media_activate(__DIR__, true)],
        'disable' => ['active' => piu_media_activate(__DIR__, false)],
        default => throw new InvalidArgumentException('Ação inválida.', 400)
    };
    echo json_encode(['success' => true] + $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
} catch (Throwable $error) {
    error_log((string)$error);
    piu_http_error(in_array($error->getCode(), [400, 403, 409], true) ? $error->getCode() : 500, $error->getMessage());
}
