"""PDF engine: renders the HTML files dropped in <root>/in and publishes the result in <root>/out.

Runs in a container without network, with a read-only system and bounded memory. Each
document is rendered in its own process, so one that hangs or exhausts memory is killed
without taking the service down. See src/lib/document-factory/renderer.ts for the other side.
"""
import os
import re
import resource
import signal
import subprocess
import sys
import time
from pathlib import Path

TIMEOUT = 90
MAXIMUM = 1024 * 1024 * 1024
MINIMUM = 256 * 1024 * 1024
RESERVE = 128 * 1024 * 1024
TOO_LARGE = 3  # exit code of render-proposal-pdf.py
STALE = 600
NAME = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.html")
running = True


def stop(*_):
    global running
    running = False


def container_memory():
    """Memory allowed to this container, or None outside one."""
    for path in ("/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"):
        try:
            value = int(Path(path).read_text())
            return value if value < 1 << 50 else None
        except (OSError, ValueError):
            pass
    return None


# A document must reach its own limit before the container reaches its own: otherwise the
# kernel picks the victim. The reserve covers this service and the files being exchanged.
MEMORY = max(MINIMUM, min(MAXIMUM, (container_memory() or MAXIMUM + RESERVE) - RESERVE))


def limits():
    resource.setrlimit(resource.RLIMIT_AS, (MEMORY, MEMORY))
    resource.setrlimit(resource.RLIMIT_CPU, (TIMEOUT, TIMEOUT))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def publish(target: Path, content: bytes):
    temporary = target.with_suffix(target.suffix + ".tmp")
    temporary.write_bytes(content)
    temporary.rename(target)


def execute(source: Path, partial: Path, alive: Path):
    """Runs one document in its own process. Returns the result and its peak memory in MiB."""
    script = Path(__file__).with_name("render-proposal-pdf.py")
    process = subprocess.Popen([sys.executable, str(script), str(source), str(partial)], preexec_fn=limits, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    deadline, timed_out = time.monotonic() + TIMEOUT, False
    while True:
        pid, status, usage = os.wait4(process.pid, os.WNOHANG)
        if pid:
            break
        if not timed_out and time.monotonic() > deadline:
            timed_out = True
            process.kill()
        alive.touch()
        time.sleep(0.1)
    process.returncode = code = os.waitstatus_to_exitcode(status)
    peak = usage.ru_maxrss // 1024
    if code == 0:
        return "ok", peak
    if timed_out or code == -signal.SIGXCPU:
        return "render_timeout", peak
    # TOO_LARGE: refused or out of memory, said by the script. A signal: the text layout
    # libraries abort when an allocation fails, and the kernel kills when the container is full.
    if code == TOO_LARGE or code < 0:
        return "render_too_large", peak
    return "render_failed", peak


def render(source: Path, out: Path):
    partial = out / f"{source.stem}.partial"
    partial.unlink(missing_ok=True)
    peak = 0
    try:
        result, peak = execute(source, partial, out / "alive")
        if result == "ok":
            partial.rename(out / f"{source.stem}.pdf")
    except OSError:
        result = "render_failed"
    if result != "ok":
        # Never a truncated file: what the process had written is deleted, only the reason is published.
        partial.unlink(missing_ok=True)
        publish(out / f"{source.stem}.err", result.encode())
    source.unlink(missing_ok=True)
    print(f"{source.stem} {result} peak={peak}MiB limit={MEMORY >> 20}MiB", flush=True)


def main(root: Path):
    inbox, out = root / "in", root / "out"
    for directory in (inbox, out):
        directory.mkdir(mode=0o700, exist_ok=True)
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    while running:
        (out / "alive").touch()
        for entry in sorted(inbox.iterdir(), key=lambda path: path.name):
            if entry.is_file() and not entry.is_symlink() and NAME.fullmatch(entry.name):
                render(entry, out)
                (out / "alive").touch()
        # Texts left behind by a worker that died must not stay in clear on the disk.
        for directory in (inbox, out):
            for entry in directory.iterdir():
                try:
                    if entry.name != "alive" and time.time() - entry.lstat().st_mtime > STALE:
                        entry.unlink()
                except FileNotFoundError:
                    pass
        time.sleep(0.2)


if __name__ == "__main__":
    os.umask(0o077)
    main(Path(sys.argv[1]))
