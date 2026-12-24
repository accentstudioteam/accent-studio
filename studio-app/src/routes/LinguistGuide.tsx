import { useEffect, useState } from "react";

/** Where a step's "Take me there" button goes. The Studio and the demo map these to their own screens. */
export type GuideTarget = "verify" | "audit" | "integrity" | "earnings";

interface Step {
  title: string;
  lines: string[];
  tip?: string;
  target?: GuideTarget;
  go?: string;
}

/** Plain-language walkthrough of the linguist's job, one screen at a time. Written for someone who has never seen the Studio. */
const STEPS: Step[] = [
  {
    title: "Welcome. Here is your job in one line.",
    lines: [
      "People play a speaking game in pairs. Each pair records a short conversation, called a rally.",
      "Your job: listen to each rally, write down exactly what was said, and check the recording is good enough to use.",
      "This guide takes about 5 minutes. You can come back to it any time from Guide in the menu.",
    ],
    tip: "You can't break anything while you learn. Press \"Practise first\" to try every step on sample rallies. Nothing there is saved.",
  },
  {
    title: "1. Open the Queue and pick a rally",
    lines: [
      "Click Queue in the menu. On a phone, use the Queue button at the bottom.",
      "Finished rallies are listed oldest first. Click the top one.",
      "Once you claim it, it stays assigned to you until it is verified. You can leave and come back, and you do not need to claim it again. If you leave it for 7 days, another linguist can take it.",
    ],
    tip: "Each rally is marked Open, Yours, Assigned to someone else, or Held by another editor. Pick an Open one or one that says Yours.",
    target: "verify",
    go: "Open the Queue",
  },
  {
    title: "2. Listen, then fix the words",
    lines: [
      "A rally is made of takes. A take is one person speaking. Each take has a play button.",
      "A few seconds after you open the rally, the computer writes a first try in the Transcript box. It often gets words wrong.",
      "Play the take and change the Transcript so it matches exactly what the person said. If the box is empty, type it yourself.",
    ],
    tip: "Write it the way they said it, in their language. Don't fix their grammar and don't turn it into standard English.",
    target: "verify",
    go: "Open the Queue",
  },
  {
    title: "3. Write what it means in English",
    lines: [
      "Next to the Transcript is the English gloss box.",
      "Write what the take means, in plain everyday English.",
      "The Card panel shows the scene the two players were asked to act out. It helps you understand what they were talking about.",
    ],
    target: "verify",
    go: "Open the Queue",
  },
  {
    title: "4. Tick a few boxes, then save the take",
    lines: [
      "Emotion: pick the mood that fits best.",
      "Speech seconds: how many seconds of the take have someone actually talking.",
      "Your confidence: Sure, Mostly sure, Unsure in places, or Guessing. Be honest. \"Unsure\" is useful information, not a mistake.",
      "Issues: tick anything you hear, such as background noise, too quiet, or the wrong language.",
      "Press Save turn. The take shows \"saved\". Do this for every take.",
    ],
    tip: "If someone says a real name, phone number or address, tick \"Real personal details spoken\" and use Mark a span to show the exact words.",
    target: "verify",
    go: "Open the Queue",
  },
  {
    title: "5. Check the other player's score",
    lines: [
      "Under most takes you'll see the score the other player gave it.",
      "Listen and ask yourself: is that score fair for what I heard?",
      "Click Fair, Too high, or Too low.",
    ],
    target: "verify",
    go: "Open the Queue",
  },
  {
    title: "6. If something is wrong, flag it (this is rare)",
    lines: [
      "Sometimes something isn't right. For example, it sounds played from another device, it's a different person, it's nonsense filler, or a score looks unfair on purpose.",
      "Press Flag… on that take. Choose who it's about (the speaker or the person who scored it), pick a reason, and write one or two calm sentences about what you heard.",
      "You don't decide anything. A second team member reviews every case. You can follow them under Cases.",
    ],
    tip: "The player will read what you write, so stick to what you heard. No guesses about why.",
    target: "integrity",
    go: "Open Cases",
  },
  {
    title: "7. Verify the rally",
    lines: [
      "When every take shows \"saved\", scroll to Verify at the bottom.",
      "Give the whole rally a score from 1 to 5 stars. How good is it as data: natural speech, on the card, clean enough to use?",
      "Add a short note if something is worth knowing (optional), then press Verify this rally.",
    ],
    tip: "Verifying locks the rally, so you can't change it afterwards. Check your transcripts before you press it.",
    target: "verify",
    go: "Open the Queue",
  },
  {
    title: "8. Audit: a second check on someone else's work",
    lines: [
      "Now and then, a rally another linguist verified is picked at random for a second check. These appear under Audit.",
      "Press Open the bench and listen, and listen to the takes.",
      "Then choose Uphold if their score is right, or Adjust the score and type your own score from 1 to 5.",
    ],
    tip: "You never audit your own work. Those rallies go to someone else.",
    target: "audit",
    go: "Open Audit",
  },
  {
    title: "9. See what you've earned",
    lines: [
      "Open Earnings to see the hours of audio you've verified and audited, your rate per hour, and what you've earned.",
      "Pay for a rally waits if a case is open on it, and follows once the case is decided.",
      "That's everything. Start with the practice copy, then open the Queue and take your first rally.",
    ],
    tip: "Stuck or unsure? Write it in the rally's note and tell the team. Asking is always better than guessing.",
    target: "earnings",
    go: "Open Earnings",
  },
];

