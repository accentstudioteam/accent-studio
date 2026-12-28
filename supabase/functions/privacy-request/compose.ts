// The words of the privacy request emails. No imports, so it can be tested on its own.
export type Kind = "copy" | "delete" | "other";
export interface Held {
  account: boolean;
  applications: Record<string, unknown>[];
  bvb_registrations: Record<string, unknown>[];
  lab_inquiries: Record<string, unknown>[];
  invitations: number;
  allowlisted: boolean;
  notice_sent: boolean;
}
export const SITE = "https://accentstudio.io";
export const FORM = `${SITE}/privacy-request`;
const WHAT: Record<Kind, string> = { copy: "send a copy of the data we hold for this address", delete: "delete the data we hold for this address", other: "look at a question about the data we hold for this address" };

export function verifyMail(kind: Kind, link: string) {
  return {
    subject: "Confirm your request",
    title: "Please confirm it was you",
    lines: [
      `Someone asked us to ${WHAT[kind]}. If that was you, press the button. If it was not, ignore this email and nothing will happen.`,
      "The link works for 48 hours.",
    ],
    button: [link, kind === "delete" ? "Yes, delete my data" : kind === "copy" ? "Yes, send my copy" : "Yes, it was me"] as [string, string],
  };
}

const when = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : String(v));
const LABEL: Record<string, string> = {
  created_at: "Sent on", full_name: "Name", phone: "Phone", country: "Country", city: "City", languages: "Languages", primary_language: "Main language",
  other_language: "Other language", age_band: "Age band", gender: "Gender", device: "Device", hours_per_week: "Hours a week", motivation: "Why you applied",
  referral: "How you heard of us", payout_pref: "Payout preference", sample_seconds: "Voice sample", status: "Status", consent_contact: "Agreed to be contacted",
  consent_sample: "Agreed to the sample being kept", consent_privacy: "Agreed to the privacy policy", name: "Name", organisation: "Organisation", org: "Organisation",
  audience_type: "You are", message: "Message",
};
/** One record as "Label: value" lines. Empty values and internal fields are left out. */
export function recordLines(rec: Record<string, unknown>, sampleUrl?: string | null): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(rec)) {
    if (k === "sample_path" || v === null || v === undefined || v === "" || !LABEL[k]) continue;
    let s: string;
    if (k === "created_at") s = when(v);
    else if (k === "sample_seconds") s = `${Math.round(Number(v))} seconds${sampleUrl ? `, download: ${sampleUrl}` : ""}`;
    else if (typeof v === "boolean") s = v ? "yes" : "no";
    else if (Array.isArray(v)) s = v.join(", ");
    else s = String(v);
    out.push(`${LABEL[k]}: ${s}`);
  }
  return out;
}

export function copyMail(d: Held, urls: (string | null)[]) {
  const blocks: [string, string[]][] = [];
  d.applications.forEach((a, i) => blocks.push([`Your application to Accent Studio${d.applications.length > 1 ? ` (${i + 1})` : ""}`, recordLines(a, urls[i])]));
  d.bvb_registrations.forEach((b) => blocks.push(["Your registration of interest in the British Voices Bank", recordLines(b)]));
  d.lab_inquiries.forEach((l) => blocks.push(["Your message to us through the labs page", recordLines(l)]));
  const notes: string[] = [];
  if (d.invitations) notes.push(`We sent you ${d.invitations === 1 ? "an invitation" : `${d.invitations} invitations`} to join the studio.`);
  if (d.allowlisted) notes.push("Your address is on our sign-in list.");
  if (d.notice_sent) notes.push("We sent you the notice about our privacy policy change on 28 December 2026.");
  if (notes.length) blocks.push(["Other records", notes]);
  const none = blocks.length === 0;
  return {
    subject: none ? "We hold no data for this address" : "The data we hold for you",
    title: none ? "We hold nothing for this address" : "Here is everything we hold",
    lines: none
      ? ["We looked for this email address in our records and found nothing.", "Visits to our website are recorded under a random number in your browser, not your email address. You can see and delete them from the cookie page."]
      : ["This is everything we hold under this email address. Any download link works for seven days.", "Visits to our website are recorded under a random number in your browser, not your email address. You can see and delete them from the cookie page."],
    blocks,
    button: [`${SITE}/cookies`, "The cookie page"] as [string, string],
  };
}

export function deletedMail(counts: Record<string, number>) {
  const did: string[] = [];
  if (counts.applications) did.push(`your application${counts.applications > 1 ? "s" : ""} to Accent Studio, with the voice sample`);
  if (counts.bvb_registrations) did.push("your registration of interest in the British Voices Bank");
  if (counts.lab_inquiries) did.push("your message through the labs page");
  if (counts.invitations) did.push("your invitation to the studio");
  if (counts.allowlisted) did.push("your place on our sign-in list");
  const none = did.length === 0;
  return {
    subject: none ? "We held no data for this address" : "Your data has been deleted",
    title: none ? "There was nothing to delete" : "Done. Your data has been deleted",
    lines: none
      ? ["We looked for this email address in our records and found nothing to delete."]
      : [`We have deleted ${did.join(", ")}.`, "We keep one record of this request, with your email address and the date, so we can show the request was honoured."],
    blocks: [] as [string, string[]][],
    button: [`${SITE}/cookies`, "Delete your website visits too"] as [string, string],
    footnote: "Visits to our website are recorded under a random number in your browser, not your email address. The cookie page has a button that deletes them.",
  };
}

export function reviewMail(kind: Kind) {
  return {
    subject: "We have your request",
    title: "We have your request",
    lines: kind === "other"
      ? ["A person will read it and reply within one calendar month."]
      : ["This email address is linked to a studio account that holds recordings or payment records, so a person has to handle it. We will reply within one calendar month.",
        "If you have the app, you can also withdraw under Settings."],
  };
}
