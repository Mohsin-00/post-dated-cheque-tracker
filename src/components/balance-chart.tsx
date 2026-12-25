"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { CoverDay } from "@/lib/cover";
import { addMonths, daysBetween, formatDay, formatMonth, type IsoDate } from "@/lib/dates";
import { CURRENCIES, formatShort } from "@/lib/money";
import { useRegister } from "./money";

const HEIGHT = 270;
const TOP = 16;
const BOTTOM = 30;
const RIGHT = 14;

export interface Movement {
  text: string;
  amount: number;
  out: boolean;
}

const LABEL = { width: 118, height: 36 };

interface Area { left: number; right: number; top: number; bottom: number }
interface Point { x: number; y: number }

/** Finds room for the words at the tightest point: under it, else beside or above it, wherever no line runs through them. */
function placeLabel(mark: Point, plot: Area, lines: Point[][]) {
  const { width, height } = LABEL;
  const middle = Math.min(plot.right - width / 2, Math.max(plot.left + width / 2, mark.x));
  const spots = [
    { x: middle, y: mark.y + 23, anchor: "middle" as const },
    { x: mark.x + 12, y: mark.y + 5, anchor: "start" as const },
    { x: mark.x - 12, y: mark.y + 5, anchor: "end" as const },
    { x: mark.x + 12, y: mark.y - 30, anchor: "start" as const },
    { x: mark.x - 12, y: mark.y - 30, anchor: "end" as const },
    { x: mark.x + 12, y: mark.y - 52, anchor: "start" as const },
  ].map((spot) => {
    const start = spot.anchor === "middle" ? spot.x - width / 2 : spot.anchor === "start" ? spot.x : spot.x - width;
    return { ...spot, area: { left: start, right: start + width, top: spot.y - 14, bottom: spot.y - 14 + height } };
  });
  const inside = spots.filter(({ area }) => area.left >= plot.left && area.right <= plot.right + 4 && area.top >= plot.top && area.bottom <= plot.bottom);
  // The lines run straight up, down or across, so two neighbouring corners span the whole stretch between them.
  const crosses = (area: Area, line: Point[]) => line.some((point, index) => {
    const next = line[index + 1];
    return next && Math.max(point.x, next.x) > area.left && Math.min(point.x, next.x) < area.right && Math.max(point.y, next.y) > area.top && Math.min(point.y, next.y) < area.bottom;
  });
  return inside.find(({ area }) => !lines.some((line) => crosses(area, line))) ?? inside.find(({ area }) => !crosses(area, lines[0]!)) ?? inside[0] ?? spots[0]!;
}

