"""
Resume Parsing Service
Extracts structured information from PDF resumes using text extraction and skill dictionary matching.
"""

import io
import re
import json
import os
import pymupdf as fitz
from typing import Dict, Any, List, Optional, Tuple
from pypdf import PdfReader


def load_skills_dictionary() -> Tuple[List[str], Dict[str, str]]:
    """Load canonical skills and aliases from JSON dictionary."""
    dict_path = os.path.join(os.path.dirname(__file__), "..", "utils", "skills_dictionary.json")
    try:
        with open(dict_path, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data.get("skills", []), data.get("aliases", {})
    except Exception:
        return [], {}


CANONICAL_SKILLS, SKILL_ALIASES = load_skills_dictionary()


def extract_text_from_pdf_bytes(pdf_bytes: bytes) -> str:
    if not pdf_bytes:
        return ""

    # Primary extraction using PyMuPDF
    try:
        pages = []

        with fitz.open(stream=pdf_bytes, filetype="pdf") as doc:
            for page in doc:
                text = page.get_text("text", sort=True)

                if text.strip():
                    pages.append(text)

        result = "\n".join(pages).strip()

        if result:
            return result

    except Exception:
        pass

    # Fallback using existing pypdf library
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))

        pages = []

        for page in reader.pages:
            text = page.extract_text()

            if text:
                pages.append(text)

        return "\n".join(pages).strip()

    except Exception:
        return ""

def clean_and_normalize_text(text: str) -> str:
    """Normalize whitespace, Unicode ligatures, and clean non-printable characters."""
    if not text:
        return ""
    import unicodedata
    # Normalize unicode ligatures (e.g. fi, fl) and characters
    text = unicodedata.normalize("NFKD", text)
    # Normalize dashes and carriage returns
    text = text.replace("–", "-").replace("—", "-")
    text = re.sub(r"\r+", "", text)

    # Check if text suffers from the word-per-line PDF artifact (e.g. \n \n between almost every word)
    lines = [line.strip() for line in text.split("\n") if line.strip()]
    if lines and (sum(len(line.split()) for line in lines) / len(lines)) < 2.5:
        # Separate bullet symbols so bullets stay on newlines
        text = re.sub(r"[●•]\s*", "\n• ", text)
        # Protect paragraph breaks (3 or more consecutive newlines with spaces)
        text = re.sub(r"(?:\n\s*){3,}", "<<<PARAGRAPH>>>", text)
        # Collapse single/double newlines between words into a single space
        text = re.sub(r"\n\s*\n", " ", text)
        text = re.sub(r"\n", " ", text)
        text = text.replace("<<<PARAGRAPH>>>", "\n\n")
        # Put bullets back on clean newlines
        text = re.sub(r"\s*•\s*", "\n• ", text)

    # Collapse horizontal spaces and tabs into single space
    text = re.sub(r"[ \t]+", " ", text)
    # Collapse more than 2 consecutive linebreaks
    text = re.sub(r"\n{3,}", "\n\n", text)
    # Remove control characters except standard whitespace
    text = "".join(ch for ch in text if ch.isprintable() or ch in ("\n", " "))
    return text.strip()



