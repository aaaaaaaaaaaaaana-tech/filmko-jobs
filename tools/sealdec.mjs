// tools/sealdec.mjs <aad> <sealed> - يفك بصمة الكتالوج بمفتاح التطبيق (SEAL_KEY من البيئة)
import { sealDec } from './fs.mjs';
const [aad, sealed] = process.argv.slice(2);
try {
  process.stdout.write(JSON.stringify(sealDec(process.env.SEAL_KEY, aad, sealed)));
} catch (e) {
  process.exit(1);
}
