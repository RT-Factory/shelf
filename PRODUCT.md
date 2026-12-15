# Product

<!-- impeccable:product-schema 1 -->

## Platform

web (first). Android and iOS later, one shared look built with Compose Multiplatform.

## Stack

Astro on Cloudflare Workers, D1 (database), R2 (files), and a second Worker on a separate domain
that serves user code. Details: `docs/implementation-plan.md`.

## Users

Everyday AI users, not mainly developers. They make small things with Claude, ChatGPT, Gemini
and other AI tools: calculators, games, planners, explainers, trackers, charts. They want to share
them, or find ones other people made and keep using them.

## Product Purpose

A public gallery for AI-made artefacts. People publish by pasting code or uploading a file,
browse what others made, open and use it, vote, comment, and add the ones they like to a
personal dashboard they come back to.

Success: people return to their dashboard to **use** artefacts, not only look once.

## Positioning

One shelf for artefacts from any AI, not one company's share link. The dashboard turns
"a link someone sent me once" into "a tool I keep".

## Operating Context

- Artefacts run inside a locked frame from a separate domain. They cannot see the user's account.
- Version 1 supports HTML and Markdown only. React artefacts come later.
- Artefacts that call an AI get answers from Workers AI (Llama), not from Claude or ChatGPT.
  Never say or suggest the answers come from Claude.
- A dashboard always shows the newest version. A deleted artefact shows as removed.

## Capabilities and Constraints

- Sign in with Google, GitHub, or an email link. Browsing needs no account.
- Publish: paste or upload, title, description, which AI made it, kind. Up to 1 MB.
- Browse: newest and top voted, filter by kind and by AI. Search comes later.
- Vote (one per person), comment, report. Admins can hide.
- Dashboard: Saved and Published by me.
- Product name: not chosen. "Shelf" is a placeholder.

## Brand Commitments

Feel: a calm gallery. The artefacts are the stars; the frame stays quiet.

## Evidence on Hand

No users, artefacts, numbers or quotes exist yet. Never invent counts, testimonials or makers
on public pages. Sample artefacts in the designs are made up.

## Product Principles

- The artefact is the hero; the interface steps back.
- Using beats looking: one tap from a card to a working artefact.
- Safe by default: user code never touches the main site.
- Plain words for non-developers; code is one click away, never in the way.

## Accessibility & Inclusion

WCAG 2.2 AA. Plain English, short sentences (readers include people with English as a second
language and people with ADHD).
