<?php
require_once dirname(__DIR__) . '/app/media_optimizer.php';
function check_media(bool $value, string $message): void { if (!$value) throw new RuntimeException($message); }
$root = dirname(__DIR__);
$base = $root . '/.runtime/media-test-' . bin2hex(random_bytes(5));
mkdir($base . '/Songs/Test !&', 0755, true);
try {
    if (is_file($root . '/ffmpeg.exe')) link($root . '/ffmpeg.exe', $base . '/ffmpeg.exe');
    $ffmpeg = piu_media_ffmpeg($base);
    $audio = 'Songs/Test !&/audio #1.wav'; $image = 'Songs/Test !&/image.png';
    piu_media_process([$ffmpeg, '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', $base . '/' . $audio]);
    piu_media_process([$ffmpeg, '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=1600x1200:duration=1', '-frames:v', '1', $base . '/' . $image]);
    $hash = hash_file('sha256', $base . '/' . $audio);
    check_media(count(piu_media_scan($base)['files']) === 2, 'Inventory');
    $a = piu_media_convert($base, $audio, 'small');
    $i = piu_media_convert($base, $image, 'tiny');
    check_media($a['after'] < $a['before'] && $i['after'] < $i['before'], 'Real savings');
    check_media(hash_file('sha256', $base . '/' . $audio) === $hash, 'Original preserved');
    $dimensions = getimagesize($base . '/' . $i['output']);
    check_media($dimensions[0] <= 640 && $dimensions[1] <= 640, 'Resize');
    check_media(piu_media_convert($base, $audio, 'small') === $a, 'Idempotent conversion');
    check_media(piu_media_activate($base, true) === 2, 'Activation');
    $map = json_decode(file_get_contents($base . '/optimized/media-map.json'), true);
    check_media(isset($map['./' . $audio]), 'Mapping');
    check_media(piu_media_activate($base, false) === 0, 'Revert');
    $chartPath = $base . '/Songs/Test !&/chart.ssc';
    file_put_contents($chartPath, "#TITLE:audio #1.wav;\n#MUSIC:audio #1.wav;\n#BANNER:image.png;\n");
    file_put_contents($base . '/Songs/Test !&/chart.sm', '#MUSIC:./audio #1.wav;');
    piu_atomic_json($base . '/songs.json', ['path' => './' . $audio, 'banner' => './' . $image]);
    mkdir($base . '/difficulty-zone');
    piu_atomic_json($base . '/difficulty-zone/test.json', ['music' => './' . $audio]);
    $imageHash = hash_file('sha256', $base . '/' . $image);
    file_put_contents($base . '/Songs/Test !&/image.webp', 'existing');
    $conflict = false;
    try { piu_media_convert($base, $image, 'tiny', true); } catch (RuntimeException $e) { $conflict = $e->getCode() === 409; }
    check_media($conflict && hash_file('sha256', $base . '/' . $image) === $imageHash, 'Destination conflict preserves original');
    unlink($base . '/Songs/Test !&/image.webp');
    file_put_contents($base . '/channels.json', '{invalid json');
    $invalidJson = false;
    try { piu_media_convert($base, $image, 'tiny', true); } catch (JsonException $e) { $invalidJson = true; }
    check_media($invalidJson && hash_file('sha256', $base . '/' . $image) === $imageHash && str_contains(file_get_contents($chartPath), '#BANNER:image.png;'), 'Preflight failure leaves originals and references intact');
    unlink($base . '/channels.json');
    $replacedImage = piu_media_convert($base, $image, 'tiny', true);
    check_media($replacedImage['replaced'] && !is_file($base . '/' . $image) && is_file($base . '/' . $replacedImage['replacement_path']), 'Replace image and extension');
    check_media(str_contains(file_get_contents($chartPath), '#BANNER:image.webp;'), 'Image chart reference updated');
    $replaced = piu_media_convert($base, $audio, 'small', true);
    check_media($replaced['replaced'] && !is_file($base . '/' . $audio), 'Replace cached audio');
    $chart = file_get_contents($chartPath);
    check_media(str_contains($chart, '#MUSIC:audio #1.mp3;') && str_contains($chart, '#TITLE:audio #1.wav;'), 'Only media tags updated');
    check_media(str_contains(file_get_contents($base . '/Songs/Test !&/chart.sm'), './audio #1.mp3'), 'SM references updated');
    check_media(json_decode(file_get_contents($base . '/songs.json'), true)['path'] === './' . $replaced['replacement_path'], 'Catalog paths updated');
    check_media(json_decode(file_get_contents($base . '/difficulty-zone/test.json'), true)['music'] === './' . $replaced['replacement_path'], 'Difficulty paths updated');
    $backupDir = $base . '/.runtime/media-backups/' . $replaced['backup_id'];
    $manifest = json_decode(file_get_contents($backupDir . '/manifest.json'), true);
    check_media($manifest['status'] === 'complete' && hash_file('sha256', $backupDir . '/' . $manifest['files'][$audio]['backup']) === $hash, 'Original recoverable from private backup');
    $mp3 = $replaced['replacement_path'];
    $smaller = piu_media_convert($base, $mp3, 'tiny', true);
    check_media($smaller['replaced'] && $smaller['replacement_path'] === $mp3 && filesize($base . '/' . $mp3) < $replaced['after'], 'Same-extension replacement');
    $upper = 'Songs/Test !&/UPPER.MP3';
    copy($base . '/' . $mp3, $base . '/' . $upper);
    // A real WAV source with an uppercase extension also verifies format changes.
    $upperAudio = 'Songs/Test !&/uppercase-source.WAV';
    piu_media_process([$ffmpeg, '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', $base . '/' . $upperAudio]);
    $upperConverted = piu_media_convert($base, $upperAudio, 'balanced', true);
    rename($base . '/' . $upperConverted['replacement_path'], $base . '/Songs/Test !&/uppercase-source.MP3');
    $upperMp3 = 'Songs/Test !&/uppercase-source.MP3';
    $upperResult = piu_media_convert($base, $upperMp3, 'tiny', true);
    check_media($upperResult['replaced'] && $upperResult['replacement_path'] === $upperMp3 && is_file($base . '/' . $upperMp3), 'Uppercase extension replaced without false collision');
    file_put_contents($base . '/' . $audio, 'changed'); clearstatcache();
    check_media(!piu_media_valid($base, $audio, $a), 'Stale original rejected');
    foreach (['../README.md', 'Songs/../../README.md', 'Songs/Test !&/bad.php'] as $bad) {
        $rejected = false; try { piu_media_source($base, $bad); } catch (Throwable $e) { $rejected = true; }
        check_media($rejected, 'Unsafe source rejected');
    }
    echo "PASS: FFmpeg conversion, preserve/replace modes, conflicts, chart/catalog/index references, same-extension replacement, private backups, stale files and traversal\n";
} finally {
    $safe = realpath($base);
    $runtime = realpath($root . '/.runtime') . DIRECTORY_SEPARATOR;
    if ($safe && str_starts_with($safe, $runtime)) {
        $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($safe, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
        foreach ($iterator as $entry) { $entry->isDir() ? rmdir($entry->getPathname()) : unlink($entry->getPathname()); }
        rmdir($safe);
    }
}
