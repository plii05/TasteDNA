import unittest
from copy import deepcopy
from pydantic import ValidationError
from backend.studio import ASSETS, Shelf, Update


class StudioContract(unittest.TestCase):
    def setUp(self):
        pic = dict(key="sky", kind="image", locked=False, id=next(k for k in ASSETS if k.startswith("s47_")),
                   x=0, y=0, w=900, h=1200, fx=0.5, fy=0.2, zoom=1)
        doc = dict(title="云", bg="#88aaee", paper="portrait", layout="grid", layers=[pic])
        self.item = dict(key="p", at=12, doc=doc, group="summer", groupName="夏日",
                         versions=[dict(label="v1", at=9, doc=deepcopy(doc))])
        self.data = dict(active="p", list=[self.item])

    def test_full_history_round_trip(self):
        result = Shelf.model_validate(self.data)
        self.assertEqual(result.model_dump(exclude_none=True), self.data)

    def test_invalid_layer_or_unsolicited_file(self):
        for patch in (dict(id="bogus"), dict(url="unlisted"), dict(zoom=5), dict(w=901),
                      dict(fx=-0.01), dict(fy=float("nan")), dict(locked=0)):
            bad = deepcopy(self.data)
            bad["list"][0]["doc"]["layers"][0].update(patch)
            with self.assertRaises(ValidationError):
                Shelf.model_validate(bad)

    def test_no_duplicate_ids_or_unbounded_revisions(self):
        for patch in (dict(active="missing"), dict(list=[self.item]*2), dict(list=[]),
                      dict(list=[{**self.item, "versions": self.item["versions"]*9}])):
            with self.assertRaises(ValidationError):
                Shelf.model_validate({**self.data, **patch})
        for rev in (True, -1, "2", 2**53):
            with self.assertRaises(ValidationError):
                Update(expected_revision=rev, data=self.data)

    def test_version_content_checked_too(self):
        self.item["versions"][0]["doc"]["title"] = "🌿"*27
        with self.assertRaises(ValidationError):
            Shelf.model_validate(self.data)
