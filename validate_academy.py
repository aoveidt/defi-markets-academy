from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator


def load_json(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def check_schema(data: dict[str, Any], schema_path: Path, label: str) -> list[str]:
    validator = Draft202012Validator(load_json(schema_path))
    return [
        f"[{label}] {'.'.join(str(p) for p in err.path) or '<root>'}: {err.message}"
        for err in sorted(validator.iter_errors(data), key=lambda e: list(e.path))
    ]


def check_prereq_dag(outline: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    prereqs: dict[str, list[str]] = {}

    for module in outline.get("modules", []):
        for concept in module.get("concepts", []):
            cid = concept["id"]
            if cid in prereqs:
                errors.append(f"[dag] Duplicate concept id: '{cid}'")
            prereqs[cid] = concept.get("prereqs", [])

    # Ensure every referenced prereq exists
    for cid, deps in prereqs.items():
        for dep in deps:
            if dep not in prereqs:
                errors.append(f"[dag] Concept '{cid}' references missing prereq '{dep}'")

    # DFS cycle detection (0=unvisited, 1=visiting, 2=done)
    state: dict[str, int] = {cid: 0 for cid in prereqs}

    def dfs(node: str) -> None:
        state[node] = 1
        for dep in prereqs.get(node, []):
            if dep not in state:
                continue
            if state[dep] == 1:
                errors.append(f"[dag] Cycle detected involving '{node}' -> '{dep}'")
            elif state[dep] == 0:
                dfs(dep)
        state[node] = 2

    for cid in prereqs:
        if state[cid] == 0:
            dfs(cid)

    return errors


def check_track_isolation(file_path: Path, data: dict[str, Any], expected_track: str) -> list[str]:
    errors: list[str] = []
    resolved = file_path.resolve()
    parts = resolved.parts

    if "data" not in parts or expected_track not in parts:
        errors.append(f"[isolation] '{file_path}' must reside under data/{expected_track}/")

    doc_track = data.get("track_id")
    if doc_track and doc_track != expected_track:
        errors.append(
            f"[isolation] '{file_path}' declares track_id='{doc_track}', expected '{expected_track}'"
        )
    return errors


def validate_track(
    track_id: str,
    outline_path: Path,
    lessons_dir: Path,
    outline_schema: Path,
    lesson_schema: Path,
) -> list[str]:
    errors: list[str] = []

    outline = load_json(outline_path)
    errors.extend(check_schema(outline, outline_schema, outline_path.name))
    errors.extend(check_track_isolation(outline_path, outline, track_id))
    errors.extend(check_prereq_dag(outline))

    valid_concepts = {
        c["id"]
        for m in outline.get("modules", [])
        for c in m.get("concepts", [])
    }

    for lesson_path in sorted(lessons_dir.glob("*.lesson.json")):
        lesson = load_json(lesson_path)
        errors.extend(check_schema(lesson, lesson_schema, lesson_path.name))
        errors.extend(check_track_isolation(lesson_path, lesson, track_id))

        cid = lesson.get("concept_id")
        if cid not in valid_concepts:
            errors.append(
                f"[lesson] '{lesson_path.name}' concept_id='{cid}' not found in outline"
            )

        review = lesson.get("review", {})
        if review.get("writer_model") == review.get("reviewer_model"):
            errors.append(
                f"[review] '{lesson_path.name}' must use distinct writer and reviewer models"
            )

    return errors


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Usage: python validate_academy.py <track_id>")
        sys.exit(2)

    tid = sys.argv[1]
    base = Path("data") / tid
    errs = validate_track(
        track_id=tid,
        outline_path=base / f"{tid}.shixue.json",
        lessons_dir=base / "lessons",
        outline_schema=Path("schemas/shixue-course.v1.schema.json"),
        lesson_schema=Path("schemas/lesson-bundle.v1.schema.json"),
    )
    if errs:
        print("\n".join(errs))
        sys.exit(1)
    print(f"OK: Track '{tid}' passed schema, DAG, dual-model, and isolation checks.")
