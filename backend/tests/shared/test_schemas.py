import pytest
from pydantic import StrictInt
from sqlalchemy import text

from app.core.config import Settings
from app.core.database import create_engine, create_session_factory
from app.shared.sanitize import sanitize_text
from app.shared.schemas import BaseSchema, PasswordSchema, PasswordStr


class SampleIn(BaseSchema):
    count: StrictInt
    name: str


class CredIn(PasswordSchema):
    password: PasswordStr


def test_unknown_field_rejected():
    with pytest.raises(Exception) as exc:
        SampleIn.model_validate({"count": 1, "name": "ok", "extra": "x"})
    assert "extra" in str(exc.value).lower()


def test_string_number_rejected_for_strict_int():
    with pytest.raises(Exception):
        SampleIn.model_validate({"count": "37", "name": "ok"})


def test_html_tags_removed():
    assert sanitize_text("<b>hola</b>") == "hola"


def test_control_chars_removed():
    assert sanitize_text("ab\x00cd") == "abcd"


def test_sanitize_text_preserves_ampersand_without_decoding_tags():
    assert sanitize_text("Mac & Cheese") == "Mac & Cheese"
    assert sanitize_text("<b>Mac</b> & Cheese") == "Mac & Cheese"
    assert "<script>" not in sanitize_text("&lt;script&gt;alert(1)&lt;/script&gt;")


@pytest.mark.parametrize(
    "url",
    [
        "http://example.com/img.png",
        "https://cdn.example.com/img.jpg?w=800&q=80",
    ],
)
def test_validate_http_url_accepts_http_and_https_preserving_query_params(url):
    from app.shared.sanitize import validate_http_url

    assert validate_http_url(url) == url


@pytest.mark.parametrize(
    "bad_url",
    [
        "",
        "   ",
        "javascript:alert(1)",
        "data:image/svg+xml,<svg/>",
        "ftp://example.com/a.jpg",
        "/relative/img.png",
        "https://example.com/a b.png",
        "https://example.com/a\x00b.png",
        "https://",
        "https://example.com/" + "a" * 500,
    ],
)
def test_validate_http_url_rejects_unsafe_or_malformed_urls(bad_url):
    from app.shared.sanitize import validate_http_url

    with pytest.raises(ValueError):
        validate_http_url(bad_url)


def test_password_preserves_spaces():
    m = CredIn.model_validate({"password": "  clave  "})
    assert m.password == "  clave  "


def test_password_too_long_by_bytes_rejected():
    # 73 ascii bytes
    with pytest.raises(Exception):
        CredIn.model_validate({"password": "a" * 73})


@pytest.mark.parametrize("short_password", ["😀😀", "áéíó", "ñ" * 7])
def test_password_shorter_than_8_characters_rejected_even_if_8_or_more_bytes(short_password):
    assert len(short_password.encode("utf-8")) >= 8
    assert len(short_password) < 8
    with pytest.raises(Exception):
        CredIn.model_validate({"password": short_password})


@pytest.mark.parametrize("valid_password", ["áéíóúñü!", "😀" * 8])
def test_password_with_8_multibyte_characters_within_72_bytes_accepted(valid_password):
    assert len(valid_password) == 8
    assert len(valid_password.encode("utf-8")) <= 72
    parsed = CredIn.model_validate({"password": valid_password})
    assert parsed.password == valid_password


def test_password_multibyte_over_72_bytes_rejected():
    too_long = "😀" * 19
    assert len(too_long.encode("utf-8")) == 76
    with pytest.raises(Exception):
        CredIn.model_validate({"password": too_long})


@pytest.mark.asyncio
async def test_sql_value_stored_literally():
    settings = Settings()
    engine = create_engine(settings.TEST_DATABASE_URL)
    session_factory = create_session_factory(engine)
    payload = "Robert'); DROP TABLE usuarios;--"
    try:
        async with session_factory() as session:
            await session.execute(text("CREATE TEMP TABLE IF NOT EXISTS tmp_sanitize (val text)"))
            await session.execute(text("INSERT INTO tmp_sanitize (val) VALUES (:val)"), {"val": payload})
            result = await session.execute(text("SELECT val FROM tmp_sanitize LIMIT 1"))
            assert result.scalar_one() == payload
            await session.rollback()
    finally:
        await engine.dispose()
