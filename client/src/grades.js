// Même barème que server/scoring.js
const GRADES = [
  [90, 'S+'],
  [80, 'S'],
  [65, 'A'],
  [50, 'B'],
  [35, 'C'],
  [0, 'D'],
];
export const letterOf = (score) => GRADES.find(([min]) => score >= min)[1];
