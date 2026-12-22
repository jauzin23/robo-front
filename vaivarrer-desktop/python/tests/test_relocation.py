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
