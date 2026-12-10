"""WhatsApp media: pure-Python MP4 probing and numpy phash vs imagehash."""

import io
import shutil
import subprocess
import sys

import pytest
from PIL import Image, ImageDraw

from wrapped.whatsapp import media


def _box(box_type: bytes, payload: bytes, size_override=None) -> bytes:
    size = len(payload) + 8 if size_override is None else size_override
    return size.to_bytes(4, "big") + box_type + payload


def _mvhd(version: int, timescale: int, duration: int) -> bytes:
    payload = bytes([version]) + b"\x00\x00\x00"
    if version == 1:
        payload += (0).to_bytes(8, "big") + (0).to_bytes(8, "big")
        payload += timescale.to_bytes(4, "big") + duration.to_bytes(8, "big")
    else:
        payload += (0).to_bytes(4, "big") + (0).to_bytes(4, "big")
        payload += timescale.to_bytes(4, "big") + duration.to_bytes(4, "big")
    return _box(b"mvhd", payload + b"\x00" * 16)


def _trak(handler: bytes) -> bytes:
    hdlr = _box(b"hdlr", b"\x00" * 8 + handler + b"\x00" * 12 + b"synthetic\x00")
    return _box(b"trak", _box(b"mdia", hdlr))


def _mp4(mvhd: bytes, handlers) -> bytes:
    ftyp = _box(b"ftyp", b"isom" + (512).to_bytes(4, "big") + b"isom")
    moov = _box(b"moov", mvhd + b"".join(_trak(h) for h in handlers))
    return ftyp + _box(b"mdat", b"\x00" * 8) + moov


DEFAULT = {"duration": None, "has_audio": False}


@pytest.mark.parametrize(
    "data,expected",
    [
        # mvhd v0: 2500/1000 = 2.5s, video track only
        (_mp4(_mvhd(0, 1000, 2500), [b"vide"]), {"duration": 2.5, "has_audio": False}),
        # mvhd v1: 180000/90000 = 2.0s, audio track
        (_mp4(_mvhd(1, 90000, 180000), [b"soun"]), {"duration": 2.0, "has_audio": True}),
        # second trak is audio
        (_mp4(_mvhd(0, 600, 600), [b"vide", b"soun"]), {"duration": 1.0, "has_audio": True}),
        # longer than GIF limit is still probed faithfully
        (_mp4(_mvhd(0, 1000, 25000), [b"vide"]), {"duration": 25.0, "has_audio": False}),
    ],
)
def test_probe_mp4_bytes_synthetic(data, expected):
    assert media.probe_mp4_bytes(data) == expected


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"not an mp4 at all, just garbage bytes \x00\x01\x02",
        b"\x00\x00\x00\x08ftyp",  # ftyp header only, no moov
        _box(b"ftyp", b"isom"),  # valid box, no moov
        _mp4(_mvhd(0, 1000, 2500), [b"vide"])[:20],  # truncated inside moov
        _mp4(_mvhd(1, 90000, 180000), [b"soun"])[:-4],  # truncated tail of moov
        (4).to_bytes(4, "big") + b"moov" + b"\xff" * 32,  # box smaller than its header
        (9999).to_bytes(4, "big") + b"moov" + b"\x00" * 16,  # declared size beyond data
    ],
)
def test_probe_mp4_bytes_garbage_returns_default(data):
    assert media.probe_mp4_bytes(data) == DEFAULT


def test_probe_mp4_file_and_missing(tmp_path):
    path = tmp_path / "clip.mp4"
    path.write_bytes(_mp4(_mvhd(0, 1000, 3000), [b"vide"]))
    assert media.probe_mp4_file(path) == {"duration": 3.0, "has_audio": False}
    assert media.probe_mp4_file(tmp_path / "missing.mp4") == DEFAULT


def test_probe_many_sequential_without_ffprobe(tmp_path, monkeypatch):
    monkeypatch.setattr(media, "has_ffprobe", lambda: False)

    def _boom(*args, **kwargs):
        raise AssertionError("ThreadPoolExecutor must not be constructed")

    import concurrent.futures

    monkeypatch.setattr(concurrent.futures, "ThreadPoolExecutor", _boom)
    paths = []
    for i in range(3):
        p = tmp_path / f"c{i}.mp4"
        p.write_bytes(_mp4(_mvhd(0, 1000, 1000 * (i + 1)), [b"vide"]))
        paths.append(p)
    infos = media.probe_many(paths)
    assert [info["duration"] for info in infos] == [1.0, 2.0, 3.0]
    assert all(not info["has_audio"] for info in infos)


def test_gif_classification_from_pure_probe():
    short_silent = media.probe_mp4_bytes(_mp4(_mvhd(0, 1000, 2000), [b"vide"]))
    assert media.is_gif(short_silent)
    with_audio = media.probe_mp4_bytes(_mp4(_mvhd(0, 1000, 2000), [b"soun"]))
    assert not media.is_gif(with_audio)


