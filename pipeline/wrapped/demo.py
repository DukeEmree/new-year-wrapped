"""Generate a 100% synthetic demo stats.json and placeholder WebP stickers for instant preview."""

from pathlib import Path

from PIL import Image, ImageDraw

STICKER_PALETTE = [
    ((76, 141, 255, 255), (244, 246, 250, 255)),
    ((37, 211, 102, 255), (10, 12, 17, 255)),
    ((225, 48, 108, 255), (244, 246, 250, 255)),
    ((255, 87, 0, 255), (10, 12, 17, 255)),
    ((139, 123, 255, 255), (244, 246, 250, 255)),
]


def _write_demo_stickers(media_out: Path) -> list[dict]:
    out_dir = media_out / "stickers"
    out_dir.mkdir(parents=True, exist_ok=True)
    counts = [84, 61, 47, 35, 29]
    items = []
    for idx, ((bg, fg), count) in enumerate(zip(STICKER_PALETTE, counts), 1):
        img = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img)
        draw.rounded_rectangle((8, 8, 120, 120), radius=32, fill=bg)
        draw.ellipse((34, 34, 94, 94), fill=fg)
        draw.ellipse((50, 50, 78, 78), fill=bg)
        name = f"top-{idx}.webp"
        img.save(out_dir / name, "WEBP")
        items.append({"path": f"media/stickers/{name}", "count": count})
    return items


