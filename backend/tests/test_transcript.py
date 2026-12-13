from decimal import Decimal

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.transcript import TranscriptSegment
from app.models.video import Video


def _add_segments(video_public_id: str) -> None:
    with SessionLocal() as db:
        video = db.scalar(select(Video).where(Video.public_id == video_public_id))
        db.add_all(
            [
                TranscriptSegment(
                    video_id=video.id,
                    start_seconds=Decimal("3.500"),
                    end_seconds=Decimal("5.000"),
                    text="Rama discusses a quiet forest",
                ),
                TranscriptSegment(
                    video_id=video.id,
                    start_seconds=Decimal("8.000"),
                    end_seconds=Decimal("9.250"),
                    text="The ocean is calm",
                ),
            ]
        )
        db.commit()


def test_transcript_is_paginated_and_searchable(client, make_user, make_video):
    user = make_user("transcript@example.com")
    video_id = make_video("transcript@example.com")
    _add_segments(video_id)

    first_page = client.get(
        f"/videos/{video_id}/transcript?limit=1",
        headers=user["headers"],
    )
    assert first_page.status_code == 200
    assert first_page.json()["total"] == 2
    assert len(first_page.json()["items"]) == 1
    assert first_page.json()["items"][0]["start_seconds"] == 3.5

    matches = client.get(
        f"/videos/{video_id}/transcript?q=ocean",
        headers=user["headers"],
    )
    assert matches.status_code == 200
    assert matches.json()["total"] == 1
    assert matches.json()["items"][0]["text"] == "The ocean is calm"


def test_transcript_is_not_visible_to_another_user(client, make_user, make_video):
    owner = make_user("transcript-owner@example.com")
    other = make_user("transcript-other@example.com")
    video_id = make_video(owner["email"])
    _add_segments(video_id)

    response = client.get(f"/videos/{video_id}/transcript", headers=other["headers"])
    assert response.status_code == 404
