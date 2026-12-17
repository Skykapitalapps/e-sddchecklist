// Three states, and only one of them carries a judgement. Complete is a good
// outcome, so it is green. In Progress is work being done on time -- it was
// amber, which told the reader to go and look at something that is simply
// under way, so it is now the neutral navy. Not Started is nothing measured
// yet, so it stays neutral and dimmer still. None of the three is a breach,
// so no red appears here; lateness is a separate judgement from status.
const CONFIG = {
  Yes: { label: 'Complete', cls: 'bg-[#ecfdf5] text-[#10b981] ring-[#a7f3d0]', dot: 'bg-[#10b981]' },
  Ongoing: { label: 'In Progress', cls: 'bg-[#faf3e0] text-[#152238] ring-[#ebdcc0]', dot: 'bg-[#152238]' },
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
