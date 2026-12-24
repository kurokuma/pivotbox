import io
import json
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError

from app.services import page_title_service as service


def page(title: str = "C2 Panel — Login", status: int = 200, content_type: str = "text/html; charset=utf-8") -> io.BytesIO:
    data = {"title": title, "httpStatus": status, "responseHeaders": {"content-type": content_type}}
    return io.BytesIO(json.dumps({"code": 200, "data": data}).encode())


def reader_error(code: int, body: bytes = b"") -> HTTPError:
    return HTTPError(service.READER_URL, code, "error", None, io.BytesIO(body))


class PageTitleTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = patch.object(service, "urlopen")
        self.urlopen = patcher.start()
        self.addCleanup(patcher.stop)

    def test_asks_only_jina_reader(self) -> None:
        self.urlopen.return_value = page()
        self.assertEqual(service.fetch_title_tag("hxxp://user:secret@panel.example[.]com:8080/a?b=1#c"), "c2 panel — login")
        self.urlopen.assert_called_once()
        request = self.urlopen.call_args.args[0]
        self.assertEqual(request.full_url, "https://r.jina.ai/")
        self.assertEqual(json.loads(request.data), {"url": "http://panel.example.com:8080/a?b=1#c"})

    def test_ignores_files_empty_titles_and_error_pages(self) -> None:
        for reply in (page(content_type="application/pdf"), page(title=" ")):
            self.urlopen.return_value = reply
            self.assertIsNone(service.fetch_title_tag("https://example.com/"))
        self.urlopen.return_value = page(title="Not Found", status=404)
        with self.assertRaisesRegex(service.PageTitleError, "404"):
            service.fetch_title_tag("https://example.com/")

    def test_reports_reader_failures(self) -> None:
        for failure, message in (
            (reader_error(429), "rate limit"),
            (reader_error(422, b'{"message": "Domain could not be resolved"}'), "Domain could not be resolved"),
            (reader_error(503, b"<html>"), "HTTP 503"),
            (TimeoutError(), "in time"),
            (URLError("refused"), "Could not connect to Jina"),
        ):
            with self.subTest(message):
                self.urlopen.side_effect = failure
                with self.assertRaisesRegex(service.PageTitleError, message):
                    service.fetch_title_tag("https://example.com/")

        self.urlopen.side_effect = None
        for body in (b"not json", b"[]", b'{"data": null}'):
            self.urlopen.return_value = io.BytesIO(body)
            with self.subTest(body), self.assertRaisesRegex(service.PageTitleError, "unreadable"):
                service.fetch_title_tag("https://example.com/")

    def test_never_sends_local_addresses(self) -> None:
        for host in ("127.0.0.1:8000", "localhost", "10.0.0.1", "169.254.169.254", "[::1]", "[::ffff:10.0.0.1]", "nas.local", "intranet"):
            with self.subTest(host), self.assertRaisesRegex(service.PageTitleError, "Private"):
                service.fetch_title_tag(f"http://{host}/")
        self.urlopen.assert_not_called()

    def test_only_urls_are_sent(self) -> None:
        for value in ("example.com", "8.8.8.8", "@scope/package", "ftp://example.com/a", "hello"):
            self.assertIsNone(service.fetch_title_tag(value))
        self.urlopen.assert_not_called()

    def test_title_becomes_a_valid_tag(self) -> None:
        self.assertEqual(service.title_to_tag(" A,\n B & C\x00"), "a b & c")
        self.assertEqual(len(service.title_to_tag("x" * 200) or ""), service.MAX_TAG_NAME_LENGTH)


if __name__ == "__main__":
    unittest.main()
