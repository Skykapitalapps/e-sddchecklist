import ProjectRegistry from '../../components/ProjectRegistry';

// The grievance projects are the same projects as everywhere else in the app,
// so this page just shows the shared registry rather than a second copy of it.
export default function GrvSettings({ user }) {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <h1 className="text-2xl font-black text-[#152238] mb-1">Project Settings</h1>
      <p className="text-sm text-gray-500 mb-6">
        Shared across the whole platform — the same list is used by the ESG check-list,
        construction progress and lender access. Also available under Settings.
      </p>
      <ProjectRegistry user={user} />
    </div>
  );
}
