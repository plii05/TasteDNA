"""Bounded studio documents. No remote URLs, file paths or image bytes in layers."""
import json
from pathlib import Path
from typing import Annotated, Literal, Self, List

from pydantic import BaseModel, ConfigDict, Field, model_validator

LIB = Path(__file__).resolve().parents[1] / "lib"
ASSETS = frozenset(
    item["id"]
    for name in ("art.json", "studioAssets.json")
    for item in json.loads((LIB / name).read_bytes())
)
MAX_BYTES = 4 * 1024 * 1024
Key = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_-]{1,60}$")]
Color = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]
Name = Annotated[str, Field(min_length=1, max_length=80, pattern=r"^[^\x00-\x1f\x7f]+$")]
At = Annotated[int, Field(ge=0, le=8640000000000000)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)

    @model_validator(mode="after")
    def valid_strings(self) -> Self:
        for key in self.model_fields_set:
            item = getattr(self, key)
            if item is None:
                raise ValueError("omit absent fields")
            if isinstance(item, str):
                limit = {"title": 52, "text": 240, "label": 80, "groupName": 80}.get(key)
                if limit and len(item.encode("utf-16-le")) > limit * 2:
                    raise ValueError("text too long")
                if key in ("groupName", "label") and item.strip() != item:
                    raise ValueError("trim names")
        return self


class Rect(Strict):
    key: Key
    locked: bool
    x: float = Field(ge=0)
    y: float = Field(ge=0)
    w: float = Field(ge=24)
    h: float = Field(ge=24)


class Picture(Rect):
    kind: Literal["image"]
    id: Key
    fx: float = Field(ge=0, le=1)
    fy: float = Field(ge=0, le=1)
    zoom: float = Field(ge=1, le=3)


class Note(Rect):
    kind: Literal["text"]
    text: str = Field(max_length=240)
    color: Color
    font: float = Field(ge=12, le=140)
    bold: bool
    serif: bool
    align: Literal["left", "center", "right"]


class Palette(Rect):
    kind: Literal["palette"]


class Canvas(Strict):
    title: str = Field(max_length=52)
    bg: Color
    paper: Literal["portrait", "landscape", "square"]
    layout: Literal["grid", "collage", "editorial"]
    layers: list[Annotated[Picture | Note | Palette, Field(discriminator="kind")]] = Field(max_length=25)
    swatches: list[Color] | None = Field(None, min_length=5, max_length=5)

    @model_validator(mode="after")
    def check_layers(self) -> Self:
        w, h = {"portrait": (900, 1200), "landscape": (1200, 900), "square": (1080, 1080)}[self.paper]
        ids = [x.id for x in self.layers if isinstance(x, Picture)]
        if (len(set(ids)) != len(ids) or len(ids) > 12 or not ASSETS.issuperset(ids)
                or len({x.key for x in self.layers}) != len(self.layers)
                or sum(isinstance(x, Note) for x in self.layers) > 12
                or sum(isinstance(x, Palette) for x in self.layers) > 1
                or any(x.x+x.w > w+0.001 or x.y+x.h > h+0.001 for x in self.layers)):
            raise ValueError("invalid layers")
        return self


class Version(Strict):
    at: At
    label: Name
    doc: Canvas


class Project(Strict):
    key: Key
    at: At
    doc: Canvas
    versions: list[Version] | None = Field(None, max_length=8)
    group: Key | None = None
    groupName: Name | None = None


class Shelf(Strict):
    active: Key
    list: List[Project] = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def valid_projects(self) -> Self:
        keys = {p.key for p in self.list}
        if (len(keys) != len(self.list) or self.active not in keys
                or any(p.groupName and not p.group for p in self.list)):
            raise ValueError("invalid shelf")
        return self


class Update(Strict):
    expected_revision: int = Field(ge=0, le=2**53-2)
    data: Shelf
