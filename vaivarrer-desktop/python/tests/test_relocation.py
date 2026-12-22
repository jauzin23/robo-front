import io
import unittest
from diagnostics import Vision, closed_reason

class Safety(unittest.TestCase):
    def test_health(self):
        v = Vision()
        t = v.captured
        v.capture(b"light", t)
        self.assertIsNone(v.fault(t))
        self.assertEqual(v.fault(t+3), "CAPTURE_STALE")
        v.capture(b"light", t+4)
        self.assertEqual(v.fault(t+4), "CAPTURE_FROZEN")
        v.capture(b"changed", t+5)
        self.assertEqual(v.fault(t+5), "INFERENCE_STALE")
        v.capture(bytes(80), t+6)
        self.assertEqual(v.fault(t+6), "CAPTURE_DARK")

    def test_410(self):
        self.assertEqual(closed_reason(io.BytesIO(b'{"stop_reason":"ADMIN_STOP"}')), "ADMIN_STOP")
        for value in (b'{}', b'{"stop_reason":"SESSION_CLOSED"}', b'bad'):
            self.assertEqual(closed_reason(io.BytesIO(value)), "SESSION_CLOSED")


    def test_incident(self):
        from diagnostics import Search
        search = Search()
        search.advance(87, paused=True)
        for rotation in range(1,31):
            search.advance(60.6 / 30, paused=False)
            if rotation == 26:
                self.assertEqual(search.rotations, 25)
            self.assertEqual(search.completed(), rotation == 30)
        self.assertAlmostEqual(search.seconds,60.6)
        search.reset()
        self.assertEqual(search.rotations,0)
        self.assertFalse(search.completed())

    def test_dashboard_user_agent(self):
        import threading
        from unittest.mock import patch
        import dashboard

        seen = []
        stop = threading.Event()
        paused = threading.Event()

        class FakeOpener:
            def open(self, req, timeout=5):
                seen.append(req.get_header("User-agent"))
                stop.set()
                resp = io.BytesIO(b'{"previewForMs":0}')
                resp.status = 200
                return resp

        cfg = {"api_url": "https://vaivarrer.jauzin23.com", "session_id": "test", "access_token": "tok"}
        with patch.object(dashboard.urllib.request, "build_opener", return_value=FakeOpener()):
            dashboard.publish(cfg, None, {}, paused, stop)
        self.assertEqual(seen, ["VaiVarrerBot/2.0"])

    def test_complete_tracker(self):
        from diagnostics import CompleteTracker
        # Skips 1 (last_value=2) -> triggers on 3rd real focused non-dark missing frame
        t = CompleteTracker()
        self.assertFalse(t.update(2, has_frame=True))
        # Empty queue polls, unfocused, and dark frames must not count
        for _ in range(5):
            self.assertFalse(t.update(None, has_frame=False))
            self.assertFalse(t.update(None, has_frame=True, focused=False))
            self.assertFalse(t.update(None, has_frame=True, focused=True, dark=True))
        self.assertFalse(t.update(None, has_frame=True))
        self.assertFalse(t.update(None, has_frame=True))
        self.assertTrue(t.update(None, has_frame=True))

        # High remaining value (>5) must never trigger on missing HUD
        t2 = CompleteTracker()
        self.assertFalse(t2.update(10, has_frame=True))
        for _ in range(5):
            self.assertFalse(t2.update(None, has_frame=True))

        # Temporary miss resets when OCR reads again
        t3 = CompleteTracker()
        self.assertFalse(t3.update(4, has_frame=True))
        self.assertFalse(t3.update(None, has_frame=True))
        self.assertFalse(t3.update(None, has_frame=True))
        self.assertFalse(t3.update(3, has_frame=True))
        self.assertFalse(t3.update(None, has_frame=True))
        self.assertFalse(t3.update(None, has_frame=True))
        self.assertTrue(t3.update(None, has_frame=True))

        # Seeing 1 still triggers on 2nd missing frame
        t4 = CompleteTracker()
        self.assertFalse(t4.update(1, has_frame=True))
        self.assertFalse(t4.update(None, has_frame=True))
        self.assertTrue(t4.update(None, has_frame=True))

    def test_ocr_filter(self):
        from diagnostics import OcrFilter
        f = OcrFilter()
        # Normal decrements accepted immediately
        self.assertEqual(f.accept(500), 500)
        self.assertEqual(f.accept(499), 499)
        self.assertEqual(f.accept(495), 495)
        # Isolated jump 495 -> 1 rejected; next valid read resumes
        self.assertIsNone(f.accept(1))
        self.assertEqual(f.accept(494), 494)
        # Isolated upward glitch 2 -> 1 -> 2 rejected
        f2 = OcrFilter()
        self.assertEqual(f2.accept(2), 2)
        self.assertEqual(f2.accept(1), 1)
        self.assertIsNone(f2.accept(2))
        self.assertEqual(f2.accept(1), 1)
        # Real jump confirmed on 2 consecutive reads (e.g. after pause)
        self.assertIsNone(f.accept(420))
        self.assertEqual(f.accept(419), 419)
        # Initial 0 requires 2 consecutive reads
        f3 = OcrFilter()
        self.assertIsNone(f3.accept(0))
        self.assertEqual(f3.accept(0), 0)
