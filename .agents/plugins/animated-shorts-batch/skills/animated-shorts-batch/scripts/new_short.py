#!/usr/bin/env python3
"""Scaffold a new Remotion animated short from remotion/src/videos/_template/.

Usage:
  python3 new_short.py --id CoffeeBugShort --slug coffee_bug --repo /path/to/animated-shorts-colab
"""
import argparse
import json
import re
import shutil
from pathlib import Path


def validate_args(comp_id: str, slug: str) -> None:
    if not re.match(r"^[A-Z][A-Za-z0-9_]*$", comp_id):
        raise SystemExit(f"Invalid --id '{comp_id}': must be PascalCase alphanumeric (e.g. CoffeeBugShort).")
    if comp_id in {"_template", "RemotionRoot"}:
        raise SystemExit(f"Reserved --id '{comp_id}'.")
    if not re.match(r"^[a-z][a-z0-9_]*$", slug):
        raise SystemExit(f"Invalid --slug '{slug}': must be lowercase snake_case (e.g. coffee_bug).")
    if slug in {"_template"}:
        raise SystemExit(f"Reserved --slug '{slug}'.")


def register_root(root_tsx: Path, comp_id: str, slug: str, frames_const: str, fps: int, width: int, height: int) -> bool:
    text = root_tsx.read_text(encoding="utf-8")
    changed = False

    import_line = f'import {{ {comp_id}, {frames_const} }} from "./videos/{slug}/Bridge";'
    if f"./videos/{slug}/Bridge" not in text and f" {comp_id}," not in text:
        lines = text.splitlines(keepends=True)
        insert_idx = 0
        for i, line in enumerate(lines):
            if line.lstrip().startswith("import "):
                insert_idx = i + 1
        lines.insert(insert_idx, import_line + "\n")
        text = "".join(lines)
        changed = True

    if f'id="{comp_id}"' not in text and f"id='{comp_id}'" not in text:
        comp_block = (
            f'      <Composition\n'
            f'        id="{comp_id}"\n'
            f'        component={{{comp_id}}}\n'
            f'        durationInFrames={{{frames_const}}}\n'
            f'        fps={{{fps}}}\n'
            f'        width={{{width}}}\n'
            f'        height={{{height}}}\n'
            f'        defaultProps={{{{ fastMode: false, subtitles: true }}}}\n'
            f'      />\n'
        )
        idx = text.rfind("    </>")
        if idx == -1:
            idx = text.rfind("</>")
        if idx == -1:
            raise SystemExit(f"Could not find closing '</>' in {root_tsx}")
        text = text[:idx] + comp_block + text[idx:]
        changed = True

    if changed:
        root_tsx.write_text(text, encoding="utf-8")
    return changed


def create_video_scaffold(repo: Path, comp_id: str, slug: str, fps: int, frames: int = 180) -> None:
    vid_dir = repo / "videos" / comp_id
    (vid_dir / "audio").mkdir(parents=True, exist_ok=True)
    (vid_dir / "voice").mkdir(parents=True, exist_ok=True)

    shots_path = vid_dir / "shots.json"
    if not shots_path.exists():
        shots_data = {
            "shots": [
                {"id": 1, "a": 0, "b": 60},
                {"id": 2, "a": 60, "b": 120},
                {"id": 3, "a": 120, "b": frames},
            ],
            "xfade": [],
            "planned": [],
        }
        shots_path.write_text(json.dumps(shots_data, indent=2) + "\n", encoding="utf-8")

    script_path = vid_dir / "SCRIPT.md"
    if not script_path.exists():
        script_path.write_text(
            f"# {comp_id} (`{slug}`)\n\n"
            f"- **Format:** Vertical 1080x1920 (2K export 1440x2560), {fps} fps, {frames} frames ({frames / fps:.2f} s).\n"
            f"- **Rules:** Zero readable text on 3D textures/props (pure graphical icons); Vietnamese karaoke subtitles render cleanly on top via Subtitles.tsx from words.json; visual cues land 0-3 frames before trigger words.\n\n"
            f"## Narration (`[VO]`)\n\n"
            f"- **[Shot 1]** [VO] ...\n"
            f"- **[Shot 2]** [VO] ...\n"
            f"- **[Shot 3]** [VO] ...\n",
            encoding="utf-8",
        )


