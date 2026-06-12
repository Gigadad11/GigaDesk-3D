import os
import json
import re

try:
    import fitz  # PyMuPDF
    PDF_AVAILABLE = True
except ImportError:
    PDF_AVAILABLE = False

try:
    import anthropic
    AI_AVAILABLE = True
except ImportError:
    AI_AVAILABLE = False


def extract_text_from_pdf(filepath: str) -> str:
    if not PDF_AVAILABLE:
        raise RuntimeError("PyMuPDF not installed. Run: pip install PyMuPDF")

    doc = fitz.open(filepath)
    pages = []
    for page in doc:
        text = page.get_text()
        if text.strip():
            pages.append(text)
    doc.close()
    return "\n\n--- PAGE BREAK ---\n\n".join(pages[:20])  # Limit to first 20 pages


def parse_metadata_with_ai(text: str) -> dict:
    api_key = os.getenv("ANTHROPIC_API_KEY", "")
    if not api_key or not AI_AVAILABLE:
        return parse_metadata_heuristic(text)

    client = anthropic.Anthropic(api_key=api_key)
    prompt = f"""Extract key project information from this construction document text.
Return ONLY a JSON object with these fields (use null for missing):
{{
  "project_name": "string",
  "project_number": "string",
  "client": "string",
  "engineer": "string",
  "location": "string",
  "description": "string (2-3 sentences max)",
  "scale": "string",
  "drawing_date": "string",
  "phase": "string (e.g. Preliminary, Final Design, Construction)",
  "disciplines": ["list of disciplines found, e.g. Civil, Structural, Grading"]
}}

Document text (first 4000 chars):
{text[:4000]}"""

    try:
        message = client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=512,
            messages=[{"role": "user", "content": prompt}],
        )
        content = message.content[0].text.strip()
        json_match = re.search(r"\{.*\}", content, re.DOTALL)
        if json_match:
            return json.loads(json_match.group())
    except Exception:
        pass

    return parse_metadata_heuristic(text)


def parse_metadata_heuristic(text: str) -> dict:
    metadata = {
        "project_name": None,
        "project_number": None,
        "client": None,
        "engineer": None,
        "location": None,
        "description": None,
        "scale": None,
        "drawing_date": None,
        "phase": None,
        "disciplines": [],
    }

    lines = [l.strip() for l in text.split("\n") if l.strip()]

    for line in lines[:50]:
        if re.search(r"project\s*(name|title)", line, re.I) and not metadata["project_name"]:
            metadata["project_name"] = line
        if re.search(r"project\s*no|proj\.\s*no|project\s*number", line, re.I) and not metadata["project_number"]:
            m = re.search(r"[\w\-]{4,20}", line.split(":")[-1])
            if m:
                metadata["project_number"] = m.group()
        if re.search(r"scale\s*:", line, re.I):
            metadata["scale"] = line
        if re.search(r"\d{1,2}[/-]\d{1,2}[/-]\d{2,4}", line):
            if not metadata["drawing_date"]:
                metadata["drawing_date"] = line

    for word in ["Civil", "Structural", "Grading", "Drainage", "Survey", "Utility", "Traffic", "Landscape"]:
        if word.lower() in text.lower():
            metadata["disciplines"].append(word)

    return metadata


def process_pdf(filepath: str) -> dict:
    text = extract_text_from_pdf(filepath)
    metadata = parse_metadata_with_ai(text)
    metadata["page_count"] = None

    try:
        doc = fitz.open(filepath)
        metadata["page_count"] = len(doc)
        doc.close()
    except Exception:
        pass

    return metadata
