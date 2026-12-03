import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const path = 'supabase/migrations/20261203000100_concerto_milestone_first.sql';
describe('additive milestone-first SQL contract', () => {
 it('ships an additive replacement of the shared internal validator only', () => {
  expect(existsSync(path)).toBe(true);
  const sql=readFileSync(path,'utf8').toLowerCase();
  expect(sql).toContain('create or replace function public._save_concerto_milestone_plan');
  expect(sql).not.toMatch(/create table|drop (table|column)|create or replace function public.save_concerto_milestone_plan\(/);
  expect(sql).toContain("not between 0 and 200");
  expect(sql).toContain("'version_milestone_conflict'");
  expect(sql).toContain('version = row_item.version + 1');
  expect(sql).toContain('public.observatory_work_item_events');
  expect(sql).toContain("'before', to_jsonb(row_item)");
  expect(sql).toContain("'after', to_jsonb(updated_item)");
  expect(sql).toContain("'task_active'");
  expect(sql).toContain("'version_conflict'");
  expect(sql).toContain("'milestone_legacy_reconciliation_required'");
  expect(sql).toContain('i.milestone_ref is distinct from m.milestone_ref');
  expect(sql).toContain("'conflictcount'");
  expect(sql).toContain("'milestone_acceptance_required'");
  expect(sql).toContain("'milestone_tasks_incomplete'");
  expect(sql).toContain("'acceptanceevidenceref'");
  expect(sql).toContain('create or replace function public.create_observatory_work_item_as_agent');
  expect(sql).toContain('if p_project_version_id is null then');
  expect(sql).toContain("p_version_binding_kind is distinct from 'optional'");
  expect(sql).toContain("'observatory_project_backlog_required'");
  expect(sql).toContain('lock table public.observatory_work_items in row exclusive mode');
  expect(sql.indexOf('lock table public.observatory_work_items in row exclusive mode')).toBeLessThan(sql.indexOf('order by i.id for update'));
  expect(sql).toContain('create function public.read_concerto_milestone_work_snapshot');
  expect(sql).toContain("'concerto-milestone-work-snapshot-v1'");
  expect(sql).toContain("'milestone_ref',w.milestone_ref");
 });
});
