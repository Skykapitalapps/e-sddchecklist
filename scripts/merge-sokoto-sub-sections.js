#!/usr/bin/env node
/**
 * Merges the Sokoto-Badagry sub-sections that the client now reports as one:
 *
 *   Kebbi Section 2A      +  Kebbi Section 2B Yauri   ->  Kebbi Section 2
 *   Agbara Section 3A     +  Ayetoro Section 3B       ->  Section 3
 *
 * LCCH is left completely alone — its 1a/1b/1c, 3a/3b and 4A/4B stay as they are.
 *
 *   node scripts/merge-sokoto-sub-sections.js            # dry run
 *   node scripts/merge-sokoto-sub-sections.js --commit   # write
 *
 * Construction progress is the only place where the two halves can disagree:
 * both may report the same component in the same month. Those are averaged,
 * which is the honest reading when two stretches of road become one and no
 * length weighting exists in the data. Every such case is printed.
 *
 * Writes scripts/.sokoto-merge-backup.json before the first write.
 */
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const COMMIT = process.argv.includes('--commit');
const BACKUP = path.join(__dirname, '.sokoto-merge-backup.json');
const PROJECT = 'Sokoto Badagry';

// keep -> the sub-section that survives; absorb -> the one folded into it
const MERGES = [
  { keepName: 'Kebbi Section 2A',  absorbName: 'Kebbi Section 2B Yauri', newName: 'Kebbi Section 2', section: 'KEBBI SECTION 2' },
  { keepName: 'Agbara Section 3A', absorbName: 'Ayetoro Section 3B',     newName: 'Section 3',       section: 'SECTION 3' },
];

const avg = ns => Math.round(ns.reduce((a, b) => a + b, 0) / ns.length);
const statusOf = pct => (pct >= 100 ? 'Completed' : pct > 0 ? 'In Progress' : 'Not Started');

