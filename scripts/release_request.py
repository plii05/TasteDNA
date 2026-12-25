"""Resolve the requested tag before packaging. Only validated data becomes job output."""

import json
import os
from pathlib import Path

from package_release import validate_tag


def resolve(event, ref, payload, release):
    if event == "workflow_dispatch":
        if ref != "refs/heads/main":
            raise ValueError("Select main to run a release")
        inputs = payload["inputs"]
        tag = inputs["tag"]
        mode = "create" if inputs.get("publish") == "true" else "preview"
    elif event == "push" and not payload.get("deleted"):
        if ref == "refs/heads/main":
            title = (payload.get("head_commit") or {}).get("message", "").partition("\n")[0]
            if title.startswith("publish: v"):
                tag = title.removeprefix("publish: ")
                mode = "create"
            else:
                tag = "v" + release["version"]
                mode = "preview"
        elif ref.startswith("refs/tags/v") and payload.get("created"):
            tag = ref.removeprefix("refs/tags/")
            mode = "existing"
        else:
            raise ValueError("Expected main or a newly pushed version tag")
    else:
        raise ValueError("Not a release event")
    validate_tag(tag, release)
    return tag, mode


if __name__ == "__main__":
    tag, mode = resolve(
        os.environ["GITHUB_EVENT_NAME"],
        os.environ["GITHUB_REF"],
        json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_bytes()),
        json.loads(Path("lib/release.json").read_bytes()),
    )
    print(f"Release request for {tag} ({mode})")
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
        print(f"tag={tag}", file=output)
        print(f"mode={mode}", file=output)
