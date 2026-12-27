import { describe, expect, it } from "vitest";
import { computeScoreboard, isBowlerCreditDismissal, type BallInput } from "../src/lib/scoring";

describe("scoring engine", () => {
  it("excludes run-outs from bowler credit wickets", () => {
    expect(isBowlerCreditDismissal(true, "caught")).toBe(true);
    expect(isBowlerCreditDismissal(true, "run out")).toBe(false);
    expect(isBowlerCreditDismissal(false, null)).toBe(false);
  });

  it("increments overs only on legal deliveries and tracks extras accurately", () => {
    const balls: BallInput[] = [
      { innings: 1, overNumber: 1, ballInOver: null, legal: false, extraType: "WIDE", runsBat: 0, extras: 1, totalRuns: 1, wicket: false, dismissal: null, striker: "R. Sharma", nonStriker: "V. Kohli", bowler: "J. Bumrah" },
      { innings: 1, overNumber: 1, ballInOver: null, legal: false, extraType: "NOBALL", runsBat: 1, extras: 1, totalRuns: 2, wicket: false, dismissal: null, striker: "R. Sharma", nonStriker: "V. Kohli", bowler: "J. Bumrah" },
      { innings: 1, overNumber: 1, ballInOver: 1, legal: true, extraType: "NONE", runsBat: 4, extras: 0, totalRuns: 4, wicket: false, dismissal: null, striker: "R. Sharma", nonStriker: "V. Kohli", bowler: "J. Bumrah" },
      { innings: 1, overNumber: 1, ballInOver: 2, legal: true, extraType: "NONE", runsBat: 6, extras: 0, totalRuns: 6, wicket: false, dismissal: null, striker: "R. Sharma", nonStriker: "V. Kohli", bowler: "J. Bumrah" },
      { innings: 1, overNumber: 1, ballInOver: 3, legal: true, extraType: "BYE", runsBat: 0, extras: 1, totalRuns: 1, wicket: false, dismissal: null, striker: "R. Sharma", nonStriker: "V. Kohli", bowler: "J. Bumrah" },
      { innings: 1, overNumber: 1, ballInOver: 4, legal: true, extraType: "LEGBYE", runsBat: 0, extras: 1, totalRuns: 1, wicket: false, dismissal: null, striker: "R. Sharma", nonStriker: "V. Kohli", bowler: "J. Bumrah" },
      { innings: 1, overNumber: 1, ballInOver: 5, legal: true, extraType: "NONE", runsBat: 0, extras: 0, totalRuns: 0, wicket: true, dismissal: "caught", striker: "R. Sharma", nonStriker: "V. Kohli", bowler: "J. Bumrah" },
      { innings: 1, overNumber: 1, ballInOver: 6, legal: true, extraType: "NONE", runsBat: 0, extras: 0, totalRuns: 0, wicket: true, dismissal: "run out", striker: "V. Kohli", nonStriker: "S. Gill", bowler: "J. Bumrah" },
    ];

    const summary = computeScoreboard(balls);
    expect(summary.legalBalls).toBe(6);
    expect(summary.overs).toBe("1.0");
    expect(summary.totalRuns).toBe(15);
    expect(summary.batterRuns).toBe(11);
    expect(summary.extras).toBe(4);
    expect(summary.wickets).toBe(2);
    expect(summary.bowlers["J. Bumrah"]?.wickets).toBe(1);
    expect(summary.bowlers["J. Bumrah"]?.wides).toBe(1);
    expect(summary.bowlers["J. Bumrah"]?.noBalls).toBe(1);
  });
});