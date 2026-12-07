import React, { useState } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const SAMPLE_REPOS = [
  "https://github.com/tiangolo/fastapi",
  "https://github.com/pallets/flask",
];

export default function App() {
  const [repoUrl, setRepoUrl] = useState("");
  const [csvFile, setCsvFile] = useState(null);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const evaluateSingle = async (urlToTest) => {
    const target = (urlToTest || repoUrl).trim();
    if (!target) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `${API_BASE}/evaluate?repo_url=${encodeURIComponent(target)}`,
        { method: "POST" }
      );
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Evaluation failed");
      }
      const data = await res.json();
      setResults((prev) => [data, ...prev]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const evaluateBatch = async (e) => {
    e.preventDefault();
    if (!csvFile) return;
    setLoading(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", csvFile);
      const res = await fetch(`${API_BASE}/evaluate-batch`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error("Batch CSV evaluation failed");
      const data = await res.json();
      setResults(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const badgeColor = (verdict) => {
    if (verdict === "Shortlist") return "bg-emerald-500/20 text-emerald-300 border-emerald-500/40";
    if (verdict === "Manual Review") return "bg-amber-500/20 text-amber-300 border-amber-500/40";
    return "bg-rose-500/20 text-rose-300 border-rose-500/40";
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10 font-sans">
      <div className="max-w-6xl mx-auto space-y-8">
        <header className="flex flex-col md:flex-row md:items-center md:justify-between border-b border-slate-800 pb-6 gap-4">
          <div>
            <span className="text-xs uppercase tracking-widest text-indigo-400 font-semibold">
              PromptWars × Narayana! 2026
            </span>
            <h1 className="text-3xl font-bold mt-1">RepoPulse H2S</h1>
            <p className="text-slate-400 text-sm mt-1">
              Automated GitHub Prototype Triage & Rubric Scoring Engine
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_REPOS.map((sample) => (
              <button
                key={sample}
                onClick={() => {
                  setRepoUrl(sample);
                  evaluateSingle(sample);
                }}
                disabled={loading}
                className="text-xs bg-slate-900 hover:bg-slate-800 border border-slate-700 px-3 py-2 rounded-lg transition"
              >
                Test: {sample.replace("https://github.com/", "")}
              </button>
            ))}
          </div>
        </header>

        <div className="grid md:grid-cols-2 gap-6">
          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="font-semibold text-lg">Single Repository Audit</h2>
            <div className="flex gap-2">
              <input
                type="url"
                placeholder="https://github.com/username/repository"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
              />
              <button
                onClick={() => evaluateSingle()}
                disabled={loading || !repoUrl}
                className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2 rounded-lg text-sm font-medium transition"
              >
                {loading ? "Scanning..." : "Audit Repo"}
              </button>
            </div>
          </div>

          <form
            onSubmit={evaluateBatch}
            className="bg-slate-900/70 border border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="font-semibold text-lg">Bulk CSV Triage (Organizer Mode)</h2>
            <div className="flex gap-2 items-center">
              <input
                type="file"
                accept=".csv"
                onChange={(e) => setCsvFile(e.target.files?.[0] || null)}
                className="flex-1 text-sm text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-800 file:text-slate-200 hover:file:bg-slate-700"
              />
              <button
                type="submit"
                disabled={loading || !csvFile}
                className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2 rounded-lg text-sm font-medium transition"
              >
                {loading ? "Processing..." : "Rank CSV"}
              </button>
            </div>
          </form>
        </div>

        {error && (
          <div className="bg-rose-950/60 border border-rose-700 text-rose-200 px-4 py-3 rounded-lg text-sm">
            {error}
          </div>
        )}

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">
              Evaluation Leaderboard ({results.length})
            </h2>
            {results.length > 0 && (
              <button
                onClick={() => setResults([])}
                className="text-xs text-slate-400 hover:text-slate-200"
              >
                Clear Results
              </button>
            )}
          </div>

          {results.length === 0 ? (
            <div className="border border-dashed border-slate-800 rounded-xl p-10 text-center text-slate-500 text-sm">
              Paste a GitHub repository URL or upload a submission CSV to generate rubric scorecards.
            </div>
          ) : (
            <div className="space-y-4">
              {results.map((item, idx) => (
                <div
                  key={`${item.repo_url}-${idx}`}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-3">
                        <a
                          href={item.repo_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-lg font-bold text-indigo-400 hover:underline"
                        >
                          {item.project_name}
                        </a>
                        <span
                          className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${badgeColor(
                            item.verdict
                          )}`}
                        >
                          {item.verdict}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {item.tech_stack_detected.map((tech) => (
                          <span
                            key={tech}
                            className="text-xs bg-slate-800 text-slate-300 px-2 py-0.5 rounded"
                          >
                            {tech}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-3xl font-extrabold text-white">
                        {item.total_score}
                        <span className="text-sm font-normal text-slate-400">/100</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-1">
                        Depth {item.technical_depth_score}/35 · Orig {item.originality_score}/30 · Setup{" "}
                        {item.setup_readiness_score}/20 · Hygiene {item.code_hygiene_score}/15
                      </div>
                    </div>
                  </div>

                  <div className="grid md:grid-cols-2 gap-4 pt-3 border-t border-slate-800 text-sm">
                    <div>
                      <h3 className="text-xs uppercase tracking-wider text-slate-400 font-semibold mb-1.5">
                        Executive Audit Summary
                      </h3>
                      <ul className="list-disc list-inside space-y-1 text-slate-300">
                        {item.executive_summary.map((point, i) => (
                          <li key={i}>{point}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-xs uppercase tracking-wider text-slate-400 font-semibold mb-1.5">
                        Detected Flags & Gaps
                      </h3>
                      {item.red_flags.length === 0 ? (
                        <p className="text-emerald-400 text-xs">No critical flags detected.</p>
                      ) : (
                        <ul className="list-disc list-inside space-y-1 text-rose-300">
                          {item.red_flags.map((flag, i) => (
                            <li key={i}>{flag}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
