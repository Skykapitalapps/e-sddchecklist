export default function ProgressBar({ pct, color = 'bg-[#152238]', animate = false, height = 'h-3' }) {
  return (
    <div className={`w-full bg-[#e5dcbf] rounded-full overflow-hidden ${height}`}>
      <div
        className={`${height} ${color} rounded-full transition-all duration-700 ease-out`}
        style={{ width: animate ? `${pct}%` : `${pct}%` }}
      />
    </div>
  );
}
