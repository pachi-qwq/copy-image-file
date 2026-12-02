#!/bin/sh
set -eu
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
target="${XDG_DATA_HOME:-$HOME/.local/share}/copy-image-file"
command -v python3 >/dev/null || { echo 'python3 is required for installation.' >&2; exit 1; }
test -f "$source_dir/copy-image-file" || { echo 'Use a Linux release package.' >&2; exit 1; }
mkdir -p "$target"
cp "$source_dir/copy-image-file" "$target/copy-image-file"
chmod 755 "$target/copy-image-file"
cp -R "$source_dir/extension" "$target/"
python3 - "$target" <<'PY'
import base64, hashlib, json, os, pathlib, sys
target = pathlib.Path(sys.argv[1]).resolve()
key = json.loads((target / 'extension/manifest.json').read_text())['key']
extension_id = ''.join(chr(97 + int(c, 16)) for c in hashlib.sha256(base64.b64decode(key)).hexdigest()[:32])
manifest = dict(name='ink.pachi.copy_image_file', description='Copy image files to the clipboard', path=str(target / 'copy-image-file'), type='stdio', allowed_origins=[f'chrome-extension://{extension_id}/'])
config = pathlib.Path(os.environ.get('XDG_CONFIG_HOME', str(pathlib.Path.home() / '.config')))
for browser in ('google-chrome', 'chromium'):
    folder = config / browser / 'NativeMessagingHosts'
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'ink.pachi.copy_image_file.json').write_text(json.dumps(manifest, indent=2))
print('Load unpacked in chrome://extensions:', target / 'extension')
print('Extension ID:', extension_id)
PY
echo 'Install wl-clipboard for Wayland or xclip for X11. Linux support is experimental.'
