<?php
declare(strict_types=1);
require_once __DIR__ . '/storage.php';

function piu_media_profiles(): array
{
    return ['balanced' => ['quality' => 75, 'width' => 1280, 'bitrate' => 128],
        'small' => ['quality' => 60, 'width' => 960, 'bitrate' => 96],
        'tiny' => ['quality' => 45, 'width' => 640, 'bitrate' => 64]];
}

function piu_media_type(string $path): ?string
{
    $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
    if (in_array($ext, ['png', 'jpg', 'jpeg', 'webp', 'bmp'], true)) return 'image';
    if (in_array($ext, ['mp3', 'ogg', 'wav'], true)) return 'audio';
    return null;
}

function piu_media_source(string $base, string $relative): string
{
    if (!str_starts_with($relative, 'Songs/') || str_contains($relative, '\\') || in_array('..', explode('/', $relative), true)) throw new InvalidArgumentException('Selecione um arquivo dentro de Songs.', 400);
    $path = piu_safe_path($base, $relative);
    if (!is_file($path) || is_link($path) || !piu_media_type($path)) throw new InvalidArgumentException('Mídia inválida ou não suportada.', 400);
    return $path;
}

function piu_media_records(string $base): array
{
    $file = $base . '/.runtime/media-optimizer.json';
    return is_file($file) ? json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR) : [];
}

function piu_media_valid(string $base, string $relative, array $record): bool
{
    try {
        $source = piu_media_source($base, $relative);
        $output = piu_safe_path($base, $record['output']);
        return filesize($source) === $record['before'] && filemtime($source) === $record['mtime'] && is_file($output) && filesize($output) === $record['after'];
    } catch (Throwable $error) { return false; }
}

function piu_media_scan(string $base): array
{
    $records = piu_media_records($base); $files = []; $otherBytes = 0;
    $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($base . '/Songs', FilesystemIterator::SKIP_DOTS));
    foreach ($iterator as $file) {
        if (!$file->isFile() || $file->isLink()) continue;
        $relative = str_replace('\\', '/', substr($file->getPathname(), strlen($base) + 1));
        $type = piu_media_type($relative);
        if (!$type) { $otherBytes += $file->getSize(); continue; }
        piu_safe_path($base, $relative);
        $record = $records[$relative] ?? null;
        $files[] = ['path' => $relative, 'type' => $type, 'bytes' => $file->getSize(),
            'result' => $record && piu_media_valid($base, $relative, $record) ? $record : null];
    }
    usort($files, static fn($a, $b) => $b['bytes'] <=> $a['bytes']);
    return ['files' => $files, 'other_bytes' => $otherBytes];
}

function piu_media_ffmpeg(string $base): string
{
    if (!is_callable('proc_open')) throw new RuntimeException('Habilite proc_open no PHP para executar o FFmpeg.');
    foreach ([$base . '/ffmpeg.exe', $base . '/bin/ffmpeg', $base . '/bin/ffmpeg.exe'] as $path) if (is_file($path)) return $path;
    return 'ffmpeg';
}

/** Argument arrays bypass the shell, including on Windows. Bound each conversion. */
function piu_media_process(array $args, int $timeout = 180): void
{
    $logFile = tempnam(sys_get_temp_dir(), 'piu-ffmpeg-');
    if ($logFile === false) throw new RuntimeException('Falha ao criar log do FFmpeg.');
    $null = PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null';
    $process = proc_open($args, [0 => ['file', $null, 'r'], 1 => ['file', $null, 'w'], 2 => ['file', $logFile, 'w']], $pipes, null, null, ['bypass_shell' => true]);
    if (!is_resource($process)) { unlink($logFile); throw new RuntimeException('Não foi possível iniciar o FFmpeg.'); }
    $start = microtime(true); $exit = -1;
    try {
        do {
            $state = proc_get_status($process);
            if (!$state['running']) { $exit = $state['exitcode']; break; }
            if (microtime(true) - $start > $timeout) { proc_terminate($process); throw new RuntimeException('Tempo limite de conversão excedido.'); }
            usleep(50000);
        } while (true);
        if ($exit !== 0) { error_log('Media optimizer: ' . substr(file_get_contents($logFile), -4000)); throw new RuntimeException('FFmpeg falhou. Confira se o arquivo é válido e se os codecs WebP/MP3 estão disponíveis.'); }
    } finally { proc_close($process); unlink($logFile); }
}

/** Replace one file atomically, keeping transaction backups in the private runtime. */
function piu_media_write(string $path, string $contents): void
{
    $temp = tempnam(dirname($path), '.media-');
    if ($temp === false) throw new RuntimeException('Falha ao criar temporário.');
    try {
        if (file_put_contents($temp, $contents, LOCK_EX) !== strlen($contents) || !rename($temp, $path)) throw new RuntimeException('Falha ao atualizar ' . basename($path));
    } finally { if (is_file($temp)) unlink($temp); }
}

