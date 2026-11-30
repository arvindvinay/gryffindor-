# Primer vs. YC's "The Primer" request: requirement by requirement

Source: Y Combinator Requests for Startups, Fall 2026, "The Primer" by Andrew Miklas, as copied on
modelence.com/yc-rfs-fall-2026/the-primer (YC's own page only shows its newest list to automated browsers).
Checked 30 Nov 2026. ✅ = built and tested · 🟡 = partly · ❌ = not built.

## The ask

| Requirement | Status | Where |
|---|---|---|
| Adaptive AI tutor for ages 4–10 | ✅ | Ages 4–10 at sign-up; adaptive engine `apps/primer/engine.js`; optional AI stories |
| Subjects: reading & phonics, early writing, arithmetic, reading comprehension | ✅ | 12 maths skills; 10 reading skills: letters, first sounds, blending, spelling (writing words), sight words, rhymes, sentence comprehension, building sentences (writing) |
| Initial focus reading and phonics | ✅ | Reading track starts with letters → first sounds → blending |
| Supplements teachers and parents, doesn't replace them | ✅ | At-home activity for every skill, weekly summary, alerts |

## The learning loop

| Requirement | Status | Where |
|---|---|---|
| 1. Short, playful diagnostic | ✅ | "Warm-up game" level check: starts at an age-based level, walks up or down, ~6–12 questions |
| 2. Per-child learner profile (strengths, gaps, pace, interests) | ✅ | Profile card: level per subject, mastered/learning/later skills, pace (median answer time), interests, what helps |
| 3. Adaptive lessons that adjust difficulty in real time | ✅ | Next question chosen after every answer; after a miss or slow answer the skill comes back easier (fewer choices, picture support) |
| 4. Detect confusion and re-teach a different way | ✅ | Confusion = wrong or much slower than usual. 1st miss: explanation in the child's best style + retry. 2nd miss: a *different* style with the worked answer, then an easier "try one like it" question |
| 5. Track mastery over time, show parents | ✅ | Daily mastery snapshots → "Mastery over time" chart (with table view) |
| 6. Motivated and safe | ✅ | Stars, praise, "you learned X!" moments; no streak pressure, no ads, no chat, no links out |

## Core capabilities

| Requirement | Status | Where |
|---|---|---|
| Profile stores mastered skills, current level, pace | ✅ | `skills`, `level()`, `paceMs()` |
| Skill graph with prerequisites | ✅ | `needs` on every skill; skills unlock at 80%, mastered at 95% |
| Difficulty from answers **and response time** | ✅ | Slow right answers count half in the mastery update and trigger an easier next question |
| "Learns the child": remembers what worked | ✅ | Tracks which explanation style (pictures / story / steps) led to a right answer; uses the best, still tries others 20% of the time |
| Interest-based theming | ✅ | 7 themes (animals, space, food, vehicles, dinosaurs, sports, nature): counting objects, words, sentences and the story friend |
| Bite-sized, gamified, immediate feedback | ✅ | 5/10/15-question lessons, stars, sounds |
| Multiple explanation styles (visual, story, step-by-step) | ✅ | `explain(item, style)` for every skill |
| Re-teach when stuck, never just "wrong" | ✅ | See loop step 4 |
| Voice-friendly for pre-readers | 🟡 | Everything is read aloud and answered by tapping. The child can't answer by speaking yet (no speech recognition) |
| Encouraging tone, no dark patterns | ✅ | |
| Parent view of learning and mastery over time | ✅ | Dashboard behind a grown-up check |
| Weekly summaries and at-home activities | ✅ | "This week" card: days, minutes, new skills, what's next, activities for current skills |
| Time and content controls | ✅ | Daily limit, no-lessons-after time, subject focus, lesson length, read-aloud on/off |
| Alerts when struggling | ✅ | Repeated misses, ≥50% wrong this week, frequent confusion, or no practice for 4+ days; red badge on "For grown-ups" |

## Safety and trust

| Requirement | Status | Where |
|---|---|---|
| Strict child-safe content generation and filtering | ✅ | All built-in content written in advance. Optional AI stories must pass `safeChildText()`: length, simple words, short sentences, blocked words, no links, emails, long numbers or personal questions, must be on topic. Tested against a real model (4/4 passed) and unsafe samples (all blocked) |
| No unnecessary personal data | ✅ | First name and age only; stored on the device; the AI request contains no name or age details beyond the reading level |
| Transparent: what the AI is teaching and why | ✅ | "Why" for every skill, and a "How Primer decides" section |
| Human-reviewable logs | ✅ | Every answer with time, speed, help given (style, built-in or AI); CSV download |

## Design

| Requirement | Status |
|---|---|
| Warm, playful, calm; rounded shapes; whitespace; large touch targets | ✅ |
| Feels like a companion, not a test | ✅ Warm-up game, story friends, no timers |

## Not done yet (needed before real families rely on it)

- **Accounts and cloud backup.** Progress lives in one browser. Clearing it loses the profile. The request calls losing a profile "the worst bug". Next step: sign-in plus a database with backups.
- **COPPA / privacy review** before marketing to US families.
- **Speech input** (the child reads aloud and Primer listens).
- **Weekly email to parents** (needs a server; the weekly summary currently shows in the dashboard).
- **Teaching "thinking, reasoning and curiosity"** beyond the basics: the long-term vision.
