/**
 * Strips raw Markdown syntax (#, ##, ###, *, **, ***, `, links) into clean readable plain text
 * suitable for notifications, release notes, and toast/modal summaries.
 */
export function stripMarkdown(input?: string | null): string {
  if (!input) return '';
  return input
    .replace(/```[a-zA-Z0-9_-]*\r?\n?/g, '')
    .replace(/```/g, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '• ')
    .replace(/\*\*\*([^*\n]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/___([^_\n]+)___/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\*\*\*|\*\*|###|##/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Normalizes app version labels so they always display with a single leading `v` (e.g. `v1.3.2`).
 */
export function formatAppVersion(version?: string | null): string {
  const clean = (version || '').trim().replace(/^v+/i, '');
  return clean ? `v${clean}` : 'v0.0.0';
}
