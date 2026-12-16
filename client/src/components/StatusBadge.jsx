const CONFIG = {
  Yes: { label: 'Complete', cls: 'bg-[#ecfdf5] text-[#10b981] ring-[#a7f3d0]', dot: 'bg-[#10b981]' },
  Ongoing: { label: 'In Progress', cls: 'bg-[#fffbeb] text-[#d97706] ring-[#fde68a]', dot: 'bg-[#f59e0b]' },
  No: { label: 'Not Started', cls: 'bg-[#faf3e0] text-[#74777C] ring-[#ebdcc0]', dot: 'bg-[#8c826e]' },
};

export default function StatusBadge({ status }) {
  const cfg = CONFIG[status] || CONFIG.No;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium ring-1 ring-inset ${cfg.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}
