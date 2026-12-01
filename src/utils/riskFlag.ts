/**
 * Reading the response of POST /counselors/me/sessions/:id/flag-risk.
 * The backend replies { alreadyFlagged: true } when the team was already
 * alerted (for example by the automatic flag on a 1-star rating), or
 * { alreadyFlagged: false, emailed } for a new flag. Either way the flag is
 * recorded, which is what "the team was alerted" means. A missing or malformed
 * body is never treated as success.
 */
export interface RiskFlagOutcome {
  /** The Wellmindly team has the flag. */
  alerted: boolean;
  /** The flag was recorded but the notification email was not confirmed. */
  emailUnconfirmed: boolean;
}

export const readFlagRiskResponse = (body: unknown): RiskFlagOutcome => {
  const data = (body as { success?: unknown; data?: any } | null | undefined);
  if (!data || data.success !== true || !data.data || typeof data.data !== 'object') {
    return { alerted: false, emailUnconfirmed: false };
  }
  if (data.data.alreadyFlagged === true) return { alerted: true, emailUnconfirmed: false };
  if (data.data.alreadyFlagged === false) return { alerted: true, emailUnconfirmed: data.data.emailed !== true };
  return { alerted: false, emailUnconfirmed: false };
};
