"""Unit tests for the tap-to-ear link cache and its fallbacks: python -m unittest test_fastlink"""
import os
import tempfile
import time
import unittest
from unittest import mock

import fastlink


class LinkCacheTest(unittest.TestCase):
    def test_keeps_links_across_restarts_and_ignores_case(self):
        path = os.path.join(tempfile.mkdtemp(), "links.json")
        fastlink.LinkCache(path).put("Sia", "Chandelier", {"videoId": "abc"})
        self.assertEqual(fastlink.LinkCache(path).get("SIA ", "chandelier"), {"videoId": "abc"})

    def test_drop_forgets(self):
        c = fastlink.LinkCache(None)
        c.put("a", "b", {"videoId": "x"})
        c.drop("a", "b")
        self.assertIsNone(c.get("a", "b"))


class PickSongTest(unittest.TestCase):
    def test_picks_matching_artist_and_title(self):
        res = [{"videoId": "cover", "title": "Chandelier", "artists": [{"name": "Some Cover Band"}]},
               {"videoId": "real", "title": "Chandelier", "artists": [{"name": "Sia"}]}]
        self.assertEqual(fastlink.pick_song(res, "Sia", "Chandelier"), "real")

    def test_none_when_nothing_matches(self):
        self.assertIsNone(fastlink.pick_song([{"videoId": "x", "title": "Other", "artists": [{"name": "Nobody"}]}], "Sia", "Chandelier"))

    def test_wrong_length_loses(self):
        res = [{"videoId": "long", "title": "Chandelier", "artists": [{"name": "Sia"}], "duration_seconds": 600}]
        self.assertIsNone(fastlink.pick_song(res, "Sia", "Chandelier", 216))


class ResolveTest(unittest.TestCase):
    def setUp(self):
        self.yt = mock.patch.object(fastlink, "youtube", side_effect=lambda vid: {"videoId": vid, "source": "youtube"}).start()
        self.addCleanup(mock.patch.stopall)

    def test_cache_hit_skips_search(self):
        c = fastlink.LinkCache(None)
        c.put("Sia", "Chandelier", {"videoId": "cached"})
        search = mock.Mock()
        out = fastlink.resolve_link({"artist": "Sia", "title": "Chandelier"}, mock.Mock(), c, search)
        self.assertEqual(out["videoId"], "cached")
        self.assertTrue(out["cached"])
        search.assert_not_called()

    def test_dead_cached_link_is_dropped_and_searched_again(self):
        c = fastlink.LinkCache(None)
        c.put("Sia", "Chandelier", {"videoId": "dead"})
        self.yt.side_effect = lambda vid: (_ for _ in ()).throw(LookupError("404")) if vid == "dead" else {"videoId": vid}
        out = fastlink.resolve_link({"artist": "Sia", "title": "Chandelier"}, mock.Mock(), c, lambda a, t, d: "fresh")
        self.assertEqual(out["videoId"], "fresh")
        self.assertEqual(c.get("Sia", "Chandelier"), {"videoId": "fresh"})

    def test_ytmusic_failure_falls_back_to_old_search(self):
        c = fastlink.LinkCache(None)
        def broken(*_):
            raise RuntimeError("ytmusic down")
        out = fastlink.resolve_link({"artist": "Sia", "title": "Chandelier"}, lambda a, t: "old", c, broken)
        self.assertEqual(out["videoId"], "old")

    def test_no_ytmusic_match_uses_old_search(self):
        out = fastlink.resolve_link({"artist": "a", "title": "b"}, lambda a, t: "old", fastlink.LinkCache(None), lambda *a: None)
        self.assertEqual(out["videoId"], "old")


class SoundCloudPickTest(unittest.TestCase):
    def track(self, *protos):
        return {"policy": "ALLOW", "duration": 200000, "full_duration": 200000, "permalink_url": "https://soundcloud.com/a/b", "track_authorization": "x",
                "media": {"transcodings": [{"url": f"https://api-v2.soundcloud.com/media/{p}", "format": {"protocol": p, "mime_type": "audio/mpeg"}} for p in protos]}}

    def test_prefers_plain_mp3(self):
        with mock.patch.object(fastlink, "_sc_api", side_effect=lambda path, q: {"url": "https://cdn/" + path.rsplit("/", 1)[1]}):
            out = fastlink._sc_link(self.track("hls", "progressive"))
        self.assertEqual(out["container"], "mp3")

    def test_hls_only_refused_when_not_allowed(self):
        with mock.patch.object(fastlink, "_sc_api", return_value={"url": "https://cdn/x"}):
            with self.assertRaises(LookupError):
                fastlink._sc_link(self.track("hls"), allow_hls=False)

    def test_hls_only_falls_back_to_youtube(self):
        with mock.patch.object(fastlink, "soundcloud", side_effect=LookupError("hls only")), mock.patch.object(fastlink, "youtube", side_effect=lambda v: {"videoId": v}):
            out = fastlink.resolve_link({"url": "https://soundcloud.com/a/b", "artist": "a", "title": "b", "hls": False}, lambda a, t: "yt")
        self.assertEqual((out["videoId"], out["fellBackFrom"]), ("yt", "soundcloud"))


