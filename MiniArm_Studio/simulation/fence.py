"""Use the identical compiled geometry kernel in both offline replays."""
import base64
from pathlib import Path

import numpy as np
import wasmtime

_source = Path(__file__).resolve().parents[1] / 'console' / 'fence-wasm.js'
_binary = base64.b64decode(_source.read_text(encoding='ascii').split('"')[1], validate=True)
_store = wasmtime.Store()
_module = wasmtime.Module(_store.engine, _binary)
_check = wasmtime.Instance(_store, _module, []).exports(_store)['checkPath']
_messages = ('', 'floor clearance', 'self collision', 'invalid posture')


def require_path(start, end, *, v4=False, line=None):
    if not np.isfinite(start).all() or not np.isfinite(end).all():
        raise ValueError('fence: invalid posture')
    code = _check(_store, int(v4), *map(float, start), *map(float, end))
    if code:
        location = f'line {line}: ' if line is not None else ''
        raise ValueError(f'{location}fence: {_messages[code]}')
