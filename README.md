Automated GitHub Prototype Triage & Rubric Scoring Engine built for **PromptWars × Narayana! 2026** (Theme 07: GenAI & Developer Tools / Theme 10: Agentic AI & Automation).

`GitHub Repo URL / CSV` -> `FastAPI + GitHub REST API (2026-03-10)` -> `Python AST Forensics` -> `Gemini Structured Rubric Engine` -> `React Leaderboard`

```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
set GEMINI_API_KEY=your_api_key_here
uvicorn main:app --reload