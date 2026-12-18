"""Minimal, hash-guarded edit of the already-loaded GCP Compose overlay.

No subprocess, environment dump, image change or service restart. The release
orchestrator owns its lock, stopped-worker check and verified snapshot.
"""
import base64
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import uuid

APPROVED_ADMIN = '0x9A055E45b4Ea63A05B5092d78e613F6A881De36E'
OVERLAY = 'opt/ciphex/deploy/gcp/compose.gcp.yaml'


class MaintainerError(RuntimeError):
    pass


def digest(data):
    return hashlib.sha256(data).hexdigest()


def _regular(path):
    for parent in (path, *path.parents):
        if parent.is_symlink():
            raise MaintainerError('Symlinked configuration/recovery path refused.')
    info = path.stat()
    if not stat.S_ISREG(info.st_mode):
        raise MaintainerError('Expected a regular configuration file.')
    return info


def render(before, address=APPROVED_ADMIN):
    if address != APPROVED_ADMIN:
        raise MaintainerError('Only the explicitly approved administrator is supported.')
    try:
        text = before.decode('utf-8')
    except UnicodeError:
        raise MaintainerError('Overlay must be UTF-8.') from None
    if '\t' in text or '\r' in text.replace('\r\n', ''):
        raise MaintainerError('Unsupported overlay indentation or line endings.')
    lines = text.splitlines(keepends=True)
    nl = '\r\n' if '\r\n' in text else '\n'
    if '\r\n' in text and '\n' in text.replace('\r\n', ''):
        raise MaintainerError('Mixed overlay line endings refused.')
    active = lambda line: bool(line.strip()) and not line.lstrip().startswith('#')
    services = [i for i, line in enumerate(lines) if line.rstrip('\r\n') == 'services:']
    if len(services) != 1:
        raise MaintainerError('Expected exactly one literal services mapping.')
    start = services[0] + 1
    end = next((i for i in range(start, len(lines)) if active(lines[i]) and not lines[i].startswith(' ')), len(lines))
    apps = [i for i in range(start, end) if lines[i].rstrip('\r\n') == '  app:']
    if len(apps) != 1:
        raise MaintainerError('Expected exactly one literal app mapping.')
    app = apps[0]
    stop = next((i for i in range(app + 1, end) if active(lines[i]) and not lines[i].startswith('    ')), end)
    keys = []
    for i in range(app + 1, stop):
        line = lines[i]
        if not active(line) or line.startswith('     '):
            continue
        match = re.match(r'^    ([A-Za-z_][A-Za-z0-9_-]*):', line)
        if not match:
            raise MaintainerError('Unsupported app mapping or YAML merge.')
        keys.append((match[1], i))
    if len({key for key, _ in keys}) != len(keys):
        raise MaintainerError('Duplicate app configuration key.')
    environments = [i for key, i in keys if key == 'environment']
    insertion = "      CIPHEX_MAINTAINERS: '" + address + "'" + nl
    if not environments:
        if not lines[app].endswith('\n'):
            lines[app] += nl
        lines[app + 1:app + 1] = ['    environment:' + nl, insertion]
        return ''.join(lines).encode()
    env = environments[0]
    if lines[env].rstrip('\r\n') != '    environment:':
        raise MaintainerError('Environment must be a literal mapping.')
    env_stop = next((i for _, i in keys if i > env), stop)
    env_keys = []
    for i in range(env + 1, env_stop):
        if not active(lines[i]):
            continue
        match = re.match(r'^      ([A-Za-z_][A-Za-z0-9_]*):(?:[ \t]*(.*?))?\r?\n?$', lines[i])
        if not match:
            raise MaintainerError('Unsupported environment mapping.')
        env_keys.append(match[1])
        if match[1] == 'CIPHEX_MAINTAINERS':
            value = (match[2] or '').strip()
            if value not in (address, "'" + address + "'", '"' + address + '"'):
                raise MaintainerError('Existing maintainer configuration conflicts with the approved literal.')
    if len(set(env_keys)) != len(env_keys):
        raise MaintainerError('Duplicate environment key.')
    if 'CIPHEX_MAINTAINERS' in env_keys:
        return before
    if not lines[env].endswith('\n'):
        lines[env] += nl
    lines.insert(env + 1, insertion)
    return ''.join(lines).encode()


