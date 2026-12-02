"""Prepare and upload the anniversary photos from Windows."""

import argparse
import csv
import getpass
import hashlib
import io
import json
import re
import tempfile
import warnings
from datetime import date, timedelta
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

from PIL import Image, ImageCms, ImageOps


BUCKET = "anniversary-365"
TOTAL = 365
MAX_BYTES = 6_000_000
START = date(2026, 12, 8)
FIELDS = ("date", "source", "object", "sha256")
PHOTO_SUFFIXES = {
    ".jpg", ".jpeg", ".png", ".apng", ".mpo", ".webp", ".gif",
    ".tif", ".tiff", ".bmp", ".avif", ".heic", ".heif",
}
# Bump when the frame-selection or conversion settings change.
CACHE_VERSION = b"1"


def file_order(path):
    # Natural filename order puts IMG_2 before IMG_10, even across subfolders.
    name = path.as_posix()
    parts = re.split(r"([0-9]+)", name.casefold())
    return [int(part) if i % 2 else part for i, part in enumerate(parts)], name


def optimize(data, output):
    with warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        with Image.open(io.BytesIO(data)) as original:
            # Keep the primary image or poster when exposed as frame zero
            # (for example MPO and APNG), otherwise use the opening frame.
            original.seek(0)
            original.load()
            save_still(original, output)


def save_still(original, output):
    image = ImageOps.exif_transpose(original)
    transparent = "A" in image.getbands() or "transparency" in image.info
    alpha = image.convert("RGBA").getchannel("A") if transparent else None
    profile = image.info.get("icc_profile")
    if profile:
        # Convert color to sRGB before discarding the embedded profile.
        if image.mode in {"1", "LA", "I", "I;16", "I;16B", "I;16L"}:
            image = image.convert("L")
        elif image.mode not in {"RGB", "L", "CMYK"}:
            image = image.convert("RGB")
        image = ImageCms.profileToProfile(
            image, io.BytesIO(profile), ImageCms.createProfile("sRGB"), outputMode="RGB"
        )
    else:
        image = image.convert("RGB")
    if alpha is not None:
        image.putalpha(alpha)
    image.thumbnail((2400, 2400), Image.Resampling.LANCZOS)
    image.info.clear()
    image.save(output, "WEBP", quality=88, method=6)
    if not 0 < output.stat().st_size <= MAX_BYTES:
        raise ValueError("Prepared image exceeded the upload size limit")


def prepare_photo(source, output, cache):
    data = source.read_bytes()
    key = hashlib.sha256(CACHE_VERSION + b":" + data).hexdigest()
    cached_image = cache / f"{key}.webp"
    cached_hash = cache / f"{key}.sha256"
    try:
        if 0 < cached_image.stat().st_size <= MAX_BYTES:
            encoded = cached_image.read_bytes()
            digest = hashlib.sha256(encoded).hexdigest()
            if 0 < len(encoded) <= MAX_BYTES and cached_hash.read_text() == digest:
                output.write_bytes(encoded)
                return digest, True
    except (FileNotFoundError, UnicodeError):
        pass

    optimize(data, output)
    encoded = output.read_bytes()
    digest = hashlib.sha256(encoded).hexdigest()
    with tempfile.TemporaryDirectory(dir=cache) as temporary:
        image = Path(temporary) / "photo.webp"
        checksum = Path(temporary) / "photo.sha256"
        image.write_bytes(encoded)
        checksum.write_text(digest)
        image.replace(cached_image)
        checksum.replace(cached_hash)
    return digest, False


