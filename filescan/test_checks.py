import unittest
import zlib

from checks import extension, name_findings, pdf_findings, verdict, Finding, MALICIOUS, RISKY, INFO


def codes(found):
    return [f.code for f in found]


class Names(unittest.TestCase):
    def test_extension(self):
        self.assertEqual(extension("a/b/Report.PDF"), "pdf")
        self.assertEqual(extension(".bashrc"), "")
        self.assertEqual(extension("noext"), "")

    def test_double_extension(self):
        self.assertIn("file.double-extension", codes(name_findings("invoice.pdf.exe", "application/x-dosexec")))

    def test_disguised_program(self):
        self.assertIn("file.disguised-program", codes(name_findings("cat.jpg", "application/x-dosexec")))
        self.assertEqual(codes(name_findings("setup.exe", "application/x-dosexec")), [])

    def test_mismatch(self):
        self.assertEqual(codes(name_findings("photo.png", "image/jpeg")), ["file.type-mismatch"])
        self.assertEqual(codes(name_findings("photo.png", "image/png")), [])


class Pdf(unittest.TestCase):
    def test_plain_javascript(self):
        self.assertIn("pdf.javascript", codes(pdf_findings(b"%PDF-1.7\n1 0 obj << /S /JavaScript /JS (app.alert(1)) >>")))

    def test_hex_escaped_name(self):
        self.assertIn("pdf.launch", codes(pdf_findings(b"%PDF-1.4\n<< /S /L#61unch >>")))

    def test_hidden_in_stream(self):
        hidden = zlib.compress(b"<< /OpenAction << /S /JavaScript /JS (x) >> >>")
        found = codes(pdf_findings(b"%PDF-1.5\n5 0 obj << /Filter /FlateDecode >>\nstream\n" + hidden + b"\nendstream"))
        self.assertIn("pdf.javascript", found)
        self.assertIn("pdf.auto-action", found)

    def test_clean(self):
        self.assertEqual(pdf_findings(b"%PDF-1.4\n<< /Type /Catalog /Pages 2 0 R >>"), [])


class Verdict(unittest.TestCase):
    def test_levels(self):
        self.assertEqual(verdict([]), "clean")
        self.assertEqual(verdict([Finding("a", "x", INFO, "a")]), "clean")
        self.assertEqual(verdict([Finding("a", "x", INFO, "a"), Finding("b", "x", RISKY, "b")]), RISKY)
        self.assertEqual(verdict([Finding("b", "x", RISKY, "b"), Finding("c", "x", MALICIOUS, "c")]), MALICIOUS)


if __name__ == "__main__":
    unittest.main()