/** Caller holds the generation lock. Plan and back up every affected file first. */
function piu_media_replace(string $base, string $relative, array $record): array
{
    if (!piu_media_valid($base, $relative, $record)) throw new RuntimeException('A mídia mudou. Analise e converta novamente.', 409);
    $extension = pathinfo($record['output'], PATHINFO_EXTENSION);
    $originalExtension = pathinfo($relative, PATHINFO_EXTENSION);
    // Preserve the existing spelling when the format is unchanged. On Windows,
    // .MP3 and .mp3 name the same file; this is not a destination collision.
    $target = strtolower($originalExtension) === strtolower($extension)
        ? $relative
        : substr($relative, 0, -(strlen($originalExtension) + 1)) . '.' . $extension;
    $source = piu_media_source($base, $relative);
    $destination = piu_safe_path($base, $target);
    if ($target !== $relative && file_exists($destination)) throw new RuntimeException('Já existe um arquivo com o nome de destino: ' . $target, 409);
    $updates = [];
    if ($relative !== $target) {
        // Update recognized SSC/SM media tags, including references from other songs.
        $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($base . '/Songs', FilesystemIterator::SKIP_DOTS));
        foreach ($iterator as $entry) {
            if (!$entry->isFile() || $entry->isLink() || !in_array(strtolower($entry->getExtension()), ['ssc', 'sm'], true)) continue;
            $chart = str_replace('\\', '/', substr($entry->getPathname(), strlen($base) + 1));
            $chartPath = piu_safe_path($base, $chart);
            $old = file_get_contents($chartPath);
            $new = preg_replace_callback('/(#(?:MUSIC|BANNER|BACKGROUND|CDTITLE|JACKET|PREVIEW)\s*:)([^;]*)(;)/i', static function ($match) use ($base, $chart, $source, $extension) {
                $reference = trim($match[2]);
                try { $resolved = piu_safe_path($base, dirname($chart) . '/' . $reference); }
                catch (Throwable $error) { return $match[0]; }
                if (realpath($resolved) !== realpath($source)) return $match[0];
                $replacement = preg_replace('/\.[^.\/\\\\]+$/', '.' . $extension, $reference);
                return $match[1] . str_replace($reference, $replacement, $match[2]) . $match[3];
            }, $old);
            if ($new !== $old) $updates[$chart] = $new;
        }
        // Keep the published catalog, channel artwork and difficulty indexes usable.
        $jsonFiles = ['songs.json', 'base_songs.json', 'channels.json'];
        if (is_dir($base . '/difficulty-zone')) {
            $indexes = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($base . '/difficulty-zone', FilesystemIterator::SKIP_DOTS));
            foreach ($indexes as $entry) if ($entry->isFile() && !$entry->isLink() && strtolower($entry->getExtension()) === 'json') $jsonFiles[] = str_replace('\\', '/', substr($entry->getPathname(), strlen($base) + 1));
        }
        foreach ($jsonFiles as $file) {
            $path = piu_safe_path($base, $file);
            if (!is_file($path)) continue;
            $data = json_decode(file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
            $changed = false;
            $rewrite = static function (&$node) use (&$rewrite, &$changed, $relative, $target): void {
                if (is_array($node)) { foreach ($node as &$value) $rewrite($value); unset($value); }
                elseif (is_string($node) && in_array($node, [$relative, './' . $relative], true)) { $node = str_starts_with($node, './') ? './' . $target : $target; $changed = true; }
            };
            $rewrite($data);
            if ($changed) $updates[$file] = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        }
    }
    $records = piu_media_records($base);
    unset($records[$relative], $records[$target]);
    $updates['.runtime/media-optimizer.json'] = json_encode((object)$records, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    $mapPath = piu_safe_path($base, 'optimized/media-map.json');
    if (is_file($mapPath)) {
        $map = json_decode(file_get_contents($mapPath), true, 512, JSON_THROW_ON_ERROR);
        unset($map['./' . $relative], $map['./' . $target]);
        $updates['optimized/media-map.json'] = json_encode((object)$map, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    }
    $updates[$target] = file_get_contents(piu_safe_path($base, $record['output']));
    if ($target !== $relative) $updates[$relative] = null;
    $id = gmdate('Ymd-His') . '-' . bin2hex(random_bytes(6));
    $backup = piu_safe_path($base, '.runtime/media-backups/' . $id);
    if (!mkdir($backup, 0700, true)) throw new RuntimeException('Falha ao criar backup.');
    $manifest = ['status' => 'prepared', 'source' => $relative, 'target' => $target, 'files' => []];
    foreach ($updates as $file => $contents) {
        $path = piu_safe_path($base, $file);
        $exists = is_file($path);
        $saved = count($manifest['files']) . '.bak';
        if ($exists && !copy($path, $backup . '/' . $saved)) throw new RuntimeException('Falha no backup; original preservado.');
        $manifest['files'][$file] = ['backup' => $exists ? $saved : null, 'hash' => $exists ? hash_file('sha256', $path) : null];
    }
    piu_atomic_json($backup . '/manifest.json', $manifest);
    // Detect changes made outside this API before beginning the transaction.
    foreach ($manifest['files'] as $file => $info) {
        $path = piu_safe_path($base, $file);
        if (($info['hash'] === null && file_exists($path)) || ($info['hash'] !== null && (!is_file($path) || hash_file('sha256', $path) !== $info['hash']))) throw new RuntimeException('Arquivo alterado durante a preparação; tente novamente.', 409);
    }
    $written = [];
    try {
        foreach ($updates as $file => $contents) {
            $path = piu_safe_path($base, $file);
            if ($contents === null) { if (!unlink($path)) throw new RuntimeException('Falha ao remover o original após conversão.'); }
            else piu_media_write($path, $contents);
            $written[] = $file;
        }
        $manifest['status'] = 'complete';
        piu_atomic_json($backup . '/manifest.json', $manifest);
    } catch (Throwable $error) {
        foreach (array_reverse($written) as $file) {
            $path = piu_safe_path($base, $file); $saved = $manifest['files'][$file]['backup'];
            if ($saved !== null) piu_media_write($path, file_get_contents($backup . '/' . $saved));
            elseif (is_file($path) && !unlink($path)) throw new RuntimeException('Falha na recuperação. Consulte o backup ' . $id, 500, $error);
        }
        throw $error;
    }
    clearstatcache();
    return $record + ['replaced' => true, 'replacement_path' => $target, 'backup_id' => $id];
}

function piu_media_convert(string $base, string $relative, string $profile, bool $replace = false): array
{
    $settings = piu_media_profiles()[$profile] ?? null;
    if (!$settings) throw new InvalidArgumentException('Perfil inválido.', 400);
    $lock = piu_generation_lock($base);
    $temp = null;
    try {
        $source = piu_media_source($base, $relative);
        $before = filesize($source); $mtime = filemtime($source);
        $records = piu_media_records($base);
        $existing = $records[$relative] ?? null;
        if ($existing && $existing['profile'] === $profile && piu_media_valid($base, $relative, $existing)) return $replace ? piu_media_replace($base, $relative, $existing) : $existing;
        $hash = hash_file('sha256', $source);
        $type = piu_media_type($relative);
        $ext = $type === 'image' ? 'webp' : 'mp3';
        $output = 'optimized/' . hash('sha256', $relative . $hash . $profile) . '.' . $ext;
        $destination = piu_safe_path($base, $output);
        if (!is_dir(dirname($destination)) && !mkdir(dirname($destination), 0755, true)) throw new RuntimeException('Falha ao criar a pasta optimized.');
        $temp = tempnam($base . '/.runtime', 'media-');
        if ($temp === false) throw new RuntimeException('Falha ao criar temporário.');
        $args = [piu_media_ffmpeg($base), '-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', $source, '-map_metadata', '-1', '-threads', '2'];
        if ($type === 'image') {
            $width = $settings['width'];
            $args = array_merge($args, ['-map', '0:v:0', '-frames:v', '1', '-vf', "scale=w='min(iw,$width)':h='min(ih,$width)':force_original_aspect_ratio=decrease", '-c:v', 'libwebp', '-quality', (string)$settings['quality'], '-compression_level', '6', '-f', 'webp']);
        } else {
            $args = array_merge($args, ['-map', '0:a:0', '-vn', '-c:a', 'libmp3lame', '-b:a', $settings['bitrate'] . 'k', '-ar', '44100', '-ac', '2', '-f', 'mp3']);
        }
        piu_media_process(array_merge($args, [$temp]));
        clearstatcache();
        if (!hash_equals($hash, hash_file('sha256', $source))) throw new RuntimeException('O original mudou durante a conversão. Tente novamente.', 409);
        $after = filesize($temp);
        if (!$after) throw new RuntimeException('FFmpeg produziu um arquivo vazio.');
        if ($after >= $before) return ['status' => 'skipped', 'before' => $before, 'after' => $before, 'profile' => $profile];
        if (!rename($temp, $destination)) throw new RuntimeException('Falha ao salvar a versão leve.');
        $record = ['status' => 'converted', 'before' => $before, 'after' => $after, 'mtime' => $mtime, 'profile' => $profile, 'output' => $output];
        $records[$relative] = $record;
        piu_atomic_json($base . '/.runtime/media-optimizer.json', $records);
        return $replace ? piu_media_replace($base, $relative, $record) : $record;
    } finally { if ($temp && is_file($temp)) unlink($temp); piu_unlock($lock); }
}

function piu_media_activate(string $base, bool $enabled): int
{
    $lock = piu_generation_lock($base);
    try {
        $map = [];
        if ($enabled) foreach (piu_media_records($base) as $relative => $record) {
            if (piu_media_valid($base, $relative, $record)) $map['./' . $relative] = './' . $record['output'];
        }
        $dir = piu_safe_path($base, 'optimized');
        if (!is_dir($dir) && !mkdir($dir, 0755, true)) throw new RuntimeException('Falha ao criar a pasta optimized.');
        piu_atomic_json($dir . '/media-map.json', (object)$map);
        return count($map);
    } finally { piu_unlock($lock); }
}