const SEEN_KEY = "accent.linguist-guide.seen";

/** True once this browser has opened the guide, so the Studio only opens it by itself the first time. */
export function guideSeen(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

interface Props {
  /** Opens the screen a step is about. Leave a target out of `targets` to hide its button. */
  onGo?: (target: GuideTarget) => void;
  targets?: GuideTarget[];
  /** Link to the practice copy. Leave out where the reader is already practising. */
  practiceHref?: string | null;
}

/** The linguist guide: one short step per screen, Back and Next, and a way to practise safely. */
export function LinguistGuide({ onGo, targets = ["verify", "audit", "integrity", "earnings"], practiceHref }: Props) {
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;

  useEffect(() => {
    try {
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* private mode: the guide just opens again next time */
    }
  }, []);

  // In the practice copy there is no "Practise first" button, so the welcome tip says where she is instead.
  const tip = i === 0 && !practiceHref ? "You are in the practice copy now. Nothing here is saved, so try every step on the sample rallies." : step.tip;
  const showGo = !!(onGo && step.target && step.go && targets.includes(step.target));

  return (
    <div className="shell" style={{ maxWidth: 720 }}>
      <div className="eyebrow" style={{ marginBottom: 6 }}>Linguist guide · step {i + 1} of {STEPS.length}</div>
      <div role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={i + 1} aria-label="Guide progress" style={{ display: "flex", gap: 4, marginBottom: 16 }}>
        {STEPS.map((_, n) => (
          <button
            key={n}
            type="button"
            aria-label={`Go to step ${n + 1}`}
            onClick={() => setI(n)}
            style={{ flex: 1, height: 6, border: "none", padding: 0, borderRadius: 3, cursor: "pointer", background: "var(--acc)", opacity: n <= i ? 1 : 0.2 }}
          />
        ))}
      </div>

      <h1 className="h1" style={{ marginBottom: 14 }}>{step.title}</h1>

      <div className="tile" style={{ marginBottom: 12 }}>
        <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 10 }}>
          {step.lines.map((l) => <li key={l} className="tbody" style={{ fontSize: "1rem", lineHeight: 1.5 }}>{l}</li>)}
        </ol>
      </div>

      {tip && (
        <div className="tile" style={{ borderColor: "var(--gold)", marginBottom: 12 }}>
          <div className="tlbl" style={{ color: "var(--gold)" }}>Good to know</div>
          <div className="tbody" style={{ lineHeight: 1.5 }}>{tip}</div>
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
        {practiceHref && (
          <a className="pill ghost" href={practiceHref} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>Practise first (opens a new tab)</a>
        )}
        {showGo && <button type="button" className="pill ghost" onClick={() => onGo!(step.target!)}>{step.go}</button>}
      </div>

      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="pill ghost" disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
        {last ? (
          <button type="button" className="pill mint" onClick={() => (onGo && targets.includes("verify") ? onGo("verify") : setI(0))}>{onGo && targets.includes("verify") ? "Done. Open the Queue" : "Start again"}</button>
        ) : (
          <button type="button" className="pill mint" onClick={() => setI(i + 1)}>Next</button>
        )}
      </div>
    </div>
  );
}
