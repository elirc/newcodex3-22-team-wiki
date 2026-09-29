import { useMemo, useState } from "react";

type Revision = { version: number; title: string; body: string; summary: string };

const revisions: Revision[] = [
  { version: 3, title: "Engineering Handbook", body: "# Engineering Handbook\n\nUse RFCs for cross-team technical choices.", summary: "Added RFC guidance" },
  { version: 2, title: "Engineering Handbook", body: "# Engineering Handbook\n\nStart here for team practices and operational guides.", summary: "Expanded operations copy" },
  { version: 1, title: "Engineering Handbook", body: "# Engineering Handbook\n\nStart here for team practices.", summary: "Initial handbook" }
];

export default function App() {
  const [selectedVersion, setSelectedVersion] = useState(3);
  const [draft, setDraft] = useState(revisions[0]!.body);
  const selected = revisions.find((revision) => revision.version === selectedVersion)!;
  const wordCount = useMemo(() => draft.split(/\s+/).filter(Boolean).length, [draft]);

  return (
    <main className="wiki-shell">
      <aside className="tree">
        <h1>Team Wiki</h1>
        <button className="active">Engineering Handbook</button>
        <button>On-call Runbook</button>
        <button>Product RFCs</button>
      </aside>

      <section className="editor">
        <header>
          <div>
            <h2>{selected.title}</h2>
            <span>{wordCount} words</span>
          </div>
          <button>Save revision</button>
        </header>
        <textarea value={draft} onChange={(event) => setDraft(event.target.value)} />
      </section>

      <aside className="history">
        <h2>History</h2>
        {revisions.map((revision) => (
          <button key={revision.version} className={revision.version === selectedVersion ? "active" : ""} onClick={() => { setSelectedVersion(revision.version); setDraft(revision.body); }}>
            v{revision.version}
            <span>{revision.summary}</span>
          </button>
        ))}
      </aside>
    </main>
  );
}
