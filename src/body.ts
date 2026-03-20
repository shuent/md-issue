export function normalizeIssueBody(body: string): string {
  return body.replace(/^\n+/, "").replace(/\n+$/, "");
}
