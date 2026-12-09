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
        vi.assert_called_with(fresh=True)

    def test_a_failure_never_stops_it(self):
        with mock.patch.object(fastlink, "ytmusic_search", side_effect=OSError("down")) as sr:
            fastlink.keep_warm(sleep=lambda s: None, rounds=2)
        self.assertEqual(sr.call_count, 2)

    def test_lookups_say_where_the_time_went(self):
        with mock.patch.object(fastlink, "youtube", return_value={"via": "direct:x"}):
            out = fastlink.resolve_link({"artist": "a", "title": "t"}, lambda a, t: "vid", fastlink.LinkCache(None), lambda a, t, d: "vid")
        self.assertIn("t", out)


if __name__ == "__main__":
    unittest.main()
