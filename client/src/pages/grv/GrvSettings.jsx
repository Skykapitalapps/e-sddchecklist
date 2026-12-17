import ProjectRegistry from '../../components/ProjectRegistry';

// The grievance projects are the same projects as everywhere else in the app,
// so this page just shows the shared registry rather than a second copy of it.
export default function GrvSettings({ user }) {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#1E1C10] mb-1.5">Project Settings</h1>
      <p className="text-[13px] leading-relaxed text-[#74777C] mb-6">
        Shared across the whole platform — the same list is used by the ESG check-list,
        construction progress and lender access. Also available under Settings.
      </p>
      <ProjectRegistry user={user} />
    </div>
  );
}
