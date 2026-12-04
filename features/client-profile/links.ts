/**
 * Link to one lead on its client profile. Notifications about a lead open the record itself, not
 * a list (client-safe; no server imports).
 */
export function leadProfileLink(clientId: string, leadId: string, extra?: Record<string, string>) {
  const params = new URLSearchParams({ lead: leadId, ...extra });
  return `/clients/${clientId}?${params.toString()}`;
}
