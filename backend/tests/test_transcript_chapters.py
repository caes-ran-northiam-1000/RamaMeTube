from decimal import Decimal

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.transcript import TranscriptSegment
from app.models.video import Video


def test_suggested_chapters_follow_long_pauses_and_keep_private_scope(client, make_user, make_video):
    user = make_user("chapters@example.com")
    video_id = make_video("chapters@example.com", title="A long journey")

    with SessionLocal() as db:
        video = db.scalar(select(Video).where(Video.public_id == video_id))
        db.add_all([
            TranscriptSegment(video_id=video.id, language="en", start_seconds=Decimal("0"), end_seconds=Decimal("12"), text="We begin the journey"),
            TranscriptSegment(video_id=video.id, language="en", start_seconds=Decimal("100"), end_seconds=Decimal("112"), text="Now we explore the forest"),
            TranscriptSegment(video_id=video.id, language="en", start_seconds=Decimal("130"), end_seconds=Decimal("140"), text="A short continuation"),
            TranscriptSegment(video_id=video.id, language="en", start_seconds=Decimal("540"), end_seconds=Decimal("552"), text="Finally we reach the coast"),
        ])
        db.commit()

    response = client.get(f"/videos/{video_id}/chapters", headers=user["headers"])
    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert [chapter["start_seconds"] for chapter in items] == [0.0, 100.0, 540.0]
    assert items[1]["reason"] == "pause"
    assert items[2]["reason"] == "pause"

    other = make_user("chapters-other@example.com")
    assert client.get(f"/videos/{video_id}/chapters", headers=other["headers"]).status_code == 404


def test_chapter_suggestions_are_empty_without_transcript(client, make_user, make_video):
    user = make_user("no-chapters@example.com")
    video_id = make_video("no-chapters@example.com")
    response = client.get(f"/videos/{video_id}/chapters", headers=user["headers"])
    assert response.status_code == 200
    assert response.json()["items"] == []