def build_demo(media_out: Path, year: int = 2026) -> dict:
    """Return a schema-valid synthetic stats dict and write 5 placeholder sticker WebPs."""
    top_stickers = _write_demo_stickers(media_out)
    wa_hours = [420, 290, 180, 95, 45, 20, 35, 90, 210, 340, 410, 480, 560, 520, 490, 530, 610, 690, 780, 840, 920, 1050, 1180, 890]
    ig_hours = [140, 95, 55, 25, 10, 5, 10, 30, 80, 130, 160, 190, 210, 200, 185, 195, 230, 260, 310, 340, 390, 440, 470, 320]
    rd_hours = [35, 22, 12, 6, 3, 1, 2, 8, 18, 29, 34, 41, 45, 40, 38, 42, 50, 58, 65, 72, 84, 95, 110, 74]
    yt_hours = [95, 65, 38, 18, 8, 4, 12, 34, 75, 110, 135, 160, 180, 175, 165, 185, 210, 245, 290, 330, 370, 420, 460, 280]
    overall_hours = [wa_hours[h] + ig_hours[h] + rd_hours[h] + yt_hours[h] for h in range(24)]

    wa_total = sum(wa_hours)
    wa_me = round(wa_total * 0.53)
    wa_others = wa_total - wa_me
    ig_total = sum(ig_hours)
    ig_me = round(ig_total * 0.48)
    ig_others = ig_total - ig_me

    def split(total: int, ratio: float = 0.52) -> dict:
        me = round(total * ratio)
        return {"total": total, "me": me, "others": total - me}

    wa_totals = {
        "messages": {"total": wa_total, "me": wa_me, "others": wa_others},
        "hours": wa_hours,
        "weekdays": [1450, 1520, 1490, 1580, 1790, 1840, 960],
        "months": [810, 760, 890, 940, 910, 880, 970, 1020, 960, 890, 840, 760],
        "night_messages": sum(wa_hours[:5]),
        "active_days": 342,
        "longest_streak": {"days": 78, "start": f"{year}-03-14", "end": f"{year}-05-30"},
        "initiations": {"total": 620, "me": 335, "others": 285, "me_percent": 54.0},
        "response_seconds": {
            "me": {"count": 2140, "mean": 420, "median": 120},
            "others": {"count": 2080, "mean": 540, "median": 180},
        },
        "top_emojis": [
            {"emoji": "😂", "count": 412},
            {"emoji": "❤️", "count": 289},
            {"emoji": "🔥", "count": 176},
            {"emoji": "👍", "count": 148},
            {"emoji": "😭", "count": 121},
        ],
        "top_words": [
            {"word": "coffee", "count": 184},
            {"word": "tomorrow", "count": 152},
            {"word": "weekend", "count": 131},
            {"word": "dinner", "count": 118},
            {"word": "movie", "count": 96},
        ],
        "media": {
            "sticker": split(480, 0.58),
            "gif": split(95, 0.51),
            "photo": split(620, 0.49),
            "video": split(140, 0.45),
            "voice": split(185, 0.54),
            "audio": split(18, 0.5),
            "document": split(42, 0.6),
            "unknown": split(24, 0.5),
        },
        "deleted": 64,
        "edited": 192,
        "top_stickers": top_stickers,
    }

    return {
        "schema_version": 1,
        "generated_at": f"{year}-12-31T23:59:00+00:00",
        "year": year,
        "whatsapp": {
            "me_configured": True,
            "totals": wa_totals,
            "top_contacts": [
                {"name": "A.", "total": 3420, "me": 1810, "others": 1610},
                {"name": "M.", "total": 2190, "me": 1140, "others": 1050},
                {"name": "S.", "total": 1640, "me": 880, "others": 760},
                {"name": "J.", "total": 1120, "me": 590, "others": 530},
                {"name": "R.", "total": 840, "me": 420, "others": 420},
            ],
            "top_groups": [
                {"name": "Group 1", "total": 1240, "me": 390, "others": 850},
                {"name": "Group 2", "total": 680, "me": 210, "others": 470},
                {"name": "Group 3", "total": 490, "me": 160, "others": 330},
            ],
            "chats": [
                {"name": "A.", "type": "direct", "stats": {k: v for k, v in wa_totals.items() if k != "top_stickers"}},
                {"name": "Group 1", "type": "group", "stats": {
                    **{k: v for k, v in wa_totals.items() if k != "top_stickers"},
                    "messages": {"total": 2410, "me": 760, "others": 1650},
                }},
            ],
            "gifs": {"sent": 48, "received": 47, "gif_of_the_year": None},
            "sticker_collection": {"unique_total": 312, "unique_in_year": 94, "samples": []},
            "voice_notes": {
                "count": 185,
                "total_seconds": 8140.0,
                "average_seconds": 44.0,
                "longest_seconds": 214.0,
                "busiest_week": {"year": year, "week": 42, "count": 19},
            },
        },
        "instagram": {
            "me_configured": True,
            "dms": {
                "totals": {
                    "messages": {"total": ig_total, "me": ig_me, "others": ig_others},
                    "hours": ig_hours,
                    "weekdays": [520, 560, 590, 610, 720, 780, 660],
                    "months": [310, 290, 350, 380, 410, 390, 420, 440, 390, 360, 350, 350],
                    "night_messages": sum(ig_hours[:5]),
                    "active_days": 298,
                    "longest_streak": {"days": 45, "start": f"{year}-06-02", "end": f"{year}-07-16"},
                    "initiations": {"total": 240, "me": 115, "others": 125, "me_percent": 47.9},
                    "response_seconds": {
                        "me": {"count": 820, "mean": 610, "median": 240},
                        "others": {"count": 810, "mean": 720, "median": 300},
                    },
                    "top_emojis": [{"emoji": "😂", "count": 190}, {"emoji": "🔥", "count": 112}],
                    "top_words": [{"word": "reel", "count": 88}, {"word": "watch", "count": 74}],
                },
                "shares": {"reel": split(640, 0.54), "post": split(185, 0.49)},
                "top_reel_contact": {"name": "A.", "count": 198},
                "top_contacts": [
                    {"name": "A.", "total": 1940, "me": 950, "others": 990},
                    {"name": "M.", "total": 1180, "me": 560, "others": 620},
                ],
                "top_groups": [{"name": "Group 1", "total": 420, "me": 150, "others": 270}],
                "chats": [],
            },
            "activity": {
                "liked_posts": 3420,
                "liked_comments": 890,
                "comments": 142,
                "story_likes": 615,
                "stories_viewed": 4820,
                "stories_viewed_months": [0, 0, 0, 0, 0, 0, 0, 610, 940, 1080, 1120, 1070],
                "searches": 210,
                "top_liked_accounts": [],
                "top_viewed_stories": [],
            },
            "own_media": {
                "posts": {"total": 9, "months": [1, 0, 1, 1, 0, 2, 1, 1, 0, 1, 1, 0]},
                "stories": {"total": 46, "months": [2, 3, 4, 3, 5, 6, 5, 4, 3, 4, 4, 3]},
                "reels": {"total": 4, "months": [0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0]},
            },
            "connections": {"followers": 384, "following": 412, "mutual": 356, "not_following_back": 56},
        },
        "reddit": {
            "me_configured": True,
            "first_activity": f"{year}-02-14T18:20:00",
            "comments": {"total": 318, "months": [0, 18, 32, 29, 34, 41, 38, 35, 28, 24, 21, 18]},
            "posts": {"total": 14, "months": [0, 1, 2, 1, 1, 2, 2, 1, 1, 1, 1, 1]},
            "hours": rd_hours,
            "night_activity": sum(rd_hours[:5]),
            "active_days": 146,
            "longest_streak": {"days": 19, "start": f"{year}-06-10", "end": f"{year}-06-28"},
            "top_subreddits": [
                {"name": "Community 1", "count": 114},
                {"name": "Community 2", "count": 78},
                {"name": "Community 3", "count": 56},
                {"name": "Community 4", "count": 41},
                {"name": "Community 5", "count": 29},
            ],
            "comment_words": {"average": 42.5, "longest": 384},
            "top_emojis": [{"emoji": "😂", "count": 24}, {"emoji": "👍", "count": 19}],
            "top_words": [{"word": "great", "count": 48}, {"word": "actually", "count": 37}],
            "votes": {
                "scope": "all_time",
                "up": 1840,
                "down": 112,
                "up_ratio": 0.943,
                "top_subreddits": [
                    {"name": "Community 1", "count": 620},
                    {"name": "Community 2", "count": 410},
                ],
            },
            "chat": {
                "messages": split(96, 0.52),
                "conversations": 7,
                "top_chats": [{"name": "K.", "total": 42, "me": 22, "others": 20}],
            },
            "subscribed_subreddits": 64,
            "saved_posts": 128,
        },
        "youtube": {
            "first_activity": f"{year}-01-01T09:15:00",
            "watches": {"total": 4120, "music": 1890, "video": 2230, "months": [310, 290, 340, 360, 380, 370, 390, 410, 340, 320, 310, 300]},
            "unique_videos": 2840,
            "hours": yt_hours,
            "night_activity": sum(yt_hours[:5]),
            "active_days": 334,
            "longest_streak": {"days": 62, "start": f"{year}-07-01", "end": f"{year}-08-31"},
            "music": {
                "artists": 248,
                "songs": 712,
                "top_artists": [
                    {"name": "Daft Punk", "count": 214},
                    {"name": "Tame Impala", "count": 168},
                    {"name": "Radiohead", "count": 142},
                    {"name": "Khruangbin", "count": 118},
                ],
                "top_songs": [
                    {"title": "Instant Crush", "artist": "Daft Punk", "count": 64},
                    {"title": "Let It Happen", "artist": "Tame Impala", "count": 51},
                ],
            },
            "channels": 312,
            "top_channels": [
                {"name": "Veritasium", "count": 84},
                {"name": "3Blue1Brown", "count": 68},
                {"name": "Kurzgesagt", "count": 54},
                {"name": "Fireship", "count": 49},
                {"name": "MKBHD", "count": 42},
            ],
            "searches": 420,
            "comments": 28,
            "votes": {"liked": 312, "disliked": 14, "poll_votes": 86},
        },
        "google": {
            "search": {
                "total": 2940,
                "months": [210, 220, 260, 250, 270, 240, 260, 280, 250, 240, 230, 230],
                "hours": [85, 52, 28, 14, 8, 6, 15, 48, 120, 175, 210, 230, 245, 220, 215, 225, 210, 195, 170, 145, 125, 110, 105, 94],
                "night_activity": 187,
                "active_days": 348,
                "busiest_day": {"date": f"{year}-09-18", "count": 46},
            },
            "apps": {
                "events": 6420,
                "apps": 58,
                "top_apps": [
                    {"name": "WhatsApp", "count": 1840},
                    {"name": "YouTube", "count": 1420},
                    {"name": "Instagram", "count": 1190},
                    {"name": "Brave", "count": 640},
                    {"name": "Reddit", "count": 480},
                ],
                "months": [490, 470, 520, 540, 560, 550, 580, 610, 540, 520, 510, 530],
                "hours": [140, 90, 45, 20, 10, 8, 25, 95, 240, 340, 410, 450, 480, 460, 440, 465, 490, 520, 540, 510, 460, 410, 350, 222],
            },
            "photos": {
                "total": 1480,
                "photos": 1295,
                "videos": 185,
                "months": [82, 74, 98, 112, 134, 168, 214, 196, 124, 108, 92, 78],
                "hours": [18, 10, 5, 2, 1, 2, 12, 28, 54, 82, 112, 128, 142, 136, 124, 118, 114, 108, 96, 82, 54, 32, 14, 10],
                "active_days": 218,
                "busiest_day": {"date": f"{year}-07-19", "count": 68},
                "sources": [
                    {"name": "Camera", "count": 940},
                    {"name": "WhatsApp", "count": 310},
                    {"name": "Screenshot", "count": 145},
                    {"name": "Instagram", "count": 85},
                ],
                "favorites": 94,
            },
        },
        "steam": {
            "currency": "USD",
            "orders": 11,
            "items": 16,
            "gifted": 2,
            "refunds": 1,
            "spent": 148.5,
            "list_value": 362.0,
            "saved": 213.5,
            "average_discount": 59,
            "deepest_discount": {"percent": 85, "item": "Hollow Knight", "date": f"{year}-06-27"},
            "biggest_cart": {"date": f"{year}-11-26", "items": ["Hades II", "Balatro", "Celeste", "Outer Wilds"], "paid": 46.96},
            "months": [12.0, 0.0, 18.5, 0.0, 9.99, 28.0, 0.0, 14.0, 0.0, 19.05, 46.96, 0.0],
            "first_purchase": f"{year}-01-14",
        },
        "github": {
            "commits": 642,
            "repos_active": 14,
            "repos_created": 7,
            "repos_created_private": 4,
            "active_days": 184,
            "longest_streak": {"days": 23, "start": f"{year}-10-04", "end": f"{year}-10-26"},
            "busiest_day": {"date": f"{year}-10-19", "commits": 24},
            "months": [34, 42, 51, 48, 56, 44, 39, 52, 64, 92, 68, 52],
            "hours": [38, 26, 14, 6, 2, 1, 2, 8, 22, 36, 44, 48, 42, 46, 52, 49, 44, 38, 32, 28, 24, 18, 14, 8],
            "night_share": 13,
            "languages": [
                {"name": "TypeScript", "commits": 312},
                {"name": "Python", "commits": 218},
                {"name": "CSS", "commits": 64},
            ],
            "top_repo": {"name": "wrapped", "commits": 184, "private": False},
            "first_commit": f"{year}-01-06",
        },
        "overall": {
            "totals": {"messages": wa_total + ig_total + 318 + 14 + 96, "interactions": 3420 + 890 + 142 + 615},
            "platforms": [
                {"name": "whatsapp", "messages": wa_total},
                {"name": "instagram", "messages": ig_total},
                {"name": "reddit", "messages": 318 + 14 + 96},
            ],
            "hours": overall_hours,
            "top_people": [
                {"name": "A.", "total": 5360, "platforms": {"whatsapp": 3420, "instagram": 1940}, "interactions": {"story_likes": 48, "liked_posts": 112}},
                {"name": "M.", "total": 3370, "platforms": {"whatsapp": 2190, "instagram": 1180}, "interactions": {"story_likes": 22, "liked_posts": 64}},
                {"name": "S.", "total": 1640, "platforms": {"whatsapp": 1640, "instagram": 0}, "interactions": None},
                {"name": "J.", "total": 1120, "platforms": {"whatsapp": 1120, "instagram": 0}, "interactions": None},
                {"name": "R.", "total": 840, "platforms": {"whatsapp": 840, "instagram": 0}, "interactions": None},
            ],
        },
    }
