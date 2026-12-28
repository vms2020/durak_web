#!/usr/bin/env python3
"""Download the original Atlasnye playing-card SVGs as individual files.

By default, files are saved into the current directory. No ZIP is created.
Example:
    cd ~/Downloads/durak/2/cards
    python3 ../download_atlas_cards.py

The script skips already-downloaded, valid SVGs, so it can be rerun safely.
"""
from __future__ import annotations

import argparse
import email.utils
import random
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

BASE_URL = "https://commons.wikimedia.org/wiki/Special:Redirect/file/"
USER_AGENT = "DurakAtlasCardDownloader/1.0 (Python urllib; individual SVG asset download)"

SUITS = ("clubs", "diamonds", "hearts", "spades")
RANKS = ("6", "7", "8", "9", "10", "jack", "queen", "king", "ace")

# Wikimedia Commons source filename -> project-friendly local filename.
SOURCES: list[tuple[str, str]] = [
    (f"Atlas deck {rank} of {suit}.svg", f"{rank}_{suit}.svg")
    for rank in RANKS
    for suit in SUITS
]
SOURCES += [
    ("Atlas deck card back green and dark red.svg", "back.svg"),
    ("Atlas deck card back blue and brown.svg", "back_blue_brown.svg"),
]

_last_request_at: float | None = None


def wait_between_requests(min_delay: float) -> None:
    """Keep requests spaced out to reduce the chance of HTTP 429 responses."""
    global _last_request_at
    now = time.monotonic()
    if _last_request_at is not None:
        remaining = min_delay - (now - _last_request_at)
        if remaining > 0:
            time.sleep(remaining)
    _last_request_at = time.monotonic()


def retry_after_seconds(error: urllib.error.HTTPError) -> float | None:
    value = error.headers.get("Retry-After") if error.headers else None
    if not value:
        return None
    try:
        return max(1.0, float(value.strip()))
    except ValueError:
        try:
            when = email.utils.parsedate_to_datetime(value)
            if when.tzinfo is None:
                when = when.replace(tzinfo=timezone.utc)
            return max(1.0, (when - datetime.now(timezone.utc)).total_seconds())
        except (TypeError, ValueError, OverflowError):
            return None


def validate_svg(data: bytes, source_name: str) -> None:
    if not data.lstrip().startswith(b"<"):
        raise ValueError(f"{source_name}: response does not look like XML/SVG")
    root = ET.fromstring(data)
    if root.tag.rsplit("}", 1)[-1].lower() != "svg":
        raise ValueError(f"{source_name}: XML root element is not <svg>")


def fetch_svg(source_name: str, min_delay: float, retries: int) -> bytes:
    encoded_name = urllib.parse.quote(source_name, safe="")
    url = BASE_URL + encoded_name
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "image/svg+xml,application/xml;q=0.9,*/*;q=0.8",
        },
    )

    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        wait_between_requests(min_delay)
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                data = response.read()
            validate_svg(data, source_name)
            return data
        except urllib.error.HTTPError as exc:
            last_error = exc
            if exc.code == 429:
                delay = retry_after_seconds(exc)
                if delay is None:
                    delay = min(300.0, 20.0 * (2 ** (attempt - 1)))
                # Add a little jitter so repeated retries are not synchronized.
                delay += random.uniform(1.0, 4.0)
                print(f"    Wikimedia returned HTTP 429; waiting {delay:.0f}s before retry")
                if attempt < retries:
                    time.sleep(delay)
                    continue
            elif exc.code in (500, 502, 503, 504):
                delay = min(90.0, 5.0 * attempt)
                print(f"    HTTP {exc.code}; waiting {delay:.0f}s before retry")
                if attempt < retries:
                    time.sleep(delay)
                    continue
            else:
                raise RuntimeError(f"HTTP {exc.code} while downloading {source_name}: {exc.reason}") from exc
        except (urllib.error.URLError, TimeoutError, ValueError, ET.ParseError) as exc:
            last_error = exc
            if attempt < retries:
                delay = min(60.0, 5.0 * attempt)
                print(f"    Download/validation error; waiting {delay:.0f}s before retry: {exc}")
                time.sleep(delay)

    raise RuntimeError(f"Could not download {source_name} after {retries} attempts: {last_error}")


def is_valid_svg(path: Path) -> bool:
    if not path.is_file() or path.stat().st_size == 0:
        return False
    try:
        validate_svg(path.read_bytes(), path.name)
        return True
    except (ET.ParseError, ValueError):
        return False


def save_atomically(path: Path, data: bytes) -> None:
    temp_path = path.with_suffix(path.suffix + ".part")
    temp_path.write_bytes(data)
    temp_path.replace(path)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Download the 36 Atlasnye card faces and two card backs as individual SVG files."
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path.cwd(),
        help="directory for individual SVG files (default: current directory)",
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=3.0,
        help="minimum seconds between HTTP requests (default: 3)",
    )
    parser.add_argument(
        "--retries",
        type=int,
        default=8,
        help="maximum attempts per file (default: 8)",
    )
    args = parser.parse_args()

    if args.delay < 0 or args.retries < 1:
        parser.error("--delay must be non-negative and --retries must be at least 1")

    output_dir = args.output_dir.expanduser().resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    downloaded = 0
    skipped = 0
    failures: list[tuple[str, str]] = []

    print(f"Saving individual SVG files to: {output_dir}")
    print("No ZIP archive will be created.\n")

    for index, (source_name, target_name) in enumerate(SOURCES, start=1):
        target_path = output_dir / target_name
        if is_valid_svg(target_path):
            print(f"[{index}/{len(SOURCES)}] SKIP  {target_name} (already downloaded)")
            skipped += 1
            continue

        print(f"[{index}/{len(SOURCES)}] GET   {source_name} -> {target_name}", flush=True)
        try:
            data = fetch_svg(source_name, args.delay, args.retries)
            save_atomically(target_path, data)
            print(f"           Saved {len(data):,} bytes")
            downloaded += 1
        except Exception as exc:  # Continue, so one unavailable file does not block the others.
            print(f"           FAILED: {exc}")
            failures.append((target_name, str(exc)))

    print("\nFinished.")
    print(f"Downloaded: {downloaded}")
    print(f"Already present: {skipped}")
    print(f"Failed: {len(failures)}")
    print(f"Output directory: {output_dir}")

    if failures:
        print("\nFiles still missing (rerun the same command later to retry; valid files will be skipped):")
        for filename, error in failures:
            print(f"  {filename}: {error}")
        return 1

    print(f"\nAll {len(SOURCES) - 2} card faces and {len(SOURCES) - 36} card backs are saved as individual SVG files.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())