def extract_email(text: str) -> Optional[str]:
    """Extract email address using standard RFC pattern."""
    match = re.search(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", text)
    return match.group(0) if match else None


def extract_phone(text: str) -> Optional[str]:
    """Extract candidate phone number."""
    match = re.search(r"(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}", text)
    return match.group(0).strip() if match else None


def extract_social_links(
    text: str
) -> Tuple[Optional[str], Optional[str]]:

    gh_match = re.search(
        r"(?:https?://)?(?:www\.)?github\.com/[a-zA-Z0-9_-]+",
        text,
        re.IGNORECASE
    )

    li_match = re.search(
        r"(?:https?://)?(?:www\.)?linkedin\.com/in/[a-zA-Z0-9_/-]+",
        text,
        re.IGNORECASE
    )

    github_url = gh_match.group(0) if gh_match else None
    linkedin_url = li_match.group(0) if li_match else None

    if github_url and not github_url.startswith("http"):
        github_url = "https://" + github_url

    if linkedin_url and not linkedin_url.startswith("http"):
        linkedin_url = "https://" + linkedin_url

    return github_url, linkedin_url


def extract_candidate_name(text: str) -> Optional[str]:
    """Extract candidate name from the top header lines."""
    lines = [line.strip() for line in text.split("\n") if line.strip()]
    for line in lines[:5]:
        # Filter out lines containing email, URL, or phone
        if "@" in line or "http" in line or "www." in line or re.search(r"\d", line):
            continue
        words = line.split()
        cand = []
        for w in words:
            if re.match(r"^[A-Z][a-zA-Z.'-]*$", w) and not re.match(
                r"^(B\.?Tech|M\.?Tech|B\.?E|BCA|MCA|Computer|Engineering|Resume|Curriculum)$",
                w,
                re.IGNORECASE
            ):
                cand.append(w)
            else:
                break
        if 2 <= len(cand) <= 4:
            return " ".join(cand).title()
    return None


def extract_skills(text: str) -> List[str]:
    """Detect skills using canonical dictionary and alias mappings with boundary-safe regex."""
    if not text:
        return []

    found_skills = set()
    lowered_text = text.lower()

    # 1. Match aliases first and map to canonical name
    for alias, canonical in SKILL_ALIASES.items():
        pattern = r"(?<![a-zA-Z0-9])" + re.escape(alias.lower()) + r"(?![a-zA-Z0-9])"
        if re.search(pattern, lowered_text):
            found_skills.add(canonical)

    # 2. Match canonical skills
    for skill in CANONICAL_SKILLS:
        pattern = r"(?<![a-zA-Z0-9])" + re.escape(skill.lower()) + r"(?![a-zA-Z0-9])"
        if re.search(pattern, lowered_text):
            found_skills.add(skill)

    return sorted(list(found_skills))


def extract_education(text: str) -> Optional[Dict[str, Any]]:
    """Extract education details: institution, degree, field of study/branch, graduation year."""
    degree_patterns = [
        r"\b(B\.?Tech(?:nology)?|B\.?E\.?|Bachelor(?:\s+of\s+(?:Technology|Engineering|Science|Arts|Computer Applications))?|B\.?S\.?|BCA)\b",
        r"\b(M\.?Tech(?:nology)?|M\.?E\.?|Master(?:\s+of\s+(?:Technology|Engineering|Science|Arts|Computer Applications))?|M\.?S\.?|MCA|MBA)\b",
        r"\b(Ph\.?D|Doctorate)\b"
    ]

    field_patterns = [
        r"\b(Computer Science"
        r"(?:\s+(?:and|&)\s+Engineering|\s+Engineering)?"
        r"|Information Technology"
        r"|Artificial Intelligence"
        r"|Data Science"
        r"|Software Engineering"
        r"|Electronics"
        r"|Electrical Engineering"
        r"|Mechanical Engineering)\b"
        r"(?:\s*\([^)]+\))?"
    ]

    institution_keywords = [
        r"([A-Z][a-zA-Z\s&.,'-]*(?:University|Institute|College|Academy|Polytechnic)[a-zA-Z\s&.,'-]*)"
    ]

    degree = None
    for pattern in degree_patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            degree = match.group(0).strip()
            break

    field_of_study = None
    for pattern in field_patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            field_of_study = match.group(0).strip()
            break

    institution = None
    for pattern in institution_keywords:
        match = re.search(pattern, text)
        if match:
            cand = match.group(0).strip()
            cand = re.split(r"[\n\r|]", cand)[0].strip()
            if len(cand) <= 80:
                institution = cand
                break

    year_range = re.search(
        r"\b(20\d{2})\s*[-–—]\s*(20\d{2})\b",
        text
    )

    expected_year = re.search(
        r"(?:expected|graduation|graduating)"
        r"\s*[:\-]?\s*(20\d{2})",
        text,
        re.IGNORECASE
    )
        # Extract CGPA
    cgpa = None

    cgpa_match = re.search(
        r"\bCGPA\s*[:=\-]?\s*(\d{1,2}(?:\.\d+)?)",
        text,
        re.IGNORECASE
    )

    if not cgpa_match:
        cgpa_match = re.search(
            r"\b(\d{1,2}(?:\.\d+)?)\s*CGPA\b",
            text,
            re.IGNORECASE
        )

    if cgpa_match:
        value = float(cgpa_match.group(1))

        if 0 <= value <= 10:
            cgpa = value
    graduation_year = None

    if year_range:
        graduation_year = year_range.group(2)

    elif expected_year:
        graduation_year = expected_year.group(1)

    if institution or degree or field_of_study or graduation_year:
        return {
            "institution": institution,
            "degree": degree,
            "fieldOfStudy": field_of_study,
            "branch": field_of_study,
            "graduationYear": graduation_year,
            "cgpa": cgpa
        }
    return None

def extract_projects(text: str) -> List[Dict[str, Any]]:
    projects = []
    current_project = None

    lines = [
        line.strip()
        for line in text.splitlines()
        if line.strip()
    ]

    action_pattern = (
        r"^(Developed|Built|Created|Implemented|Designed|"
        r"Used|Integrated|Deployed|Trained|Improved|"
        r"Worked|Managed|Applied|Utilized|Performed|"
        r"Optimized|Collaborated|Engineered)\b"
    )

    for line in lines:

        # Detect bullet points and description sentences
        is_bullet = bool(
            re.match(r"^[-•●▪*]\s+", line)
        )

        clean_line = re.sub(
            r"^[-•●▪*]\s+", "", line
        ).strip()

        if not clean_line:
            continue

        is_description = bool(
            re.match(
                action_pattern,
                clean_line,
                re.IGNORECASE
            )
        )

        # Detect technology and project metadata
        is_metadata = bool(
            re.search(
                r"^(Independent project|Team project|"
                r"Academic project|Personal project|"
                r"Technologies|Tech Stack|Tools|Stack)\b",
                clean_line,
                re.IGNORECASE
            )
        )
        # Detect standalone technology stack lines
                # Detect project category subtitles
        is_project_subtitle = bool(
            re.fullmatch(
                r"(?:[\w&/.-]+\s+){1,6}Project(?:\s*\|\s*.+)?",
                clean_line,
                re.IGNORECASE
            )
        )

        if (
            current_project
            and not current_project["description"]
            and is_project_subtitle
            and not is_bullet
            and not is_description
        ):
            is_metadata = True
        detected_skills = extract_skills(clean_line)

        if (
            current_project
            and clean_line.count(",") >= 2
            and len(detected_skills) >= 3
            and not is_description
            and not is_bullet
        ):
            is_metadata = True
        if is_metadata:
            if current_project:
                techs = extract_skills(clean_line)

                current_project["technologies"] = sorted(
                    set(
                        current_project["technologies"]
                        + techs
                    )
                )

                current_project["techStack"] = (
                    current_project["technologies"].copy()
                )

            continue

        # Detect potential project titles
        is_title = (
            not is_bullet
            and not is_description
            and not is_metadata
            and 1 <= len(clean_line.split()) <= 12
            and clean_line[0].isupper()
            and not clean_line.endswith((".", ",", ";"))
        )

        if is_title:
            if current_project:
                projects.append(current_project)

            current_project = {
                "title": clean_line.split("|")[0].strip(),
                "description": "",
                "technologies": extract_skills(clean_line),
                "techStack": extract_skills(clean_line),
                "githubUrl": None,
                "liveUrl": None
            }

        elif current_project:
            current_project["description"] = (
                current_project["description"]
                + " "
                + clean_line
            ).strip()

    if current_project:
        projects.append(current_project)

    # Extract additional technologies from descriptions
    for project in projects:
        techs = extract_skills(project["description"])

        project["technologies"] = sorted(
            set(project["technologies"] + techs)
        )

        project["techStack"] = (
            project["technologies"].copy()
        )

    return projects

def extract_certifications(text: str) -> List[str]:
    """Extract entries from the already isolated certification section."""
    certifications = []
    for line in text.splitlines():
        for part in line.split("|"):
            cleaned = re.sub(r"^\s*(?:[-•*>●▪]\s*|\d+[.)]\s+)", "", part).strip()
            if 4 <= len(cleaned) <= 120 and not re.fullmatch(r"[0-9\s.,-]+", cleaned):
                if cleaned not in certifications:
                    certifications.append(cleaned)
    return certifications[:6]


def split_resume_sections(text):
    headings = {
        "PROFILE": "summary",
        "SUMMARY": "summary",
        "PROFESSIONAL SUMMARY": "summary",
        "ABOUT ME": "summary",
        "OBJECTIVE": "summary",
        "EDUCATION": "education",
        "ACADEMIC BACKGROUND": "education",
        "ACADEMIC QUALIFICATIONS": "education",
        "PROJECTS": "projects",
        "ACADEMIC PROJECTS": "projects",
        "PERSONAL PROJECTS": "projects",
        "TECHNICAL PROJECTS": "projects",
        "KEY PROJECTS": "projects",
        "SKILLS": "skills",
        "TECHNICAL SKILLS": "skills",
        "CERTIFICATIONS": "certifications",
        "CERTIFICATES": "certifications",
        "LICENSES": "certifications",
        "ACCREDITATIONS": "certifications",
        "LICENSES & CERTIFICATIONS": "certifications",
        "LICENSES AND CERTIFICATIONS": "certifications",
        "PROFESSIONAL CERTIFICATIONS": "certifications",
        "EXPERIENCE": "experience",
        "WORK EXPERIENCE": "experience",
        "ACHIEVEMENTS": "achievements",
        "INTERESTS": "interests",
        "LANGUAGES": "languages"
    }

    sections = {"header": []}
    current_section = "header"

    for line in text.splitlines():
        line = line.strip()

        if not line:
            continue

        heading = line.upper().rstrip(":").strip()

        if heading in headings:
            current_section = headings[heading]
            sections.setdefault(current_section, [])
        else:
            sections[current_section].append(line)

    return {
        key: "\n".join(value)
        for key, value in sections.items()
    }

def generate_headline(summary, skills):

    summary = (summary or "").lower()

    skills = [skill.lower() for skill in skills]

    roles = []

    # Identify academic background
    if "computer science" in summary:
        roles.append("Computer Science Undergraduate")

    elif "student" in summary:
        roles.append("Student")

    # Identify full-stack development
    if (
        "full-stack" in summary
        or "full stack" in summary
        or (any(skill in skills for skill in ("react", "react.js", "reactjs"))
            and "node.js" in skills)
    ):
        roles.append("Full-Stack Development")

    # Identify machine learning
    if (
        "machine learning" in summary
        or "machine learning" in skills
    ):
        roles.append("Machine Learning")

    # Identify data science
    elif (
        "data science" in summary
        or "data science" in skills
    ):
        roles.append("Data Science")

    # Identify cloud computing
    if len(roles) < 3 and (
        "azure" in skills or "aws" in skills
    ):
        roles.append("Cloud Computing")

    if roles:
        return " | ".join(roles[:3])

    return "Aspiring Software Engineer"

def parse_resume_bytes(pdf_bytes: bytes, filename: str = "resume.pdf") -> Dict[str, Any]:
    """
    Main parser execution function.
    Reads PDF bytes, cleans text, extracts all structured fields, and returns a structured dictionary.
    """
    text = extract_text_from_pdf_bytes(pdf_bytes)
    cleaned_text = clean_and_normalize_text(text)

    # If document has no extractable text (e.g. image-only or scanned PDF)
    if not cleaned_text:
        return {
            "name": None,
            "email": None,
            "phone": None,
            "headline": None,
            "githubUrl": None,
            "linkedinUrl": None,
            "summary": "Document contains no readable text layer (may be scanned or an image).",
            "skills": [],
            "education": None,
            "projects": [],
            "certifications": []
        }
    sections = split_resume_sections(cleaned_text)
    skills = extract_skills(cleaned_text)
    education = extract_education(
        sections.get("education", "")
    )
    projects = extract_projects(
        sections.get("projects", "")
    )
    certifications = extract_certifications(sections.get("certifications", ""))
    name = extract_candidate_name(cleaned_text)
    email = extract_email(cleaned_text)
    phone = extract_phone(cleaned_text)

    github_url, linkedin_url = extract_social_links(cleaned_text)

    headline = None

    header_lines = sections.get("header", "").splitlines()

    for line in header_lines[1:]:
        if (
            "@" not in line
            and "linkedin" not in line.lower()
            and "github" not in line.lower()
            and not re.search(r"\d{7,}", line)
            and not re.search(r"https?://", line)
        ):
            headline = line.strip()
            break

    summary = " ".join(sections.get("summary", "").split()) or None

    if not headline:
        headline = generate_headline(summary, skills)

    return {
        "name": name,
        "email": email,
        "phone": phone,
        "headline": headline,
        "githubUrl": github_url,
        "linkedinUrl": linkedin_url,
        "summary": summary,
        "skills": skills,
        "education": education,
        "projects": projects,
        "certifications": certifications
    }