def main() -> None:
    ap = argparse.ArgumentParser(description="Scaffold a new animated short from _template/")
    ap.add_argument("--id", required=True, help="Remotion Composition ID (PascalCase, e.g. CoffeeBugShort)")
    ap.add_argument("--slug", required=True, help="Folder name under remotion/src/videos/ (snake_case, e.g. coffee_bug)")
    ap.add_argument("--repo", default=".", help="Path to animated-shorts-colab repository root")
    ap.add_argument("--fps", type=int, default=30, help="Frame rate (default: 30)")
    ap.add_argument("--width", type=int, default=1080, help="Composition width (default: 1080)")
    ap.add_argument("--height", type=int, default=1920, help="Composition height (default: 1920)")
    ap.add_argument("--force", action="store_true", help="Overwrite existing remotion/src/videos/<slug>/ directory")
    args = ap.parse_args()

    comp_id = args.id.strip()
    slug = args.slug.strip()
    validate_args(comp_id, slug)

    repo = Path(args.repo).resolve()
    remotion_dir = repo / "remotion"
    template_dir = remotion_dir / "src" / "videos" / "_template"
    target_dir = remotion_dir / "src" / "videos" / slug
    root_tsx = remotion_dir / "src" / "Root.tsx"

    if not template_dir.is_dir():
        raise SystemExit(f"Missing template directory: {template_dir}")
    if not root_tsx.is_file():
        raise SystemExit(f"Missing Root.tsx: {root_tsx}")

    frames_const = f"{slug.upper()}_FRAMES"

    if target_dir.exists():
        if args.force:
            shutil.rmtree(target_dir)
            shutil.copytree(template_dir, target_dir)
            cloned = True
        else:
            cloned = False
    else:
        shutil.copytree(template_dir, target_dir)
        cloned = True

    if cloned:
        for p in sorted(target_dir.rglob("*")):
            if p.is_file() and p.suffix in {".ts", ".tsx"}:
                content = p.read_text(encoding="utf-8")
                updated = content.replace("ShortComp", comp_id).replace("SHORT_FRAMES", frames_const)
                if updated != content:
                    p.write_text(updated, encoding="utf-8")

    # Sync videos/<CompId>/voice/words.json -> remotion/src/videos/<slug>/words.json if already generated
    voice_words = repo / "videos" / comp_id / "voice" / "words.json"
    target_words = target_dir / "words.json"
    words_synced = False
    if voice_words.is_file() and target_dir.is_dir():
        shutil.copy2(voice_words, target_words)
        words_synced = True

    # Sync TOTAL in story.ts if videos/<CompId>/shots.json already exists (e.g. generated by batch_voice.py)
    shots_path = repo / "videos" / comp_id / "shots.json"
    default_frames = 180
    if shots_path.is_file():
        try:
            shots_meta = json.loads(shots_path.read_text(encoding="utf-8"))
            total_from_shots = max((int(s["b"]) for s in shots_meta.get("shots", [])), default=180)
            if total_from_shots > 0:
                default_frames = total_from_shots
        except Exception:
            pass

    reg_changed = register_root(root_tsx, comp_id, slug, frames_const, args.fps, args.width, args.height)
    create_video_scaffold(repo, comp_id, slug, args.fps, frames=default_frames)

    print(f"[new_short] id={comp_id} slug={slug} frames_const={frames_const}")
    print(f"  scene dir : {target_dir} ({'created from _template' if cloned else 'kept existing'})")
    print(f"  words.json: {target_words} ({'synced from voice/words.json' if words_synced else 'template placeholder'})")
    print(f"  Root.tsx  : {root_tsx} ({'registered' if reg_changed else 'already registered'})")
    print(f"  assets dir: {repo / 'videos' / comp_id}")


if __name__ == "__main__":
    main()