@dataclass(frozen=True)
class Plan:
    before: bytes
    after: bytes

    def summary(self):
        return {'schema': 1, 'target': OVERLAY, 'administrator': APPROVED_ADMIN,
                'beforeSha256': digest(self.before), 'afterSha256': digest(self.after),
                'changed': self.before != self.after}


def _replace(path, content, expected):
    info = _regular(path)
    if path.read_bytes() != expected:
        raise MaintainerError('Configuration changed after review; no replacement performed.')
    temp = path.with_name(path.name + '.maintainer-' + uuid.uuid4().hex)
    try:
        fd = os.open(temp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, stat.S_IMODE(info.st_mode))
        with os.fdopen(fd, 'wb') as out:
            out.write(content); out.flush(); os.fsync(out.fileno())
        if hasattr(os, 'chown'):
            os.chown(temp, info.st_uid, info.st_gid)
        if path.read_bytes() != expected:
            raise MaintainerError('Configuration changed during replacement preparation.')
        os.replace(temp, path)
        if hasattr(os, 'O_DIRECTORY'):
            fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
            try: os.fsync(fd)
            finally: os.close(fd)
    finally:
        if temp.exists(): temp.unlink()


class MaintainerConfig:
    def __init__(self, root=Path('/')):
        self.path = Path(root) / OVERLAY

    def plan(self, address=APPROVED_ADMIN):
        _regular(self.path)
        before = self.path.read_bytes()
        return Plan(before, render(before, address))

    def apply(self, plan, undo_path):
        # Caller must hold the release lock and have stopped the worker after
        # verifying a snapshot. Persist the exact undo bytes before any edit.
        if plan.after != render(plan.before):
            raise MaintainerError('Invalid maintainer plan.')
        _regular(self.path)
        current = self.path.read_bytes()
        if current not in (plan.before, plan.after):
            raise MaintainerError('Configuration changed after review.')
        undo_path = Path(undo_path)
        if undo_path.is_symlink() or any(p.is_symlink() for p in undo_path.parents):
            raise MaintainerError('Symlinked recovery path refused.')
        record = {**plan.summary(), 'beforeBase64': base64.b64encode(plan.before).decode('ascii')}
        if undo_path.exists():
            _regular(undo_path)
            if json.loads(undo_path.read_text()) != record:
                raise MaintainerError('Recovery record already belongs to a different change.')
        else:
            fd = os.open(undo_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            with os.fdopen(fd, 'w') as out:
                json.dump(record, out); out.write('\n'); out.flush(); os.fsync(out.fileno())
            if hasattr(os, 'O_DIRECTORY'):
                fd = os.open(undo_path.parent, os.O_RDONLY | os.O_DIRECTORY)
                try: os.fsync(fd)
                finally: os.close(fd)
        if current != plan.after:
            _replace(self.path, plan.after, plan.before)
        return plan.summary()

    def recovery_plan(self, undo_path):
        undo_path = Path(undo_path); _regular(undo_path)
        record = json.loads(undo_path.read_text())
        try:
            before = base64.b64decode(record['beforeBase64'], validate=True)
            plan = Plan(before, render(before))
        except (ValueError, KeyError):
            raise MaintainerError('Invalid maintainer recovery record.') from None
        if {k: record.get(k) for k in plan.summary()} != plan.summary():
            raise MaintainerError('Maintainer recovery hash/identity mismatch.')
        return plan

    def rollback(self, undo_path):
        # Restore only this overlay, never a game snapshot or transaction journal.
        plan = self.recovery_plan(undo_path)
        _regular(self.path)
        current = self.path.read_bytes()
        if current == plan.before:
            return {**plan.summary(), 'restored': True, 'alreadyRestored': True}
        if current != plan.after:
            raise MaintainerError('Overlay changed since release; automatic restore refused.')
        _replace(self.path, plan.before, plan.after)
        return {**plan.summary(), 'restored': True, 'alreadyRestored': False}
