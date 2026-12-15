// Every (tunable) number from docs/business-rules.md. Change it here and there in one commit.
export const RULES = {
  emailLinkMinutes: 15, // §2
  displayName: { min: 2, max: 40 }, // §2
  maxBytes: 1024 * 1024, // §3: 1 MB of text
  title: { min: 3, max: 60 }, // §3
  description: { min: 10, max: 280 }, // §3
  publishesPerDay: 5, // §3
  updatedBadgeDays: 7, // §4
  pageSize: 24, // §6
  comment: { min: 1, max: 1000 }, // §9
  commentsPerDay: 30, // §9
  reportNoteMax: 500, // §10
  autoHideReports: 5, // §10
  // §5a. ponytail: personal data lives in the main site's localStorage (about 5 MB per browser
  // for all artefacts together). Move it to IndexedDB or D1 if people hit that.
  localStorageBytes: 256 * 1024, // the localStorage stand-in, per artefact (it travels in the frame address)
  storageBytes: 1024 * 1024, // window.storage, per artefact per viewer
  storageKeyMax: 200,
  sharedBytes: 1024 * 1024, // §5b: shared data, per artefact, all keys together
  sharedValueBytes: 64 * 1024, // §5b: one shared value
  sharedWritesPerDay: 500, // §5b: per user, all artefacts together (UTC day)
  aiModel: '@cf/meta/llama-3.1-8b-instruct', // §5d
  aiModelName: 'Llama 3.1 on Cloudflare', // §5d: what the page tells viewers
  aiPerUserPerDay: 30, // §5d
  aiPerArtefactPerDay: 200, // §5d
  aiPromptChars: 16_000, // §5d: all messages together
  aiMaxTokens: 1024, // §5d: longest answer
} as const;

export const DAY_MS = 24 * 60 * 60 * 1000;

export const KINDS = { tool: 'Tool', game: 'Game', chart: 'Chart', learning: 'Learning', notes: 'Notes' } as const;
export const KIND_PLURAL = { tool: 'Tools', game: 'Games', chart: 'Charts', learning: 'Learning', notes: 'Notes' } as const;
export const MADE_WITH = { claude: 'Claude', chatgpt: 'ChatGPT', gemini: 'Gemini', other: 'Other' } as const;
export type Kind = keyof typeof KINDS;
export type MadeWith = keyof typeof MADE_WITH;
export const FORMATS = { html: 'HTML page', markdown: 'Markdown', svg: 'SVG picture', mermaid: 'Mermaid diagram', react: 'React' } as const;
export type Format = keyof typeof FORMATS;
export const isFormat = (v: unknown): v is Format => typeof v === 'string' && v in FORMATS;
/** File types the Publish page takes, by extension. */
export const FILE_FORMATS: Record<string, Format> = { html: 'html', htm: 'html', md: 'markdown', svg: 'svg', mmd: 'mermaid', jsx: 'react', tsx: 'react' };
// The first real line must look like Mermaid, so Markdown that starts "Timeline of my trip" stays Markdown.
const MERMAID_START = /^\s*(%%.*\n\s*)*((graph|flowchart)\s+(TB|TD|BT|RL|LR)\b|pie(\s+(title|showData)\b|[ \t]*(\n|$))|(sequenceDiagram|classDiagram|stateDiagram(-v2)?|erDiagram|gantt|journey|mindmap|timeline|gitGraph|quadrantChart|xychart-beta|sankey-beta|block-beta|requirementDiagram|C4Context)[ \t]*(\n|$))/;

export const VISIBILITY = {
  public: { label: 'Public', help: 'Shown in the gallery and on your profile.' },
  unlisted: { label: 'Only people with the link', help: 'Not in the gallery or on your profile. Search engines skip it.' },
  private: { label: 'Only me', help: 'Nobody else can open it.' },
} as const;
export type Visibility = keyof typeof VISIBILITY;
export const isVisibility = (v: unknown): v is Visibility => typeof v === 'string' && v in VISIBILITY;
export const isKind = (v: unknown): v is Kind => typeof v === 'string' && v in KINDS;
export const isMadeWith = (v: unknown): v is MadeWith => typeof v === 'string' && v in MADE_WITH;

/** §3: the file's extension wins. Else `<!doctype`/`<html` is HTML, `<svg` is SVG, a Mermaid keyword is Mermaid, the rest is Markdown. */
export function detectFormat(content: string, fileName?: string): Format {
  const ext = fileName?.split('.').pop()?.toLowerCase();
  if (ext && FILE_FORMATS[ext]) return FILE_FORMATS[ext];
  if (/^\s*<(!doctype|html)/i.test(content)) return 'html';
  if (/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(content)) return 'svg';
  if (/^\s*export\s+default\b/m.test(content) && /^\s*import\s[^;]*['"]react['"]/m.test(content)) return 'react';
  return MERMAID_START.test(content) ? 'mermaid' : 'markdown';
}

/** "No. 0042" */
export const formatNumber = (n: number) => `No. ${String(n).padStart(4, '0')}`;

export interface ArtefactInput {
  title: string;
  description: string;
  kind: string;
  madeWith: string;
  format: string;
  content: string;
  visibility: string;
}

/** From the approved states design (Web-States). */
export const TOO_BIG =
  'Files can be up to 1 MB. Big pictures inside the code are often the cause. Ask your AI to make them smaller, then try again.';

/** Field errors in plain English, keyed by field name. Empty object means valid. */
export function validateArtefact(a: ArtefactInput): Record<string, string> {
  const e: Record<string, string> = {};
  const t = a.title.trim();
  const d = a.description.trim();
  if (t.length < RULES.title.min || t.length > RULES.title.max)
    e.title = `Give it a title of ${RULES.title.min} to ${RULES.title.max} characters.`;
  if (d.length < RULES.description.min || d.length > RULES.description.max)
    e.description = `Say what it does in ${RULES.description.min} to ${RULES.description.max} characters.`;
  if (!isKind(a.kind)) e.kind = 'Pick what kind of thing it is.';
  if (!isMadeWith(a.madeWith)) e.madeWith = 'Pick which AI made it.';
  if (!isVisibility(a.visibility)) e.visibility = 'Pick who can see it.';
  if (!isFormat(a.format)) e.format = 'Pick what kind of code it is.';
  if (!a.content.trim()) e.content = 'Paste your code or upload a file.';
  else if (new TextEncoder().encode(a.content).length > RULES.maxBytes)
    e.content = TOO_BIG;
  return e;
}
