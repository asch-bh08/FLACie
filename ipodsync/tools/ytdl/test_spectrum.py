"""Unit tests for the fake-lossless check, on generated signals: python -m unittest test_spectrum"""
import unittest

import numpy as np

import spectrum

SR = 44_100


def noise(seconds=8, seed=1):
    return np.random.default_rng(seed).standard_normal(SR * seconds)


def shaped(x, gain):
    """x through a filter whose gain (linear, by frequency in Hz) is [gain]."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) * gain(f), len(x))


def with_floor(x):
    """16-bit's own noise, as a decoded MP3 written to FLAC has above its cut-off."""
    return x / np.abs(x).max() * 0.5 + np.random.default_rng(9).standard_normal(len(x)) * 2 ** -16


def music_like(x):
    """Pink-ish: falling 3 dB an octave, and gently more above 10 kHz, as real recordings do."""
    return shaped(x, lambda f: 1 / np.sqrt(np.maximum(f, 20)) * np.where(f > 10_000, (10_000 / np.maximum(f, 1)) ** 2, 1))


def cut(x, hz):
    """An MP3 encoder's low-pass: a brick wall at [hz]."""
    return shaped(x, lambda f: (f < hz).astype(float))


class FakeLosslessTest(unittest.TestCase):
    def test_a_128_kbps_mp3_in_a_flac_is_caught_at_16_khz(self):
        m = spectrum.measure(with_floor(cut(music_like(noise()), 16_000)), SR)
        self.assertTrue(spectrum.looks_fake(m))
        self.assertAlmostEqual(m["cutoffHz"], 16_000, delta=400)
        self.assertLess(m["high16Db"], -40)

    def test_a_320_kbps_mp3_in_a_flac_is_caught_near_20_khz(self):
        m = spectrum.measure(with_floor(cut(music_like(noise()), 19_800)), SR)
        self.assertTrue(spectrum.looks_fake(m))
        self.assertAlmostEqual(m["cutoffHz"], 19_800, delta=400)

    def test_a_real_recording_fading_out_gently_is_not_a_fake(self):
        self.assertFalse(spectrum.looks_fake(spectrum.measure(with_floor(music_like(noise())), SR)))

    def test_full_band_noise_is_not_a_fake(self):
        self.assertFalse(spectrum.looks_fake(spectrum.measure(with_floor(noise()), SR)))

    def test_a_cd_anti_alias_filter_above_21_khz_is_not_a_fake(self):
        self.assertFalse(spectrum.looks_fake(spectrum.measure(with_floor(cut(music_like(noise()), 21_300)), SR)))

    def test_an_old_dull_recording_with_no_highs_at_all_is_not_a_fake(self):
        dull = shaped(noise(), lambda f: 1 / np.maximum(f / 3_000, 1) ** 4)
        self.assertFalse(spectrum.looks_fake(spectrum.measure(with_floor(dull), SR)))

    def test_too_short_to_tell_is_never_a_fake(self):
        self.assertIsNone(spectrum.measure(noise()[:1000], SR))
        self.assertFalse(spectrum.looks_fake(None))


if __name__ == "__main__":
    unittest.main()
