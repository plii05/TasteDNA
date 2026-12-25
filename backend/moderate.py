"""Self-hosted operator-only review queue. No moderation endpoint is exposed."""
import argparse
import json

from .community import execute, first, rows


def queue(conn):
    flags = rows(conn, """SELECT id,kind,reason,target,changed FROM community_flags
                        WHERE decision IS NULL ORDER BY changed,id LIMIT 100""")
    for flag in flags:
        query = {
            "profile": "SELECT alias,bio FROM community_people WHERE handle=:key",
            "room": "SELECT title,theme,picks FROM community_rooms WHERE id=:key",
            "note": "SELECT body FROM community_notes WHERE id=:key",
        }[flag["kind"]]
        flag["current"] = first(conn, query, key=flag["target"])
    return flags


def decide(conn, flag_id, decision):
    flag = first(conn, """SELECT kind,target FROM community_flags
        WHERE id=:id AND decision IS NULL""", id=flag_id)
    if not flag:
        raise ValueError("No open report with this ID")
    if decision == "uphold":
        query = {
            "profile": """UPDATE community_people SET visible=FALSE,suspended=TRUE,
                          traits=NULL,revision=revision+1 WHERE handle=:key""",
            "room": "DELETE FROM community_rooms WHERE id=:key",
            "note": "DELETE FROM community_notes WHERE id=:key",
        }[flag["kind"]]
        execute(conn, query, key=flag["target"])
    elif decision != "dismiss":
        raise ValueError("Unknown decision")
    execute(conn, "UPDATE community_flags SET decision=:decision WHERE id=:id",
            decision=decision, id=flag_id)


def main():
    from .db import make_engine

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["list", "dismiss", "uphold"])
    parser.add_argument("report_id", nargs="?")
    args = parser.parse_args()
    with make_engine().begin() as conn:
        execute(conn, "SELECT pg_advisory_xact_lock(804021148)")
        if args.command == "list":
            print(json.dumps(queue(conn), ensure_ascii=False, indent=2))
        elif args.report_id:
            decide(conn, args.report_id, args.command)
        else:
            parser.error("report_id required")


if __name__ == "__main__":
    main()
