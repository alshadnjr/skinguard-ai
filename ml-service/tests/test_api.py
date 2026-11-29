import io
import os
import pytest
from fastapi.testclient import TestClient
from PIL import Image

# Set test environment
os.environ["ML_API_KEY"] = "test_secret_key"
os.environ["ALLOWED_ORIGIN"] = "http://localhost:5050"

from app.main import app, MAX_FILE_SIZE

client = TestClient(app)
API_KEY = "test_secret_key"


def create_test_image(format="JPEG", size=(100, 100), color=(13, 148, 136)):
    buf = io.BytesIO()
    img = Image.new("RGB", size, color=color)
    img.save(buf, format=format)
    return buf.getvalue()


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    data = res.json()
    assert "status" in data
    assert "model_loaded" in data
    assert "classes" in data
    assert len(data["classes"]) == 7


def test_predict_missing_api_key():
    img_bytes = create_test_image()
    res = client.post(
        "/predict",
        files={"image": ("lesion.jpg", img_bytes, "image/jpeg")}
    )
    assert res.status_code == 401
    assert "Unauthorized" in res.json()["detail"]


def test_predict_invalid_api_key():
    img_bytes = create_test_image()
    res = client.post(
        "/predict",
        headers={"x-api-key": "wrong_key"},
        files={"image": ("lesion.jpg", img_bytes, "image/jpeg")}
    )
    assert res.status_code == 401


def test_predict_non_image_file():
    fake_bytes = b"This is a text file renamed to fake.jpg"
    res = client.post(
        "/predict",
        headers={"x-api-key": API_KEY},
        files={"image": ("fake.jpg", fake_bytes, "image/jpeg")}
    )
    # Fast signature check rejects fake files with 400 Bad Request
    assert res.status_code == 400
    assert "Invalid image format" in res.json()["detail"]


def test_predict_oversized_file():
    # 10.5 MB buffer
    oversized = b"\xff\xd8\xff" + b"0" * (MAX_FILE_SIZE + 1024)
    res = client.post(
        "/predict",
        headers={"x-api-key": API_KEY},
        files={"image": ("giant.jpg", oversized, "image/jpeg")}
    )
    assert res.status_code == 400
    assert "exceeds maximum allowed size" in res.json()["detail"]


def test_predict_when_model_not_loaded(monkeypatch):
    import app.main as app_module
    monkeypatch.setattr(app_module, "model", None)

    valid_bytes = create_test_image()
    res = client.post(
        "/predict",
        headers={"x-api-key": API_KEY},
        files={"image": ("lesion.jpg", valid_bytes, "image/jpeg")}
    )
    assert res.status_code == 503
    assert "Model not loaded" in res.json()["detail"]


def test_predict_success_with_valid_image():
    valid_bytes = create_test_image(format="JPEG", size=(224, 224))
    res = client.post(
        "/predict",
        headers={"x-api-key": API_KEY},
        files={"image": ("lesion.jpg", valid_bytes, "image/jpeg")}
    )
    assert res.status_code == 200
    data = res.json()
    assert "label" in data
    assert "confidence" in data
    assert "probabilities" in data
    assert "uncertainty" in data
    assert "gradcam_image_base64" in data
    assert len(data["probabilities"]) == 7
    assert data["gradcam_image_base64"].startswith("data:image/jpeg;base64,")


