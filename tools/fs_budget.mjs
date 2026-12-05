// tools/fs_budget.mjs - show or reset the daily Firestore read counter.
// usage: node tools/fs_budget.mjs            -> print {day, reads, cap}
//        node tools/fs_budget.mjs reset      -> zero today's counter
//        node tools/fs_budget.mjs set 8000   -> move the cap for today
import fs from 'node:fs';
import { fsBudgetState } from './fs.mjs';
const [cmd, arg] = process.argv.slice(2);
const s = fsBudgetState();
if (cmd === 'reset' || cmd === 'set') {
  const cap = cmd === 'set' ? Number(arg) : s.cap;
  fs.writeFileSync(s.file, JSON.stringify({ day: s.day, reads: cmd === 'reset' ? 0 : s.reads, cap, updated: new Date().toISOString() }));
  console.log(JSON.stringify(fsBudgetState()));
} else {
  console.log(JSON.stringify(s));
}
