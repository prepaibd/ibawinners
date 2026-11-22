"use client";
import { Check, ChevronLeft, ChevronRight, Eye, Flag, Grid3x3, Lightbulb, Lock, RotateCcw, Sparkles, Timer, TimerOff, TriangleAlert, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LazyAskAiPanel } from "@/components/ai/lazy";
import { chipsFor, type AskAiTarget } from "@/components/ai/chips";
import { ReportDialog } from "@/components/ai/report-dialog";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Link } from "@/i18n/navigation";
import type { AiChip } from "@/lib/api/ai";
import { useEntitlements } from "@/lib/entitlements";
import { formatDate, formatDuration } from "@/lib/format";
import { actions, useAppState, type PracticeEntry } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type { OptionLabel } from "@/types/content";
import type { LNode, PracticePayload, ReviewQuestion } from "./payload";

const NO_ENTRIES: Record<string, PracticeEntry> = {};
type Lang = "en" | "bn";

/** What a question's palette square / summary counts as. */
function stateOf(e: PracticeEntry | undefined): "correct" | "wrong" | "revealed" | "done" | "picked" | "todo" {
  if (e?.result) return e.result;
  return e?.chosen || e?.essay?.trim() ? "picked" : "todo";
}

/**
 * Untimed "practice & solve": pick an answer, check it, read the solution, ask AI.
 * Progress is kept per scope (test id, or `retry-<attemptId>` for "practise my mistakes").
 */
