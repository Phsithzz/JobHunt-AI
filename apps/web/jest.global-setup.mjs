// Tests read local times as Bangkok time on every machine (CI runs in UTC). This runs in the
// parent process before the workers start, so they inherit it; setting process.env.TZ inside a
// test file does nothing, because each test file gets a copy of process.env.
export default function globalSetup() {
  process.env.TZ = 'Asia/Bangkok';
}
