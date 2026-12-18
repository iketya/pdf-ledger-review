"""Create one fictional PDF, extract its text and package it for the offline UI."""
from io import BytesIO
import json
from pathlib import Path
import re

from pypdf import PdfReader
from reportlab.lib.colors import HexColor
from reportlab.pdfgen.canvas import Canvas

ROOT = Path(__file__).resolve().parents[1]

# Handwritten examples. No input folder, account, credentials or remote service.
RECEIPTS = (
    ("R01", "2026-04-02", "Orbit Paper", "Stationery", 2800, 420, "Cash"),
    ("R02", "2026-04-03", "Lumen Cafe", "Team lunch", 1840, 0, "Card"),
    ("R03", "2026-04-04", "Blue Parcel", "Delivery", 920, 0, "Cash"),
    ("R04", "2026-04-06", "Echo Desk", "Meeting room", 3600, 0, "Cash"),
)
CARD = (
    ("C01", "2026-04-03", "LUMEN CAFE", 1840),
    ("C02", "2026-04-07", "Loop Transit", 310),
    ("C03", "2026-04-07", "Loop Transit", 310),
    ("C04", "2026-04-08", "Mori Cloud", 1280),
)


def create_pdf():
    buffer = BytesIO()
    canvas = Canvas(buffer, pagesize=(420, 480), invariant=1, pageCompression=1)
    canvas.setTitle("Ledger Lens | Fictional documents")
    canvas.setAuthor("Ledger Lens Demo")
    canvas.setCreator("Ledger Lens Demo")

    def line(text, y, size=12, color="#1D3043", font="Courier"):
        canvas.setFillColor(HexColor(color))
        canvas.setFont(font, size)
        canvas.drawString(32, y, text)

    def header(title):
        line("LEDGER LENS    /    SAMPLE ONLY", 437, 11, "#087866", "Helvetica-Bold")
        line(title, 389, 23, font="Helvetica-Bold")
        canvas.setStrokeColor(HexColor("#ACCFC4"))
        canvas.line(32, 366, 388, 366)
        canvas.line(32, 68, 388, 68)

    def finish():
        line("FICTIONAL DATA   /   NOT VALID FOR PAYMENT", 39, 10, "#56716F")
        canvas.showPage()

    for ref, day, store, item, subtotal, discount, method in RECEIPTS:
        header("Receipt " + ref)
        for index, value in enumerate((
            "Date: " + day, "Merchant: " + store, "Item: " + item,
            "Method: " + method, f"Subtotal: {subtotal:,}", f"Discount: -{discount:,}" if discount else "Discount: 0",
        )):
            line(value, 332 - 30 * index)
        canvas.setFillColor(HexColor("#E7F6EF"))
        canvas.roundRect(32, 93, 356, 52, 5, fill=1, stroke=0)
        canvas.setFillColor(HexColor("#006955"))
        canvas.setFont("Courier-Bold", 16)
        canvas.drawString(46, 114, f"Paid JPY: {subtotal-discount:,}")
        finish()
    header("Card statement")
    line("ID   Date         Merchant            JPY", 332, 11, "#56716F")
    for index, (ref, day, store, amount) in enumerate(CARD):
        line(f"{ref}  {day}   {store:<16} {amount:>7,}", 286 - 34 * index, 11)
    line(f"Total JPY: {sum(row[-1] for row in CARD):,}", 109, 15, "#006955", "Courier-Bold")
    finish()
    canvas.save()
    return buffer.getvalue()


def extract_text(pdf):
    return [page.extract_text().strip() for page in PdfReader(BytesIO(pdf)).pages]


def parse_pages(pages):
    """Read the supplied template, rejecting missing fields and inconsistent totals."""
    result = []
    for page_no, text in enumerate(pages, 1):
        lines = [s.strip() for s in text.splitlines() if s.strip()]
        if lines[1].startswith("Receipt "):
            fields = dict(s.split(": ", 1) for s in lines if ": " in s)
            subtotal, discount, paid = (int(fields[key].replace(",", ""))
                                         for key in ("Subtotal", "Discount", "Paid JPY"))
            if subtotal + discount != paid or paid <= 0:
                raise ValueError("Receipt does not balance")
            result.append(dict(id=lines[1].split()[1], date=fields["Date"], merchant=fields["Merchant"],
                               method=fields["Method"], kind="receipt", page=page_no, item=fields["Item"],
                               subtotal=subtotal, discount=discount, source=paid, evidence=lines[-2]))
        elif lines[1] == "Card statement":
            amounts = []
            for line in lines[3:-2]:
                match = re.fullmatch(r"(C\d+)\s+(\d{4}-\d\d-\d\d)\s+(.+?)\s+([\d,]+)", line)
                if not match:
                    raise ValueError("Unrecognized statement row")
                ref, day, merchant, digits = match.groups()
                amount = int(digits.replace(",", ""))
                amounts.append(amount)
                result.append(dict(id=ref, date=day, merchant=merchant, method="Card", kind="card",
                                   page=page_no, source=amount, evidence=line))
            if not amounts or lines[-2] != f"Total JPY: {sum(amounts):,}":
                raise ValueError("Card total does not reconcile")
        else:
            raise ValueError("Unknown demo template")
    if len({r["id"] for r in result}) != len(result):
        raise ValueError("Duplicate document reference")
    return result


def package(pdf):
    rows = parse_pages(extract_text(pdf))
    return "window.SAMPLE = " + json.dumps(rows, ensure_ascii=False, indent=2) + ";\n"


if __name__ == "__main__":
    pdf = create_pdf()
    payload = package(pdf)
    (ROOT / "assets").mkdir(exist_ok=True)
    (ROOT / "assets/sample.pdf").write_bytes(pdf)
    (ROOT / "sample-data.js").write_text(payload, encoding="utf-8", newline="\n")
