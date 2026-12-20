"""CLI entrypoint to validate and ingest `export/` into PostgreSQL.

Usage:
    uv run python -m app.cli.ingest --export-dir ../export --dry-run --verify-media
    uv run python -m app.cli.ingest --export-dir ../export
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

from app.db.session import dispose_engine, get_sessionmaker
from app.services.ingestion import IngestionError, ingest_export


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m app.cli.ingest",
        description="Validate and idempotently ingest an IBA question-bank export into PostgreSQL.",
    )
    parser.add_argument(
        "--export-dir",
        type=Path,
        default=Path("../export"),
        help="Path to the export directory containing manifest.json (default: ../export)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate manifest hashes, schemas, and referential integrity without writing to DB.",
    )
    parser.add_argument(
        "--verify-media",
        action="store_true",
        help="Verify every referenced media file exists on disk and matches its manifest SHA-256.",
    )
    parser.add_argument(
        "--skip-hashes",
        action="store_true",
        help="Skip SHA-256 verification against manifest.json (useful for local fixtures).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Re-upsert all questions/solutions/tags even when question hash is unchanged.",
    )
    return parser


async def _run(args: argparse.Namespace) -> int:
    export_dir: Path = args.export_dir.resolve()
    try:
        if args.dry_run:
            result = await ingest_export(
                None,
                export_dir,
                dry_run=True,
                verify_hashes=not args.skip_hashes,
                verify_media=args.verify_media,
                force=args.force,
            )
        else:
            async with get_sessionmaker()() as db:
                result = await ingest_export(
                    db,
                    export_dir,
                    dry_run=False,
                    verify_hashes=not args.skip_hashes,
                    verify_media=args.verify_media,
                    force=args.force,
                )
    except IngestionError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    finally:
        if not args.dry_run:
            await dispose_engine()

    summary = {
        "dataset": result.dataset,
        "version": result.version,
        "dry_run": result.dry_run,
        "counts": result.counts,
        "questions_inserted": result.questions_inserted,
        "questions_updated": result.questions_updated,
        "questions_unchanged": result.questions_unchanged,
        "media_verified": result.media_verified,
        "duration_ms": result.duration_ms,
        "import_id": str(result.import_id) if result.import_id else None,
    }
    print(json.dumps(summary, indent=2))
    return 0


def main() -> None:
    parser = _build_parser()
    args = parser.parse_args()
    raise SystemExit(asyncio.run(_run(args)))


if __name__ == "__main__":
    main()