/** Steps on round numbers, about four of them. */
function roundStep(range: number, unit: number): number {
  const rough = Math.max(range / unit, 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  return ([1, 2, 2.5, 5, 10].find((step) => step * power >= rough) ?? 10) * power * unit;
}

/**
 * Money in the bank, day by day. It moves in steps because a cheque does too, and the line goes down
 * before it goes up on the same day, the way a bank may see it.
 */
export function BalanceChart({
  days, compare, start, floor, tightest, movements,
  label: name = "Balance day by day. Use the left and right arrow keys to move through the days, or open the table below.",
}: {
  days: CoverDay[];
  /** The same days if every cheque clears. Drawn behind, for comparison. */
  compare?: CoverDay[];
  start: number;
  /** The lowest the balance may go. Zero, or below it with an overdraft. */
  floor: number;
  tightest: { day: IsoDate; balance: number } | null;
  movements: (day: IsoDate) => Movement[];
  /** Read out by screen readers. */
  label?: string;
}) {
  const { today, style, money } = useRegister();
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [at, setAt] = useState<number | null>(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, entry!.contentRect.width)));
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);

  const every = [...days, ...(compare ?? [])];
  const last = every.reduce((latest, item) => (item.day > latest ? item.day : latest), today);
  const span = Math.max(14, daysBetween(today, last) + 4);
  const top = Math.max(start, floor, ...every.map((item) => Math.max(item.start, item.end)));
  const bottom = Math.min(floor, ...every.map((item) => item.lowest));
  const step = roundStep(top - bottom, 10 ** CURRENCIES[style.currency].decimals);
  const high = Math.ceil(top / step) * step;
  const low = Math.floor(bottom / step) * step;
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, index) => low + index * step);
  const left = Math.max(...ticks.map((tick) => formatShort(tick, style).length)) * 7.2 + 14;

  const x = (day: IsoDate) => left + (daysBetween(today, day) / span) * (width - left - RIGHT);
  const y = (amount: number) => TOP + ((high - amount) / (high - low || 1)) * (HEIGHT - TOP - BOTTOM);
  const path = (list: CoverDay[]) =>
    `M${left} ${y(start)}${list.map((item) => `H${x(item.day)}V${y(item.lowest)}V${y(item.end)}`).join("")}H${width - RIGHT}`;

  const corners = (list: CoverDay[]): Point[] => {
    const points = [{ x: left, y: y(start) }];
    for (const item of list) {
      const at = x(item.day);
      points.push({ x: at, y: points.at(-1)!.y }, { x: at, y: y(item.lowest) }, { x: at, y: y(item.end) });
    }
    return list.length === 0 ? [] : [...points, { x: width - RIGHT, y: points.at(-1)!.y }];
  };

  const months: IsoDate[] = [];
  for (let month = addMonths(`${today.slice(0, 7)}-01`, 1); daysBetween(today, month) < span - 3; month = addMonths(month, 1)) months.push(month);
  const monthStep = Math.ceil(months.length / Math.max(1, Math.floor((width - left) / 58)));

  const shown = at === null ? null : days[at];
  const other = shown && compare ? compare.findLast((item) => item.day <= shown.day) : undefined;
  const lines = shown ? movements(shown.day) : [];

  function follow(event: PointerEvent) {
    if (days.length === 0) return;
    const position = event.clientX - frame.current!.getBoundingClientRect().left;
    let nearest = 0;
    days.forEach((item, index) => { if (Math.abs(x(item.day) - position) < Math.abs(x(days[nearest]!.day) - position)) nearest = index; });
    setAt(nearest);
  }

  function walk(event: KeyboardEvent) {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (event.key === "Escape") setAt(null);
    if (!move || days.length === 0) return;
    event.preventDefault();
    setAt((index) => Math.min(days.length - 1, Math.max(0, (index ?? -1) + move)));
  }

  const mark = tightest && { x: x(tightest.day), y: y(tightest.balance), short: tightest.balance < floor };
  const label = mark && placeLabel(mark, { left, right: width - RIGHT, top: TOP, bottom: HEIGHT - BOTTOM + 4 }, [corners(days), corners(compare ?? [])]);

  return (
    <div
      ref={frame} className="chart" tabIndex={0} role="group"
      aria-label={name}
      onPointerMove={follow} onPointerLeave={() => setAt(null)} onKeyDown={walk} onBlur={() => setAt(null)}
      onFocus={() => { if (tightest) setAt((index) => index ?? Math.max(0, days.findIndex((item) => item.day === tightest.day))); }}
    >
      <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} aria-hidden="true">
        <defs><clipPath id="below"><rect x="0" y={y(floor) + 0.75} width={width} height={HEIGHT} /></clipPath></defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={left} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} stroke="var(--rule-soft)" />
            <text x={left - 10} y={y(tick) + 4} textAnchor="end">{formatShort(tick, style)}</text>
          </g>
        ))}
        {months.filter((_, index) => index % monthStep === 0).map((month) => (
          <g key={month}>
            <line x1={x(month)} x2={x(month)} y1={HEIGHT - BOTTOM} y2={HEIGHT - BOTTOM + 5} stroke="var(--rule)" />
            <text x={x(month)} y={HEIGHT - 8} textAnchor="middle">{formatMonth(month).slice(0, 3)}{month.slice(5, 7) === "01" ? ` ${month.slice(0, 4)}` : ""}</text>
          </g>
        ))}
        <line x1={left} x2={width - RIGHT} y1={y(floor)} y2={y(floor)} stroke="var(--text-soft)" strokeWidth="1.5" strokeDasharray="6 4" />
        {floor < 0 && <text x={width - RIGHT} y={y(floor) - 7} textAnchor="end">Overdraft limit, {formatShort(floor, style)}</text>}

        {compare && <path d={path(compare)} fill="none" stroke="var(--line-context)" strokeWidth="2" strokeLinejoin="round" />}
        <path d={`${path(days)}V${y(floor)}H${left}Z`} fill="var(--red)" fillOpacity="0.1" clipPath="url(#below)" />
        <path d={path(days)} fill="none" stroke="var(--line)" strokeWidth="2.5" strokeLinejoin="round" />
        <path d={path(days)} fill="none" stroke="var(--red)" strokeWidth="2.5" strokeLinejoin="round" clipPath="url(#below)" />

        {shown && <line x1={x(shown.day)} x2={x(shown.day)} y1={TOP} y2={HEIGHT - BOTTOM} stroke="var(--ink-soft)" />}
        {shown && other && <circle cx={x(shown.day)} cy={y(other.end)} r="4.5" fill="var(--line-context)" stroke="#fff" strokeWidth="2" />}
        {shown && <circle cx={x(shown.day)} cy={y(shown.end)} r="5" fill={shown.end < floor ? "var(--red)" : "var(--line)"} stroke="#fff" strokeWidth="2" />}

        {mark && label && !shown && (
          <>
            <circle cx={mark.x} cy={mark.y} r="5.5" fill={mark.short ? "var(--red)" : "var(--line)"} stroke="#fff" strokeWidth="2" />
            <text className="strong halo" x={label.x} y={label.y} textAnchor={label.anchor}>
              {mark.short ? `${money(floor - tightest!.balance)} short` : `${money(tightest!.balance)} left`}
            </text>
            <text className="halo" x={label.x} y={label.y + 16} textAnchor={label.anchor}>{formatDay(tightest!.day, today)}</text>
          </>
        )}
      </svg>
      {shown && (
        <div className="tip" style={x(shown.day) > width / 2 ? { right: width - x(shown.day) + 12 } : { left: x(shown.day) + 12 }}>
          <div>{formatDay(shown.day, today)}</div>
          <div><i /> <b>{money(shown.end)}</b> {shown.end < 0 ? "" : "left"}</div>
          {shown.lowest < shown.end && shown.out > 0 && <div className="soft">as low as {money(shown.lowest)} that day</div>}
          {other && other.end !== shown.end && <div><i className="context" /> <b>{money(other.end)}</b> if all clear</div>}
          {lines.length > 0 && (
            <ul>
              {lines.slice(0, 4).map((line, index) => (
                <li key={index}><span>{line.text}</span><span className="num">{line.out ? "\u2212" : "+"}{formatShort(line.amount, style)}</span></li>
              ))}
              {lines.length > 4 && <li>and {lines.length - 4} more</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