class DirectClientsTest(unittest.TestCase):
    def test_cut_short_link_tries_the_next_client(self):
        tried = []
        def fake(video_id, ctx, name, cname):
            tried.append(cname)
            if cname == "first":
                raise LookupError("link cut short")
            return {"via": "direct:" + cname}
        with mock.patch.object(fastlink, "_clients", return_value=iter([("first", {}, 1), ("second", {}, 2)])), mock.patch.object(fastlink, "_direct_with", side_effect=fake):
            self.assertEqual(fastlink.youtube_direct("x")["via"], "direct:second")
        self.assertEqual(tried, ["first", "second"])

    def test_all_clients_cut_short_falls_back_to_ytdlp(self):
        with mock.patch.object(fastlink, "_clients", return_value=iter([("a", {}, 1)])), mock.patch.object(fastlink, "_direct_with", side_effect=LookupError("link cut short")),              mock.patch.object(fastlink, "youtube_ytdlp", return_value={"via": "yt-dlp"}):
            self.assertEqual(fastlink.youtube("x")["via"], "yt-dlp")


class KeptLinkTest(unittest.TestCase):
    def test_a_repeat_ask_reuses_the_link_until_its_expiry(self):
        fastlink._links.clear()
        url = "https://rr1.googlevideo.com/videoplayback?expire=%d&id=x" % (time.time() + 7200)
        with mock.patch.object(fastlink, "_youtube", return_value={"streamUrl": url, "via": "direct:x"}) as yt:
            fastlink.youtube("v1"); again = fastlink.youtube("v1")
        self.assertEqual(yt.call_count, 1)
        self.assertTrue(again["kept"])

    def test_an_expiring_link_is_fetched_again(self):
        fastlink._links.clear()
        url = "https://rr1.googlevideo.com/videoplayback?expire=%d&id=x" % (time.time() + 300)   # inside the 10 min margin
        with mock.patch.object(fastlink, "_youtube", return_value={"streamUrl": url}) as yt:
            fastlink.youtube("v2"); fastlink.youtube("v2")
        self.assertEqual(yt.call_count, 2)


class FetchRangesTest(unittest.TestCase):
    """A whole file fetched from a link in closed 1 MB ranges, several at once (googlevideo refuses open ranges), in order on disk."""

    def test_the_file_comes_whole_and_in_order(self):
        data = bytes(i % 251 for i in range(3_500_000))
        asked = []

        def opener(url, start, end):
            asked.append((start, end))
            return data[start:end + 1]

        import tempfile, os
        path = os.path.join(tempfile.mkdtemp(), "a.m4a")
        n = fastlink.fetch_ranges("https://rr.test/v", len(data), path, opener, chunk=1 << 20, workers=4)
        self.assertEqual(n, len(data))
        self.assertEqual(open(path, "rb").read(), data)
        self.assertTrue(all(e - s + 1 <= 1 << 20 for s, e in asked))

    def test_a_short_piece_fails_the_fetch(self):
        import tempfile, os
        path = os.path.join(tempfile.mkdtemp(), "a.m4a")
        with self.assertRaises(IOError):
            fastlink.fetch_ranges("https://rr.test/v", 2_000_000, path, lambda u, s, e: b"x", chunk=1 << 20, workers=2)


