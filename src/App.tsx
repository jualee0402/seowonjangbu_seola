/**
 * 서원동 초과근무·급량비 계산기
 * @author 이주아
 * @since 2026.04
 */

import { useEffect, useMemo, useState } from "react";
import { Settings, Home, ClipboardList, UtensilsCrossed } from "lucide-react";

type WorkRecord = {
  id: string;
  clockIn: string;
  clockOut: string | null;
};

type LedgerEntry = {
  id: string;
  date: string;
  amount: number;
  memo?: string;
  type?: "ledger" | "personal";
};

const RECORDS_KEY = "seowon_work_records_v1";
const LEDGER_KEY = "seowon_ledger_entries_v1";
const MEAL_PRICE = 9000;
const MEAL_MONTHLY_CAP = 20;

function loadRecords(): WorkRecord[] {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    return raw ? (JSON.parse(raw) as WorkRecord[]) : [];
  } catch { return []; }
}
function saveRecords(records: WorkRecord[]) {
  localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
}
function loadLedger(): LedgerEntry[] {
  try {
    const raw = localStorage.getItem(LEDGER_KEY);
    return raw ? (JSON.parse(raw) as LedgerEntry[]) : [];
  } catch { return []; }
}
function saveLedger(entries: LedgerEntry[]) {
  localStorage.setItem(LEDGER_KEY, JSON.stringify(entries));
}
function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}
function pad(n: number) {
  return n.toString().padStart(2, "0");
}
function formatTime(iso: string) {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function formatDate(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
function formatFullDate(d: Date) {
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
}
function combineDateTime(dateStr: string, hhmm: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]), mm = Number(m[2]);
  if (h < 0 || h > 23 || mm < 0 || mm > 59) return null;
  const [y, mo, day] = dateStr.split("-").map(Number);
  if (!y || !mo || !day) return null;
  return new Date(y, mo - 1, day, h, mm, 0, 0).toISOString();
}
function isWeekend(date: Date) {
  const d = date.getDay();
  return d === 0 || d === 6;
}
function isSameMonth(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}
function formatHours(hours: number) {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  if (m === 0) return `${h}시간`;
  return `${h}시간 ${m}분`;
}
function formatWon(n: number) {
  return n.toLocaleString("ko-KR") + "원";
}

type ComputedRecord = {
  record: WorkRecord;
  workedHours: number;
  overtimeHours: number;
  meals: number;
  weekend: boolean;
  date: Date;
};

const DAILY_MAX_OVERTIME = 4;

function overlapHours(startMs: number, endMs: number, winStart: number, winEnd: number) {
  const s = Math.max(startMs, winStart);
  const e = Math.min(endMs, winEnd);
  return Math.max(0, (e - s) / (1000 * 60 * 60));
}

function computeRecord(record: WorkRecord): ComputedRecord | null {
  if (!record.clockOut) return null;
  const start = new Date(record.clockIn);
  const end = new Date(record.clockOut);
  const ms = end.getTime() - start.getTime();
  if (ms <= 0) return { record, workedHours: 0, overtimeHours: 0, meals: 0, weekend: isWeekend(start), date: start };
  const workedHours = ms / (1000 * 60 * 60);
  const weekend = isWeekend(start);
  let overtimeHours = 0, meals = 0;
  if (weekend) {
    overtimeHours = Math.min(workedHours, DAILY_MAX_OVERTIME);
    if (workedHours > 1) meals = 1;
  } else {
    const dayStart = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const nineAm = new Date(dayStart).setHours(9, 0, 0, 0);
    const sixPm = new Date(dayStart).setHours(18, 0, 0, 0);
    const startMs = start.getTime(), endMs = end.getTime();
    const morning = overlapHours(startMs, endMs, startMs, nineAm);
    const evening = overlapHours(startMs, endMs, sixPm, endMs);
    const eligible = morning + evening;
    overtimeHours = Math.min(Math.max(0, eligible - 1), DAILY_MAX_OVERTIME);
    let mealCount = 0;
    if (morning >= 1) mealCount++;
    if (evening >= 1) mealCount++;
    if (mealCount === 0 && eligible >= 1) mealCount = 1;
    meals = Math.min(mealCount, 2);
  }
  return { record, workedHours, overtimeHours, meals, weekend, date: start };
}

