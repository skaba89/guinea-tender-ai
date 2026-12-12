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
MEMORY = 1024 * 1024 * 1024
STALE = 600
NAME = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.html")
running = True


def stop(*_):
    global running
    running = False


def limits():
    resource.setrlimit(resource.RLIMIT_AS, (MEMORY, MEMORY))
    resource.setrlimit(resource.RLIMIT_CPU, (TIMEOUT, TIMEOUT))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def publish(target: Path, content: bytes):
    temporary = target.with_suffix(target.suffix + ".tmp")
    temporary.write_bytes(content)
    temporary.rename(target)


def render(source: Path, out: Path):
    script = Path(__file__).with_name("render-proposal-pdf.py")
    partial = out / f"{source.stem}.partial"
    partial.unlink(missing_ok=True)
    try:
        subprocess.run([sys.executable, str(script), str(source), str(partial)], check=True, timeout=TIMEOUT, preexec_fn=limits, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        partial.rename(out / f"{source.stem}.pdf")
        result = "ok"
    except subprocess.TimeoutExpired:
        result = "render_timeout"
    except (subprocess.CalledProcessError, OSError):
        result = "render_failed"
    if result != "ok":
        partial.unlink(missing_ok=True)
        publish(out / f"{source.stem}.err", result.encode())
    source.unlink(missing_ok=True)
    print(f"{source.stem} {result}", flush=True)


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