(async () => {
  const { data: project } = await supabase.from('grv_projects').select('id,name').eq('name', PROJECT).single();
  if (!project) throw new Error(`No project called "${PROJECT}"`);

  const { data: subs } = await supabase.from('grv_sub_sections')
    .select('id,name,project_id').eq('project_id', project.id);

  const plan = [];
  for (const m of MERGES) {
    const keep = subs.find(s => s.name === m.keepName);
    const absorb = subs.find(s => s.name === m.absorbName);
    if (!keep)   { console.log(`skip: "${m.keepName}" not found (already merged?)`); continue; }
    if (!absorb) { console.log(`skip: "${m.absorbName}" not found (already merged?)`); continue; }
    plan.push({ ...m, keep, absorb });
  }
  if (!plan.length) { console.log('Nothing to merge.'); return; }

  const backup = { grievances: [], registers: [], items: [], construction: [], users: [], subSections: subs };

  for (const m of plan) {
    console.log(`\n=== ${m.keepName}  +  ${m.absorbName}  ->  ${m.newName} ===`);

    // ---- rows that simply change which sub-section they point at ----------
    for (const [table, label] of [['grievances', 'grievances'], ['esg_registers', 'registers'], ['esg_checklist_items', 'check-list items']]) {
      const { data } = await supabase.from(table).select('id').eq('sub_section_id', m.absorb.id);
      console.log(`  ${label.padEnd(18)} ${data?.length || 0} move to ${m.newName}`);
      if (data?.length) backup[table === 'grievances' ? 'grievances' : table === 'esg_registers' ? 'registers' : 'items']
        .push(...data.map(r => ({ id: r.id, table, from: m.absorb.id })));
    }

    // ---- construction progress: text column, and values can collide -------
    const { data: rows } = await supabase.from('construction_progress')
      .select('id, reporting_period, component, sub_section, section, pct_progress, remarks')
      .eq('project', PROJECT).in('sub_section', [m.keepName, m.absorbName]);
    backup.construction.push(...(rows || []));

    const groups = new Map();
    for (const r of rows || []) {
      const k = `${r.reporting_period}\u0000${r.component}`;
      (groups.get(k) || groups.set(k, []).get(k)).push(r);
    }
    let collisions = 0, plain = 0;
    for (const [k, rs] of groups) {
      if (rs.length === 1) { plain++; continue; }
      collisions++;
      const [period, component] = k.split('\u0000');
      const vals = rs.filter(r => r.pct_progress !== null).map(r => Number(r.pct_progress));
      console.log(`    averaged  ${period.slice(0, 7)}  ${component.padEnd(40)} ${rs.map(r => `${r.sub_section.replace(/^.*Section /, '')}=${r.pct_progress ?? '—'}`).join('  ')}  ->  ${vals.length ? avg(vals) : '—'}`);
    }
    console.log(`  construction       ${rows?.length || 0} rows -> ${groups.size} (${collisions} averaged, ${plain} unchanged)`);

    // ---- lender scope pointing at the absorbed sub-section ---------------
    const { data: users } = await supabase.from('users')
      .select('username, scope_sub_section_ids, scope_sub_section_id');
    for (const u of users || []) {
      const arr = [...(u.scope_sub_section_ids || []), ...(u.scope_sub_section_id ? [u.scope_sub_section_id] : [])];
      if (arr.includes(m.absorb.id) || arr.includes(m.keep.id)) {
        const next = [...new Set(arr.map(i => (i === m.absorb.id ? m.keep.id : i)))];
        console.log(`  lender scope       ${u.username}: [${arr}] -> [${next}]`);
        backup.users.push({ username: u.username, scope_sub_section_ids: u.scope_sub_section_ids, scope_sub_section_id: u.scope_sub_section_id });
      }
    }
  }

  if (!COMMIT) { console.log('\nDry run — nothing written. Re-run with --commit to apply.'); return; }

  if (!fs.existsSync(BACKUP)) {
    fs.writeFileSync(BACKUP, JSON.stringify(backup, null, 1));
    console.log(`\nBackup written to ${path.relative(process.cwd(), BACKUP)}`);
  }

  for (const m of plan) {
    // 1. repoint the id-based tables
    for (const table of ['grievances', 'esg_registers', 'esg_checklist_items']) {
      const { error } = await supabase.from(table)
        .update({ sub_section_id: m.keep.id }).eq('sub_section_id', m.absorb.id);
      if (error) throw error;
    }

    // 2. construction: collapse duplicates, then rename the survivors
    const { data: rows } = await supabase.from('construction_progress')
      .select('id, reporting_period, component, sub_section, section, pct_progress, remarks')
      .eq('project', PROJECT).in('sub_section', [m.keepName, m.absorbName]);
    const groups = new Map();
    for (const r of rows || []) {
      const k = `${r.reporting_period}\u0000${r.component}`;
      (groups.get(k) || groups.set(k, []).get(k)).push(r);
    }
    for (const rs of groups.values()) {
      const survivor = rs[0];
      const vals = rs.filter(r => r.pct_progress !== null).map(r => Number(r.pct_progress));
      const pct = vals.length ? avg(vals) : null;
      const remarks = [...new Set(rs.map(r => r.remarks).filter(Boolean))].join(' | ') || null;
      const { error } = await supabase.from('construction_progress').update({
        sub_section: m.newName, section: m.section,
        pct_progress: pct, status: pct === null ? 'Not Started' : statusOf(pct),
        remarks, updated_at: new Date().toISOString(),
      }).eq('id', survivor.id);
      if (error) throw error;
      const losers = rs.slice(1).map(r => r.id);
      if (losers.length) {
        const { error: e2 } = await supabase.from('construction_progress').delete().in('id', losers);
        if (e2) throw e2;
      }
    }

    // 3. lender scope
    const { data: users } = await supabase.from('users')
      .select('username, scope_sub_section_ids, scope_sub_section_id');
    for (const u of users || []) {
      const arr = u.scope_sub_section_ids || [];
      if (arr.includes(m.absorb.id) || u.scope_sub_section_id === m.absorb.id) {
        const next = [...new Set(arr.map(i => (i === m.absorb.id ? m.keep.id : i)))];
        const { error } = await supabase.from('users').update({
          scope_sub_section_ids: next,
          scope_sub_section_id: u.scope_sub_section_id === m.absorb.id ? m.keep.id : u.scope_sub_section_id,
        }).eq('username', u.username);
        if (error) throw error;
      }
    }

    // 4. rename the survivor, remove the absorbed one
    await supabase.from('grv_sub_sections').update({ name: m.newName }).eq('id', m.keep.id);
    const { error: delErr } = await supabase.from('grv_sub_sections').delete().eq('id', m.absorb.id);
    if (delErr) throw delErr;
    console.log(`merged -> ${m.newName}`);
  }
  console.log('\nDone.');
})();