def prepare(root, ready):
    source = root / "Fotos en iCloud"
    if not source.is_dir():
        raise ValueError(f"Folder missing: {source}")
    if ready.exists():
        raise ValueError(f"Prepared folder already exists: {ready}")
    files = [path for path in source.rglob("*") if path.is_file()]
    photos = sorted(
        (path.relative_to(source) for path in files if path.suffix.lower() in PHOTO_SUFFIXES),
        key=file_order,
    )
    movies = sum(path.suffix.lower() == ".mov" for path in files)
    other = len(files) - len(photos) - movies
    print(f"Found {len(photos)} photo files, {movies} MOV files and {other} other files.")
    if len(photos) != TOTAL:
        raise ValueError(f"Expected exactly {TOTAL} photo files.")

    cache = root / "365-import-cache"
    if cache.resolve() != cache:
        raise ValueError(f"Cache folder cannot redirect to another location: {cache}")
    cache.mkdir(exist_ok=True)
    reused = 0
    # Only publish the finished folder after every source has a manifest row.
    with tempfile.TemporaryDirectory(dir=root) as temporary:
        staging = Path(temporary) / ready.name
        staging.mkdir()
        with (staging / "days.csv").open("w", newline="", encoding="utf-8-sig") as manifest:
            writer = csv.DictWriter(manifest, fieldnames=FIELDS)
            writer.writeheader()
            for day, relative in enumerate(photos, 1):
                name = f"day-{day:03}.webp"
                try:
                    digest, from_cache = prepare_photo(source / relative, staging / name, cache)
                    reused += from_cache
                except Exception as error:
                    raise ValueError(f"Could not prepare {relative}: {error}") from error
                # Prevent Excel from treating original filenames as formulas.
                label = str(relative)
                if label.startswith(("=", "+", "-", "@", "\t", "\r", "\n")):
                    label = "'" + label
                writer.writerow(dict(
                    date=START + timedelta(days=day - 1), source=label, object=name,
                    sha256=digest,
                ))
                if day % 25 == 0 or day == TOTAL:
                    print(f"Prepared {day}/{TOTAL}", flush=True)
        staging.rename(ready)
    size = sum(path.stat().st_size for path in ready.glob("*.webp"))
    print(f"Prepared {TOTAL} photos ({size / 1_000_000:.1f} MB, {reused} reused). Review {ready / 'days.csv'}.")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def storage_error_diagnostic(error, details):
    # Classify known responses without printing any server-provided text.
    codes = (error.headers.get("sb-error-code"), details.get("code"), details.get("error"))
    messages = (
        details.get("message"), details.get("error"),
        details.get("msg"), details.get("hint"),
    )
    message = " ".join(value.casefold() for value in messages if isinstance(value, str))
    if "invalid api key" in message or "UNAUTHORIZED_INVALID_API_KEY" in codes:
        reason = "API key rejected. Check that the key is complete and belongs to this project."
    elif "no api key found" in message or "UNAUTHORIZED_MISSING_API_KEY" in codes:
        reason = "The gateway reported a missing API key."
    elif "authorization header" in message and any(
        word in message for word in ("missing", "required", "no authorization")
    ):
        reason = "The service reported a missing Authorization header."
    elif ("InvalidJWT" in codes or "PGRST301" in codes
          or any(phrase in message for phrase in ("invalid jwt", "jwt malformed", "invalid token", "jwt expired"))):
        reason = "The service rejected the JWT used for the request."
    elif "NoSuchBucket" in codes or "bucket not found" in message:
        reason = "The service could not find or access the bucket."
    elif ("AccessDenied" in codes or "42501" in codes
          or any(phrase in message for phrase in ("permission denied", "row-level security", "access denied"))):
        reason = "The service denied access."
    elif "InvalidRequest" in codes:
        reason = "The service classified the request as invalid."
    else:
        reason = "No recognized error reason was returned."

    request_id = error.headers.get("sb-request-id", "")
    if re.fullmatch(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}", request_id):
        reason += f" Supabase request ID: {request_id}."
    return reason


