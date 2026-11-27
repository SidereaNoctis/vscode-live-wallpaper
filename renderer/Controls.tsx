import {
  ChevronDown,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
} from "lucide-react";
import type { Item, Settings } from "../shared/model";
import { blurPercent, blurPixels, frostedPresetPx, settingsFor } from "../shared/model";
import { useEffect, useState, type CSSProperties } from "react";

function Toggle({
  label,
  on,
  set,
}: {
  label: string;
  on: boolean;
  set: (b: boolean) => void;
}) {
  return (
    <button
      className="switch"
      role="switch"
      aria-label={label}
      aria-checked={on}
      onClick={() => set(!on)}
    >
      <span />
    </button>
  );
}
function Slider({
  label,
  unit,
  value,
  max,
  min = 0,
  step = 1,
  change,
}: {
  label: string;
  unit: string;
  value: number;
  max: number;
  min?: number;
  step?: number;
  change: (v: number, finish: boolean) => void;
}) {
  const [typed, setTyped] = useState(String(value));
  useEffect(() => setTyped(String(value)), [value]);
  const commit = () => {
    if (typed === "" || !Number.isFinite(+typed)) {
      setTyped(String(value));
      return;
    }
    const n = Math.min(max, Math.max(min, Math.round(+typed / step) * step));
    setTyped(String(n));
    change(n, true);
  };
  return (
    <div className="slider-field">
      <div className="field-head">
        <label>{label}</label>
        <label className="number-box">
          <input
            type="number"
            aria-label={label + "数值"}
            value={typed}
            min={min}
            max={max}
            step={step}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
          <span>{unit}</span>
        </label>
      </div>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={unit ? value + unit : undefined}
        min={min}
        max={max}
        step={step}
        value={value}
        style={
          {
            "--fill": ((value - min) / (max - min)) * 100 + "%",
          } as CSSProperties
        }
        onChange={(e) => change(+e.currentTarget.value, false)}
        onPointerUp={(e) => change(+e.currentTarget.value, true)}
        onKeyUp={(e) => change(+e.currentTarget.value, true)}
      />
    </div>
  );
}
function toHex(value: string) {
  return (
    "#" +
    value
      .trim()
      .split(/\s+/)
      .map((c) =>
        Math.min(255, Math.max(0, Math.round(Number(c) * 255)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
export function Controls({
  item,
  current,
  update,
}: {
  item: Item;
  current: Settings;
  update: (s: Settings, finish: boolean, look?: boolean) => void;
}) {
  const { appearance: a, playback: p, properties } = current;
  return (
    <>
      <div className="panel-title">
        <h2>
          <SlidersHorizontal size={17} />
          参数面板
        </h2>
        <button
          className="icon-button"
          aria-label="恢复该作品默认参数"
          title="恢复默认"
          onClick={() => update(settingsFor(item), true, true)}
        >
          <RotateCcw size={15} />
        </button>
      </div>
      <section className="control-section">
        <h3>外观</h3>
        <Slider
          label="壁纸强度"
          unit="%"
          value={Math.round(a.alpha * 100)}
          max={100}
          change={(v, f) =>
            update(
              { ...current, appearance: { ...a, alpha: v / 100 } },
              f,
              true,
            )
          }
        />
        <Slider
          label="背景模糊"
          unit="%"
          value={blurPercent(a.blurPx)}
          max={100}
          change={(v, f) =>
            update({ ...current, appearance: { ...a, blurPx: blurPixels(v) } }, f, true)
          }
        />
        <div className="switch-row">
          <span>
            <Snowflake size={16} />
            毛玻璃
          </span>
          <Toggle
            label="毛玻璃"
            on={a.frosted}
            set={(v) =>
              update(
                {
                  ...current,
                  appearance: {
                    ...a,
                    frosted: v,
                    blurPx: v && a.blurPx === 0 ? frostedPresetPx : a.blurPx,
                  },
                },
                true,
                true,
              )
            }
          />
        </div>
      </section>
      <section className="control-section">
        <h3>播放</h3>
        <div className="switch-row">
          <label htmlFor="fps">帧率上限</label>
          <div className="select-wrap">
            <select
              id="fps"
              value={p.maxFps}
              onChange={(e) =>
                update(
                  { ...current, playback: { ...p, maxFps: +e.target.value } },
                  true,
                )
              }
            >
              {[...new Set([15, 24, 30, 45, 60, p.maxFps])]
                .sort((a, b) => a - b)
                .map((f) => (
                  <option value={f} key={f}>
                    {f} FPS
                  </option>
                ))}
            </select>
            <ChevronDown size={12} />
          </div>
        </div>
        <div className="switch-row">
          <span>编辑器失焦时暂停</span>
          <Toggle
            label="编辑器失焦时暂停"
            on={p.pauseWhenUnfocused}
            set={(v) =>
              update(
                { ...current, playback: { ...p, pauseWhenUnfocused: v } },
                true,
              )
            }
          />
        </div>
      </section>
      {item.fields.length > 0 && (
        <section className="control-section">
          <h3>作品参数</h3>
          {item.fields.map((f) => {
            const v = properties[f.key] ?? f.value;
            const set = (next: string | boolean | number, finish = true) =>
              update(
                { ...current, properties: { ...properties, [f.key]: next } },
                finish,
              );
            if (f.type === "slider")
              return (
                <Slider
                  key={f.key}
                  label={f.label}
                  unit=""
                  min={f.min}
                  max={f.max!}
                  step={f.step}
                  value={Number(v)}
                  change={set}
                />
              );
            return (
              <div className="switch-row" key={f.key}>
                <span>{f.label}</span>
                {f.type === "bool" ? (
                  <Toggle label={f.label} on={Boolean(v)} set={set} />
                ) : (
                  <input
                    aria-label={f.label}
                    type="color"
                    value={toHex(String(v))}
                    onChange={(e) => {
                      set(
                        (e.target.value.slice(1).match(/../g) || [])
                          .map((ch) => (parseInt(ch, 16) / 255).toFixed(3))
                          .join(" "),
                      );
                    }}
                  />
                )}
              </div>
            );
          })}
        </section>
      )}
    </>
  );
}
