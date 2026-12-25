"""Regenerate the offline fence module with ziglang 0.13.0."""
from pathlib import Path
import base64
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parent
with tempfile.TemporaryDirectory() as directory:
    output = Path(directory) / 'fence.wasm'
    subprocess.run([sys.executable, '-m', 'ziglang', 'build-exe', str(root / 'fence.cpp'),
                    '-target', 'wasm32-freestanding', '-fno-entry', '--export=checkPath',
                    '--export=checkConfigured', '--export=clearance',
                    '-O', 'ReleaseFast', '-fstrip', '-femit-bin=' + str(output)], check=True)
    data = base64.b64encode(output.read_bytes()).decode()
    (root.parent / 'console' / 'fence-wasm.js').write_text(
        'const fenceBytes = "' + data + '";\n', encoding='ascii')
