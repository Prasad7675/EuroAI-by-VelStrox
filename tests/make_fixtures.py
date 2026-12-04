"""Create the small input files the suites upload (run automatically by run_all.py)."""
import os
from pypdf import PdfWriter


def text_pdf(path, lines):
    content = "BT /F1 12 Tf 72 720 Td 16 TL " + " ".join(f"({l}) Tj T*" for l in lines) + " ET"
    objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
            f"<< /Length {len(content)} >>\nstream\n{content}\nendstream",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, offs = "%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        offs.append(len(out)); out += f"{i} 0 obj\n{o}\nendobj\n"
    x = len(out)
    out += f"xref\n0 {len(objs)+1}\n0000000000 65535 f \n" + "".join(f"{o:010d} 00000 n \n" for o in offs)
    out += f"trailer\n<< /Size {len(objs)+1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF"
    open(path, "w").write(out)


def make(folder):
    os.makedirs(folder, exist_ok=True)
    p = lambda n: os.path.join(folder, n)
    text_pdf(p("sample.pdf"), ["VelStrox Pricing Guide 2026", "The starter website costs 500 dollars.", "Delivery takes 14 days."])
    blank = PdfWriter(); blank.add_blank_page(612, 792); blank.write(p("scanned.pdf"))   # page with no text layer
    enc = PdfWriter(); enc.add_blank_page(612, 792); enc.encrypt("secret", algorithm="RC4-128"); enc.write(p("encrypted.pdf"))
    open(p("notes.txt"), "w").write("Project notes: launch date is 5 March. Contact: sales@example.com")
    open(p("empty.txt"), "w").write("   \n")
    open(p("long.txt"), "w").write(("Filler paragraph about nothing in particular. " * 60 + "\n") * 12
                                   + "The secret code is SECRET-CODE-7421.\n" + ("More unrelated filler text here. " * 60 + "\n") * 3)
    open(p("fake.png"), "wb").write(b"\x89PNG\r\n\x1a\n" + os.urandom(200))
    return p


if __name__ == "__main__":
    make(os.path.join(os.path.dirname(__file__), "fixtures"))
