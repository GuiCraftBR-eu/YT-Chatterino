"""Check that Mozilla's signed XPI matches the reviewed browser extension and update feed."""
import hashlib
import json
from pathlib import Path
import zipfile

root = Path(__file__).resolve().parents[1]
release_version = '2.6.2'
extension_version = '2.6.2'
xpi = root / 'firefox-release' / f'YT-Chatterino-Firefox-{release_version}.xpi'
extension = root / 'browser-extension'
data = xpi.read_bytes()
feed = json.loads((root / 'firefox-release' / f'updates-{release_version}.json').read_text(encoding='utf8'))
entry = feed['addons']['vod-sync@yt-chatterino.local']['updates'][0]
assert entry == {'version': extension_version,
                 'update_link': f'https://github.com/GuiCraftBR-eu/YT-Chatterino/releases/download/v{release_version}/YT-Chatterino-Firefox-{release_version}.xpi',
                 'update_hash': 'sha256:' + hashlib.sha256(data).hexdigest()}
active_feed = json.loads((extension / 'updates.json').read_text(encoding='utf8'))
active = active_feed['addons']['vod-sync@yt-chatterino.local']['updates'][0]
if active['version'] == extension_version:
    assert active == entry
else:
    # During release checks the public feed remains on the previous signed
    # version until the new release and its XPI are actually available.
    assert tuple(map(int, active['version'].split('.'))) < tuple(map(int, extension_version.split('.')))
    previous_version = '.'.join(active['version'].split('.')[:3])
    previous_xpi = root / 'firefox-release' / f'YT-Chatterino-Firefox-{previous_version}.xpi'
    assert active['update_link'] == f'https://github.com/GuiCraftBR-eu/YT-Chatterino/releases/download/v{previous_version}/YT-Chatterino-Firefox-{previous_version}.xpi'
    assert active['update_hash'] == 'sha256:' + hashlib.sha256(previous_xpi.read_bytes()).hexdigest()
with zipfile.ZipFile(xpi) as archive:
    assert archive.testzip() is None
    names = set(archive.namelist())
    assert 'META-INF/mozilla.rsa' in names and 'META-INF/mozilla.sf' in names
    for path in extension.iterdir():
        if not path.is_file() or path.name == 'updates.json':
            continue  # The update feed lives outside the signed package.
        assert path.name in names, path.name
        if path.name == 'manifest.json':
            manifest = json.loads(archive.read(path.name))
            assert manifest == json.loads(path.read_text(encoding='utf8'))
            assert manifest['version'] == extension_version
        else:
            assert archive.read(path.name) == path.read_bytes(), path.name
    assert {name for name in names if not name.startswith('META-INF/')} == {
        path.name for path in extension.iterdir() if path.is_file()}
print(f'Firefox extension {extension_version} for release {release_version}: signed package and update feed verified.')
