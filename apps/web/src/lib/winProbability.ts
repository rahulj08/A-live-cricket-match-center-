export interface WinProbInput {
  teamAName: string;
  teamBName: string;
  battingTeam: 'A' | 'B';
  runs: number;
  wickets: number;
  ballsBowled: number;
  totalBalls?: number; // T20 = 120, ODI = 300
  target?: number; // 2nd innings target
}

export interface WinProbResult {
  teamAProb: number; // 0-100
  teamBProb: number; // 0-100
  requiredRunRate: number | null;
}

export function computeWinProbability(input: WinProbInput): WinProbResult {
  const totalBalls = input.totalBalls ?? 120;
  const ballsLeft = Math.max(0, totalBalls - input.ballsBowled);
  const wicketsLeft = Math.max(0, 10 - input.wickets);

  let battingProb = 50;

  if (input.target && input.target > 0) {
    const runsNeeded = Math.max(0, input.target - input.runs);
    if (runsNeeded === 0) {
      battingProb = 100;
    } else if (ballsLeft === 0 || wicketsLeft === 0) {
      battingProb = 0;
    } else {
      const rrr = (runsNeeded / ballsLeft) * 6;
      const crr = input.ballsBowled > 0 ? (input.runs / input.ballsBowled) * 6 : rrr;
      const paceDiff = crr - rrr;
      const wicketFactor = (wicketsLeft - 5) * 4.5;
      const raw = 50 + paceDiff * 7 + wicketFactor;
      battingProb = Math.max(3, Math.min(97, Math.round(raw)));
    }
  } else {
    const crr = input.ballsBowled > 0 ? (input.runs / input.ballsBowled) * 6 : 7.5;
    const wicketFactor = (wicketsLeft - 5) * 3.5;
    const raw = 50 + (crr - 7.5) * 5 + wicketFactor;
    battingProb = Math.max(15, Math.min(85, Math.round(raw)));
  }

  const teamAProb = input.battingTeam === 'A' ? battingProb : 100 - battingProb;
  const teamBProb = 100 - teamAProb;
  const requiredRunRate =
    input.target && ballsLeft > 0
      ? Number((Math.max(0, input.target - input.runs) / ballsLeft * 6).toFixed(2))
      : null;

  return { teamAProb, teamBProb, requiredRunRate };
}