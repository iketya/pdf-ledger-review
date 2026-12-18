import unittest
from tools.build_samples import ROOT, create_pdf, extract_text, package, parse_pages


class SampleTest(unittest.TestCase):
    def test_rebuild_matches_the_browser_data(self):
        pdf = (ROOT / "assets/sample.pdf").read_bytes()
        self.assertEqual(package(pdf), (ROOT / "sample-data.js").read_text(encoding="utf-8"))
        self.assertEqual(package(pdf), package(create_pdf()))
        rows = parse_pages(extract_text(pdf))
        self.assertEqual(len(rows), 8)
        self.assertEqual([row["source"] for row in rows], [2380, 1840, 920, 3600, 1840, 310, 310, 1280])
        self.assertEqual(rows[0]["evidence"], "Paid JPY: 2,380")

    def test_bad_discount_or_dropped_card_line_stops_packaging(self):
        pages = extract_text(create_pdf())
        wrong = [pages[0].replace("2,380", "2,830"), *pages[1:]]
        with self.assertRaises(ValueError):
            parse_pages(wrong)
        pages[-1] = "\n".join(line for line in pages[-1].splitlines() if not line.startswith("C03"))
        with self.assertRaises(ValueError):
            parse_pages(pages)

    def test_duplicate_page_is_rejected(self):
        pages = extract_text(create_pdf())
        with self.assertRaises(ValueError):
            parse_pages([*pages, pages[0]])


if __name__ == "__main__":
    unittest.main()
