import io
import os
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

os.environ["ML_API_KEY"] = "test_secret_key"
os.environ["ALLOWED_ORIGIN"] = "http://localhost:5050"

from app.main import app

client = TestClient(app)
API_KEY = "test_secret_key"


def create_synthetic_wound_image(width=200, height=200, radius=40):
    """
    Creates a synthetic wound image:
    Background: Light skin tone (240, 213, 190)
    Wound blob: Red/erythematous circle in center (180, 40, 40)
    """
    img = Image.new("RGB", (width, height), color=(240, 213, 190))
    draw = ImageDraw.Draw(img)
    cx, cy = width // 2, height // 2
    draw.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=(180, 40, 40))

    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def create_blank_image(width=200, height=200):
    img = Image.new("RGB", (width, height), color=(240, 213, 190))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def test_segment_wound_synthetic_blob():
    # Radius = 40 on 200x200 canvas
    # Expected area: pi * 40^2 = 5026.5 pixels -> 12.57% of 40,000 pixels
    img_bytes = create_synthetic_wound_image(200, 200, radius=40)

    res = client.post(
        "/segment-wound?pixels_per_cm=20",
        headers={"x-api-key": API_KEY},
        files={"image": ("wound.jpg", img_bytes, "image/jpeg")}
    )
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert data["image_width"] == 200
    assert data["image_height"] == 200
    assert data["mask_overlay_base64"] is not None
    assert data["mask_overlay_base64"].startswith("data:image/jpeg;base64,")

    # Verify area is within 10% of expected (12.57%)
    expected_pct = 12.57
    assert abs(data["area_pct_of_image"] - expected_pct) <= 2.0

    # With pixels_per_cm = 20, 5026.5 / 400 = 12.57 cm2
    assert data["area_cm2"] is not None
    assert data["measurement_basis"] == "calibrated cm²"
    assert abs(data["area_cm2"] - 12.57) <= 2.0


def test_segment_wound_blank_image():
    # Pure blank image should fail to segment safely
    img_bytes = create_blank_image(200, 200)

    res = client.post(
        "/segment-wound",
        headers={"x-api-key": API_KEY},
        files={"image": ("blank.jpg", img_bytes, "image/jpeg")}
    )
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is False
    assert data["area_pixels"] == 0
    assert data["mask_overlay_base64"] is None
    assert "Could not clearly segment" in data["confidence_note"]


def test_segment_wound_non_image_file():
    fake_bytes = b"This is a text file, not a real image."
    res = client.post(
        "/segment-wound",
        headers={"x-api-key": API_KEY},
        files={"image": ("fake.jpg", fake_bytes, "image/jpeg")}
    )
    assert res.status_code == 400
    assert "Invalid image format" in res.json()["detail"]


def test_segment_wound_missing_api_key():
    img_bytes = create_synthetic_wound_image()
    res = client.post(
        "/segment-wound",
        files={"image": ("wound.jpg", img_bytes, "image/jpeg")}
    )
    assert res.status_code == 401
    assert "Unauthorized" in res.json()["detail"]

