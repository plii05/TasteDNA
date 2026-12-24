"""Read-only top-ten diagnostics over lists the account chose to log."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.engine import Connection

from .profiles import RevisionConflict

# Fetch all counts and the account revision in a single snapshot. Each list
# contributes at most once per metric, even if both actions occurred at one rank.
# Keep the original server order: the logs do not prove a photo was on-screen.
_COUNTS = text("""
    WITH recent AS (
        SELECT id, revision, image_ids[1:10] AS picks
        FROM recommendation_logs WHERE user_id = :uid
        ORDER BY created_at DESC, id DESC LIMIT 100
    ), slots AS (
        SELECT r.id, p.rank, i.action
        FROM recent r
        LEFT JOIN LATERAL unnest(r.picks) WITH ORDINALITY p(image_id, rank) ON TRUE
        LEFT JOIN interactions i
          ON i.user_id = :uid AND i.recommendation_id = r.id AND i.image_id = p.image_id
        WHERE CAST(:revision AS bigint) IS NULL OR r.revision = :revision
    )
    SELECT u.profile_revision, s.rank,
           count(DISTINCT s.id) AS recorded,
           count(DISTINCT s.id) FILTER (WHERE s.rank IS NOT NULL) AS returned,
           count(DISTINCT s.id) FILTER (WHERE s.action = 'open') AS opened,
           count(DISTINCT s.id) FILTER (WHERE s.action = 'save') AS saved
    FROM users u LEFT JOIN slots s ON TRUE
    WHERE u.id = :uid
    GROUP BY u.profile_revision, ROLLUP(s.rank)
    HAVING grouping(s.rank) = 1 OR s.rank IS NOT NULL
    ORDER BY s.rank NULLS FIRST
""")


def summary(conn: Connection, user_id: UUID, revision: int | None) -> dict:
    """Report nonempty lists and rank-specific denominators; exclude empty results."""
    total, *ranks = conn.execute(_COUNTS, {"uid": user_id, "revision": revision})
    if revision is not None and total.profile_revision != revision:
        raise RevisionConflict
    return {
        "revision": revision,
        "recorded": total.recorded,
        "nonempty": total.returned,
        "opened_lists": total.opened,
        "saved_lists": total.saved,
        "ranks": [
            {
                "rank": row.rank,
                "returned": row.returned,
                "opened": row.opened,
                "saved": row.saved,
            }
            for row in ranks
        ],
    }
