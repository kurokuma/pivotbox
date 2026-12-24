import unittest

from app.services.classifier import classify_indicator


class UrlClassificationTests(unittest.TestCase):
    def test_url_keeps_its_port(self):
        for value, host in (
            ("http://test1.com:1234/aaa", "test1.com"),
            ("http://[2001:db8::1]:1234/aaa", "2001:db8::1"),
        ):
            with self.subTest(value=value):
                result = classify_indicator(value)
                self.assertEqual(result.type, "url")
                self.assertEqual(result.normalized_value, value)
                self.assertEqual(result.extracted["host"], host)
                self.assertEqual(result.extracted["port"], 1234)

    def test_multiple_url_lines_are_not_joined(self):
        for first_line in ("http://test1.com:1234/aaa", "http://test1.com:1234"):
            for newline in ("\n", "\r\n"):
                value = f"{first_line}{newline}http://test2.com:5678/bbb"
                with self.subTest(value=value):
                    result = classify_indicator(value)
                    self.assertEqual(result.type, "unknown")
                    self.assertEqual(result.normalized_value, value)

    def test_invalid_url_port_is_classified_as_unknown(self):
        for port in ("abc", "-1", "65536"):
            value = f"http://test1.com:{port}/aaa"
            with self.subTest(port=port):
                result = classify_indicator(value)
                self.assertEqual(result.type, "unknown")
                self.assertEqual(result.normalized_value, value)

    def test_url_host_case_is_ignored_but_path_case_is_kept(self):
        for value, expected in (
            ("HTTP://Example.COM/Login?Q=A", "http://example.com/Login?Q=A"),
            ("http://User:Pass@Example.COM:8080/A", "http://User:Pass@example.com:8080/A"),
        ):
            with self.subTest(value=value):
                self.assertEqual(classify_indicator(value).normalized_value, expected)

    def test_schemeless_url_with_port(self):
        result = classify_indicator("Example[.]com:8080/Login")
        self.assertEqual((result.type, result.normalized_value), ("url", "http://example.com:8080/Login"))


class DomainClassificationTests(unittest.TestCase):
    def test_domain_with_port_or_trailing_dot(self):
        for value, port in (("Example[.]com:8080", 8080), ("example.com.", None), ("example.com", None)):
            with self.subTest(value=value):
                result = classify_indicator(value)
                self.assertEqual((result.type, result.normalized_value), ("domain", "example.com"))
                self.assertEqual(result.extracted.get("port"), port)

    def test_invalid_port_is_not_a_domain(self):
        for value in ("example.com:0", "example.com:65536"):
            with self.subTest(value=value):
                self.assertEqual(classify_indicator(value).type, "unknown")


class PackageClassificationTests(unittest.TestCase):
    def test_only_package_shaped_names_are_candidates(self):
        for value, name, manager in (
            ("@scope/name", "@scope/name", "npm"),
            ("left-pad", "left-pad", "unknown"),
            ("npm:lodash", "lodash", "npm"),
            ("pypi:Requests", "requests", "pypi"),
        ):
            with self.subTest(value=value):
                result = classify_indicator(value)
                self.assertEqual((result.type, result.normalized_value), ("package_candidate", name))
                self.assertEqual(result.extracted["package_manager_hint"], manager)

    def test_words_and_mangled_addresses_are_unknown(self):
        for value in ("hello", "559fe6f5becb0fefb8468d2f4bc4c9", "134.199.252", "38.76.183.195http"):
            with self.subTest(value=value):
                self.assertEqual(classify_indicator(value).type, "unknown")
