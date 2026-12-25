import json
import shutil
import unittest
from contextlib import chdir
from pathlib import Path
from tempfile import TemporaryDirectory

from package_release import release_channel, validate_tag
from prepare_release import prepare
from release_request import resolve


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


class ReleaseRequestTests(unittest.TestCase):
    main = "refs/heads/main"
    release = {"version": "6.0.0-rc.2", "channel": "rc"}
    tag = "v6.0.0-rc.2"

    def test_main_requires_an_explicit_first_line(self):
        for message, mode in (
            ("publish: v6.0.0-rc.2\n\nRelease notes", "create"),
            ("Prepare v6.0.0-rc.2", "preview"),
            ("Merge changes\n\npublish: v6.0.0-rc.2", "preview"),
            ("fix: publish: v6.0.0-rc.2", "preview"),
        ):
            with self.subTest(message=message):
                payload = {"head_commit": {"message": message}}
                self.assertEqual(resolve("push", self.main, payload, self.release), (self.tag, mode))

    def test_manual_preview_and_publish(self):
        for value, mode in (("false", "preview"), ("true", "create")):
            event = {"inputs": {"tag": "v6.0.0", "publish": value}}
            stable = {"version": "6.0.0", "channel": "stable"}
            self.assertEqual(resolve("workflow_dispatch", self.main, event, stable), ("v6.0.0", mode))

    def test_new_tag_push_reuses_existing_tag(self):
        result = resolve("push", "refs/tags/" + self.tag, {"created": True}, self.release)
        self.assertEqual(result, (self.tag, "existing"))

    def test_refuse_unrelated_events_changed_tags_and_mismatches(self):
        request = {"inputs": {"tag": self.tag, "publish": "true"}}
        commit = {"head_commit": {"message": "publish: " + self.tag}}
        for event, ref, payload in (
            ("pull_request", self.main, commit),
            ("push", "refs/heads/topic", commit),
            ("workflow_dispatch", "refs/heads/topic", request),
            ("workflow_dispatch", "refs/tags/" + self.tag, request),
            ("push", "refs/tags/" + self.tag, {"created": False}),
            ("push", "refs/tags/" + self.tag, {"created": True, "deleted": True}),
            ("push", self.main, {"head_commit": {"message": "publish: v6.0.0"}}),
            ("workflow_dispatch", self.main, {"inputs": {"tag": self.tag + "\nmode=create"}}),
        ):
            with self.subTest(event=event, ref=ref, payload=payload):
                with self.assertRaises(ValueError):
                    resolve(event, ref, payload, self.release)