class ScTracksTest(unittest.TestCase):
    def test_only_tracks_flacie_can_get_are_listed(self):
        hls = {"format": {"protocol": "hls", "mime_type": "audio/mp4"}}
        enc = {"format": {"protocol": "ctr-encrypted-hls", "mime_type": "audio/mp4"}}
        def t(n, codes, policy="ALLOW"):
            return {"title": n, "permalink_url": "https://soundcloud.com/a/" + n, "duration": 150000, "policy": policy,
                    "media": {"transcodings": codes}, "user": {"username": "u"}, "artwork_url": "https://i1.sndcdn.com/a-large.jpg"}
        found = {"collection": [t("ok", [hls]), t("drm", [enc]), t("preview", [hls], "SNIP"), t("mixed", [enc, hls])]}
        with mock.patch.object(fastlink, "_sc_api", return_value=found):
            got = fastlink.sc_tracks("q")
        self.assertEqual([x["title"] for x in got], ["ok", "mixed"])
        self.assertEqual(got[0]["art"], "https://i1.sndcdn.com/a-t500x500.jpg")
        self.assertEqual(got[0]["duration"], 150.0)


class PushBackTest(unittest.TestCase):
    def test_a_429_pauses_keep_warm_for_an_hour(self):
        fastlink._yt["paused_until"] = 0
        fastlink.youtube_said("HTTP Error 429: Too Many Requests")
        self.assertGreater(fastlink._yt["paused_until"], time.monotonic() + 3500)
        with mock.patch.object(fastlink, "ytmusic_search") as s:
            fastlink.keep_warm(sleep=lambda _: None, rounds=2)
        s.assert_not_called()
        fastlink._yt["paused_until"] = 0

    def test_other_errors_do_not_pause(self):
        fastlink._yt["paused_until"] = 0
        fastlink.youtube_said("timed out")
        self.assertEqual(fastlink._yt["paused_until"], 0)


class KeepWarmTest(unittest.TestCase):
    def test_searches_each_round_and_refreshes_an_old_visitor(self):
        with mock.patch.object(fastlink, "ytmusic_search") as sr, mock.patch.object(fastlink, "visitor") as vi:
            fastlink._visitor["at"] = time.monotonic() - fastlink.VISITOR_MAX_AGE - 1
            fastlink.keep_warm(sleep=lambda s: None, rounds=3)
        self.assertEqual(sr.call_count, 3)
        vi.assert_any_call(fresh=True)   # (then its links are proven, which asks for the id again)

    def test_a_failure_never_stops_it(self):
        with mock.patch.object(fastlink, "ytmusic_search", side_effect=OSError("down")) as sr:
            fastlink.keep_warm(sleep=lambda s: None, rounds=2)
        self.assertEqual(sr.call_count, 2)

    def test_lookups_say_where_the_time_went(self):
        with mock.patch.object(fastlink, "youtube", return_value={"via": "direct:x"}):
            out = fastlink.resolve_link({"artist": "a", "title": "t"}, lambda a, t: "vid", fastlink.LinkCache(None), lambda a, t, d: "vid")
        self.assertIn("t", out)


class VisitorTest(unittest.TestCase):
    """About four in nine of the visitor ids YouTube hands out get links that stop part of the way (27 Dec, 4r7). One was kept for an hour, and for that hour
    every song from YouTube went the slow way, 2 to 5 s."""

    def setUp(self):
        self.kept = dict(fastlink._visitor)
        fastlink._visitor.update(id=None, at=0.0, good=False)
        self.ids, self.asked = [], []

    def tearDown(self):
        fastlink._visitor.clear(); fastlink._visitor.update(self.kept)

    def run_with(self, ids, capped=("android_vr",)):
        self.ids = list(ids)
        page = lambda url, *a, **k: '"Cg' + self.ids.pop(0) + '"'
        def player(url, body, headers, *a, **k):
            vid, client = headers["X-Goog-Visitor-Id"], body["context"]["client"]["clientName"]
            self.asked.append((vid[2:], client))
            return {"playabilityStatus": {"status": "OK"}, "videoDetails": {"lengthSeconds": "200"}, "streamingData": {"adaptiveFormats": [
                {"mimeType": "audio/mp4", "url": f"https://x/{vid}/{client}", "bitrate": 130000, "contentLength": "3000000"}]}}
        clients = lambda: iter([(n, {"client": {"clientName": n}}, None) for n in ("visionos", "android_vr")])
        whole = lambda url, n: "bad" not in url and not any(x in url for x in capped)
        for p in (mock.patch.object(fastlink, "_get", page), mock.patch.object(fastlink, "_post", player), mock.patch.object(fastlink, "_clients", clients),
                  mock.patch.object(fastlink, "serves_whole", whole)):
            p.start(); self.addCleanup(p.stop)

    def test_an_id_whose_links_stop_is_changed_at_once(self):
        self.run_with(["bad0000000000", "bad1111111111", "fine000000000", "spare00000000"])
        self.assertEqual(fastlink.youtube_direct("v")["via"], "direct:visionos")
        self.assertEqual([v for v, _ in self.asked], ["bad0000000000", "bad1111111111", "fine000000000"])
        fastlink.youtube_direct("w")
        self.assertEqual(self.asked[-1][0], "fine000000000")   # and the good one is kept

    def test_a_good_id_is_not_changed_for_one_song_that_is_cut_short(self):
        self.run_with(["fine000000000", "spare00000000"])
        fastlink.youtube_direct("v")
        with mock.patch.object(fastlink, "serves_whole", return_value=False), self.assertRaises(LookupError):
            fastlink.youtube_direct("w")
        self.assertLessEqual(len(self.asked), 4)
        self.assertEqual(len(self.ids), 1)

    def test_it_gives_up_when_every_id_is_bad(self):
        self.run_with(["bad%010d" % i for i in range(20)])
        with self.assertRaises(LookupError):
            fastlink.youtube_direct("v")
        self.assertLessEqual(20 - len(self.ids), 4)

    def test_the_first_id_is_proven_before_a_tap_needs_it(self):
        self.run_with(["bad0000000000", "fine000000000", "spare00000000"])
        with mock.patch.object(fastlink, "ytmusic_search", return_value="v"), mock.patch.object(fastlink, "sc_client_id"):
            fastlink.warm()
        self.assertTrue(fastlink._visitor["good"])
        self.assertEqual(fastlink._visitor["id"], "Cgfine000000000")


