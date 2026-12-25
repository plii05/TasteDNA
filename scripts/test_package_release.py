import json
import shutil
import unittest
from contextlib import chdir
from pathlib import Path
from tempfile import TemporaryDirectory

from package_release import release_channel, validate_tag
from prepare_release import prepare


class ReleaseTests(unittest.TestCase):
    def test_prepare_and_tag(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "lib").mkdir()
            for name in ("lib/release.json", "package.json", "package-lock.json",
                         "compose.yaml", "compose.media.yaml"):
                shutil.copyfile(name, root / name)
            with chdir(root):
                for version, channel in (("6.0.0-beta.1", "beta"), ("6.0.0-rc.2", "rc"),
                                         ("6.0.0", "stable")):
                    with self.subTest(version=version):
                        prepare(version)
                        release = json.loads(Path("lib/release.json").read_bytes())
                        self.assertEqual(release["channel"], channel)
                        validate_tag("v" + version, release)
                        lock = json.loads(Path("package-lock.json").read_bytes())
                        for data in (lock, lock["packages"][""],
                                     json.loads(Path("package.json").read_bytes())):
                            self.assertEqual(data["version"], version)
                        for name in ("compose.yaml", "compose.media.yaml"):
                            self.assertIn(f"image: tastedna:{version}\n", Path(name).read_text())

    def test_reject_mismatched_or_invalid_tags(self):
        release = {"version": "5.0.0-rc.2", "channel": "rc"}
        for tag in ("v5.0.0", "v5.0.0-rc.1", "5.0.0-rc.2"):
            with self.assertRaises(ValueError):
                validate_tag(tag, release)
        with self.assertRaises(ValueError):
            validate_tag("v5.0.0", {**release, "version": "5.0.0"})
        for version in ("5", "05.0.0", "5.0.0-rc.01", "5.0.0-a/b", "5.0.0-"):
            with self.assertRaises(ValueError):
                release_channel(version)
