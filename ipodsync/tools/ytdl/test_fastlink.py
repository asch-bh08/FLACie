"""Unit tests for the tap-to-ear link cache and its fallbacks: python -m unittest test_fastlink"""
import os
import tempfile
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


if __name__ == "__main__":
    unittest.main()