class ColdTapRaceTest(unittest.TestCase):
    """The cold tap (PLAN-2026-12-09-speed.md section 3): YouTube Music, SoundCloud and plain YouTube searched at once, the first good match taken,
    and the first audio of the likeliest match fetched while its check is still running."""

    def started(self, log, fail=()):
        def start(cand, cancel):
            key = cand.get("videoId") or cand.get("url")
            log.append(key)
            time.sleep(0.05)
            if cancel.is_set():
                raise RuntimeError("cancelled")
            if key in fail:
                raise IOError("dead link")
            return {"streamUrl": "https://x/" + key, "head": 65536}
        return start

    def test_the_first_good_match_wins(self):
        log = []
        slow = lambda early: (time.sleep(0.6), {"videoId": "slow"})[1]
        quick = lambda early: (time.sleep(0.05), {"videoId": "quick"})[1]
        t0 = time.monotonic()
        name, cand, out = fastlink.race([("slow", slow), ("quick", quick)], self.started(log), grace=0)
        self.assertEqual((name, cand["videoId"]), ("quick", "quick"))
        self.assertEqual(out["streamUrl"], "https://x/quick")
        self.assertLess(time.monotonic() - t0, 0.5)

    def test_the_first_that_can_play_wins_not_the_first_that_matched(self):
        # YouTube had its match first and then took 0.4-1 s over its link, while SoundCloud could play already (27 Dec, 4r7)
        def start(c, cancel):
            time.sleep(0.8 if c.get("videoId") else 0.05)
            return {"streamUrl": c.get("videoId") or c.get("url")}
        ytm = lambda early: (time.sleep(0.05), {"videoId": "slow-link"})[1]
        sc = lambda early: (time.sleep(0.1), {"url": "ready"})[1]
        t0 = time.monotonic()
        name, cand, out = fastlink.race([("ytmusic", ytm), ("soundcloud", sc)], start)
        self.assertEqual((name, out["streamUrl"]), ("soundcloud", "ready"))
        self.assertLess(time.monotonic() - t0, 0.6)

    def test_a_better_one_a_moment_later_is_still_taken(self):
        def start(c, cancel):
            time.sleep(0.1 if c.get("videoId") else 0.05)
            return {"streamUrl": c.get("videoId") or c.get("url")}
        name, _, _ = fastlink.race([("ytmusic", lambda early: {"videoId": "v"}), ("soundcloud", lambda early: {"url": "u"})], start, grace=0.3)
        self.assertEqual(name, "ytmusic")

    def test_a_dead_link_that_came_first_does_not_stop_the_next(self):
        def start(c, cancel):
            if c.get("url"):
                raise IOError("dead link")
            time.sleep(0.2)
            return {"streamUrl": c["videoId"]}
        name, _, _ = fastlink.race([("ytmusic", lambda early: {"videoId": "v"}), ("soundcloud", lambda early: {"url": "u"})], start)
        self.assertEqual(name, "ytmusic")

    def test_a_finder_with_nothing_or_an_error_loses_to_one_with_a_match(self):
        none = lambda early: None
        boom = lambda early: (_ for _ in ()).throw(OSError("down"))
        late = lambda early: (time.sleep(0.1), {"url": "https://soundcloud.com/a/b"})[1]
        name, cand, _ = fastlink.race([("ytmusic", none), ("youtube", boom), ("soundcloud", late)], self.started([]), grace=0)
        self.assertEqual(name, "soundcloud")

    def test_nobody_found_it(self):
        self.assertIsNone(fastlink.race([("a", lambda early: None), ("b", lambda early: None)], self.started([]), grace=0))

    def test_a_dead_link_passes_the_turn_to_the_next_match(self):
        dead = lambda early: {"videoId": "dead"}
        good = lambda early: (time.sleep(0.15), {"videoId": "good"})[1]
        name, cand, _ = fastlink.race([("a", dead), ("b", good)], self.started([], fail=("dead",)), grace=0)
        self.assertEqual(cand["videoId"], "good")

    def test_the_first_audio_starts_before_the_check_ends_and_is_used_when_the_check_agrees(self):
        log = []
        def ytm(early):
            early({"videoId": "top"})      # the top result, unchecked
            time.sleep(0.2)                # the check
            return {"videoId": "top"}
        name, cand, out = fastlink.race([("ytmusic", ytm)], self.started(log), grace=0)
        self.assertEqual(log, ["top"])     # fetched once, during the check
        self.assertEqual(out["head"], 65536)

    def test_a_guess_the_check_turns_down_is_cancelled(self):
        log, seen = [], {}
        def start(cand, cancel):
            key = cand["videoId"]; log.append(key); seen[key] = cancel
            time.sleep(0.1)
            return {"streamUrl": key}
        def ytm(early):
            early({"videoId": "cover"})
            time.sleep(0.02)
            return {"videoId": "real"}
        name, cand, out = fastlink.race([("ytmusic", ytm)], start, grace=0)
        self.assertEqual(out["streamUrl"], "real")
        self.assertTrue(seen["cover"].is_set())

    def test_a_better_source_finishing_just_after_still_wins(self):
        sc = lambda early: {"url": "https://soundcloud.com/x/reupload"}
        ytm = lambda early: (time.sleep(0.1), {"videoId": "official"})[1]
        name, cand, _ = fastlink.race([("ytmusic", ytm), ("soundcloud", sc)], self.started([]), grace=0.4)
        self.assertEqual(name, "ytmusic")

    def test_resolve_uses_the_race_and_keeps_the_old_way_as_fallback(self):
        cache = fastlink.LinkCache(None)
        out = fastlink.resolve_link({"artist": "a", "title": "t"}, lambda a, t: "old", cache, lambda a, t, d: None,
                                    racers=lambda a, t, d: (("ytmusic", {"videoId": "raced"}, {"streamUrl": "s", "via": "direct"})))
        self.assertEqual(out["raced"], "ytmusic")
        self.assertEqual(cache.get("a", "t"), {"videoId": "raced"})
        with mock.patch.object(fastlink, "youtube", return_value={"via": "direct:x"}) as yt:
            fastlink.resolve_link({"artist": "b", "title": "t"}, lambda a, t: "old", fastlink.LinkCache(None), lambda a, t, d: None, racers=lambda a, t, d: None)
        yt.assert_called_with("old")

    def test_soundcloud_match_needs_the_title_the_artist_and_the_length(self):
        def tr(title, user, sec, url):
            return {"title": title, "user": {"username": user}, "duration": sec * 1000, "permalink_url": url, "policy": "ALLOW",
                    "media": {"transcodings": [{"format": {"protocol": "progressive", "mime_type": "audio/mpeg"}}]}}
        found = [tr("Chandelier (Cover)", "Sia", 216, "https://soundcloud.com/c"), tr("Chandelier", "Someone", 216, "https://soundcloud.com/d"),
                 tr("Chandelier", "Sia", 400, "https://soundcloud.com/long"), tr("Sia - Chandelier", "siaofficial", 217, "https://soundcloud.com/ok")]
        self.assertEqual(fastlink.pick_sc(found, "Sia", "Chandelier", 216), {"url": "https://soundcloud.com/ok"})
        self.assertIsNone(fastlink.pick_sc(found[:3], "Sia", "Chandelier", 216))


if __name__ == "__main__":
    unittest.main()
