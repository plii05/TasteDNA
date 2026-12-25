"""Package the exact build tested by CI, without running a second frontend build."""

import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def release_channel(version):
    # Docker image tags in compose.yaml cannot carry SemVer +build metadata.
    number = r"(?:0|[1-9][0-9]*)"
    match = re.fullmatch(
        rf"{number}\.{number}\.{number}(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?", version
    )
    if not match or len(version) > 128:
        raise ValueError(f"Invalid release version {version!r}")
    pre = match[1]
    if pre and any(re.fullmatch(r"0[0-9]+", part) for part in pre.split(".")):
        raise ValueError("Numeric pre-release identifiers cannot have leading zeros")
    return pre.split(".")[0] if pre else "stable"


def validate_tag(tag, release):
    if tag != "v" + release["version"]:
        raise ValueError(f"Tag {tag!r} does not match lib/release.json")
    if release["channel"] != release_channel(release["version"]):
        raise ValueError(f"Release channel does not match {tag}")


def verify_build(build, release):
    report = json.loads((build / "dist/checks.json").read_bytes())
    if any(report.get(key) != value for key, value in release.items()):
        raise ValueError("Build metadata does not match lib/release.json")
    if sha256(build / "offline/TasteDNA.html") != report["offlineSHA256"]:
        raise ValueError("Offline HTML checksum mismatch")

    out = build / "out"
    if (out / "index.html").read_bytes() != (out / "offline-shell.html").read_bytes():
        raise ValueError("Static entry point differs from the tested offline shell")
    if (out / "taste-sw.js").read_bytes() != Path("public/taste-sw.js").read_bytes():
        raise ValueError("Service worker differs from the tagged source")
    inventory = json.loads((out / "offline-list.json").read_bytes())
    digest = hashlib.sha256()
    size = 0
    for name in inventory["files"]:
        path = out / name.lstrip("/")
        if not name.startswith("/") or not path.resolve().is_relative_to(out.resolve()):
            raise ValueError(f"Invalid static asset path {name!r}")
        data = path.read_bytes()
        digest.update(name.encode())
        digest.update(data)
        size += len(data)
    if not (
        len(inventory["files"]) == report["pwaFiles"]
        and size == inventory["bytes"] == report["pwaBytes"]
        and digest.hexdigest()[:20] == inventory["version"] == report["pwaVersion"]
    ):
        raise ValueError("Static files do not match the tested build")


def package(tag, build, output):
    release = json.loads(Path("lib/release.json").read_bytes())
    validate_tag(tag, release)
    verify_build(build, release)
    prefix = f"TasteDNA-{release['version']}"
    output.mkdir()
    checks = output / "checks.json"
    checks.write_bytes((build / "dist/checks.json").read_bytes())
    with ZipFile(output / f"{prefix}-offline.zip", "x", ZIP_DEFLATED) as archive:
        archive.write(build / "offline/TasteDNA.html", "TasteDNA.html")
        archive.write(checks, "checks.json")
        archive.write("CHANGELOG.md")
        archive.write("SECURITY.md")
    out = build / "out"
    with ZipFile(output / f"{prefix}-static.zip", "x", ZIP_DEFLATED) as archive:
        for path in sorted(out.rglob("*")):
            if path.is_file() and path != out / ".nojekyll":
                archive.write(path, path.relative_to(out))
        archive.writestr(".nojekyll", b"")
    subprocess.run(
        [
            "git", "archive", "--format=zip", f"--prefix={prefix}/",
            "-o", output / f"{prefix}-source.zip", "HEAD",
        ],
        check=True,
    )
    archives = sorted(output.glob("*.zip"))
    for path in archives:
        with ZipFile(path) as archive:
            if archive.testzip() is not None:
                raise ValueError(f"Corrupt archive {path.name}")
    (output / "SHA256SUMS").write_text(
        "".join(f"{sha256(path)}  {path.name}\n" for path in [*archives, checks]),
        encoding="utf-8",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tag")
    parser.add_argument("build", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    package(args.tag, args.build, args.output)
