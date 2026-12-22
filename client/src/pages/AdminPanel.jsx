import { useState, useEffect } from 'react';
import api from '../api';
import { Page, PageHeader, Tabs } from '../components/ui';
import SecurityLog from '../components/SecurityLog';
import LockedAccounts from '../components/LockedAccounts';

/**
 * The owner's security panel: locked accounts and the security log.
 *
 * The multi-client administration that lived here -- client workspaces,
 * sector templates, moving accounts between clients -- left with the
 * decision to keep this tracker for Hitech alone; new clients are run in
 * the Skykapital ERP. Day-to-day account management (roles, passwords,
 * lender scope) stays on the User Access page.
 */
export default function AdminPanel() {
  const [tab, setTab] = useState('locks');
  const [lockedCount, setLockedCount] = useState(0);

  useEffect(() => {
    // The red dot on the Locked accounts tab, before it is opened.
    api.get('/admin/account-locks')
      .then(r => setLockedCount((r.data?.accounts || []).filter(a => a.locked).length))
      .catch(() => setLockedCount(0));
  }, []);

  const TABS = [
    { key: 'locks',    label: lockedCount ? `Locked accounts (${lockedCount})` : 'Locked accounts',
      dot: lockedCount ? '#dc2626' : undefined },
    { key: 'security', label: 'Security log' },
  ];

  return (
    <Page>
      <PageHeader title="Security"
        subtitle="Locked accounts and the security log — the owner's view" />
      <Tabs tabs={TABS} active={tab} onChange={setTab} />
      {tab === 'locks' && <LockedAccounts onCount={setLockedCount} />}
      {tab === 'security' && <SecurityLog />}
    </Page>
  );
}