def upload(ready, url, check_only=False):
    if not re.fullmatch(r"https://[a-z0-9]+\.supabase\.co", url):
        raise ValueError("Use the project's https://…supabase.co URL.")
    with (ready / "days.csv").open(newline="", encoding="utf-8-sig") as manifest:
        rows = list(csv.DictReader(manifest))
    if len(rows) != TOTAL:
        raise ValueError(f"Expected {TOTAL} rows in days.csv.")
    for day, row in enumerate(rows, 1):
        name = f"day-{day:03}.webp"
        path = ready / name
        if (row.get("object") != name
                or row.get("date") != (START + timedelta(days=day - 1)).isoformat()
                or not 0 < path.stat().st_size <= MAX_BYTES
                or row.get("sha256") != hashlib.sha256(path.read_bytes()).hexdigest()):
            raise ValueError(f"Prepared files or dates changed at {name}. Run prepare again.")

    # Fail closed if the terminal cannot hide the key.
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        key = getpass.getpass("Temporary Supabase secret key (hidden): ").strip()
    if not re.fullmatch(r"sb_secret_[A-Za-z0-9_-]+", key):
        raise ValueError("Paste the complete Supabase secret key beginning with sb_secret_.")

    opener = build_opener(NoRedirect)
    if check_only:
        print(f"Storage preflight for {url}. Auth: sb_secret_ via apikey header.", flush=True)

    def request(endpoint, data=None, allow_missing=False):
        headers = {"apikey": key}
        if data is not None:
            headers.update({"Content-Type": "image/webp", "x-upsert": "false"})
        request = Request(url + "/storage/v1/" + endpoint, data, headers)
        try:
            with opener.open(request, timeout=45) as response:
                return response.read()
        except HTTPError as error:
            with error:
                try:
                    details = json.loads(error.read(8192))
                except (ValueError, UnicodeError):
                    details = {}
            if not isinstance(details, dict):
                details = {}
            codes = (details.get("code"), details.get("error"))
            if allow_missing and error.code in (400, 404):
                if any(code in ("not_found", "NoSuchKey", "ObjectNotFound") for code in codes):
                    return None
                if not details.get("code") and str(details.get("statusCode")) == "404":
                    return None
            diagnostic = storage_error_diagnostic(error, details)
            raise ValueError(
                f"Storage {request.get_method()} /{endpoint} returned HTTP {error.code}. {diagnostic}"
            ) from None

    bucket = json.loads(request(f"bucket/{BUCKET}"))
    if bucket.get("id") != BUCKET or bucket.get("public") is not False:
        raise ValueError("The anniversary bucket must be private.")
    print("Verified private Supabase bucket.", flush=True)
    pending = []
    for row in (rows[:1] if check_only else rows):
        name = row["object"]
        existing = request(f"object/authenticated/{BUCKET}/{name}", allow_missing=True)
        if existing is None:
            pending.append(row)
        elif hashlib.sha256(existing).hexdigest() != row["sha256"]:
            raise ValueError(f"Storage already has a different {name}. No files uploaded in this run.")

    if check_only:
        status = "absent" if pending else "already verified"
        print(f"Storage preflight passed. Day 1 is {status}. No files uploaded.")
        return

    print(f"Verified {TOTAL - len(pending)} existing photos. Uploading {len(pending)}.", flush=True)
    for index, row in enumerate(pending, 1):
        name = row["object"]
        data = (ready / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise ValueError(f"{name} changed during import.")
        request(f"object/{BUCKET}/{name}", data)
        uploaded = request(f"object/authenticated/{BUCKET}/{name}")
        if hashlib.sha256(uploaded).hexdigest() != row["sha256"]:
            raise ValueError(f"Storage verification failed for {name}.")
        if index % 25 == 0 or index == len(pending):
            print(f"Uploaded and verified {index}/{len(pending)}", flush=True)
    print(f"All {TOTAL} photos verified in private Supabase Storage.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("prepare", "upload"))
    parser.add_argument("folder", type=Path, help="Path to Chapter-One-365")
    parser.add_argument("--url", help="Supabase project URL for upload")
    parser.add_argument("--check-only", action="store_true", help="Verify Storage access without uploading")
    args = parser.parse_args()
    if args.check_only and args.action != "upload":
        parser.error("--check-only requires the upload action")
    root = args.folder.resolve(strict=True)
    if any((parent / ".git").exists() for parent in (root, *root.parents)):
        parser.error("Keep Chapter-One-365 outside any Git checkout.")
    ready = root / "365-import-ready"
    if args.action == "prepare":
        prepare(root, ready)
    else:
        if not args.url:
            parser.error("upload requires --url")
        upload(ready, args.url.rstrip("/"), check_only=args.check_only)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, getpass.GetPassWarning) as error:
        raise SystemExit(f"Import stopped: {error}") from None
