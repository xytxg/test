import json
import plistlib
import struct
import sys
from pathlib import Path
from zipfile import ZipFile


ipa = Path(sys.argv[1])
source_resources = Path(sys.argv[2])
app = 'Payload/STV.app/'
plugin_files = {
    'THLRedGuo.idjplugin': 'com.xytxg.thlredguo.web',
    'jm18comic.idjplugin': 'com.idj.bundled.jm18comic',
    'komikindo.idjplugin': 'com.idj.bundled.komikindo',
    'manga18fx.idjplugin': 'com.idj.bundled.manga18fx',
}

with ZipFile(ipa) as package:
    assert package.testzip() is None, 'Invalid ZIP entry'
    info = plistlib.loads(package.read(app + 'Info.plist'))
    assert info['CFBundleIdentifier'] == 'com.xylyra.iduanju'
    assert info['CFBundleShortVersionString'] == '1.0.8'
    assert info['CFBundleVersion'] == '16'
    assert info['CFBundleSupportedPlatforms'] == ['iPhoneOS']
    assert info['MinimumOSVersion'] == '16.0'
    names = set(package.namelist())
    assert not any(n.startswith(app + '_CodeSignature/') for n in names)
    assert app + 'embedded.mobileprovision' not in names
    with package.open(app + info['CFBundleExecutable']) as executable:
        magic, cpu, _, _, commands, command_size, _, _ = struct.unpack('<8I', executable.read(32))
        assert magic == 0xFEEDFACF and cpu == 0x0100000C, 'Expected an arm64 executable'
        table = executable.read(command_size)
        offset = 0
        for _ in range(commands):
            command, length = struct.unpack_from('<II', table, offset)
            assert command != 0x1D, 'Expected an unsigned executable'
            assert length >= 8
            offset += length
        assert offset == command_size

    sub_name = 'XYPluginSubscriptions.json'
    sub_data = package.read(app + sub_name)
    assert sub_data == (source_resources / sub_name).read_bytes()
    [subscription] = json.loads(sub_data)
    assert subscription['url'] == 'https://xduo.bbroot.com/idj/duanju.json'
    entries = {p['id']: p for p in subscription['plugins']}
    assert len(entries) == len(subscription['plugins']) == 45
    assert entries['com.idj.bundled.hongguo']['name'] == '多多红果'
    assert entries['com.iduanju.huangguo']['name'] == '黄果短剧'
    for filename, plugin_id in plugin_files.items():
        [path] = [app + prefix + filename for prefix in ('', 'Plugins/') if app + prefix + filename in names]
        bundle = package.read(path)
        assert bundle == (source_resources / filename).read_bytes()
        assert json.loads(bundle)['manifest']['id'] == plugin_id
    assert package.read(app + 'iDuanJu-GPL-3.0.txt') == (source_resources / 'iDuanJu-GPL-3.0.txt').read_bytes()

print('Verified unsigned iOS 1.0.8 build 16, 45 subscription entries, and four bundled plugins.')
