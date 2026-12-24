interface ScoreSelectProps {
  label: string;
  value: number;
  onChange: (next: number) => void;
}

export function ScoreSelect({ label, value, onChange }: ScoreSelectProps) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="label">{label}</span>
      <select value={value} onChange={(event) => onChange(Number(event.target.value))} className="field">
        <option value={0}>0</option>
        <option value={1}>1</option>
        <option value={2}>2</option>
        <option value={3}>3</option>
      </select>
    </label>
  );
}
