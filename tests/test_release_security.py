import unittest
from security import same_origin, session_cookie

class ReleaseSecurityTests(unittest.TestCase):
    def test_origin_validation(self):
        host={"Host":"example.test"}
        self.assertTrue(same_origin(host))
        self.assertTrue(same_origin(host|{"Origin":"https://example.test"}))
        for origin in ("null","https://[bad","https://example.test/?bad","https://example.test/#bad","https://evil.test","https://user@example.test"):
            with self.subTest(origin=origin): self.assertFalse(same_origin(host|{"Origin":origin}))
        self.assertFalse(same_origin(host|{"Origin":"https://example.test","Sec-Fetch-Site":"cross-site"}))
    def test_cookie_flags(self):
        self.assertIn("; Secure",session_cookie("test",secure=True))
        self.assertNotIn("; Secure",session_cookie("test",secure=False))
        self.assertIn("HttpOnly",session_cookie("test"))
        self.assertIn("SameSite=Lax",session_cookie("test"))
