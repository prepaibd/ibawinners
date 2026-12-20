# Past Questions — browser checklist

App: http://localhost:3000. Sign in first, except where a step says otherwise. Keep DevTools open (Console and Network tabs) for the whole run.

## 1. Papers list (`/papers`)
- [ ] June/December order: the 2017 December paper is listed above 2017 June, and 2011, 2012, 2015 and 2016 follow the same order.
- [ ] No BBA 2005-2009 card shows "· 30 marks". MBA 2000-01 and MBA 2009-10 show no marks figure.
- [ ] Each subject appears once in the pills, with no duplicates or cut-off labels.
- [ ] On a hard reload, the KPIs show "…" briefly, then numbers. They never flash 0 first.
- [ ] Click **MBA**, then type `2017` in the search. The URL becomes `?program=mba&q=2017`, and the sidebar shows the same filter and matching totals.
- [ ] Reload: the filter is still there. Clear it: the URL goes back to `/papers`.
- [ ] Console: no errors.

## 2. Sidebar
- [ ] The search narrows the list, and the group totals (papers and Q count) change with it.
- [ ] A paper with a timed test in progress shows **In progress · Qn**, even if it also has a best score.

## 3. Paper page: `/papers/mba-2025-dec`
- [ ] Time shows "90 min (timed-test default)", and the marking line doesn't claim to be the real IBA rules.
- [ ] **Paper breakdown & topic analytics:** each topic shows `N Qs (x%)` and each subtopic chip shows `· N`.
- [ ] Click the chip **Single-Slot Schedules · 5**:
  - URL is `/solve/paper/mba-2025-dec/subtopic/single-slot-schedules`.
  - Title is "Single-Slot Schedules · … MBA December 2025".
  - Progress shows "0/5" and "Question 1 of 5", with a **Paper Q…** badge.
  - A link reads "Practise across all papers (33) →".
  - ✕ goes back to `/papers/mba-2025-dec`.
- [ ] Click the topic name **Percentage**: exactly 3 questions, all from this paper.
- [ ] Click the 📖 icon next to a topic:
  - It opens `/study/{topic}?program=mba&from=mba-2025-dec`.
  - The page says "MBA papers only".
  - It has a **Back to … MBA December 2025** link.
- [ ] On `/papers/bba-2005-2006`, click **Double-Blank Logic · 5**: exactly those 5 questions appear, all from that paper.
- [ ] BBA 2005-06 paper page:
  - It shows "Section II: Language and Communication" (capitalised).
  - The general instructions have no "30 Questions" line.
  - The paper has no "30 marks" total.

## 4. Untimed practice: saving and scoring
On the topic or subtopic practice page from section 3:
- [ ] Network tab: opening a new practice page causes no 404 for `practice/sessions/...`; the response is `200` and `null`.
- [ ] Answer a question **wrong**, then check it again **correct**. The progress counts it as wrong, and a note says the retry wasn't counted.
- [ ] On a new question, click **Show solution** first, then **Check**. It isn't counted as correct.
- [ ] Select an option without clicking Check, type something in a Writing answer, wait 2 s, then reload. The selection and text are still there.
- [ ] Reload after checking answers. The correct/wrong highlights and the solution are still shown, and the counts don't change.
- [ ] On `/dashboard` the session appears. **Continue** reopens the same page at the same question.
- [ ] Section practice on a paper (whole section): the progress reads e.g. "3/30", never "3/1".

## 5. Cross-paper practice
- [ ] Open `/solve/subtopic/base-shift-tax-commission-election`:
  - Title is "Base-Shift, Tax, Commission & Election Problems", not built from the URL.
  - Each question shows a source badge ("{paper} · Qn").
  - Passages show for passage questions.
  - The subtitle says "showing X of Y" when there are more than 300.
  - ✕ goes to the topic's study page.
- [ ] Ask AI / Report on a question: the title includes the source paper.

## 6. Timed test (`/papers/mba-2025-dec` → Take timed test)
- [ ] Answer Q1, then quickly change the answer and click Next straight away. Save & exit, then resume: the **latest** answer is kept.
- [ ] The exit dialog button reads **Save & exit (timer keeps running)**.
- [ ] After exiting:
  - The paper page shows **In progress** first and a resume option.
  - The sidebar shows "In progress · Qn".
  - The dashboard shows **Resume**.
- [ ] Network tab during the test: `PUT /attempts/...` succeeds with no CORS error, and requests don't overlap.
- [ ] Submit. The paper page then shows:
  - A **Your timed attempts** list with **Review results →**.
  - Best score.
  - "Take timed test again".
- [ ] *(Optional, needs waiting or a short exam)* At 00:00 the answers lock, a "Time is up…" banner shows and the test submits by itself. An expired attempt is no longer offered as Resume.

## 7. Results page
- [ ] **Back to paper** goes to `/papers/{slug}`.
- [ ] The question grid labels Writing questions W1, W2…, not repeated numbers.
- [ ] The filters include **Unscored** when there are Writing questions.
- [ ] Subject rows show marks plus an accuracy caption. A subject with no scorable questions shows an empty bar, not 0%.
- [ ] In the review, a passage appears **once**; the next questions say "Uses the same passage as the question above."
- [ ] **Retry wrong & skipped** shows when you have blanks, even with 0 wrong.
- [ ] Click Retry, exit, then click it again: it **resumes** the same retry and doesn't create a second one. The dashboard shows only one.

## 8. Dashboard
- [ ] Practice sessions you finished show **Practice complete** with **Review**, not Continue.
- [ ] Recent attempts show Review for submitted ones, Resume only for in-progress ones, and Open paper for abandoned ones.
- [ ] Bookmarked questions opened from Saved don't appear as "1/1 done" cards.

## 9. Saved
- [ ] Open a bookmarked question. The title is "Saved question · {paper}".
- [ ] Each saved card has an **Open {paper} →** link that goes to the right paper.

## 10. Quick Jump (search dialog)
- [ ] `mba 2017` finds both 2017 MBA papers.
- [ ] `dec 2017` finds MBA December 2017.

## 11. Errors and edge cases
- [ ] `/papers/nope` and `/solve/paper/mba-2025-dec/topic/nope` show the 404 page.
- [ ] Signed out, open a paper and the practice page. They work, and the console shows no 401 or 404 noise apart from the expected auth checks.
- [ ] *(Only if a paper is set to premium)* As a premium user, wait more than 15 minutes, then hard-reload that paper. It loads after a quick refresh, without showing the paywall.

## Not checkable in the browser
- The production deploy config (N1): it takes effect on the next server deploy.
- Bangla: the language isn't enabled yet.
