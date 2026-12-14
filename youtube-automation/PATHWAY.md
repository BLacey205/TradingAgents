# Pathway to the first $1

Goal: every video moves the channel toward a first dollar of revenue, using the free stack (ffmpeg, espeak/Kokoro, free-tier image and text models). The pipeline in this folder produces the videos; this file says what each stage of the channel needs and when to move on.

Rules last checked 2026-12-12 against the YouTube Help Center. Confirm your channel's exact status in YouTube Studio → Earn before acting.

## The two ways to a first dollar

| Route | Needs | Realistic timing |
|---|---|---|
| **Off-platform** (affiliate link or a $1+ digital product in the description and pinned comment) | A channel, viewers, and an offer relevant to the video | Earliest: possible with the first few hundred views if the offer fits the audience |
| **On-platform fan funding** (memberships, Super Chat; "expanded" YouTube Partner Program tier) | 500 subscribers, 3 public uploads in 90 days, and 3,000 watch hours (12 months) **or** 3 million Shorts views (90 days). Viewers/creators 18+. | Weeks to months |
| **On-platform ads** (full Partner Program) | 1,000 subscribers and 4,000 watch hours (12 months) **or** 10 million Shorts views (90 days) | Months, and harder from **1 Feb 2027**: new applicants will need 8,000 hours or 20 million Shorts views |

Also required for any Partner Program tier: no active Community Guidelines strikes, 2-Step Verification on, a linked AdSense account, and approval through review (meeting the numbers does not guarantee it).

**Recommended order:** pick an offer early and put it in every video (off-platform), while building toward the 500-subscriber fan-funding tier. Treat ads as the long game.

## Policy guardrails (these shape the pipeline)

- AI-made videos can monetize, but **mass-produced, repetitive or template-driven output does not.** Each video needs its own angle and real value. The review gate stays on, and a human edits the script before approval.
- **Disclose realistic synthetic content** (a real person apparently saying something they did not, altered real footage). Illustrations and narration of a clearly illustrated explainer are low risk; still tick the disclosure box when in doubt.
- **No AI persona giving health, legal, financial or political advice** as if it were a human expert. This blocks monetization on those topics.
- Reused or clipped material needs substantial original commentary.
- Affiliate links must be disclosed to viewers (and may carry local legal requirements).
- Links in Shorts descriptions and comments are **not clickable** ([YouTube Help](https://support.google.com/youtube/answer/13748639)). Put the offer in the channel profile links, long-form descriptions and end screens, and point each Short's related-video link to a long-form video.
- Fact-check every claim about a real brand, label fictional characters as fictional, and stay on business topics.

## Phases

### Phase 0: Foundations (before video 1)
- [x] Niche and offer chosen (see `channel.json`): brand stories for small product sellers (Shopify and Etsy sellers, first-time product creators). Offer: *Find Your Maya: The Character-Driven Brand Playbook*, a $12 PDF on the TreeCity Shopify store. Its page is still a draft, so the link stays a placeholder until published.
- [ ] Create the channel, turn on 2-Step Verification, set uploads to private by default (already the pipeline default).
- [ ] Set up the free link-in-bio or product page for the offer.
- Exit: channel exists, offer chosen, first script angle written.

### Phase 1: Build the pipeline for real (current work)
Done: staged resumable pipeline, review gate, metadata validation, Ken Burns motion clips, timed captions, captioned vertical Shorts, AI image adapter (Gemini/OpenAI), dry-run publish.
- [x] **Script adapter** (`adapters/gemini-script.js`, Gemini `gemini-flash-latest`): topic + `channel.json` in; scenes with `visual` prompts, metadata, fictional-character list, real-brand claims and `review-notes.md` out. Code (not the model) appends the offer block, fiction notice and Shorts rule. Run with `PIPELINE_CONFIG=pipeline.gemini.json`.
- [ ] **Better narration:** local Kokoro in place of espeak.
- [ ] **YouTube upload adapter** (private upload, then manual publish) using Desktop OAuth.
- [ ] **Per-video offer block:** long-form description template with the offer link (placeholder until the page is published); Shorts get no link in the description, and their related-video link points to a long-form video.
- Exit: `run longform "<topic>"` produces a reviewable video and Shorts with no manual file handling.

### Phase 2: Launch (target: 3 uploads per week, 4 weeks)
- Publish one long video and two or three Shorts cut from it per topic. Stay on one niche.
- After each upload, record views, average view duration, subscribers gained and link clicks in a log.
- Exit: 12 or more public uploads and enough data to see what holds attention.

### Phase 3: Learn and tighten
- Compare scene-by-scene retention against the script and cut weak openings. A retention-driven editor is a later pipeline feature.
- Keep the top 20% of formats, drop the rest, and change scripts and visuals per video so the channel does not look templated.
- Exit: a repeatable format with rising average view duration.

### Phase 4: First dollar
- **Off-platform:** the first sale of the $12 playbook counts, so the first dollar needs only one buyer.
- **On-platform:** apply for the expanded tier once 500 subscribers, 3 uploads in 90 days and 3,000 hours (or 3M Shorts views) are met.
- Exit: first $1 recorded.

### Phase 5: Compound
Apply for the full Partner Program when the thresholds are met, add more offers, and extend the pipeline to other platforms (the design already tracks the target platform).

## Weekly loop
1. Pick the topic and angle (Monday). 2. Run the pipeline. 3. Edit the script and review the video before approving. 4. Upload privately, check, then publish. 5. Log the numbers and adjust.

## What would change this plan
- Startup cost: the free stack covers video, captions and narration. Image generation is the only part with usage limits (free daily caps), so reuse images across Shorts and keep scenes per video modest.
- If a niche or topic triggers the advice-persona rule above, switch topics or add a real, named human presenter.

## Sources
- [Sharing links with your audiences](https://support.google.com/youtube/answer/13748639)
- [YouTube Partner Program overview and eligibility](https://support.google.com/youtube/answer/72851)
- [Expanded Partner Program overview](https://support.google.com/youtube/answer/13429240)
- [Updates to eligibility](https://support.google.com/youtube/blog/451804019/updates-to-the-youtube-partner-program-new-earning-opportunities-changes-to-eligibility)
- [Channel monetization policies](https://support.google.com/youtube/answer/1311392)
- [Disclosing use of generative AI content](https://support.google.com/youtube/answer/14328491)
