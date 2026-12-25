"""Synchronize version files in the working tree. Never commit, tag or push."""

import argparse
import json
from pathlib import Path

from package_release import release_channel


def prepare(version):
    channel = release_channel(version)
    files = {
        Path(name): json.loads(Path(name).read_bytes())
        for name in ("lib/release.json", "package.json", "package-lock.json")
    }
    manifest = files[Path("lib/release.json")]
    old = manifest["version"]
    lock_root = files[Path("package-lock.json")]["packages"][""]
    for record in [*files.values(), lock_root]:
        if record["version"] != old:
            raise ValueError("Resolve conflicting package versions before preparing a release")
        record["version"] = version
    manifest["channel"] = channel
    changes = {
        path: json.dumps(data, indent=2, ensure_ascii=False) + "\n"
        for path, data in files.items()
    }
    for path in (Path("compose.yaml"), Path("compose.media.yaml")):
        text = path.read_text(encoding="utf-8")
        image = f"image: tastedna:{old}\n"
        if text.count(image) != 1:
            raise ValueError(f"Check the TasteDNA image in {path}")
        changes[path] = text.replace(image, f"image: tastedna:{version}\n")
    for path, content in changes.items():
        path.write_text(content, encoding="utf-8")
    print(f"Prepared {version} ({channel}). Review git diff before committing.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version", help="e.g. 5.0.0-rc.2 or 5.0.0")
    prepare(parser.parse_args().version)