// ── 공통 스타일 ─────────────────────────────────────────────
const card: React.CSSProperties = {
  background: "var(--card)",
  borderRadius: 20,
  boxShadow: "var(--card-shadow)",
};

const inputStyle: React.CSSProperties = {
  background: "#f2f4f6",
  border: "none",
  borderRadius: 10,
  width: "100%",
  padding: "12px 14px",
  fontSize: 15,
  outline: "none",
  fontFamily: "inherit",
};

// ────────────────────────────────────────────────────────────

export default function App() {
  const [records, setRecords] = useState<WorkRecord[]>(() => loadRecords());
  const [ledger, setLedger] = useState<LedgerEntry[]>(() => loadLedger());
  const [now, setNow] = useState(new Date());
  const [ledgerDate, setLedgerDate] = useState(todayStr());
  const [ledgerAmount, setLedgerAmount] = useState("");
  const [ledgerMemo, setLedgerMemo] = useState("");
  const [ledgerType, setLedgerType] = useState<"ledger" | "personal">("ledger");
  const [tab, setTab] = useState<"home" | "history" | "ledger">("home");
  const [toast, setToast] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualDate, setManualDate] = useState(todayStr());
  const [manualIn, setManualIn] = useState("09:00");
  const [manualOut, setManualOut] = useState("19:00");

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000 * 30);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1800);
    return () => clearTimeout(t);
  }, [toast]);

  const openRecord = useMemo(() => records.find((r) => !r.clockOut) ?? null, [records]);

  const computed = useMemo(() =>
    records.map(computeRecord)
      .filter((r): r is ComputedRecord => r !== null)
      .sort((a, b) => b.date.getTime() - a.date.getTime()),
    [records]
  );

  const monthly = useMemo(() => {
    const ref = new Date();
    let totalOvertimeHours = 0, weekdayMeals = 0, weekendMeals = 0;
    for (const c of computed) {
      if (!isSameMonth(c.date, ref)) continue;
      totalOvertimeHours += c.overtimeHours;
      if (c.weekend) weekendMeals += c.meals;
      else weekdayMeals += c.meals;
    }
    const rawTotalMeals = weekdayMeals + weekendMeals;
    const totalMeals = Math.min(rawTotalMeals, MEAL_MONTHLY_CAP);
    const mealAmount = totalMeals * MEAL_PRICE;
    const capped = rawTotalMeals >= MEAL_MONTHLY_CAP;
    const monthlyEntries = ledger.filter((e) => isSameMonth(new Date(e.date), ref));
    const monthlyLedger = monthlyEntries.filter((e) => (e.type ?? "ledger") === "ledger").reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const monthlyPersonal = monthlyEntries.filter((e) => e.type === "personal").reduce((s, e) => s + (Number(e.amount) || 0), 0);
    return { totalOvertimeHours, weekdayMeals, weekendMeals, rawTotalMeals, totalMeals, mealAmount, capped, monthlyLedger, monthlyPersonal, balance: mealAmount - monthlyLedger };
  }, [computed, ledger]);

  function clockIn() {
    if (openRecord) { setToast("이미 출근 기록이 있어요. 먼저 퇴근을 기록해 주세요."); return; }
    const next: WorkRecord = { id: uid(), clockIn: new Date().toISOString(), clockOut: null };
    const newRecords = [...records, next];
    setRecords(newRecords); saveRecords(newRecords);
    setToast(`출근 기록 ${formatTime(next.clockIn)}`);
  }

  function clockOut() {
    if (!openRecord) { setToast("출근 기록이 없어요. 먼저 출근을 기록해 주세요."); return; }
    const updated = records.map((r) => r.id === openRecord.id ? { ...r, clockOut: new Date().toISOString() } : r);
    setRecords(updated); saveRecords(updated);
    setToast(`퇴근 기록 ${formatTime(new Date().toISOString())}`);
  }

  function addManualRecord() {
    const inIso = combineDateTime(manualDate, manualIn);
    const outIso = combineDateTime(manualDate, manualOut);
    if (!inIso || !outIso) { setToast("시간 형식을 확인해 주세요. (예: 09:00)"); return; }
    if (new Date(outIso).getTime() <= new Date(inIso).getTime()) { setToast("퇴근 시간은 출근 시간보다 늦어야 해요."); return; }
    const next: WorkRecord = { id: uid(), clockIn: inIso, clockOut: outIso };
    const updated = [...records, next];
    setRecords(updated); saveRecords(updated); setManualOpen(false);
    setToast("기록이 추가되었어요.");
  }

  function deleteRecord(id: string) {
    if (!confirm("이 기록을 삭제할까요?")) return;
    const updated = records.filter((r) => r.id !== id);
    setRecords(updated); saveRecords(updated);
  }

  function addLedger() {
    const amount = Number(ledgerAmount.replace(/[^0-9]/g, ""));
    if (!amount || amount <= 0) { setToast("금액을 올바르게 입력해 주세요."); return; }
    const entry: LedgerEntry = { id: uid(), date: ledgerDate, amount, memo: ledgerMemo.trim() || undefined, type: ledgerType };
    const updated = [entry, ...ledger];
    setLedger(updated); saveLedger(updated); setLedgerAmount(""); setLedgerMemo("");
    setToast(ledgerType === "ledger" ? "장부 사용액이 저장되었어요." : "내돈내산 사용액이 저장되었어요.");
  }

  function deleteLedger(id: string) {
    if (!confirm("이 식사 기록을 삭제할까요?")) return;
    const updated = ledger.filter((e) => e.id !== id);
    setLedger(updated); saveLedger(updated);
  }

  function resetAll() {
    if (!confirm("정말 모든 데이터를 초기화할까요?\n근무 기록과 장부 내역이 모두 삭제됩니다.")) return;
    if (!confirm("한 번 더 확인합니다. 계속 진행할까요?")) return;
    localStorage.removeItem(RECORDS_KEY); localStorage.removeItem(LEDGER_KEY);
    setRecords([]); setLedger([]); setToast("모든 데이터가 초기화되었어요.");
  }

  function resetRecords() {
    if (!confirm("근무 기록을 모두 삭제할까요?")) return;
    localStorage.removeItem(RECORDS_KEY); setRecords([]); setToast("근무 기록이 초기화되었어요.");
  }

  function resetLedger() {
    if (!confirm("장부 내역을 모두 삭제할까요?")) return;
    localStorage.removeItem(LEDGER_KEY); setLedger([]); setToast("장부 내역이 초기화되었어요.");
  }

  const monthLabel = `${now.getFullYear()}년 ${now.getMonth() + 1}월`;

  return (
    <div className="min-h-screen pb-24" style={{ background: "var(--bg)" }}>
      {/* Header */}
      <header className="sticky top-0 z-10 flex items-center justify-between px-5 pt-5 pb-4"
        style={{ background: "var(--bg)" }}>
        <div>
          <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>서원동 주민센터 · {monthLabel}</div>
          <h1 className="text-lg font-bold mt-0.5" style={{ color: "var(--text)" }}>
            {tab === "home" && "초과근무 · 급량비"}
            {tab === "history" && "근무 기록"}
            {tab === "ledger" && "식사 기록"}
          </h1>
        </div>
        <button onClick={() => setSettingsOpen(true)}
          className="flex items-center justify-center w-9 h-9 rounded-full active:scale-95 transition"
          style={{ background: "var(--card)", boxShadow: "var(--card-shadow)", color: "var(--muted)" }}
          aria-label="설정">
          <Settings size={18} />
        </button>
      </header>

      {/* ── 홈 탭 ── */}
      {tab === "home" && (
        <div className="px-4 space-y-3">

          {/* 이번 달 요약 - 2x2 개별 카드 */}
          <div className="grid grid-cols-2 gap-2.5">
            {/* 초과근무 */}
            <div style={{ ...card, padding: "16px" }}>
              <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>누적 초과근무</div>
              <div className="text-xl font-bold tabular-nums mt-1.5" style={{ color: "#3182f6" }}>
                {formatHours(monthly.totalOvertimeHours)}
              </div>
              <div className="text-[11px] mt-1" style={{ color: "var(--muted)" }}>이번 달</div>
            </div>

            {/* 급량비 */}
            <div style={{ ...card, padding: "16px" }}>
              <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>급량비</div>
              <div className="flex items-baseline gap-1 mt-1.5">
                <span className="text-xl font-bold tabular-nums" style={{
                  color: monthly.capped ? "#f04452" : monthly.totalMeals / MEAL_MONTHLY_CAP >= 0.8 ? "#ff8a00" : "#0cc36e"
                }}>
                  {monthly.totalMeals}
                </span>
                <span className="text-sm font-medium" style={{ color: "var(--muted)" }}>/ {MEAL_MONTHLY_CAP}개</span>
              </div>
              <div className="mt-2 rounded-full overflow-hidden" style={{ height: 4, background: "#e8eaed" }}>
                <div className="h-full rounded-full transition-all duration-500" style={{
                  width: `${Math.min((monthly.totalMeals / MEAL_MONTHLY_CAP) * 100, 100)}%`,
                  background: monthly.capped ? "#f04452" : monthly.totalMeals / MEAL_MONTHLY_CAP >= 0.8 ? "#ff8a00" : "#0cc36e"
                }} />
              </div>
              {monthly.capped && (
                <div className="text-[11px] mt-1 font-bold" style={{ color: "#f04452" }}>한도 초과</div>
              )}
            </div>

            {/* 장부 사용 */}
            <div style={{ ...card, padding: "16px" }}>
              <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>장부 사용</div>
              <div className="text-xl font-bold tabular-nums mt-1.5" style={{ color: "#ff8a00" }}>
                {formatWon(monthly.monthlyLedger)}
              </div>
              <div className="text-[11px] mt-1" style={{ color: "var(--muted)" }}>이번 달</div>
            </div>

            {/* 잔액 */}
            <div style={{
              ...card,
              padding: "16px",
              border: monthly.balance < 0 ? "1.5px solid #ffd0d3" : "none",
            }}>
              <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>잔액</div>
              <div className="flex items-center gap-0.5 mt-1.5">
                <span className="text-sm font-bold" style={{ color: monthly.balance < 0 ? "#f04452" : "#0cc36e" }}>
                  {monthly.balance < 0 ? "▼" : "▲"}
                </span>
                <span className="text-xl font-bold tabular-nums" style={{ color: monthly.balance < 0 ? "#f04452" : "#0cc36e" }}>
                  {formatWon(Math.abs(monthly.balance))}
                </span>
              </div>
              <div className="text-[11px] mt-1" style={{ color: "var(--muted)" }}>
                {monthly.balance < 0 ? "초과 사용" : "남은 급량비"}
              </div>
            </div>
          </div>

          {/* 출퇴근 카드 */}
          <div style={{
            ...card,
            padding: "20px",
            border: openRecord ? "2px solid #3182f6" : "none",
            boxShadow: openRecord ? "0 0 0 4px rgba(49,130,246,0.1)" : "var(--card-shadow)",
            transition: "border 0.2s, box-shadow 0.2s",
          }}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>{formatFullDate(now)}</div>
                <div className="text-3xl font-bold tabular-nums mt-0.5" style={{ color: "var(--text)" }}>
                  {pad(now.getHours())}:{pad(now.getMinutes())}
                </div>
              </div>
              {openRecord && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full"
                  style={{ background: "#eff6ff" }}>
                  <span className="inline-block w-1.5 h-1.5 rounded-full pulse-dot" style={{ background: "#3182f6" }} />
                  <span className="text-xs font-semibold" style={{ color: "#3182f6" }}>
                    {formatTime(openRecord.clockIn)} 출근
                  </span>
                </div>
              )}
            </div>
            <button
              onClick={openRecord ? clockOut : clockIn}
              className="w-full py-3 rounded-2xl text-base font-bold active:scale-[0.98] transition"
              style={{ background: openRecord ? "#f04452" : "#3182f6", color: "white" }}
            >
              {openRecord ? "퇴근 기록" : "출근 기록"}
            </button>
            <button
              onClick={() => { setManualDate(todayStr()); setManualIn("09:00"); setManualOut("19:00"); setManualOpen(true); }}
              className="w-full mt-2 py-2.5 rounded-2xl text-sm font-semibold active:scale-[0.98] transition"
              style={{ background: "#f2f4f6", color: "var(--muted)" }}
            >
              + 지난 날짜 수동 추가
            </button>
          </div>

          {/* 오늘 기록 */}
          <TodaySummary computed={computed} onDelete={deleteRecord} />
        </div>
      )}

      {/* ── 근무 기록 탭 ── */}
      {tab === "history" && (
        <div className="px-4">
          <HistoryList computed={computed} onDelete={deleteRecord} />
        </div>
      )}

      {/* ── 식사 기록 탭 ── */}
      {tab === "ledger" && (
        <div className="px-4">
          <LedgerTab
            ledger={ledger}
            ledgerDate={ledgerDate}
            ledgerAmount={ledgerAmount}
            ledgerMemo={ledgerMemo}
            ledgerType={ledgerType}
            setLedgerDate={setLedgerDate}
            setLedgerAmount={setLedgerAmount}
            setLedgerMemo={setLedgerMemo}
            setLedgerType={setLedgerType}
            monthlyLedger={monthly.monthlyLedger}
            monthlyPersonal={monthly.monthlyPersonal}
            onAdd={addLedger}
            onDelete={deleteLedger}
          />
        </div>
      )}

      {/* ── 하단 탭바 ── */}
      <nav className="fixed bottom-0 left-0 right-0 z-10 flex"
        style={{
          background: "var(--card)",
          borderTop: "1px solid #f0f0f0",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}>
        {([
          ["home", "홈", Home],
          ["history", "근무 기록", ClipboardList],
          ["ledger", "식사 기록", UtensilsCrossed],
        ] as const).map(([key, label, Icon]) => (
          <button key={key} onClick={() => setTab(key)}
            className="flex-1 flex flex-col items-center py-3 gap-0.5 active:scale-95 transition">
            <Icon size={22} strokeWidth={tab === key ? 2.5 : 1.8}
              style={{ color: tab === key ? "#3182f6" : "#c2c8d0" }} />
            <span className="text-[11px] font-semibold"
              style={{ color: tab === key ? "#3182f6" : "#c2c8d0" }}>
              {label}
            </span>
          </button>
        ))}
      </nav>

      {/* ── 수동 추가 바텀시트 ── */}
      {manualOpen && (
        <div className="fixed inset-0 z-30 flex items-end justify-center"
          style={{ background: "rgba(0,0,0,0.4)" }}
          onClick={() => setManualOpen(false)}>
          <div className="w-full max-w-md rounded-t-3xl p-5 space-y-4"
            style={{ background: "var(--card)" }}
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="text-base font-bold">근무 기록 수동 추가</div>
              <button onClick={() => setManualOpen(false)}
                className="text-sm px-3 py-1.5 rounded-xl font-medium"
                style={{ color: "var(--muted)", background: "#f2f4f6" }}>닫기</button>
            </div>
            <div className="text-xs" style={{ color: "var(--muted)" }}>
              놓친 날의 출퇴근 시간을 직접 입력해서 추가할 수 있어요.
            </div>
            <div>
              <div className="text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>날짜</div>
              <input type="date" value={manualDate} onChange={(e) => setManualDate(e.target.value)} style={inputStyle} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>출근 시간</div>
                <input type="time" value={manualIn} onChange={(e) => setManualIn(e.target.value)}
                  className="tabular-nums" style={inputStyle} />
              </div>
              <div>
                <div className="text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>퇴근 시간</div>
                <input type="time" value={manualOut} onChange={(e) => setManualOut(e.target.value)}
                  className="tabular-nums" style={inputStyle} />
              </div>
            </div>
            <button onClick={addManualRecord}
              className="w-full py-3 rounded-2xl text-base font-bold active:scale-[0.98] transition"
              style={{ background: "#3182f6", color: "white" }}>
              추가하기
            </button>
          </div>
        </div>
      )}

      {/* ── 설정 바텀시트 ── */}
      {settingsOpen && (
        <div className="fixed inset-0 z-30 flex items-end justify-center"
          style={{ background: "rgba(0,0,0,0.4)" }}
          onClick={() => setSettingsOpen(false)}>
          <div className="w-full max-w-md rounded-t-3xl p-5 space-y-3"
            style={{ background: "var(--card)" }}
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-1">
              <div className="text-base font-bold">설정</div>
              <button onClick={() => setSettingsOpen(false)}
                className="text-sm px-3 py-1.5 rounded-xl font-medium"
                style={{ color: "var(--muted)", background: "#f2f4f6" }}>닫기</button>
            </div>
            <div className="text-xs" style={{ color: "var(--muted)" }}>
              데이터를 초기화하면 되돌릴 수 없어요.
            </div>
            {[
              { label: "근무 기록만 초기화", action: () => { resetRecords(); setSettingsOpen(false); }, danger: false },
              { label: "장부 내역만 초기화", action: () => { resetLedger(); setSettingsOpen(false); }, danger: false },
              { label: "전체 데이터 초기화", action: () => { resetAll(); setSettingsOpen(false); }, danger: true },
            ].map(({ label, action, danger }) => (
              <button key={label} onClick={action}
                className="w-full py-3 rounded-2xl text-sm font-semibold active:scale-[0.98] transition"
                style={{
                  background: danger ? "#f04452" : "#f2f4f6",
                  color: danger ? "white" : "#ff5b00",
                }}>
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── 토스트 ── */}
      {toast && (
        <div className="fixed left-1/2 bottom-24 -translate-x-1/2 px-4 py-2.5 rounded-full text-sm shadow-lg z-20 whitespace-nowrap"
          style={{ background: "#191919", color: "white" }}>
          {toast}
        </div>
      )}
    </div>
  );
}

// ── 오늘 기록 ──────────────────────────────────────────────
function TodaySummary({ computed, onDelete }: { computed: ComputedRecord[]; onDelete: (id: string) => void }) {
  const today = todayStr();
  const todays = computed.filter((c) => formatDate(c.record.clockIn) === today);
  if (todays.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center rounded-3xl"
        style={{ background: "var(--card)", boxShadow: "var(--card-shadow)" }}>
        <div className="text-2xl">🕐</div>
        <div className="text-sm font-semibold" style={{ color: "var(--text)" }}>오늘 완료된 근무 기록이 없어요</div>
        <div className="text-xs" style={{ color: "var(--muted)" }}>출근 기록 버튼을 눌러 시작하세요</div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {todays.map((c) => <RecordCard key={c.record.id} c={c} onDelete={onDelete} />)}
    </div>
  );
}

// ── 전체 근무 기록 ─────────────────────────────────────────
function HistoryList({ computed, onDelete }: { computed: ComputedRecord[]; onDelete: (id: string) => void }) {
  if (computed.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center rounded-3xl mt-2"
        style={{ background: "var(--card)", boxShadow: "var(--card-shadow)" }}>
        <div className="text-2xl">📋</div>
        <div className="text-sm font-semibold" style={{ color: "var(--text)" }}>근무 기록이 없어요</div>
        <div className="text-xs" style={{ color: "var(--muted)" }}>출근·퇴근 기록 후 이곳에 쌓여요</div>
      </div>
    );
  }
  return (
    <div className="space-y-2 mt-2">
      {computed.map((c) => <RecordCard key={c.record.id} c={c} onDelete={onDelete} />)}
    </div>
  );
}

// ── 근무 기록 카드 ─────────────────────────────────────────
function RecordCard({ c, onDelete }: { c: ComputedRecord; onDelete: (id: string) => void }) {
  return (
    <div style={{ ...card, padding: "16px" }}>
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold">{formatDate(c.record.clockIn)}</span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
              style={{
                background: c.weekend ? "#fff0f1" : "#eff6ff",
                color: c.weekend ? "#f04452" : "#3182f6",
              }}>
              {c.weekend ? "주말" : "평일"}
            </span>
          </div>
          <div className="text-xs mt-0.5 tabular-nums" style={{ color: "var(--muted)" }}>
            {formatTime(c.record.clockIn)}
            {c.record.clockOut ? ` ~ ${formatTime(c.record.clockOut)}` : " ~ 근무 중"}
          </div>
        </div>
        <button onClick={() => onDelete(c.record.id)}
          className="text-xs px-2.5 py-1 rounded-lg font-medium"
          style={{ color: "var(--muted)", background: "#f2f4f6" }}>
          삭제
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: "근무", value: formatHours(c.workedHours), color: undefined },
          { label: "초과근무", value: formatHours(c.overtimeHours), color: "#3182f6" },
          { label: "급량비", value: `${c.meals}개`, color: c.meals > 0 ? "#0cc36e" : "var(--muted)" },
        ].map(({ label, value, color }) => (
          <div key={label} className="rounded-xl py-2.5" style={{ background: "#f2f4f6" }}>
            <div className="text-[10px]" style={{ color: "var(--muted)" }}>{label}</div>
            <div className="text-sm font-bold mt-0.5 tabular-nums" style={{ color: color ?? "var(--text)" }}>{value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 식사 기록 탭 ───────────────────────────────────────────
function LedgerTab({
  ledger, ledgerDate, ledgerAmount, ledgerMemo, ledgerType,
  setLedgerDate, setLedgerAmount, setLedgerMemo, setLedgerType,
  monthlyLedger, monthlyPersonal, onAdd, onDelete,
}: {
  ledger: LedgerEntry[]; ledgerDate: string; ledgerAmount: string; ledgerMemo: string; ledgerType: "ledger" | "personal";
  setLedgerDate: (v: string) => void; setLedgerAmount: (v: string) => void; setLedgerMemo: (v: string) => void; setLedgerType: (v: "ledger" | "personal") => void;
  monthlyLedger: number; monthlyPersonal: number; onAdd: () => void; onDelete: (id: string) => void;
}) {
  const [viewType, setViewType] = useState<"ledger" | "personal">("ledger");
  const filtered = ledger.filter((e) => (e.type ?? "ledger") === viewType).sort((a, b) => a.date < b.date ? 1 : -1);
  const isLedger = ledgerType === "ledger";

  return (
    <div className="space-y-3 mt-2">
      {/* 요약 */}
      <div style={{ ...card, padding: "16px 20px" }}>
        <div className="flex justify-between">
          <div>
            <div className="text-xs" style={{ color: "var(--muted)" }}>장부 누적</div>
            <div className="text-lg font-bold tabular-nums mt-0.5">{formatWon(monthlyLedger)}</div>
          </div>
          <div className="text-right">
            <div className="text-xs" style={{ color: "var(--muted)" }}>내돈내산 누적</div>
            <div className="text-lg font-bold tabular-nums mt-0.5">{formatWon(monthlyPersonal)}</div>
          </div>
        </div>
      </div>

      {/* 입력 폼 */}
      <div style={{ ...card, padding: "18px" }}>
        <div className="text-sm font-bold mb-3">식사 기록 입력</div>
        {/* 타입 토글 */}
        <div className="flex rounded-xl p-1 mb-3" style={{ background: "#f2f4f6" }}>
          {(["ledger", "personal"] as const).map((type) => (
            <button key={type} onClick={() => setLedgerType(type)}
              className="flex-1 py-2 rounded-lg text-sm font-semibold transition"
              style={{
                background: ledgerType === type ? "var(--card)" : "transparent",
                color: ledgerType === type ? "var(--text)" : "var(--muted)",
                boxShadow: ledgerType === type ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
              }}>
              {type === "ledger" ? "장부 식당" : "내돈내산"}
            </button>
          ))}
        </div>
        <div className="text-xs mb-3" style={{ color: "var(--muted)" }}>
          {isLedger ? "잔액 계산에 합산됩니다." : "잔액 계산에 포함되지 않아요."}
        </div>
        <div className="space-y-2.5">
          <div>
            <div className="text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>날짜</div>
            <input type="date" value={ledgerDate} onChange={(e) => setLedgerDate(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <div className="text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>금액 (원)</div>
            <input type="text" inputMode="numeric" placeholder="예: 9000" value={ledgerAmount}
              onChange={(e) => setLedgerAmount(e.target.value.replace(/[^0-9]/g, ""))}
              className="tabular-nums" style={inputStyle} />
          </div>
          <div>
            <div className="text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>메모 (선택)</div>
            <input type="text" placeholder="식당 이름, 메뉴 등" value={ledgerMemo}
              onChange={(e) => setLedgerMemo(e.target.value)} style={inputStyle} />
          </div>
        </div>
        <button onClick={onAdd}
          className="w-full mt-4 py-3 rounded-2xl text-base font-bold active:scale-[0.98] transition"
          style={{ background: isLedger ? "#3182f6" : "#4b5563", color: "white" }}>
          저장
        </button>
      </div>

      {/* 내역 필터 */}
      <div className="flex rounded-xl p-1" style={{ background: "var(--card)", boxShadow: "var(--card-shadow)" }}>
        {(["ledger", "personal"] as const).map((type) => (
          <button key={type} onClick={() => setViewType(type)}
            className="flex-1 py-2 rounded-lg text-sm font-semibold transition"
            style={{
              background: viewType === type ? "#f2f4f6" : "transparent",
              color: viewType === type ? "var(--text)" : "var(--muted)",
            }}>
            {type === "ledger" ? "장부 식당" : "내돈내산"}
          </button>
        ))}
      </div>

      {/* 내역 목록 */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center rounded-3xl"
          style={{ background: "var(--card)", boxShadow: "var(--card-shadow)" }}>
          <div className="text-2xl">🍱</div>
          <div className="text-sm font-semibold" style={{ color: "var(--text)" }}>
            저장된 {viewType === "ledger" ? "장부" : "내돈내산"} 내역이 없어요
          </div>
          <div className="text-xs" style={{ color: "var(--muted)" }}>위 입력 폼에서 추가해 보세요</div>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((e) => (
            <div key={e.id} className="flex items-center justify-between px-4 py-3"
              style={{ ...card }}>
              <div>
                <div className="text-sm font-bold tabular-nums">{formatWon(e.amount)}</div>
                <div className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  {e.date}{e.memo ? ` · ${e.memo}` : ""}
                </div>
              </div>
              <button onClick={() => onDelete(e.id)}
                className="text-xs px-2.5 py-1.5 rounded-lg font-medium"
                style={{ color: "var(--muted)", background: "#f2f4f6" }}>
                삭제
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
