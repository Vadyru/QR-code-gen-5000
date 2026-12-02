import importlib
import secrets
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient


def key():
    return secrets.token_urlsafe(24)


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("QR_LOCAL_DB", str(tmp_path / "test.sqlite3"))
    local = importlib.reload(importlib.import_module("local"))
    return TestClient(local.app)


def create(client, initial_code=False):
    data = {
        "id": key(), "owner_key": key(), "share_key": key(), "title": "Выставка + 2026",
        "target": "https://example.com/?id=1&id=2&utm_source=old#main",
        "initial_code": initial_code,
    }
    request = client.post("/api/projects", json=data)
    assert request.status_code == 200
    return data, request.json()


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_project_access_and_initial_code_retry(client):
    data, project = create(client, initial_code=True)
    again = client.post("/api/projects", json=data)
    assert again.json() == project
    assert len(project["codes"]) == 1
    assert project["codes"][0]["final_url"] == data["target"]
    assert project["codes"][0]["utm"] == {}
    path = "/api/projects/" + project["id"]
    guest = auth(data["share_key"])
    assert client.get(path).status_code == 404
    assert client.get(path, headers=guest).json()["role"] == "viewer"
    assert client.patch(path, json={"target": "https://example.org"}, headers=guest).status_code == 403
    assert client.get(path + "/stats", headers=guest).status_code == 403
    assert client.post("/api/projects", json={**data, "title": "Other"}).status_code == 409


def test_batch_redirect_changes_and_stats(client):
    data, project = create(client)
    owner = auth(data["owner_key"])
    path = "/api/projects/" + project["id"]
    body = {"id": key(), "codes": [
        {"name": "Плакат", "location": "Вход | 1", "creative": "Макет А'", "placement": "Стойка"},
        {"name": "Плакат", "location": "Вход 2", "placement": "Плакат"},
    ]}
    first = client.post(path + "/codes", headers=owner, json=body)
    repeated = client.post(path + "/codes", headers=owner, json=body)
    assert first.status_code == repeated.status_code == 200
    codes = first.json()["codes"]
    assert repeated.json()["codes"] == codes and len(codes) == 2
    assert codes[0]["code"] != codes[1]["code"]

    link = "/r/" + codes[0]["code"]
    before = client.get(link, follow_redirects=False)
    assert before.status_code == 302 and before.headers["cache-control"] == "no-store"
    final = urlsplit(before.headers["location"])
    assert final.fragment == "main"
    assert parse_qs(final.query) == {
        "id": ["1", "2"], "utm_source": ["qr"], "utm_medium": ["offline"],
        "utm_campaign": [data["title"]],
        "utm_content": ["location=Вход %7C 1|creative=Макет А'|placement=Стойка"],
    }
    updated = client.patch(path, headers=owner, json={"target": "https://example.org/new"}).json()
    assert updated["codes"][0]["redirect_url"] == codes[0]["redirect_url"]
    assert client.get(link, follow_redirects=False).headers["location"].startswith("https://example.org/new?")
    code_path = path + "/codes/" + codes[0]["code"]
    assert client.patch(code_path, headers=owner, json={"target": "https://example.net/individual"}).status_code == 200
    assert client.get(link, follow_redirects=False).headers["location"].startswith("https://example.net/individual?")
    assert client.patch(code_path, headers=owner, json={"target": None}).status_code == 200
    assert client.get(link, follow_redirects=False).headers["location"].startswith("https://example.org/new?")
    stats = client.get(path + "/stats", headers=owner).json()
    assert stats["counts"] == {codes[0]["code"]: 4, codes[1]["code"]: 0}
    assert stats["daily"][stats["today"]] == 4


def test_batch_limit_rolls_back_and_project_survives_reopen(client):
    data, project = create(client, initial_code=True)
    owner = auth(data["owner_key"])
    path = "/api/projects/" + project["id"]
    for _ in range(3):
        assert client.post(path + "/codes", headers=owner, json={
            "id": key(), "codes": [{"name": "QR"}] * 25,
        }).status_code == 200
    rejected = client.post(path + "/codes", headers=owner, json={
        "id": key(), "codes": [{"name": "Добавить"}] * 25,
    })
    assert rejected.status_code == 409
    local = importlib.reload(importlib.import_module("local"))
    assert len(TestClient(local.app).get(path, headers=owner).json()["codes"]) == 76


def test_cross_origin_preflight(client):
    response = client.options("/api/projects", headers={"Origin": "http://127.0.0.1:5173"})
    assert response.status_code == 204
    assert response.headers["Access-Control-Allow-Origin"] == "http://127.0.0.1:5173"
    assert client.options("/api/projects", headers={"Origin": "https://example.com"}).status_code == 403
