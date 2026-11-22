#!/usr/bin/env node
/**
 * Builds normalized app content from the source files in content/source/<paper>/:
 *   paper.json      questions as extracted from the PDF
 *   solutions.json  answers + EN/BN explanations (source of truth for answers)
 *   topic-map.json  "section-number" -> topic name
 *   patches.json    editorial fixes (stem fixes, flags, topic overrides, notes)
 *
 * Output: content/generated/{index,topics,concepts}.json and content/generated/papers/<id>.json
 * Source files are never modified. Run: npm run content
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const CONTENT = path.join(ROOT, "content");
const OUT = path.join(CONTENT, "generated");
const LABELS = ["A", "B", "C", "D", "E"];
const SUBJECTS = { language: "english", mathematics: "math", analytical: "analytical", writing: "writing" };

const readJson = (p, fallback) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : fallback);
const writeJson = (p, data) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
};

const warnings = [];
const warn = (msg) => warnings.push(msg);

const topics = readJson(path.join(CONTENT, "topics.json"), []);
const concepts = readJson(path.join(CONTENT, "concepts.json"), []);
const topicByAlias = new Map();
for (const t of topics) {
  topicByAlias.set(t.id, t.id);
  topicByAlias.set(t.name.en, t.id);
  for (const a of t.aliases ?? []) topicByAlias.set(a, t.id);
}
const conceptIds = new Set(concepts.map((c) => c.id));
const topicCounts = Object.fromEntries(topics.map((t) => [t.id, 0]));

const { papers: paperConfigs } = readJson(path.join(CONTENT, "papers.config.json"), { papers: [] });
const index = [];

for (const cfg of paperConfigs) {
  const dir = path.join(CONTENT, "source", cfg.sourceDir);
  const src = readJson(path.join(dir, "paper.json"));
  const sol = readJson(path.join(dir, "solutions.json"), { items: {} }).items;
  const topicMap = readJson(path.join(dir, "topic-map.json"), {});
  const patches = readJson(path.join(dir, "patches.json"), {});
  const pid = cfg.id;

  const sectionsFull = [];
  const groups = {};
  const questions = {};

  for (const part of src.parts) {
    for (const s of part.sections) {
      const sectionId = `${pid}:s${s.section_no}`;
      const subject = SUBJECTS[s.subject] ?? s.subject;
      const isWriting = subject === "writing";
      const section = {
        id: sectionId,
        no: s.section_no,
        part: isWriting ? "writing" : "mcq",
        subject,
        name: { en: s.source_section_label.replace(/^Section\s+\d+:\s*/i, "").replace(/^Part\s+[IVX]+:\s*/i, "").replace(/\s*\[.*\]$/, "") },
        groupIds: [],
        questionCount: 0,
      };

      s.groups.forEach((g, gi) => {
        const groupId = `${sectionId}:g${gi + 1}`;
        let instruction = g.instruction ?? null;
        let sharedOptions = null;

        // Data-sufficiency style: options live in the instruction text.
        const allEmpty = g.questions.every((q) => (q.options ?? []).length === 0);
        if (instruction && allEmpty && g.questions.some((q) => q.question_type !== "essay")) {
          const lines = instruction.split("\n");
          const opts = lines
            .map((l) => l.match(/^([A-E])\.\s*(.+)$/))
            .filter(Boolean)
            .map((m) => ({ label: m[1], text: m[2].trim() }));
          if (opts.length === 5) {
            sharedOptions = opts;
            instruction = lines.filter((l) => !/^[A-E]\.\s/.test(l)).join("\n").trim();
          }
        }

        const firstKey = `${s.section_no}-${g.questions[0]?.number}`;
        const group = {
          id: groupId,
          sectionId,
          label: g.source_group_label ?? null,
          instruction,
          ...(patches.groupNotes?.[firstKey] ? { note: patches.groupNotes[firstKey] } : {}),
          stimulus: { passage: g.stimulus?.passage ?? null, image: g.stimulus?.image ?? null, table: g.stimulus?.table ?? null },
          sharedOptions,
          questionIds: [],
        };

        for (const q of g.questions) {
          const key = `${s.section_no}-${q.number}`;
          const id = `${pid}:${key}`;
          const s2 = sol[key] ?? {};

          // Stem: strip printed numbering ("31. ", "A. "), then apply patches.
          let stem = q.stem;
          let label;
          if (q.question_type === "essay") {
            const m = stem.match(/^([A-Z])\.\s+/);
            if (m) { label = m[1]; stem = stem.slice(m[0].length); }
          } else {
            stem = stem.replace(/^\d+\.\s*/, "");
          }
          for (const [from, to] of patches.stemReplace?.[key] ?? []) {
            if (!stem.includes(from)) warn(`${key}: stem patch not found: ${from}`);
            stem = stem.split(from).join(to);
          }

          const options = (q.options ?? []).map((o) => ({ label: o.label, text: o.text }));
          const optionLabels = (options.length ? options : sharedOptions ?? []).map((o) => o.label);

          // Answer: solutions file first, then the paper file if it is a clean letter.
          let answer = s2.answer ?? (LABELS.includes(q.answer) ? q.answer : null);
          if (s2.answer && LABELS.includes(q.answer) && s2.answer !== q.answer) {
            warn(`${key}: answer differs (paper ${q.answer}, solutions ${s2.answer}); using solutions`);
          }

          const flag = patches.flags?.[key];
          const status = flag?.status ?? "ok";
          const isEssay = q.question_type === "essay";
          if (status === "defective") answer = null;
          let acceptedAnswers = answer ? [answer] : [];
          if (status === "multipleValid") acceptedAnswers = flag.acceptedAnswers;
          const scored = !isEssay && status !== "defective" && acceptedAnswers.length > 0;

          if (!isEssay && status !== "defective") {
            if (!answer) warn(`${key}: no answer key`);
            for (const a of acceptedAnswers) if (!optionLabels.includes(a)) warn(`${key}: answer ${a} not among options`);
          }

          // Topic
          let topicId = patches.topicOverrides?.[key] ?? topicByAlias.get(topicMap[key]) ?? null;
          if (!topicId) warn(`${key}: no topic (${topicMap[key] ?? "unmapped"})`);
          else if (!(topicId in topicCounts)) { warn(`${key}: unknown topic id ${topicId}`); topicId = null; }
          else topicCounts[topicId]++;

          const cIds = [...(s2.formula_ids ?? []), ...(s2.rule_ids ?? [])];
          for (const c of cIds) if (!conceptIds.has(c)) warn(`${key}: unknown concept ${c}`);

          const explanation = s2.en
            ? { en: s2.en, ...(s2.bn ? { bn: s2.bn } : {}) }
            : q.explanation ? { en: q.explanation } : null;

          questions[id] = {
            id, key, paperId: pid, sectionId, groupId,
            number: q.number,
            ...(label ? { label } : {}),
            type: q.question_type,
            stem,
            options,
            answer,
            acceptedAnswers,
            marks: q.marks ?? 1,
            scored,
            status,
            ...(flag?.reason ? { statusReason: flag.reason } : {}),
            topicId,
            conceptIds: cIds,
            solution: {
              explanation,
              ...(s2.trick ? { trick: s2.trick } : {}),
              ...(s2.trap ? { trap: s2.trap } : {}),
              ...(s2.note ? { note: s2.note } : {}),
            },
          };
          group.questionIds.push(id);
          section.questionCount++;
        }
        groups[groupId] = group;
        section.groupIds.push(groupId);
      });
      sectionsFull.push(section);
    }
  }

  const mcqCount = Object.values(questions).filter((q) => q.type !== "essay").length;
  const summary = {
    id: pid,
    program: cfg.program,
    year: cfg.year,
    month: cfg.month,
    title: cfg.title,
    access: cfg.access,
    durationMin: cfg.durationMin,
    marking: cfg.marking,
    formatVerified: cfg.formatVerified ?? false,
    parts: { mcq: src.exam.parts_marks?.mcq ?? mcqCount, writing: src.exam.parts_marks?.writing ?? 0 },
    questionCount: Object.keys(questions).length,
    sections: sectionsFull.map((s) => ({ id: s.id, subject: s.subject, name: s.name, questionCount: s.questionCount })),
  };
  index.push(summary);
  writeJson(path.join(OUT, "papers", `${pid}.json`), { ...summary, sectionsFull, groups, questions });
  console.log(`✓ ${pid}: ${summary.questionCount} questions (${mcqCount} MCQ) in ${sectionsFull.length} sections`);
}

writeJson(path.join(OUT, "index.json"), index);
writeJson(
  path.join(OUT, "topics.json"),
  topics.map(({ aliases, ...t }) => ({ ...t, questionCount: topicCounts[t.id] ?? 0 })),
);
writeJson(path.join(OUT, "concepts.json"), concepts);

if (warnings.length) {
  console.warn(`\n⚠ ${warnings.length} warning(s):`);
  for (const w of warnings) console.warn("  - " + w);
} else {
  console.log("No warnings.");
}
