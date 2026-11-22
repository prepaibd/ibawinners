"use client";
import { AlertTriangle, ChevronLeft, ChevronRight, Clock, Flag, Grid3x3, Keyboard, Lock, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Link } from "@/i18n/navigation";
import { PREVIEW_QUESTIONS, useEntitlements } from "@/lib/entitlements";
import { formatDuration, formatMinutes, fmtScore } from "@/lib/format";
import { useNav } from "@/lib/nav";
import { scoreAttempt } from "@/lib/scoring";
import { actions, getState, useHydrated, type Draft } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type { OptionLabel } from "@/types/content";
import type { RunnerPayload, RunnerQuestion } from "./payload";

type Phase = "intro" | "running";

export function ExamRunner({ payload, exitHref }: { payload: RunnerPayload; exitHref: string }) {
  const t = useTranslations("exam");
  const nav = useNav();
  const hydrated = useHydrated();
  const ent = useEntitlements();
  const { test, sections, groups, questions } = payload;
  const indexById = useMemo(() => new Map(questions.map((q, i) => [q.id, i])), [questions]);
  const hasEssays = questions.some((q) => q.type === "essay");

  const [phase, setPhase] = useState<Phase>("intro");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<Draft | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const submitted = useRef(false);

  useEffect(() => {
    if (!hydrated) return;
    const d = getState().drafts[test.id];
    if (d && d.endsAt > Date.now()) setSaved(d);
    else if (d) actions.discardDraft(test.id);
  }, [hydrated, test.id]);

  const update = useCallback((fn: (d: Draft) => Draft) => {
    setDraft((d) => {
      if (!d) return d;
      const next = fn(d);
      actions.saveDraft(next);
      return next;
    });
  }, []);

  const start = (resume: boolean) => {
    const base = Date.now();
    const d: Draft =
      resume && saved
        ? saved
        : { testId: test.id, startedAt: base, endsAt: base + test.durationMin * 60_000, current: 0, answers: {}, essays: {}, flagged: [] };
    actions.saveDraft(d);
    setDraft(d);
    setNow(Date.now());
    setPhase("running");
    window.scrollTo(0, 0);
  };

  const submit = useCallback(() => {
    if (!draft || submitted.current) return;
    submitted.current = true;
    const score = scoreAttempt(
      questions.map((q) => ({ id: q.id, sectionId: q.sectionId, topicId: q.topicId, scored: q.scored, marks: q.marks, accepted: q.accepted })),
      draft.answers,
      test.marking,
    );
    actions.addAttempt({
      testId: test.id,
      testTitle: test.subtitle ? `${test.title} · ${test.subtitle}` : test.title,
      kind: test.kind,
      startedAt: new Date(draft.startedAt).toISOString(),
      submittedAt: new Date().toISOString(),
      timeUsedSec: Math.min(test.durationMin * 60, Math.round((Date.now() - draft.startedAt) / 1000)),
      answers: draft.answers,
      essays: draft.essays,
      flagged: draft.flagged,
      score,
    });
    nav(`/results/${test.id}`);
  }, [draft, questions, test, nav]);

  // Timer
  useEffect(() => {
    if (phase !== "running") return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [phase]);
  const remaining = draft ? Math.max(0, Math.round((draft.endsAt - now) / 1000)) : test.durationMin * 60;
  useEffect(() => {
    if (phase === "running" && draft && remaining <= 0) submit();
  }, [phase, draft, remaining, submit]);

  const q: RunnerQuestion | undefined = draft ? questions[draft.current] : undefined;
  const isAnswered = (rq: RunnerQuestion) => (rq.type === "essay" ? !!draft?.essays[rq.id]?.trim() : !!draft?.answers[rq.id]);
  const answeredCount = draft ? questions.filter(isAnswered).length : 0;
  const flaggedCount = draft?.flagged.length ?? 0;

  const go = useCallback((i: number) => {
    update((d) => ({ ...d, current: Math.max(0, Math.min(questions.length - 1, i)) }));
    setPaletteOpen(false);
    document.getElementById("question-top")?.scrollIntoView({ block: "start" });
  }, [update, questions.length]);
  const choose = useCallback((label: OptionLabel) => q && update((d) => ({ ...d, answers: { ...d.answers, [q.id]: label } })), [q, update]);
  const toggleFlag = useCallback(() => q && update((d) => ({ ...d, flagged: d.flagged.includes(q.id) ? d.flagged.filter((x) => x !== q.id) : [...d.flagged, q.id] })), [q, update]);

  // Keyboard shortcuts
  useEffect(() => {
    if (phase !== "running" || !draft || !q) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (confirmSubmit || confirmExit || el.closest("textarea, input, [role=dialog]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const idx = "abcde".indexOf(k) >= 0 ? "abcde".indexOf(k) : "12345".indexOf(k);
      if (idx >= 0 && q.options[idx]) { e.preventDefault(); choose(q.options[idx].label); }
      else if (e.key === "ArrowRight") go(draft.current + 1);
      else if (e.key === "ArrowLeft") go(draft.current - 1);
      else if (k === "f") toggleFlag();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, draft, q, confirmSubmit, confirmExit, choose, go, toggleFlag]);

  /* ---------------- Premium lock ---------------- */
  if (hydrated && !ent.canTakeTest(test.access)) {
    return (
      <main id="main" className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-4 py-10">
        <Card className="p-8 text-center">
          <Lock className="mx-auto size-9 text-primary" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-primary">{test.subtitle}</p>
          <h1 className="mt-1 text-2xl font-bold">{t("locked.title")}</h1>
          <p className="mt-2 text-muted">{t("locked.desc", { n: PREVIEW_QUESTIONS })}</p>
          <div className="mt-6 flex flex-col gap-2">
            <Link href="/pricing" className={buttonVariants({ size: "lg" })}>{t("locked.cta")}</Link>
            {test.kind !== "topic" && <Link href={`/solve/${test.id}`} className={buttonVariants({ variant: "outline" })}>{t("locked.preview")}</Link>}
            <Button variant="ghost" onClick={() => nav(exitHref)}>{t("intro.back")}</Button>
          </div>
        </Card>
      </main>
    );
  }

  /* ---------------- Intro ---------------- */
  if (phase === "intro" || !draft || !q) {
    const scoredCount = questions.filter((x) => x.scored).length;
    return (
      <main id="main" className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center px-4 py-10">
        <Card className="p-6 sm:p-8">
          <p className="text-sm font-semibold text-primary">{test.subtitle}</p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{test.title}</h1>
          <dl className="mt-6 grid grid-cols-3 gap-3 text-center">
            {[
              [t("intro.questions"), String(questions.length)],
              [t("intro.time"), formatMinutes(test.durationMin)],
              [t("intro.maxScore"), fmtScore(scoredCount * test.marking.correct)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-surface-2 px-2 py-3">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="mt-1 font-display text-xl font-bold tabular">{v}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-6 space-y-2.5 text-sm">
            <li className="flex gap-2"><span className="font-semibold text-success">+{fmtScore(test.marking.correct)}</span>{t("intro.correct")}</li>
            <li className="flex gap-2"><span className="font-semibold text-error">{fmtScore(test.marking.wrong)}</span>{t("intro.wrong")}</li>
            <li className="flex gap-2"><span className="font-semibold text-muted">0</span>{t("intro.blank")}</li>
            <li className="flex gap-2 text-muted"><Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("intro.timerNote")}</li>
            {hasEssays && <li className="flex gap-2 text-muted"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("intro.essayNote")}</li>}
            <li className="hidden gap-2 text-muted sm:flex"><Keyboard className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("intro.shortcuts")}</li>
          </ul>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            {saved ? (
              <>
                <Button size="lg" className="flex-1" onClick={() => start(true)}>
                  {t("intro.resume", { time: formatDuration((saved.endsAt - Date.now()) / 1000) })}
                </Button>
                <Button size="lg" variant="outline" onClick={() => start(false)}>{t("intro.restart")}</Button>
              </>
            ) : (
              <Button size="lg" className="flex-1" onClick={() => start(false)} disabled={!hydrated}>{t("intro.start")}</Button>
            )}
            <Button size="lg" variant="ghost" onClick={() => nav(exitHref)}>{t("intro.back")}</Button>
          </div>
        </Card>
      </main>
    );
  }

  /* ---------------- Running ---------------- */
  const group = groups[q.groupId];
  const flagged = draft.flagged.includes(q.id);
  const last = draft.current === questions.length - 1;
  const low = remaining <= 300;

  const palette = (
    <div className="space-y-4">
      {sections.map((s) => (
        <div key={s.id}>
          {sections.length > 1 && <p className="mb-2 text-xs font-semibold text-muted">{s.name}</p>}
          <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-10 lg:grid-cols-6">
            {s.questionIds.map((id) => {
              const i = indexById.get(id)!;
              const rq = questions[i];
              const cur = i === draft.current;
              const ans = isAnswered(rq);
              const fl = draft.flagged.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => go(i)}
                  aria-label={t("palette.item", { n: i + 1, state: fl ? t("palette.flagged") : ans ? t("palette.answered") : t("palette.notAnswered") })}
                  aria-current={cur ? "step" : undefined}
                  className={cn(
                    "relative grid aspect-square place-items-center rounded-md border text-xs font-semibold tabular transition-colors",
                    ans ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary",
                    cur && "ring-2 ring-primary ring-offset-2 ring-offset-surface",
                  )}
                >
                  {i + 1}
                  {fl && <span className="absolute -right-1 -top-1 size-2.5 rounded-full border-2 border-surface bg-accent" />}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-primary" />{t("palette.answered")} {answeredCount}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-accent" />{t("palette.flagged")} {flaggedCount}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm border border-border" />{t("palette.notAnswered")} {questions.length - answeredCount}</span>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Button variant="ghost" size="icon" aria-label={t("exit")} onClick={() => setConfirmExit(true)}>
            <X />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{test.title}</p>
            <p className="truncate text-xs text-muted">{sections.find((s) => s.id === q.sectionId)?.name}</p>
          </div>
          <div
            role="timer"
            aria-label={t("timeLeft")}
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold tabular",
              remaining <= 60 ? "animate-pulse bg-error-tint text-error" : low ? "bg-warning-tint text-warning" : "bg-surface-2",
            )}
          >
            <Clock className="size-4" aria-hidden="true" />
            {formatDuration(remaining)}
          </div>
          <Button className="hidden sm:inline-flex" onClick={() => setConfirmSubmit(true)}>{t("submit")}</Button>
        </div>
        <div className="h-1 bg-surface-2">
          <div className="h-full bg-primary transition-all" style={{ width: `${(answeredCount / questions.length) * 100}%` }} />
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 pb-32 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <main id="main">
          <span id="question-top" className="block scroll-mt-24" />
          <Card className="p-5 sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-primary">
                {t("questionOf", { n: draft.current + 1, total: questions.length })}
                {q.type === "essay" && <span className="ml-2 text-muted">· {t("marks", { n: q.marks })}</span>}
              </p>
              <Button variant={flagged ? "accent" : "outline"} size="sm" aria-pressed={flagged} onClick={toggleFlag}>
                <Flag /> {flagged ? t("flagged") : t("flag")}
              </Button>
            </div>

            {group?.passage && (
              <details open className="mt-5 rounded-lg border border-border bg-surface-2">
                <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">{t("passage")}</summary>
                <div className="max-h-[50dvh] overflow-y-auto px-4 pb-4 text-[15px] leading-relaxed">{group.passage}</div>
              </details>
            )}
            {group?.note && <p className="mt-3 text-xs text-muted">{group.note}</p>}
            {group?.instruction && <div className="mt-4 text-sm italic text-muted">{group.instruction}</div>}

            <div className="mt-5 text-base font-medium leading-relaxed sm:text-lg">
              {q.label && <span className="mr-1 font-bold">{q.label}.</span>}
              {q.stem}
            </div>

            {q.type === "essay" ? (
              <div className="mt-5">
                <label htmlFor={`essay-${q.id}`} className="sr-only">{t("essayLabel")}</label>
                <textarea
                  id={`essay-${q.id}`}
                  value={draft.essays[q.id] ?? ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    update((d) => ({ ...d, essays: { ...d.essays, [q.id]: v } }));
                  }}
                  rows={12}
                  placeholder={t("essayPlaceholder")}
                  className="w-full rounded-lg border border-border bg-surface p-4 text-base leading-relaxed outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                />
                <p className="mt-1.5 text-right text-xs text-muted tabular">
                  {t("words", { n: (draft.essays[q.id] ?? "").trim().split(/\s+/).filter(Boolean).length })}
                </p>
              </div>
            ) : (
              <fieldset className="mt-5">
                <legend className="sr-only">{t("chooseAnswer")}</legend>
                <div className="space-y-2.5">
                  {q.options.map((o) => {
                    const sel = draft.answers[q.id] === o.label;
                    return (
                      <label
                        key={o.label}
                        className={cn(
                          "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-3 text-[15px] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                          sel ? "border-primary bg-primary-tint" : "border-border hover:border-primary/60 hover:bg-surface-2",
                        )}
                      >
                        <input type="radio" name={`q-${q.id}`} value={o.label} checked={sel} onChange={() => choose(o.label)} className="sr-only" />
                        <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border text-xs font-bold", sel ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted")} aria-hidden="true">
                          {o.label}
                        </span>
                        <span className="flex-1">{o.node}</span>
                      </label>
                    );
                  })}
                </div>
                {draft.answers[q.id] && (
                  <button
                    type="button"
                    onClick={() => update((d) => ({ ...d, answers: { ...d.answers, [q.id]: null } }))}
                    className="mt-3 text-sm font-medium text-muted underline-offset-4 hover:text-foreground hover:underline"
                  >
                    {t("clear")}
                  </button>
                )}
              </fieldset>
            )}
          </Card>

          <div className="mt-4 hidden items-center justify-between lg:flex">
            <Button variant="outline" onClick={() => go(draft.current - 1)} disabled={draft.current === 0}>
              <ChevronLeft /> {t("prev")}
            </Button>
            {last ? (
              <Button onClick={() => setConfirmSubmit(true)}>{t("submit")}</Button>
            ) : (
              <Button onClick={() => go(draft.current + 1)}>{t("next")} <ChevronRight /></Button>
            )}
          </div>
        </main>

        <aside className="hidden lg:block">
          <Card className="sticky top-24 p-4">
            <p className="mb-3 text-sm font-semibold">{t("palette.title")}</p>
            {palette}
            <Button className="mt-4 w-full" variant="outline" onClick={() => setConfirmSubmit(true)}>{t("submit")}</Button>
          </Card>
        </aside>
      </div>

      {/* Mobile bottom bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="grid grid-cols-3 items-center gap-2 px-3 py-2.5">
          <Button variant="outline" onClick={() => go(draft.current - 1)} disabled={draft.current === 0}>
            <ChevronLeft /> {t("prev")}
          </Button>
          <Button variant="ghost" onClick={() => setPaletteOpen(true)} aria-label={t("palette.open")}>
            <Grid3x3 /> <span className="tabular">{answeredCount}/{questions.length}</span>
          </Button>
          {last ? (
            <Button onClick={() => setConfirmSubmit(true)}>{t("submit")}</Button>
          ) : (
            <Button onClick={() => go(draft.current + 1)}>{t("next")} <ChevronRight /></Button>
          )}
        </div>
      </div>

      <Dialog open={paletteOpen} onClose={() => setPaletteOpen(false)} title={t("palette.title")}>
        <div className="mt-4">{palette}</div>
        <Button className="mt-5 w-full" onClick={() => { setPaletteOpen(false); setConfirmSubmit(true); }}>{t("submit")}</Button>
      </Dialog>

      <Dialog
        open={confirmSubmit}
        onClose={() => setConfirmSubmit(false)}
        title={t("confirm.title")}
        description={questions.length - answeredCount > 0 ? t("confirm.unanswered", { n: questions.length - answeredCount }) : t("confirm.allDone")}
      >
        <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
          {[
            [t("palette.answered"), answeredCount, "text-primary"],
            [t("palette.notAnswered"), questions.length - answeredCount, "text-muted"],
            [t("palette.flagged"), flaggedCount, "text-warning"],
          ].map(([k, v, c]) => (
            <div key={String(k)} className="rounded-lg bg-surface-2 py-3">
              <dd className={cn("font-display text-2xl font-bold tabular", String(c))}>{v}</dd>
              <dt className="text-xs text-muted">{k}</dt>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => setConfirmSubmit(false)}>{t("confirm.keepGoing")}</Button>
          <Button onClick={submit}>{t("confirm.submit")}</Button>
        </div>
      </Dialog>

      <Dialog open={confirmExit} onClose={() => setConfirmExit(false)} title={t("leave.title")} description={t("leave.desc")}>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => setConfirmExit(false)}>{t("leave.stay")}</Button>
          <Button variant="primary" onClick={() => nav(exitHref)}>{t("leave.go")}</Button>
        </div>
      </Dialog>
    </div>
  );
}
