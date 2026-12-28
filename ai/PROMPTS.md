# How I worked with AI

The prompts are copied from my sessions as I wrote them, typos included. Many of the short approvals in the logs, like "Push to main", are buttons Claude Code offered me, so their wording is the app's.

## The prompt that shaped the product most

24 December, before any code:

> So for extra feature, you should be like uh, from the problem I know that auto summary is okay. Then we have to check like what is this like analytics type. Okay, when was the happen and what occurs and failure summary also. What do you think?

The brief asked for one extra feature. Claude had suggested an outage summary, and I first asked if that was its own idea or something from the brief. Then I said what it should cover: when it happened, what occurred and why it failed. That became the Outage Report on Home, and it is why there is no analytics page.

## A time the AI was wrong

25 December, while it was setting up hosting:

> Hey, why US East? Okay, there's no like near to India or India servers.

Claude was about to create the site and worker in US East, because my database was already there. I had already approved the step. Then I noticed the region, stopped it and asked. It had measured about 280 ms for each trip from my Mac to that database, and there was no real data in it yet, so nothing tied us to the US. Everything now runs in Singapore.

Some mistakes were caught by checking instead of by me. The first color contrast test passed in dark mode, but it was reading the light colors. Trying a bad color in each theme showed that, and the test was fixed.

## A prompt that failed, and how I rewrote it

24 December, designing the screens. First try:

> use b and aslo add dark mode with conisist ui and import into your dont code and desing remaining ui with remaining  desing before that use  can see my bookmark of all desing bookmark in brave see all the desing inprovationa all other screen comleted

This asked for too much at once, and it depended on my Brave bookmarks, which macOS blocked Claude from reading. I stopped it and sent two links in place of the bookmarks:

> https://21st.dev/iteration  https://vibrant.design/  use this a inspriation

One of the two still needed a sign-in, but Claude could browse the other and search 21st through its own connection. The remaining screens were designed in light and dark in that session. My later requests were smaller, usually one screen or one step.

## A decision I made against the AI's suggestion

25 December:

> Read render.com/agents.md and set up my environment What if we use render, okay, with Vercel and Sopobase?

A day earlier Claude had checked my plans and said the free Render worker wouldn't work as planned, because Render has no free background workers and its free web services sleep after 15 minutes. It put Fly.io in the plan instead. Later we planned for Railway, where my database was. Claude warned that my trial credit could run out during the review, but I first chose to stay on Railway anyway. A few minutes later I changed my mind and suggested Render for the worker, with Vercel and Supabase, because it gave more on the free tier. It works: the worker runs as a small web service, and a timer in Supabase calls it every 10 minutes to keep it awake. That is what is live now, and it costs nothing.

## Rules files, skills and setup

- **`CLAUDE.md`** holds the rules that must not break, such as "save before answering the sender", plus the design dos and don'ts.
- **`prompts/`** has one plan per part. The rule was no code before I approved the plan. I broke it for the screens, which I built first, and then had the plans rewritten to match. Finished plans end with what was checked and what wasn't.
- **`docs/DESIGN.md`** and 25 screenshots hold the approved design, so every session built the same look. Lint rules block raw colors, shadows, gradients and odd text sizes.
- **Skills:** `ponytail` for less code, `slop-guard` to turn a correction into a lint rule or test, `shahid-skills` and `ai-design-resources` for the interface, `prisma-8` because this version is newer than what the model remembers, and `ego-browser` for sites where I was signed in.

This is the prompt where I used four of them together:

> So, can you complete the? Yeah. Hey, can you complete the entire mobile the other mobile section and also test the end-to-end is responsiveness is working good on mobile also? Okay. /ponytail  ultra /slop-guard  /shahid-skills  /ai-design-resources

I drafted the initial database schema myself, with some AI help to refine it, and wrote the first version of the route that receives webhooks, then asked Claude to review them. The review found that two Shopify events about the same order could be treated as one. That is now fixed and tested.

## Tools and models

- Claude Code with Claude Opus 5.6. Every reply in these sessions came from that model, apart from three connection errors.
- Google Gemini (web chat) on 24 December to draft the initial `CLAUDE.md`, `AGENTS.md`, `prompts/README.md`, `prompts/template.md`, and the 7 plan files (`prompts/01`–`07`), adapting Adrian's (JavaScript Mastery) workflow from *"Software Engineering with AI | Build & Scale a Full Stack SaaS with Claude Code"* (`youtube.com/watch?v=J6kttoGEiA4`).
- Paper for the screen designs, with 21st.dev, getdesign.md and Vibrant Design for reference.
- shadcn/ui with UI SDK, restyled.
- Vercel, Supabase and Render for hosting.

The initial Gemini web chat used to adapt the planning templates wasn't exported; all Claude Code and Antigravity sessions for the build are in `/ai/sessions/`.

## One thing in Paxel's report I disagree with

Paxel reported **21 hours across 5 sessions**, but I actually spent about **9.4 hours** hands-on. I took breaks with sessions left open instead of closing them, so Paxel counted idle time as active work.

Full report: [paxel-report.pdf](paxel-report.pdf) (public link: https://paxel.ycombinator.com/results/qthulep7). Paxel's current `Report #1` format does not show the 5 numeric dimension scores mentioned in the brief.
