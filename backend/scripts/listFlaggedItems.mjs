import { requireSafeRun } from './_guard.js';

requireSafeRun({
  scriptName: 'listFlaggedItems.mjs',
  summary: 'Lists flagged concept_items and low-accuracy items (<25% correct after >=10 served). Read-only.',
});

const { default: supabaseAdmin } = await import('../lib/supabaseAdmin.js');

const { data: items, error } = await supabaseAdmin
  .from('concept_items')
  .select('id, concept_id, type, difficulty, status, verified, times_served, times_correct, content, created_at')
  .order('created_at', { ascending: false });

if (error) {
  console.error('Failed to query concept_items:', error.message);
  process.exit(1);
}

const flagged = (items || []).filter((i) => i.status === 'flagged');
const lowAccuracy = (items || []).filter(
  (i) => i.status === 'active' && i.times_served >= 10 && i.times_correct / i.times_served < 0.25
);

console.log(`\nFlagged items (${flagged.length}):`);
for (const item of flagged) {
  console.log(`  [${item.id}] concept=${item.concept_id} ${item.type}/${item.difficulty} served=${item.times_served} correct=${item.times_correct} :: ${String(item.content).slice(0, 80)}`);
}

console.log(`\nLow-accuracy active items (<25% after >=10 served) (${lowAccuracy.length}):`);
for (const item of lowAccuracy) {
  const rate = Math.round((item.times_correct / item.times_served) * 100);
  console.log(`  [${item.id}] ${rate}% (${item.times_correct}/${item.times_served}) concept=${item.concept_id} :: ${String(item.content).slice(0, 80)}`);
}
