"""Compress project PNG/WebP images losslessly, with backups and verification.

Requires Pillow: python -m pip install Pillow
Run: python scripts/compress_images.py
Originals and the JSON report are kept in the private .runtime directory.
"""

import hashlib
import io
import json
import os
import shutil
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageChops


ROOT = Path(__file__).resolve().parents[1]
EXCLUDED = {'.git', '.runtime', '.trash', '.shares', 'BKP', '_CORRUPTED', '_site'}


def compress(paths, backup):
    source = paths[0].read_bytes()
    with Image.open(io.BytesIO(source)) as original:
        original.load()
        if getattr(original, 'n_frames', 1) != 1:
            return [{'path': str(p.relative_to(ROOT)), 'status': 'animated-skipped'} for p in paths]
        buffer = io.BytesIO()
        options = {'icc_profile': original.info['icc_profile']} if original.info.get('icc_profile') else {}
        # Preserve PNG gamma, textual metadata and transparency as well as pixels.
        if original.format == 'PNG':
            from PIL.PngImagePlugin import PngInfo
            metadata = PngInfo()
            for key, value in original.text.items():
                metadata.add_itxt(key, value)
            if 'gamma' in original.info:
                import struct
                metadata.add(b'gAMA', struct.pack('>I', round(original.info['gamma'] * 100000)))
            if 'srgb' in original.info:
                metadata.add(b'sRGB', bytes([original.info['srgb']]))
            options.update(pnginfo=metadata, optimize=True, compress_level=9)
            for key in ('transparency', 'dpi', 'exif'):
                if key in original.info:
                    options[key] = original.info[key]
        else:
            options.update(lossless=True, method=6, exact=True)
            for key in ('exif', 'xmp'):
                if key in original.info:
                    options[key] = original.info[key]
        original.save(buffer, format=original.format, **options)
        candidate = buffer.getvalue()
        smaller = len(candidate) < len(source)
        if smaller:
            with Image.open(io.BytesIO(candidate)) as result:
                result.load()
                if result.size != original.size or result.format != original.format:
                    raise ValueError(f'Format/dimension mismatch: {paths[0]}')
                difference = ImageChops.difference(original.convert('RGBA'), result.convert('RGBA'))
                if any(channel.getbbox() for channel in difference.split()):
                    raise ValueError(f'Pixel mismatch: {paths[0]}')
                if result.info.get('icc_profile') != original.info.get('icc_profile'):
                    raise ValueError(f'Color profile mismatch: {paths[0]}')
    records = []
    for path in paths:
        relative = path.relative_to(ROOT)
        if path.read_bytes() != source:
            raise ValueError(f'Source changed: {relative}')
        if smaller:
            saved = backup / relative
            saved.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, saved)
            temp = path.with_name(path.name + '.compressing')
            try:
                temp.write_bytes(candidate)
                os.replace(temp, path)
            finally:
                temp.unlink(missing_ok=True)
        records.append({'path': relative.as_posix(), 'before': len(source),
                        'after': len(candidate) if smaller else len(source),
                        'status': 'compressed' if smaller else 'already-small',
                        'original_sha256': hashlib.sha256(source).hexdigest()})
    return records


def main():
    groups = {}
    for directory, dirs, files in os.walk(ROOT):
        dirs[:] = [name for name in dirs if name not in EXCLUDED and not (Path(directory) / name).is_symlink()]
        for name in files:
            path = Path(directory) / name
            if path.suffix.lower() in {'.png', '.webp'} and not path.is_symlink():
                digest = hashlib.sha256(path.read_bytes()).hexdigest()
                groups.setdefault(digest, []).append(path)
    backup = ROOT / '.runtime' / 'image-compression' / datetime.now().strftime('%Y%m%d-%H%M%S-%f')
    backup.mkdir(parents=True)
    records, errors = [], []
    total = sum(map(len, groups.values()))
    print(f'Checking {total} images ({len(groups)} unique). Backup: {backup}', flush=True)
    with ThreadPoolExecutor(max_workers=4) as executor:
        futures = {executor.submit(compress, paths, backup): paths for paths in groups.values()}
        for index, future in enumerate(as_completed(futures), 1):
            try:
                records.extend(future.result())
            except Exception as error:
                errors.append({'paths': [p.relative_to(ROOT).as_posix() for p in futures[future]], 'error': str(error)})
            if index % 50 == 0 or index == len(groups):
                print(f'{index}/{len(groups)} unique images checked; {len(errors)} errors', flush=True)
            report = {'images': total, 'compressed': sum(r['status'] == 'compressed' for r in records),
                      'before': sum(r.get('before', 0) for r in records),
                      'after': sum(r.get('after', 0) for r in records),
                      'errors': errors, 'files': records}
            (backup / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({key: value for key, value in report.items() if key != 'files'}), flush=True)
    if errors:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
