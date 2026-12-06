import ast
import base64
import csv
import io
import os
import re
from typing import List
from dotenv import load_dotenv
import httpx
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

load_dotenv(override=True)

app = FastAPI(title="RepoPulse H2S API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
GITHUB_TOKEN = os.environ.get("GITHUB_TOKEN", "").strip()
client = genai.Client(api_key=GEMINI_API_KEY)


class RepoScorecard(BaseModel):
    repo_url: str
    project_name: str
    technical_depth_score: int = Field(description="Out of 35")
    originality_score: int = Field(description="Out of 30")
    setup_readiness_score: int = Field(description="Out of 20")
    code_hygiene_score: int = Field(description="Out of 15")
    total_score: int = Field(description="Total score out of 100")
    verdict: str = Field(description="Shortlist, Manual Review, or Reject")
    tech_stack_detected: List[str]
    executive_summary: List[str]
    red_flags: List[str]


def parse_github_url(repo_url: str):
    match = re.search(r"github\.com/([^/]+)/([^/]+?)(?:\.git|/|$)", repo_url.strip())
    if not match:
        raise HTTPException(status_code=400, detail=f"Invalid GitHub URL: {repo_url}")
    return match.group(1), match.group(2)


def analyze_python_ast(code_text: str) -> dict:
    try:
        tree = ast.parse(code_text)
        functions = sum(isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) for n in ast.walk(tree))
        classes = sum(isinstance(n, ast.ClassDef) for n in ast.walk(tree))
        imports = sum(isinstance(n, (ast.Import, ast.ImportFrom)) for n in ast.walk(tree))
        return {"functions": functions, "classes": classes, "imports": imports}
    except SyntaxError:
        return {"functions": 0, "classes": 0, "imports": 0}


async def fetch_repo_forensics(owner: str, repo: str) -> dict:
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "RepoPulse-H2S",
    }
    if GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"

    async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as http:
        repo_resp = await http.get(f"https://api.github.com/repos/{owner}/{repo}", headers=headers)
        if repo_resp.status_code != 200:
            msg = repo_resp.json().get("message", "Repo not accessible")
            raise HTTPException(status_code=repo_resp.status_code, detail=f"GitHub API ({repo_resp.status_code}): {msg}")
        repo_meta = repo_resp.json()
        default_branch = repo_meta.get("default_branch", "main")

        tree_resp = await http.get(
            f"https://api.github.com/repos/{owner}/{repo}/git/trees/{default_branch}?recursive=1",
            headers=headers,
        )
        tree_items = tree_resp.json().get("tree", []) if tree_resp.status_code == 200 else []

        commits_resp = await http.get(
            f"https://api.github.com/repos/{owner}/{repo}/commits?per_page=30",
            headers=headers,
        )
        commits = commits_resp.json() if commits_resp.status_code == 200 else []
        commit_messages = [c.get("commit", {}).get("message", "").splitlines()[0] for c in commits[:10]]

        ignore_dirs = ("node_modules/", ".git/", "venv/", "__pycache__/", "dist/", "build/")
        source_files = [
            item["path"]
            for item in tree_items
            if item["type"] == "blob" and not item["path"].startswith(ignore_dirs)
        ]

        code_samples = []
        ast_totals = {"functions": 0, "classes": 0, "imports": 0}
        priority_files = [
            p for p in source_files
            if p.lower().endswith(("readme.md", "requirements.txt", "package.json", ".py", ".js", ".jsx", ".ts", ".tsx"))
        ][:10]

        for path in priority_files:
            file_resp = await http.get(
                f"https://api.github.com/repos/{owner}/{repo}/contents/{path}",
                headers=headers,
            )
            if file_resp.status_code == 200:
                content_b64 = file_resp.json().get("content", "")
                decoded = base64.b64decode(content_b64).decode("utf-8", errors="ignore")[:3500]
                code_samples.append(f"--- FILE: {path} ---\n{decoded}")
                if path.endswith(".py"):
                    stats = analyze_python_ast(decoded)
                    for k in ast_totals:
                        ast_totals[k] += stats[k]

        return {
            "owner": owner,
            "repo": repo,
            "description": repo_meta.get("description") or "No description",
            "recent_commits_count": len(commits),
            "commit_messages": commit_messages,
            "total_files": len(source_files),
            "file_list": source_files[:60],
            "ast_totals": ast_totals,
            "code_samples": "\n\n".join(code_samples),
        }


async def score_single_repo(repo_url: str) -> RepoScorecard:
    if not GEMINI_API_KEY:
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY is missing in backend/.env")

    owner, repo = parse_github_url(repo_url)
    forensics = await fetch_repo_forensics(owner, repo)

    prompt = f"""
    You are a technical hackathon evaluator for Hack2Skill.
    Audit this GitHub repository purely on its code, commit history, and documentation.

    REPOSITORY DATA:
    - URL: {repo_url}
    - Name: {owner}/{repo}
    - Description: {forensics['description']}
    - Recent Commits Count: {forensics['recent_commits_count']}
    - Recent Commit Messages: {forensics['commit_messages']}
    - Total Source Files: {forensics['total_files']}
    - Python AST Metrics: {forensics['ast_totals']}
    - File Tree Sample: {forensics['file_list']}

    SOURCE CODE & CONFIG FILES:
    {forensics['code_samples']}
    """

    try:
        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=RepoScorecard,
                temperature=0.2,
            ),
        )
        return RepoScorecard.model_validate_json(response.text)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gemini API error: {str(exc)}")


@app.post("/evaluate", response_model=RepoScorecard)
async def evaluate_repo(repo_url: str):
    return await score_single_repo(repo_url)


@app.post("/evaluate-batch", response_model=List[RepoScorecard])
async def evaluate_batch_csv(file: UploadFile = File(...)):
    raw_text = (await file.read()).decode("utf-8", errors="ignore")
    reader = csv.reader(io.StringIO(raw_text))
    urls = []
    for row in reader:
        for cell in row:
            if "github.com/" in cell:
                urls.append(cell.strip())
    results = []
    for url in urls[:25]:
        try:
            results.append(await score_single_repo(url))
        except Exception:
            continue
    return sorted(results, key=lambda r: r.total_score, reverse=True)
