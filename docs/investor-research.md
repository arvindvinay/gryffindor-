# What investors are asking founders to build (researched 30 Nov 2026)

## Update: YC's newest list (Winter 2027), read from ycombinator.com/rfs

YC has published a newer list than the Fall 2026 one below. Its 11 requests:
Startups in a World of Abundant Space Access · The $15-an-Hour Expert (AI that turns ordinary workers into
experts in benefits, taxes, insurance claims, medical billing, immigration paperwork) · Robots Made in America ·
LLMs That Write Well · Plaid for Government Benefits · Wall Street for the Physical Buildout · Vertical Foundation
Models · AI for City Hall (permits first) · Data Center Supply Chain · AI for the Air-Gapped Economy · Own Your Intelligence.

Most need hardware, financing, government sales or model training. YC says its RFS lists are "just a fraction of
what we fund", and earlier requests still count, so we built **The Primer** (Fall 2026): the request with the most
concrete product spec that a small team can ship and get real users for quickly (parents).

## Nobody invests "right away"

No investor funds an app on sight. The fastest routes for an early founder (terms from third-party listings, check each site):
YC (standard deal, apply at ycombinator.com/apply), a16z speedrun (~$500K, prefers teams that build their own product),
Solo Founders Program (~$100K, solo founders only), Neo (~$750K uncapped SAFE), HF0 (up to $1M, senior technical founders),
EWOR (~€300K ideation track). All of them look first at **real users who come back**.

## Fall 2026 list


Investors don't usually pay someone to build an app for them. They publish the kinds of companies
they want to fund, then back founders who build them. The clearest public list is Y Combinator's
**Requests for Startups (RFS)**. The current one is Fall 2026, 13 ideas, themed "AI is moving into the physical world".

| Request | Author | What they want |
|---|---|---|
| The Primer | Andrew Miklas | AI tutor teaching young kids reading, writing and arithmetic at private-tutor quality; parents are first buyers |
| The Future of American Defense | Daniel P. Driscoll (US Secretary of the Army) | Defense technology |
| A Cloud for Small Software | Pete Koomen | Hosting for the small custom tools AI can now build, as easy to share as a document |
| Multiplayer AI | Aaron Epstein | AI agent workspaces a whole team can watch, steer and hand off |
| Compute at Sea | Francois Chaubard | Data centres at sea |
| AI Consumer Products for 1 Billion People | Raphael Schaad | Mass-market AI consumer apps |
| AI for the Aging Population | Max Kolysh | Voice interfaces, monitoring, robotics, care coordination for independent elderly living |
| New Operating Systems for the Physical World | Charlie Warren | Software that runs physical operations |
| The Best Time to Build in Crypto | Nemil Dalal | Crypto rails |
| Data for the Real World | Austin Tindle & Diana Hu | Data collection for physical-world AI |
| Proving You're Human | Max Kolysh | Verifying a real person is on the other end |
| AI-Native Compliance Infrastructure | Daivik Goel | Compliance built around AI |
| **Self-Maintaining APIs** | Harsha Gaddipati | Keep customer code in sync with the APIs it depends on: detect breaking changes and new features, find affected code, open fix PRs automatically |

**Why we built Self-Maintaining APIs (API Drift Watch) and The Primer:** this repo already depends on four outside APIs, so we could build
and test a real, working version (API Drift Watch) instead of a mock-up. It's the item best suited to
a small, codable product; most of the others need hardware, regulation or large teams.

**What investors check beyond the idea** (from app-funding guides): real users and retention
(Day 7 / Day 30), a clear way to make money, and evidence the product works, not just a vision.

**Next steps to make this fundable:** run it on other people's repos (a GitHub App), add more API
providers, use an AI model for fixes find-and-replace can't do (type changes, moved fields), and
collect usage numbers before applying to YC (ycombinator.com/apply).

Sources: modelence.com/yc-rfs-fall-2026, superframeworks.com/articles/yc-rfs-startup-ideas-indie-hackers-2026,
startupideasdb.com/blog/yc-requests-for-startups-fall-2026, chopdawg.com/how-to-fund-an-app-every-option-for-startup-founders-in-2026.
The YC site itself (ycombinator.com/rfs) couldn't be opened from the build environment, so check the official wording there.
