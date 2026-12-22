"""Create the self-contained ZIP from 'npm run build' without including a personal gift."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
page = (root / 'public/offline.html').read_bytes()
if b'globalThis.__noelLinks=false;' not in page or b'<script type="application/json" id="xmas-gift">' in page:
    raise SystemExit('Build a clean static edition first')

with ZipFile(root / 'Noel.zip', 'w') as archive:
    for name, data in [('index.html', page), ('LICENSE', (root / 'LICENSE').read_bytes())]:
        item = ZipInfo(name, date_time=(2026, 12, 1, 0, 0, 0))
        item.external_attr = 0o100644 << 16
        archive.writestr(item, data, compress_type=ZIP_DEFLATED, compresslevel=6)
