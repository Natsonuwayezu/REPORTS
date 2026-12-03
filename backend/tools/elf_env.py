"""Loads KEY=VALUE lines from backend/tools/.env into the environment (only for keys not already set).
Accepts the old name SYNC_API_KEY as ELF_SYNC_KEY. Never prints a value."""
import os
_p = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
if os.path.exists(_p):
    for _l in open(_p, encoding="utf-8-sig"):
        _l = _l.strip()
        if not _l or _l.startswith("#") or "=" not in _l:
            continue
        _k, _v = _l.split("=", 1)
        _k = _k.strip(); _v = _v.strip().strip('"').strip("'")
        if _k == "SYNC_API_KEY":
            _k = "ELF_SYNC_KEY"
        if _k and _v and _k not in os.environ:
            os.environ[_k] = _v