@pytest.mark.skipif(
    shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None,
    reason="ffmpeg/ffprobe not available",
)
@pytest.mark.parametrize("with_audio", [False, True])
def test_pure_and_ffprobe_probers_agree_on_real_mp4(tmp_path, with_audio):
    silent = tmp_path / "silent.mp4"
    cmd = ["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=red:s=128x72:d=1:r=10", "-c:v", "mpeg4"]
    target = silent
    if with_audio:
        target = tmp_path / "with_audio.mp4"
        cmd += ["-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-map", "0:v", "-map", "1:a",
                "-c:a", "aac", "-shortest"]
    cmd.append(str(target))
    subprocess.run(cmd, capture_output=True, check=True, timeout=60)

    pure = media.probe_mp4_file(target)
    via_ffprobe = media.probe(target)  # ffprobe is available in this test
    assert pure["duration"] is not None and via_ffprobe["duration"] is not None
    assert pure["duration"] == pytest.approx(via_ffprobe["duration"], abs=0.25)
    assert pure["has_audio"] == via_ffprobe["has_audio"] == with_audio


# -- phash -------------------------------------------------------------------

def _image_bytes(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def _varied_images():
    import numpy as np

    rng = np.random.default_rng(1234)
    images = []
    for i in range(8):  # noise
        images.append(Image.fromarray(rng.integers(0, 256, (48, 48, 3), dtype=np.uint8)))
    for i in range(8):  # horizontal / vertical / diagonal gradients
        grad_x = np.tile(np.linspace(0, 255, 48), (48, 1))
        grad_y = grad_x.T
        arr = np.stack([(grad_x * (i + 1)) % 256, (grad_y + i * 7) % 256,
                        (grad_x + grad_y) % 256], axis=-1).astype(np.uint8)
        images.append(Image.fromarray(arr))
    for i in range(6):  # constants (tie-heavy for the median cut)
        images.append(Image.new("RGB", (48, 48), ((i * 37) % 256, (i * 91) % 256, 128)))
    for i in range(6):  # shapes
        img = Image.new("RGB", (48, 48), (255, 255, 255))
        draw = ImageDraw.Draw(img)
        draw.rectangle([i, 5, 40, 30], fill=(255, 0, 0))
        draw.ellipse([5, 10 * i % 30, 43, 44], fill=(0, 0, 255))
        draw.line([0, 48, 48, 0], fill=(0, 200, 0), width=3)
        images.append(img)
    for i in range(4):  # checkerboards
        block = 4 * (i + 1)
        yy, xx = np.mgrid[0:48, 0:48]
        arr = (((xx // block) + (yy // block)) % 2 * 255).astype(np.uint8)
        images.append(Image.fromarray(np.stack([arr] * 3, axis=-1)))
    for i in range(4):  # sine patterns
        yy, xx = np.mgrid[0:48, 0:48]
        arr = (128 + 100 * np.sin(xx / (4 + i)) * np.cos(yy / 6)).astype(np.uint8)
        images.append(Image.fromarray(np.stack([arr] * 3, axis=-1)))
    return images  # 36 images


def _expected_phash(img: Image.Image):
    import imagehash

    rgba = img.convert("RGBA")
    bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
    return imagehash.phash(Image.alpha_composite(bg, rgba).convert("RGB"))


def test_phash_bit_identical_to_imagehash():
    imagehash = pytest.importorskip("imagehash")
    pytest.importorskip("scipy")
    images = _varied_images()
    assert len(images) >= 30
    for img in images:
        ours = media.image_phash(_image_bytes(img))
        expected = _expected_phash(img)
        assert str(ours) == str(expected)
        assert ours == expected
        assert ours - expected == 0
        assert len(ours) == 64


def test_phash_transparent_over_alpha_composite_path():
    img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rectangle([10, 10, 40, 40], fill=(255, 0, 0, 128))
    draw.ellipse([20, 20, 60, 60], fill=(0, 0, 255, 200))
    buf = io.BytesIO()
    img.save(buf, "WEBP")
    ours = media.image_phash(buf.getvalue())
    imagehash = pytest.importorskip("imagehash")
    pytest.importorskip("scipy")
    reopened = Image.open(io.BytesIO(buf.getvalue()))
    reopened.seek(0)
    rgba = reopened.convert("RGBA")
    bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
    expected = imagehash.phash(Image.alpha_composite(bg, rgba).convert("RGB"))
    assert str(ours) == str(expected)


def test_phash_without_imagehash_or_scipy(monkeypatch):
    monkeypatch.setitem(sys.modules, "imagehash", None)
    monkeypatch.setitem(sys.modules, "scipy", None)
    monkeypatch.setitem(sys.modules, "scipy.fftpack", None)
    img = Image.new("RGB", (32, 32), (10, 120, 200))
    draw = ImageDraw.Draw(img)
    draw.rectangle([4, 4, 20, 20], fill=(255, 255, 0))
    h1 = media.image_phash(_image_bytes(img))
    h2 = media.image_phash(_image_bytes(img))
    assert h1 == h2 and h1 - h2 == 0
    assert hash(h1) == hash(h2)
    assert len(str(h1)) == 16
    assert h1 != "not a hash"