export function PracticeRunner({ payload, exitHref }: { payload: PracticePayload; exitHref: string }) {
  const t = useTranslations("solve");
  const locale = useLocale();
  const { test, sections, groups } = payload;
  const ent = useEntitlements();
  const attempts = useAppState((s) => s.attempts);
  const showClock = useAppState((s) => s.prefs.showPracticeClock ?? false);

  // `?retry=<attemptId>` limits the session to that attempt's wrong and skipped questions.
  // `?q=<questionId>` (from the AI Tutor) opens that question.
  const [retryId, setRetryId] = useState<string | null | undefined>(undefined);
  const [jumpTo, setJumpTo] = useState<string | null>(null);
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setRetryId(sp.get("retry"));
    setJumpTo(sp.get("q"));
  }, []);
  const retryAttempt = retryId ? attempts.find((a) => a.id === retryId && a.testId === test.id) : undefined;

  const questions = useMemo(() => {
    if (!retryAttempt) return payload.questions;
    return payload.questions.filter((q) => q.scored && q.type !== "essay" && !q.accepted.includes(retryAttempt.answers[q.id] ?? ("" as OptionLabel)));
  }, [payload.questions, retryAttempt]);

  const scope = retryId ? `retry-${retryId}` : test.id;
  const session = useAppState((s) => s.practice[scope]);
  const entries = session?.entries ?? NO_ENTRIES;
  const current = Math.min(session?.current ?? 0, Math.max(0, questions.length - 1));
  const limit = ent.practiceLimit(test.access);
  const q: ReviewQuestion | undefined = questions[current];
  const entry = q ? entries[q.id] : undefined;
  const locked = limit !== null && current >= limit;

  const [lang, setLang] = useState<Lang>(locale === "bn" ? "bn" : "en");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [ai, setAi] = useState<{ target: AskAiTarget; chip: AiChip | null } | null>(null);
  const [reportFor, setReportFor] = useState<{ id: string; title: string; reason?: "ai_wrong" } | null>(null);

  // Session clock: time on this page only, never a countdown.
  const [openedAt] = useState(() => Date.now());
  const [now, setNow] = useState(openedAt);
  useEffect(() => {
    if (!showClock) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [showClock]);

  const update = useCallback((fn: Parameters<typeof actions.practiceUpdate>[2]) => actions.practiceUpdate(scope, test.id, fn), [scope, test.id]);
  const setEntry = useCallback(
    (id: string, patch: Partial<PracticeEntry> | null) =>
      update((p) => {
        const { [id]: prev, ...rest } = p.entries;
        return { ...p, entries: patch === null ? rest : { ...rest, [id]: { ...(prev ?? { chosen: null }), ...patch } } };
      }),
    [update],
  );
  const go = useCallback(
    (i: number) => {
      update((p) => ({ ...p, current: Math.max(0, Math.min(questions.length - 1, i)) }));
      setPaletteOpen(false);
      document.getElementById("question-top")?.scrollIntoView({ block: "start" });
    },
    [update, questions.length],
  );

  const choose = useCallback((label: OptionLabel) => q && !entry?.result && !locked && setEntry(q.id, { chosen: label }), [q, entry, locked, setEntry]);
  const check = useCallback(() => {
    if (!q || !entry?.chosen || entry.result || locked) return;
    const result = !q.scored || q.accepted.length === 0 ? "done" : q.accepted.includes(entry.chosen) ? "correct" : "wrong";
    setEntry(q.id, { result });
  }, [q, entry, locked, setEntry]);
  const reveal = useCallback(() => q && !entry?.result && !locked && setEntry(q.id, { result: q.type === "essay" || !q.scored ? "done" : "revealed" }), [q, entry, locked, setEntry]);

  const last = current === questions.length - 1;
  const next = useCallback(() => (last ? setSummaryOpen(true) : go(current + 1)), [last, go, current]);

  // Keyboard: A–E pick, Enter check, ← → move.
  useEffect(() => {
    if (!q) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (ai || paletteOpen || summaryOpen || confirmReset || reportFor || el.closest("textarea, input, select, [role=dialog]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const idx = "abcde".indexOf(k) >= 0 ? "abcde".indexOf(k) : "12345".indexOf(k);
      if (idx >= 0 && q.options[idx]) { e.preventDefault(); choose(q.options[idx].label); }
      else if (e.key === "Enter" && !el.closest("button, a")) { e.preventDefault(); check(); }
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") go(current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [q, ai, paletteOpen, summaryOpen, confirmReset, reportFor, choose, check, next, go, current]);

  useEffect(() => {
    if (!jumpTo || !ent.hydrated) return;
    const i = questions.findIndex((x) => x.id === jumpTo);
    if (i >= 0) update((p) => ({ ...p, current: i }));
    setJumpTo(null);
  }, [jumpTo, ent.hydrated, questions, update]);

  const counts = useMemo(() => {
    const c = { correct: 0, wrong: 0, revealed: 0, done: 0 };
    for (const x of questions) {
      const st = stateOf(entries[x.id]);
      if (st in c) c[st as keyof typeof c]++;
    }
    return { ...c, finished: c.correct + c.wrong + c.revealed + c.done };
  }, [questions, entries]);

  if (!ent.hydrated || retryId === undefined) return <div className="mx-auto mt-24 h-96 max-w-3xl animate-pulse rounded-xl bg-surface-2" />;

  if (retryId && !retryAttempt) {
    return (
      <Centered>
        <h1 className="text-2xl font-bold">{t("retry.missingTitle")}</h1>
        <p className="mt-2 text-muted">{t("retry.missingDesc")}</p>
        <Link href={`/solve/${test.id}`} className={buttonVariants({ className: "mt-6" })}>{t("retry.fullPractice")}</Link>
      </Centered>
    );
  }
  if (!q) {
    return (
      <Centered>
        <h1 className="text-2xl font-bold">{t("retry.noneTitle")}</h1>
        <p className="mt-2 text-muted">{t("retry.noneDesc")}</p>
        <Link href={exitHref} className={buttonVariants({ className: "mt-6" })}>{t("back")}</Link>
      </Centered>
    );
  }

  const pick = (n?: LNode) => (n ? (lang === "bn" && n.bn ? n.bn : n.en) : null);
  const group = groups[q.groupId];
  const result = entry?.result;
  const qTitle = t("questionN", { n: current + 1 });
  const target: AskAiTarget = { context: q.ai, title: `${qTitle} · ${test.subtitle || test.title}`, chosen: entry?.chosen ?? null };
  const canAsk = q.type !== "essay";
  const openAi = (chip: AiChip | null) => setAi({ target, chip });

  const palette = (
    <div className="space-y-4">
      {sections.map((s) => {
        const ids = s.questionIds.filter((id) => questions.some((x) => x.id === id));
        if (!ids.length) return null;
        return (
          <div key={s.id}>
            {sections.length > 1 && <p className="mb-2 text-xs font-semibold text-muted">{s.name}</p>}
            <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-10 lg:grid-cols-6">
              {ids.map((id) => {
                const i = questions.findIndex((x) => x.id === id);
                const st = stateOf(entries[id]);
                const lockedSq = limit !== null && i >= limit;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => go(i)}
                    aria-label={t("palette.item", { n: i + 1, state: lockedSq ? t("palette.locked") : t(`palette.${st}`) })}
                    aria-current={i === current ? "step" : undefined}
                    className={cn(
                      "grid aspect-square place-items-center rounded-md border text-xs font-semibold tabular transition-colors",
                      st === "correct" && "border-success bg-success text-white dark:text-background",
                      st === "wrong" && "border-error bg-error text-white dark:text-background",
                      (st === "revealed" || st === "done") && "border-warning bg-warning-tint text-warning",
                      st === "picked" && "border-primary text-primary",
                      st === "todo" && "border-border hover:border-primary",
                      lockedSq && "border-dashed text-muted",
                      i === current && "ring-2 ring-primary ring-offset-2 ring-offset-surface",
                    )}
                  >
                    {lockedSq ? <Lock className="size-3" aria-hidden="true" /> : i + 1}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-success" />{t("palette.correct")} {counts.correct}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-error" />{t("palette.wrong")} {counts.wrong}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm border border-warning bg-warning-tint" />{t("palette.revealed")} {counts.revealed + counts.done}</span>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link href={exitHref} aria-label={t("exit")} className={buttonVariants({ variant: "ghost", size: "icon" })}>
            <X />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 truncate text-sm font-semibold">
              <span className="truncate">{test.title}</span>
              <Badge tone="secondary" className="shrink-0">{t("badge")}</Badge>
            </p>
            <p className="truncate text-xs text-muted">
              {retryAttempt ? t("retry.subtitle", { date: formatDate(retryAttempt.submittedAt, locale) }) : sections.find((s) => s.id === q.sectionId)?.name}
            </p>
          </div>
          <p className="hidden text-sm text-muted tabular sm:block">{t("progress", { done: counts.finished, total: questions.length, correct: counts.correct })}</p>
          <button
            type="button"
            onClick={() => actions.setPref({ showPracticeClock: !showClock })}
            aria-pressed={showClock}
            aria-label={showClock ? t("clock.hide") : t("clock.show")}
            title={showClock ? t("clock.hide") : t("clock.show")}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 text-sm font-semibold tabular text-muted hover:text-foreground"
          >
            {showClock ? <><Timer className="size-4" aria-hidden="true" />{formatDuration((now - openedAt) / 1000)}</> : <TimerOff className="size-4" aria-hidden="true" />}
          </button>
        </div>
        <div className="h-1 bg-surface-2">
          <div className="h-full bg-secondary transition-all" style={{ width: `${(counts.finished / questions.length) * 100}%` }} />
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 pb-32 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <main id="main">
          <span id="question-top" className="block scroll-mt-24" />
          {locked ? (
            <Card className="p-6 text-center sm:p-10">
              <Lock className="mx-auto size-9 text-primary" aria-hidden="true" />
              <h1 className="mt-3 text-xl font-bold sm:text-2xl">{t("locked.title")}</h1>
              <p className="mx-auto mt-2 max-w-md text-muted">{t("locked.desc", { n: limit ?? 0, total: questions.length })}</p>
              <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
                <Link href="/pricing" className={buttonVariants({ size: "lg" })}>{t("locked.cta")}</Link>
                <Button size="lg" variant="outline" onClick={() => go(0)}>{t("locked.backToStart")}</Button>
              </div>
            </Card>
          ) : (
            <Card className="p-5 sm:p-7">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-primary">{t("questionOf", { n: current + 1, total: questions.length })}</p>
                {q.topicName && <Badge tone="primary">{q.topicName}</Badge>}
                <span className="ml-auto flex items-center gap-1">
                  <BookmarkButton itemType="question" itemId={q.id} compact />
                  <Button variant="ghost" size="sm" onClick={() => setReportFor({ id: q.id, title: qTitle })} aria-label={t("report")}>
                    <Flag /> <span className="hidden sm:inline">{t("report")}</span>
                  </Button>
                </span>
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
                    value={entry?.essay ?? ""}
                    onChange={(e) => setEntry(q.id, { essay: e.target.value })}
                    rows={10}
                    placeholder={t("essayPlaceholder")}
                    className="w-full rounded-lg border border-border bg-surface p-4 text-base leading-relaxed outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                  />
                </div>
              ) : (
                <fieldset className="mt-5" disabled={!!result}>
                  <legend className="sr-only">{t("chooseAnswer")}</legend>
                  <div className="space-y-2.5">
                    {q.options.map((o) => {
                      const sel = entry?.chosen === o.label;
                      const right = !!result && q.accepted.includes(o.label);
                      const wrongPick = !!result && sel && !right;
                      return (
                        <label
                          key={o.label}
                          className={cn(
                            "flex min-h-12 items-center gap-3 rounded-lg border px-3.5 py-3 text-[15px] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                            result ? "cursor-default" : "cursor-pointer",
                            right ? "border-success bg-success-tint" : wrongPick ? "border-error bg-error-tint" : sel ? "border-primary bg-primary-tint" : "border-border",
                            !result && !sel && "hover:border-primary/60 hover:bg-surface-2",
                          )}
                        >
                          <input type="radio" name={`q-${q.id}`} value={o.label} checked={sel} onChange={() => choose(o.label)} className="sr-only" />
                          <span
                            className={cn(
                              "grid size-7 shrink-0 place-items-center rounded-full border text-xs font-bold",
                              right ? "border-success bg-success text-white dark:text-background" : wrongPick ? "border-error bg-error text-white dark:text-background" : sel ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted",
                            )}
                            aria-hidden="true"
                          >
                            {right ? <Check className="size-4" /> : wrongPick ? <X className="size-4" /> : o.label}
                          </span>
                          <span className="flex-1">{o.node}</span>
                          {result && sel && <span className="text-xs font-semibold text-muted">{t("yourAnswer")}</span>}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              {!result ? (
                <div className="mt-6 flex flex-wrap items-center gap-2">
                  {q.type !== "essay" && (
                    <Button onClick={check} disabled={!entry?.chosen}>
                      <Check /> {t("check")}
                    </Button>
                  )}
                  <Button variant={q.type === "essay" ? "primary" : "ghost"} onClick={reveal}>
                    <Eye /> {q.type === "essay" ? t("showApproach") : t("showSolution")}
                  </Button>
                  {q.type !== "essay" && !entry?.chosen && <span className="text-xs text-muted">{t("tryFirst")}</span>}
                </div>
              ) : (
                <div className="mt-6 space-y-4">
                  <Verdict result={result} q={q} />
                  {q.statusReason && (
                    <p className="flex gap-2 rounded-lg bg-warning-tint p-3 text-sm">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                      <span>{pick(q.statusReason)}</span>
                    </p>
                  )}
                  <section aria-label={t("solution")} className="rounded-xl border border-border p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h2 className="text-sm font-bold">{q.type === "essay" ? t("approach") : t("solution")}</h2>
                      {(q.explanation?.bn || q.trick?.bn) && (
                        <div role="group" aria-label={t("language")} className="inline-flex rounded-lg border border-border p-0.5 text-xs font-semibold">
                          {(["en", "bn"] as const).map((l) => (
                            <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} className={cn("rounded-md px-2.5 py-1", lang === l ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground")}>
                              {l === "en" ? "English" : "বাংলা"}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div lang={lang === "bn" && q.explanation?.bn ? "bn" : "en"} className="leading-relaxed">{pick(q.explanation) ?? <span className="text-muted">{t("noExplanation")}</span>}</div>
                    {q.trick && (
                      <p className="mt-3 flex gap-2 rounded-lg bg-secondary-tint p-3 text-sm">
                        <Lightbulb className="mt-0.5 size-4 shrink-0 text-secondary" aria-hidden="true" />
                        <span><b>{t("trick")}: </b>{pick(q.trick)}</span>
                      </p>
                    )}
                    {q.trap && (
                      <p className="mt-3 flex gap-2 rounded-lg bg-warning-tint p-3 text-sm">
                        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                        <span><b>{t("trap")}: </b>{pick(q.trap)}</span>
                      </p>
                    )}
                  </section>

                  {canAsk && (
                    <section aria-label={t("askAi")} className="rounded-xl bg-primary-tint/60 p-4">
                      <p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary" aria-hidden="true" />{t("stillStuck")}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {chipsFor(target).map((c) => (
                          <button key={c} type="button" onClick={() => openAi(c)} className="h-9 rounded-full border border-primary/40 bg-surface px-3.5 text-sm font-medium text-primary hover:border-primary">
                            {t(`chips.${c}`)}
                          </button>
                        ))}
                        <Button size="sm" variant="ghost" onClick={() => openAi(null)}>{t("askOwn")}</Button>
                      </div>
                    </section>
                  )}

                  <button type="button" onClick={() => setEntry(q.id, null)} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground">
                    <RotateCcw className="size-3.5" aria-hidden="true" /> {t("tryAgain")}
                  </button>
                </div>
              )}
            </Card>
          )}

          <div className="mt-4 hidden items-center justify-between lg:flex">
            <Button variant="outline" onClick={() => go(current - 1)} disabled={current === 0}>
              <ChevronLeft /> {t("prev")}
            </Button>
            <Button variant={result ? "primary" : "outline"} onClick={next}>
              {last ? t("finish") : <>{t("next")} <ChevronRight /></>}
            </Button>
          </div>
        </main>

        <aside className="hidden lg:block">
          <Card className="sticky top-24 p-4">
            <p className="mb-3 text-sm font-semibold">{t("palette.title")}</p>
            {palette}
            <Button className="mt-4 w-full" variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>
              <RotateCcw /> {t("reset.cta")}
            </Button>
          </Card>
        </aside>
      </div>

      {/* Mobile bottom bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="grid grid-cols-3 items-center gap-2 px-3 py-2.5">
          <Button variant="outline" onClick={() => go(current - 1)} disabled={current === 0}>
            <ChevronLeft /> {t("prev")}
          </Button>
          <Button variant="ghost" onClick={() => setPaletteOpen(true)} aria-label={t("palette.open")}>
            <Grid3x3 /> <span className="tabular">{counts.finished}/{questions.length}</span>
          </Button>
          <Button variant={result ? "primary" : "outline"} onClick={next}>
            {last ? t("finish") : <>{t("next")} <ChevronRight /></>}
          </Button>
        </div>
      </div>

      <Dialog open={paletteOpen} onClose={() => setPaletteOpen(false)} title={t("palette.title")}>
        <div className="mt-4">{palette}</div>
        <Button className="mt-5 w-full" variant="ghost" onClick={() => { setPaletteOpen(false); setConfirmReset(true); }}>
          <RotateCcw /> {t("reset.cta")}
        </Button>
      </Dialog>

      <Dialog open={summaryOpen} onClose={() => setSummaryOpen(false)} title={t("summary.title")} description={t("summary.desc", { done: counts.finished, total: questions.length })}>
        <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
          {[
            [t("palette.correct"), counts.correct, "text-success"],
            [t("palette.wrong"), counts.wrong, "text-error"],
            [t("palette.revealed"), counts.revealed + counts.done, "text-warning"],
          ].map(([k, v, c]) => (
            <div key={String(k)} className="rounded-lg bg-surface-2 py-3">
              <dd className={cn("font-display text-2xl font-bold tabular", String(c))}>{v}</dd>
              <dt className="text-xs text-muted">{k}</dt>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex flex-col gap-2">
          {test.kind !== "topic" && ent.canTakeTest(test.access) && !retryAttempt && (
            <Link href={`/test/${test.id}`} className={buttonVariants()}>{t("summary.takeTest")}</Link>
          )}
          <Link href={exitHref} className={buttonVariants({ variant: "outline" })}>{t("back")}</Link>
          <Button variant="ghost" onClick={() => setSummaryOpen(false)}>{t("summary.keepGoing")}</Button>
        </div>
      </Dialog>

      <Dialog open={confirmReset} onClose={() => setConfirmReset(false)} title={t("reset.title")} description={t("reset.desc")}>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => setConfirmReset(false)}>{t("reset.cancel")}</Button>
          <Button onClick={() => { actions.practiceReset(scope); setConfirmReset(false); }}>{t("reset.confirm")}</Button>
        </div>
      </Dialog>

      <LazyAskAiPanel
        target={ai?.target ?? null}
        initialChip={ai?.chip}
        onClose={() => setAi(null)}
        onReport={() => {
          const id = ai?.target.context.questionId;
          setAi(null);
          if (id) setReportFor({ id, title: qTitle, reason: "ai_wrong" });
        }}
      />
      <ReportDialog questionId={reportFor?.id ?? null} title={reportFor?.title} defaultReason={reportFor?.reason} onClose={() => setReportFor(null)} />
    </div>
  );
}

function Verdict({ result, q }: { result: NonNullable<PracticeEntry["result"]>; q: ReviewQuestion }) {
  const t = useTranslations("solve");
  const answer = q.accepted.join(" / ");
  if (result === "correct")
    return <p role="status" className="flex items-center gap-2 rounded-lg bg-success-tint px-3.5 py-2.5 font-semibold text-success"><Check className="size-5" aria-hidden="true" />{t("verdict.correct")}</p>;
  if (result === "wrong")
    return <p role="status" className="flex items-center gap-2 rounded-lg bg-error-tint px-3.5 py-2.5 font-semibold text-error"><X className="size-5" aria-hidden="true" />{t("verdict.wrong", { answer })}</p>;
  if (result === "revealed")
    return <p role="status" className="flex items-center gap-2 rounded-lg bg-warning-tint px-3.5 py-2.5 font-semibold text-warning"><Eye className="size-5" aria-hidden="true" />{t("verdict.revealed", { answer })}</p>;
  return q.type === "essay" ? null : <p role="status" className="rounded-lg bg-surface-2 px-3.5 py-2.5 text-sm font-semibold text-muted">{t("verdict.unscored")}</p>;
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-4 py-10">
      <Card className="p-8 text-center">{children}</Card>
    </main>
  );
}
