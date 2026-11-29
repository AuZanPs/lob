import { levelLabel } from '@lob/shared';
import { useId } from 'react';
import { LEVEL_OPTIONS } from '../lib/format';

/** Two selects for a 1.0 to 7.0 level range, stored as tenths. */
export function LevelRange({
  min,
  max,
  onChange,
}: {
  min: number;
  max: number;
  onChange: (min: number, max: number) => void;
}) {
  const id = useId();
  return (
    <fieldset className="field">
      <legend className="field__label mb-1.5">Player level</legend>
      <div className="flex items-center gap-3">
        <label className="sr-only" htmlFor={`${id}-min`}>
          Lowest level
        </label>
        <select
          id={`${id}-min`}
          className="select"
          value={min}
          onChange={(e) => {
            const v = Number(e.target.value);
            onChange(v, Math.max(v, max));
          }}
        >
          {LEVEL_OPTIONS.map((l) => (
            <option key={l} value={l}>
              {levelLabel(l)}
            </option>
          ))}
        </select>
        <span className="muted text-sm" aria-hidden="true">
          to
        </span>
        <label className="sr-only" htmlFor={`${id}-max`}>
          Highest level
        </label>
        <select
          id={`${id}-max`}
          className="select"
          value={max}
          onChange={(e) => {
            const v = Number(e.target.value);
            onChange(Math.min(min, v), v);
          }}
        >
          {LEVEL_OPTIONS.map((l) => (
            <option key={l} value={l}>
              {levelLabel(l)}
            </option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}
