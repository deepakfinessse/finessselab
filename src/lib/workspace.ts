/**
 * Google Workspace delivery adapter.
 *
 * The Lab composes every message locally — recipients, CC chain, subject and body are all
 * derived from real task state in `notify.ts`. This module is the one seam where those
 * messages leave the building.
 *
 * Point `endpoint` at an Apps Script web app (or any server you control) bound to the agency's
 * Workspace domain and it sends through Gmail as the configured sender. With nothing configured
 * the queue still fills, still shows exactly what would go out, and can be sent by hand from the
 * outbox — so the workflow is testable before anyone wires up OAuth.
 *
 * Deliberately no client-side OAuth: a Google refresh token in a browser tab is a domain-wide
 * credential sitting in localStorage.
 */

import type { MailMessage } from './types'

const ENDPOINT_KEY = 'thelab.workspace.endpoint'
const TOKEN_KEY = 'thelab.workspace.token'

export function getEndpoint(): string {
  return localStorage.getItem(ENDPOINT_KEY) ?? ''
}

export function setEndpoint(url: string) {
  if (url) localStorage.setItem(ENDPOINT_KEY, url)
  else localStorage.removeItem(ENDPOINT_KEY)
}

/** A shared secret the endpoint checks — not a Google credential. */
export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? ''
}

export function setToken(t: string) {
  if (t) localStorage.setItem(TOKEN_KEY, t)
  else localStorage.removeItem(TOKEN_KEY)
}

export function isConnected(): boolean {
  return Boolean(getEndpoint())
}

export interface SendResult {
  ok: boolean
  live: boolean
  error?: string
}

export async function sendMail(msg: MailMessage): Promise<SendResult> {
  const endpoint = getEndpoint()
  if (!endpoint) {
    // No transport configured — the message stays in the outbox, marked as not live.
    return { ok: true, live: false }
  }
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
      },
      body: JSON.stringify({
        kind: 'mail',
        rule: msg.rule,
        to: msg.to,
        cc: msg.cc,
        subject: msg.subject,
        body: msg.body,
        taskId: msg.taskId,
        projectId: msg.projectId,
      }),
    })
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
    return { ok: true, live: true }
  } catch (e) {
    return { ok: false, live: false, error: e instanceof Error ? e.message : 'Delivery failed' }
  }
}

/** Opens the user's own Gmail compose window pre-filled — the manual fallback. */
export function gmailComposeUrl(msg: MailMessage): string {
  const p = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: msg.to.join(','),
    cc: msg.cc.join(','),
    su: msg.subject,
    body: msg.body,
  })
  return `https://mail.google.com/mail/?${p.toString()}`
}

/** Reference implementation for the endpoint, shown in Tools so it can be copied out. */
export const APPS_SCRIPT_SNIPPET = `// Apps Script — deploy as a Web App, execute as the agency sender,
// access "Anyone with the link". Then paste the /exec URL into The Lab.
const SHARED_SECRET = 'change-me';

function doPost(e) {
  const auth = (e.parameter.token) || ((e.postData && e.headers) ? '' : '');
  const body = JSON.parse(e.postData.contents);

  if (body.token !== SHARED_SECRET && auth !== SHARED_SECRET) {
    return ContentService.createTextOutput('unauthorised');
  }

  if (body.kind === 'mail') {
    GmailApp.sendEmail(body.to.join(','), body.subject, body.body, {
      cc: (body.cc || []).join(','),
      name: 'The Lab — Finessse Interactive',
    });
  }

  return ContentService
    .createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}`
